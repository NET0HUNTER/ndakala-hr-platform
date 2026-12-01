import { Router } from 'express';
import { z } from 'zod';
import { registerRoute } from '../../core/http/route.js';
import type { AppDeps } from '../../core/http/context.js';
import { forbidden } from '../../core/errors/errors.js';
import {
  validateUploadFile,
  storeFile,
  generateSignedDownloadToken,
  verifySignedDownloadToken,
} from '../../core/storage/storage.js';
import { writeAudit } from '../../core/audit/audit.js';
import {
  assertCanAccessDocument,
  bulkFilesAction,
  deleteSelfPendingDocument,
  dualWriteToSharePointIfEnabled,
  exportFilesCsv,
  generateTemplatePdf,
  listAccessibleFolders,
  listScopedLegacyDocuments,
  listUnifiedFiles,
  readDocumentStreamBuffer,
  uploadOrganizationFile,
  uploadSelfEmployeeDocument,
  verifyEmployeeDocument,
} from './service.js';
import { getDocumentAccessPolicy, saveDocumentAccessPolicy } from './policy.js';
import { backfillAllEmployeeFolders } from './folderBlueprint.js';
import { resolveSharePointFolderForCategory } from '../m365/client.js';
import { runColdStorageArchival } from '../m365/archivalJob.js';

const fileFilterQuerySchema = z
  .object({
    tab: z.enum(['shared_with_me', 'shared_with_role', 'org', 'employee', 'templates']).optional(),
    fileName: z.string().optional(),
    fileFormat: z.string().optional(),
    folderId: z.string().optional(),
    fileAccess: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
    locationId: z.string().optional(),
    departmentId: z.string().optional(),
    updatedFrom: z.string().optional(),
    updatedTo: z.string().optional(),
    expiryFrom: z.string().optional(),
    expiryTo: z.string().optional(),
  })
  .optional();

const blueprintItemSchema = z.object({
  slug: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(120),
  defaultVisibility: z.enum(['HR_EMPLOYEE_MANAGER', 'HR_AND_EMPLOYEE', 'CONFIDENTIAL', 'HR_ONLY', 'MEDICAL_RESTRICTED']),
  defaultClassification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']),
  allowEmployeeSelfUpload: z.boolean(),
  defaultDocumentType: z.string().trim().min(2).max(60),
  description: z.string().max(300),
});

export function createDocumentsRouter(deps: AppDeps): Router {
  const router = Router();

  // =========================================================================
  // LEGACY & CORE DOCUMENT ENDPOINTS (/documents*)
  // =========================================================================

  // 1. List Documents (Strictly RBAC & Policy Scoped)
  registerRoute(router, deps, {
    method: 'get',
    path: '/documents',
    auth: { permission: 'documents.view' },
    query: z
      .object({
        category: z.string().optional(),
      })
      .optional(),
    handler: async ({ query, auth, deps }) => {
      return listScopedLegacyDocuments(deps.prisma, auth, query?.category);
    },
  });

  // 2. Upload Document (Multipart/Raw Base64 Buffer -> AES-256-GCM + SharePoint Dual-Write)
  registerRoute(router, deps, {
    method: 'post',
    path: '/documents/upload',
    auth: { permission: 'documents.upload' },
    body: z.object({
      fileName: z.string().min(1),
      mimeType: z.string().min(1),
      category: z.enum(['POLICY', 'ORGANISATION', 'COMPLIANCE']),
      securityClassification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).default('INTERNAL'),
      fileBase64: z.string().min(1),
    }),
    handler: async ({ body, auth, req, deps }) => {
      const buffer = Buffer.from(body.fileBase64, 'base64');
      validateUploadFile(body.fileName, body.mimeType, buffer.length);

      const policy = await getDocumentAccessPolicy(deps.prisma);
      const { storageKey, storagePath, checksumSha256 } = storeFile(buffer, body.fileName);

      const record = await deps.prisma.documentRecord.create({
        data: {
          fileName: body.fileName,
          mimeType: body.mimeType,
          fileSizeBytes: buffer.length,
          storageKey,
          storagePath,
          checksumSha256,
          category: body.category,
          securityClassification: body.securityClassification,
          uploadedById: auth.userId,
          updatedById: auth.userId,
          lastAccessedAt: new Date(),
        },
      });

      const isRestrictedVault = body.securityClassification === 'RESTRICTED';
      const spFolder = resolveSharePointFolderForCategory(body.category, body.category, null, {
        folderMap: policy.cloudFolderMap,
        isRestrictedVault,
      });
      await dualWriteToSharePointIfEnabled(deps.prisma, record.id, buffer, spFolder, body.fileName, body.mimeType, {
        category: body.category,
        securityClassification: body.securityClassification,
        libraryKey: isRestrictedVault ? 'restricted' : 'org',
      });

      await writeAudit(
        deps.prisma,
        { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
        {
          action: 'DOCUMENT_UPLOAD',
          targetType: 'DocumentRecord',
          targetId: record.id,
          outcome: 'SUCCESS',
          after: { fileName: record.fileName, sizeBytes: record.fileSizeBytes, checksum: checksumSha256 },
        },
      );

      return {
        id: record.id,
        fileName: record.fileName,
        fileSizeBytes: record.fileSizeBytes,
        checksumSha256: record.checksumSha256,
        createdAt: record.createdAt,
      };
    },
  });

  // 3. Request Short-Lived Signed Download & Inline Preview Token (RBAC Enforced)
  registerRoute(router, deps, {
    method: 'post',
    path: '/documents/:id/token',
    auth: { permission: 'documents.download' },
    params: z.object({ id: z.string().uuid() }),
    handler: async ({ params, auth, deps }) => {
      const doc = await assertCanAccessDocument(deps.prisma, auth, params.id, 'DOWNLOAD');
      const downloadToken = generateSignedDownloadToken(doc.id, 300, auth.userId);
      return {
        documentId: doc.id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        downloadToken,
        expiresInSeconds: 300,
        inlineUrl: `/api/v1/files/${doc.id}/inline?token=${downloadToken}`,
        downloadUrl: `/api/v1/documents/download?token=${downloadToken}`,
      };
    },
  });

  // 4. Download file with signed token (Session-Bound + Live RBAC Re-Check + AES-256 Decrypt)
  router.get('/documents/download', async (req, res, next) => {
    try {
      const token = req.query.token as string;
      if (!token) throw forbidden('Download token missing');

      const policy = await getDocumentAccessPolicy(deps.prisma);
      if (policy.requireSessionOnDownload && !req.auth?.userId) {
        throw forbidden('Authenticated session required to download protected documents');
      }

      const { documentId } = verifySignedDownloadToken(token, req.auth?.userId);
      const doc = req.auth
        ? await assertCanAccessDocument(deps.prisma, req.auth, documentId, 'DOWNLOAD')
        : await deps.prisma.documentRecord.findUnique({ where: { id: documentId } });

      if (!doc) {
        throw forbidden('Document is no longer accessible');
      }

      const { buffer: fileBuffer, source } = await readDocumentStreamBuffer(deps.prisma, doc);

      await writeAudit(
        deps.prisma,
        {
          userId: req.auth?.userId,
          email: req.auth?.email,
          ip: req.ip,
          userAgent: req.get('user-agent'),
          correlationId: req.requestId,
        },
        {
          action: 'DOCUMENT_DOWNLOAD',
          targetType: 'DocumentRecord',
          targetId: doc.id,
          outcome: 'SUCCESS',
          after: { fileName: doc.fileName, storageSource: source, cloudEncrypted: Boolean(doc.cloudEncrypted) },
        },
      );

      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/"/g, '')}"`);
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Content-Length', fileBuffer.length);
      res.send(fileBuffer);
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // POLICY-DRIVEN GOVERNANCE & EMPLOYEE SELF-SERVICE ROUTES
  // =========================================================================

  // 4B. Read Active Document Access & Cloud Policy
  registerRoute(router, deps, {
    method: 'get',
    path: '/files/policy',
    auth: 'session',
    handler: async ({ deps }) => {
      return getDocumentAccessPolicy(deps.prisma);
    },
  });

  // 4C. Update Document Access & Cloud Policy (Policy-Driven, Zero Hardcoding)
  registerRoute(router, deps, {
    method: 'put',
    path: '/files/policy',
    auth: { permission: ['documents.manage', 'org.manage', 'config.manage'], any: true },
    body: z.object({
      requireSessionOnDownload: z.boolean().optional(),
      encryptRestrictedInCloud: z.boolean().optional(),
      cloudEncryptedClassifications: z.array(z.string()).optional(),
      cloudEncryptedVisibilities: z.array(z.string()).optional(),
      cloudEncryptedCategories: z.array(z.string()).optional(),
      allowEmployeeSelfUpload: z.boolean().optional(),
      selfUploadRequiresHrVerification: z.boolean().optional(),
      allowSelfDeleteWhilePending: z.boolean().optional(),
      cloudRootFolder: z.string().trim().min(1).max(100).optional(),
      cloudFolderMap: z
        .object({
          org: z.string().min(1),
          employee: z.string().min(1),
          template: z.string().min(1),
          restricted: z.string().min(1),
          archived: z.string().min(1),
        })
        .partial()
        .optional(),
      sharepointLibraries: z
        .object({
          org: z.string().optional(),
          employee: z.string().optional(),
          template: z.string().optional(),
          restricted: z.string().optional(),
        })
        .optional(),
      employeeFolderBlueprint: z.array(blueprintItemSchema).min(1).optional(),
    }),
    handler: async ({ body, auth, req, deps }) => {
      const saved = await saveDocumentAccessPolicy(deps.prisma, auth.userId, body as any);
      await writeAudit(
        deps.prisma,
        { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
        {
          action: 'DOCUMENT_ACCESS_POLICY_UPDATED',
          targetType: 'PolicyConfiguration',
          targetId: 'DOCUMENT_ACCESS_POLICY',
          outcome: 'SUCCESS',
          after: saved as any,
        },
      );
      return saved;
    },
  });

  // 4D. Backfill Standardized Per-Employee Blueprint Folders for All Active Staff
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/folders/backfill-employees',
    auth: { permission: 'documents.upload' },
    handler: async ({ auth, req, deps }) => {
      const result = await backfillAllEmployeeFolders(deps.prisma, auth.userId);
      await writeAudit(
        deps.prisma,
        { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
        {
          action: 'EMPLOYEE_FOLDERS_BACKFILLED',
          targetType: 'DocumentFolder',
          outcome: 'SUCCESS',
          after: result,
        },
      );
      return result;
    },
  });

  // 4E. Employee Self-Service Document Upload (Into Permitted Personal Subfolder Only)
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/me/upload',
    auth: 'session',
    body: z.object({
      fileName: z.string().min(1),
      mimeType: z.string().min(1),
      fileBase64: z.string().min(1),
      folderId: z.string().uuid(),
      documentType: z.string().optional(),
      description: z.string().optional(),
      expiryDate: z.string().optional().nullable(),
    }),
    successStatus: 201,
    handler: async ({ body, auth, req, deps }) => {
      return uploadSelfEmployeeDocument(deps.prisma, auth, req, body);
    },
  });

  // 4F. Employee Self-Delete of Pending Self-Uploaded Document
  registerRoute(router, deps, {
    method: 'delete',
    path: '/files/me/:docId',
    auth: 'session',
    params: z.object({ docId: z.string().uuid() }),
    handler: async ({ params, auth, req, deps }) => {
      return deleteSelfPendingDocument(deps.prisma, auth, req, params.docId);
    },
  });

  // 4G. HR Verification / Rejection of Employee Self-Uploaded Document
  registerRoute(router, deps, {
    method: 'patch',
    path: '/files/employee-documents/:empDocId/verify',
    auth: 'session',
    params: z.object({ empDocId: z.string().uuid() }),
    body: z.object({
      decision: z.enum(['VERIFIED', 'REJECTED']),
      notes: z.string().max(500).optional(),
    }),
    handler: async ({ params, body, auth, req, deps }) => {
      return verifyEmployeeDocument(deps.prisma, auth, req, params.empDocId, body);
    },
  });

  // =========================================================================
  // UNIFIED FILES HUB ROUTES (/files*) — ZOHO PEOPLE PARITY + ZERO-TRUST M365
  // =========================================================================

  // 5. List Unified Files across tabs & multi-facet Filter Drawer
  registerRoute(router, deps, {
    method: 'get',
    path: '/files',
    auth: { permission: 'documents.view' },
    query: fileFilterQuerySchema,
    handler: async ({ query, auth, deps }) => {
      return listUnifiedFiles(deps.prisma, auth, query || {});
    },
  });

  // 6. Folders List (RBAC-Scoped + Accurate Accessible Counts) & Create
  registerRoute(router, deps, {
    method: 'get',
    path: '/files/folders',
    auth: { permission: 'documents.view' },
    query: z.object({ scope: z.string().optional() }).optional(),
    handler: async ({ query, auth, deps }) => {
      return listAccessibleFolders(deps.prisma, auth, query?.scope);
    },
  });

  registerRoute(router, deps, {
    method: 'post',
    path: '/files/folders',
    auth: { permission: 'documents.upload' },
    body: z.object({
      name: z.string().trim().min(2).max(120),
      scope: z.enum(['ORG', 'EMPLOYEE', 'TEMPLATES']).default('ORG'),
      parentId: z.string().uuid().optional().nullable(),
      ownerEmployeeId: z.string().uuid().optional().nullable(),
      defaultVisibility: z
        .enum(['HR_EMPLOYEE_MANAGER', 'HR_AND_EMPLOYEE', 'CONFIDENTIAL', 'HR_ONLY', 'MEDICAL_RESTRICTED'])
        .optional()
        .nullable(),
      defaultClassification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).optional().nullable(),
      allowedRoleKeys: z.array(z.string()).optional(),
      allowEmployeeSelfUpload: z.boolean().optional(),
      cloudLibraryKey: z.enum(['org', 'employee', 'template', 'restricted']).optional().nullable(),
      description: z.string().optional(),
    }),
    successStatus: 201,
    handler: async ({ body, auth, req, deps }) => {
      const folder = await deps.prisma.documentFolder.create({
        data: {
          name: body.name,
          scope: body.scope,
          parentId: body.parentId || null,
          ownerEmployeeId: body.ownerEmployeeId || null,
          defaultVisibility: body.defaultVisibility || null,
          defaultClassification: body.defaultClassification || null,
          allowedRoleKeysJson: body.allowedRoleKeys?.length ? JSON.stringify(body.allowedRoleKeys) : null,
          allowEmployeeSelfUpload: body.allowEmployeeSelfUpload ?? false,
          cloudLibraryKey: body.cloudLibraryKey || null,
          description: body.description || null,
          createdById: auth.userId,
        },
      });
      await writeAudit(
        deps.prisma,
        { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
        {
          action: 'FILES_FOLDER_CREATED',
          targetType: 'DocumentFolder',
          targetId: folder.id,
          outcome: 'SUCCESS',
          after: { name: folder.name, scope: folder.scope, ownerEmployeeId: folder.ownerEmployeeId },
        },
      );
      return folder;
    },
  });

  // 7. Add Organization / Scoped File (Audience Sharing + Expiry + SharePoint Dual-Write)
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/organization',
    auth: { permission: 'documents.upload' },
    body: z.object({
      fileName: z.string().min(1),
      mimeType: z.string().min(1),
      fileBase64: z.string().min(1),
      description: z.string().optional(),
      category: z.enum(['ORGANISATION', 'POLICY', 'COMPLIANCE', 'EMPLOYEE']).default('ORGANISATION'),
      securityClassification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).default('INTERNAL'),
      visibility: z
        .enum(['HR_EMPLOYEE_MANAGER', 'HR_AND_EMPLOYEE', 'CONFIDENTIAL', 'HR_ONLY', 'MEDICAL_RESTRICTED'])
        .optional(),
      documentType: z.string().optional(),
      folderId: z.string().uuid().optional().nullable(),
      expiryDate: z.string().optional().nullable(),
      locationId: z.string().uuid().optional().nullable(),
      departmentId: z.string().uuid().optional().nullable(),
      shareScope: z.enum(['ORG', 'SPECIFIC', 'ROLE', 'EMPLOYEE']).default('ORG'),
      sharedRoleKeys: z.array(z.string()).optional(),
      sharedDepartmentIds: z.array(z.string()).optional(),
      sharedLocationIds: z.array(z.string()).optional(),
      sharedEmployeeIds: z.array(z.string()).optional(),
      employeeId: z.string().uuid().optional().nullable(),
    }),
    successStatus: 201,
    handler: async ({ body, auth, req, deps }) => {
      return uploadOrganizationFile(deps.prisma, auth, req, body);
    },
  });

  // 8. Bulk Actions (Delete, Archive, Unarchive, Copy, Move — with RBAC + Legal Hold + Cloud Sync)
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/bulk',
    auth: { permission: 'documents.upload' },
    body: z.object({
      action: z.enum(['DELETE', 'ARCHIVE', 'UNARCHIVE', 'COPY', 'MOVE']),
      documentIds: z.array(z.string().uuid()).min(1),
      targetFolderId: z.string().uuid().optional().nullable(),
    }),
    handler: async ({ body, auth, req, deps }) => {
      return bulkFilesAction(deps.prisma, auth, req, body);
    },
  });

  // 9. Export Files (Matches current view or filter)
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/export',
    auth: { permission: 'documents.view' },
    body: fileFilterQuerySchema,
    handler: async ({ body, auth, req, deps }) => {
      return exportFilesCsv(deps.prisma, auth, req, body || {});
    },
  });

  // 10. HR Forms & Templates List + Native Form -> Backend PDF Compiler
  registerRoute(router, deps, {
    method: 'get',
    path: '/files/templates',
    auth: { permission: 'documents.view' },
    handler: async ({ deps }) => {
      const templates = await deps.prisma.hrTemplate.findMany({
        where: { isActive: true },
        include: {
          document: { select: { id: true, fileName: true, mimeType: true, updatedAt: true } },
        },
        orderBy: { createdAt: 'asc' },
      });
      return templates.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        description: t.description,
        category: t.category,
        fields: (() => {
          try {
            return JSON.parse(t.schemaJson);
          } catch {
            return [];
          }
        })(),
        documentId: t.documentId,
        createdAt: t.createdAt,
      }));
    },
  });

  registerRoute(router, deps, {
    method: 'post',
    path: '/files/templates/:id/generate-pdf',
    auth: { permission: 'documents.view' },
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      formValues: z.record(z.string()),
      employeeId: z.string().uuid().optional().nullable(),
    }),
    successStatus: 201,
    handler: async ({ params, body, auth, req, deps }) => {
      return generateTemplatePdf(deps.prisma, auth, req, params.id, body);
    },
  });

  // 11. Zero-Trust Inline Preview Token & Stream
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/:id/token',
    auth: { permission: 'documents.view' },
    params: z.object({ id: z.string().uuid() }),
    handler: async ({ params, auth, deps }) => {
      const doc = await assertCanAccessDocument(deps.prisma, auth, params.id, 'VIEW');
      const token = generateSignedDownloadToken(doc.id, 300, auth.userId);
      return {
        documentId: doc.id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        token,
        expiresInSeconds: 300,
        canDownload: doc._access.canDownload,
        inlineUrl: `/api/v1/files/${doc.id}/inline?token=${token}`,
        downloadUrl: doc._access.canDownload ? `/api/v1/documents/download?token=${token}` : null,
      };
    },
  });

  router.get('/files/:id/inline', async (req, res, next) => {
    try {
      const token = req.query.token as string;
      if (!token) throw forbidden('Inline preview token missing');

      const policy = await getDocumentAccessPolicy(deps.prisma);
      if (policy.requireSessionOnDownload && !req.auth?.userId) {
        throw forbidden('Authenticated session required to preview protected documents');
      }

      const { documentId } = verifySignedDownloadToken(token, req.auth?.userId);
      if (documentId !== req.params.id) {
        throw forbidden('Token document mismatch');
      }

      const doc = req.auth
        ? await assertCanAccessDocument(deps.prisma, req.auth, documentId, 'VIEW')
        : await deps.prisma.documentRecord.findUnique({ where: { id: documentId } });
      if (!doc) throw forbidden('Document is no longer accessible');

      const { buffer, source } = await readDocumentStreamBuffer(deps.prisma, doc);

      await writeAudit(
        deps.prisma,
        {
          userId: req.auth?.userId,
          email: req.auth?.email,
          ip: req.ip,
          userAgent: req.get('user-agent'),
          correlationId: req.requestId,
        },
        {
          action: 'DOCUMENT_INLINE_PREVIEW',
          targetType: 'DocumentRecord',
          targetId: doc.id,
          outcome: 'SUCCESS',
          after: { fileName: doc.fileName, storageSource: source, cloudEncrypted: Boolean(doc.cloudEncrypted) },
        },
      );

      res.setHeader('Content-Type', doc.mimeType || 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${doc.fileName.replace(/"/g, '')}"`);
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // 12. Manual Trigger for Cold Storage Archival Job (> coldArchiveMonths, default 6)
  registerRoute(router, deps, {
    method: 'post',
    path: '/files/cold-archive/run',
    auth: { permission: 'integrations.manage' },
    body: z
      .object({
        overrideMonths: z.number().int().min(1).max(120).optional(),
        force: z.boolean().optional(),
      })
      .optional(),
    handler: async ({ body, auth, deps }) => {
      return runColdStorageArchival(deps.prisma, auth.userId, {
        overrideMonths: body?.overrideMonths,
        force: body?.force ?? true,
      });
    },
  });

  return router;
}
