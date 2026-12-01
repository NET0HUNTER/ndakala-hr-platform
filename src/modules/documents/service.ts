import crypto from 'node:crypto';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { Request } from 'express';
import { conflict, forbidden, notFound, validation } from '../../core/errors/errors.js';
import { writeAudit } from '../../core/audit/audit.js';
import {
  decryptFileBuffer,
  encryptFileBuffer,
  generateSignedDownloadToken,
  isEncryptedFileBuffer,
  localFileExists,
  purgeLocalFile,
  readFile as readLocalEncryptedFile,
  storeFile,
  validateUploadFile,
} from '../../core/storage/storage.js';
import { buildStructuredPdf } from '../../core/documents/pdfBuilder.js';
import {
  deleteSharePointFile,
  downloadSharePointFile,
  getActiveM365Config,
  moveSharePointFile,
  resolveSharePointFolderForCategory,
  uploadFileToSharePoint,
} from '../m365/client.js';
import { notifyRole, notifyUser } from '../notifications/service.js';
import {
  canViewFolder,
  evaluateDocumentAccess,
  getDocumentAccessPolicy,
  isDocumentCustodian,
  isHrEmployeeCustodian,
  resolveActorDirectoryProfile,
  shouldEncryptInCloud,
  type AuthActor,
  type DocumentAccessDecision,
} from './policy.js';
import { ensureEmployeeFolderTree, resolveEmployeeBlueprintFolder } from './folderBlueprint.js';

export type { AuthActor };

export interface FileFilterQuery {
  tab?: 'shared_with_me' | 'shared_with_role' | 'org' | 'employee' | 'templates';
  fileName?: string;
  fileFormat?: string;
  folderId?: string;
  fileAccess?: 'ACTIVE' | 'ARCHIVED' | 'ALL';
  locationId?: string;
  departmentId?: string;
  updatedFrom?: string;
  updatedTo?: string;
  expiryFrom?: string;
  expiryTo?: string;
}

export interface CloudSyncMetadata {
  category?: string;
  securityClassification?: string;
  visibility?: string | null;
  libraryKey?: 'org' | 'employee' | 'template' | 'restricted';
}

function parseJsonStringArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function getFileExtensionFormat(fileName: string, mimeType: string): string {
  const ext = path.extname(fileName).replace(/^\./, '').toUpperCase();
  if (ext) return ext;
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('wordprocessingml')) return 'DOCX';
  if (mimeType.includes('spreadsheetml')) return 'XLSX';
  if (mimeType.includes('csv')) return 'CSV';
  if (mimeType.includes('png')) return 'PNG';
  if (mimeType.includes('jpeg')) return 'JPEG';
  return 'FILE';
}

const DOC_ACCESS_INCLUDE = {
  folder: {
    select: {
      id: true,
      code: true,
      name: true,
      scope: true,
      ownerEmployeeId: true,
      defaultVisibility: true,
      defaultClassification: true,
      allowedRoleKeysJson: true,
      allowEmployeeSelfUpload: true,
      cloudLibraryKey: true,
    },
  },
  employeeDocuments: {
    include: {
      employee: {
        select: {
          id: true,
          userId: true,
          managerId: true,
          employeeNumber: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  },
} as const;

export async function assertCanAccessDocument(
  db: PrismaClient,
  auth: AuthActor,
  docId: string,
  mode: 'VIEW' | 'DOWNLOAD' = 'VIEW',
): Promise<any & { _access: DocumentAccessDecision }> {
  const doc = await db.documentRecord.findUnique({
    where: { id: docId },
    include: DOC_ACCESS_INCLUDE,
  });
  if (!doc) throw notFound('Document', docId);

  const decision = await evaluateDocumentAccess(db, auth, doc);
  if (!decision.canView) {
    throw forbidden(decision.reason || 'Access denied: you do not have permission to view this document');
  }
  if (mode === 'DOWNLOAD' && !decision.canDownload) {
    throw forbidden('Access denied: download is not permitted for this document');
  }

  return Object.assign(doc, { _access: decision });
}

export async function dualWriteToSharePointIfEnabled(
  db: PrismaClient,
  docId: string,
  plainBuffer: Buffer,
  folderPath: string,
  fileName: string,
  mimeType: string,
  meta?: CloudSyncMetadata,
) {
  const m365Config = await getActiveM365Config(db);
  if (!m365Config || (!m365Config.sharepointSiteUrl && !m365Config.delegatedRefreshToken)) {
    return null;
  }

  try {
    const policy = await getDocumentAccessPolicy(db);
    const encryptCloud = shouldEncryptInCloud(policy, {
      category: meta?.category,
      securityClassification: meta?.securityClassification,
      visibility: meta?.visibility,
    });

    const uploadBuf = encryptCloud ? encryptFileBuffer(plainBuffer) : plainBuffer;
    const uploadMime = encryptCloud ? 'application/octet-stream' : mimeType;
    const cloudChecksumSha256 = crypto.createHash('sha256').update(uploadBuf).digest('hex');
    const libraryName = meta?.libraryKey ? policy.sharepointLibraries[meta.libraryKey] : undefined;

    const uploaded = await uploadFileToSharePoint(m365Config, folderPath, fileName, uploadBuf, uploadMime, {
      libraryName,
      rootPrefix: policy.cloudRootFolder,
    });

    await db.documentRecord.update({
      where: { id: docId },
      data: {
        externalProvider: 'DUAL_WRITE_SHAREPOINT',
        sharepointSiteId: uploaded.siteId,
        sharepointDriveId: uploaded.driveId,
        sharepointItemId: uploaded.itemId,
        sharepointETag: uploaded.eTag || null,
        cloudEncrypted: encryptCloud,
        cloudFileSizeBytes: uploadBuf.length,
        cloudChecksumSha256,
        lastSyncedAt: new Date(),
      },
    });
    return { ...uploaded, cloudEncrypted: encryptCloud };
  } catch {
    // Hybrid resilience: local encrypted file remains authoritative if Graph is temporarily unavailable
    return null;
  }
}

export async function readDocumentStreamBuffer(
  db: PrismaClient,
  doc: {
    id: string;
    storageKey: string;
    localStoragePurged?: boolean;
    cloudEncrypted?: boolean;
    sharepointDriveId?: string | null;
    sharepointItemId?: string | null;
  },
): Promise<{ buffer: Buffer; source: 'LOCAL_AES256' | 'SHAREPOINT_ARCHIVE' }> {
  await db.documentRecord
    .update({
      where: { id: doc.id },
      data: { lastAccessedAt: new Date() },
    })
    .catch(() => {});

  if (!doc.localStoragePurged && localFileExists(doc.storageKey)) {
    return { buffer: readLocalEncryptedFile(doc.storageKey), source: 'LOCAL_AES256' };
  }

  if (doc.sharepointItemId && doc.sharepointDriveId) {
    const m365 = await getActiveM365Config(db);
    if (m365) {
      const raw = await downloadSharePointFile(m365, doc.sharepointDriveId, doc.sharepointItemId);
      const buffer = doc.cloudEncrypted || isEncryptedFileBuffer(raw) ? decryptFileBuffer(raw) : raw;
      return { buffer, source: 'SHAREPOINT_ARCHIVE' };
    }
  }

  return { buffer: readLocalEncryptedFile(doc.storageKey), source: 'LOCAL_AES256' };
}

export async function listScopedLegacyDocuments(
  db: PrismaClient,
  auth: AuthActor,
  category?: string,
) {
  const [profile, policy] = await Promise.all([
    resolveActorDirectoryProfile(db, auth),
    getDocumentAccessPolicy(db),
  ]);

  const where: any = { isArchived: false };
  if (category) where.category = category;

  const docs = await db.documentRecord.findMany({
    where,
    include: DOC_ACCESS_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });

  const allowed: any[] = [];
  for (const doc of docs) {
    const decision = await evaluateDocumentAccess(db, auth, doc, { profile, policy });
    if (decision.canView) {
      allowed.push({
        id: doc.id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        category: doc.category,
        securityClassification: doc.securityClassification,
        version: doc.version,
        uploadedById: doc.uploadedById,
        externalProvider: doc.externalProvider,
        cloudEncrypted: doc.cloudEncrypted,
        localStoragePurged: doc.localStoragePurged,
        createdAt: doc.createdAt,
      });
    }
  }

  return allowed;
}

export async function listAccessibleFolders(
  db: PrismaClient,
  auth: AuthActor,
  scope?: string,
) {
  const [profile, policy] = await Promise.all([
    resolveActorDirectoryProfile(db, auth),
    getDocumentAccessPolicy(db),
  ]);

  // Idempotently ensure the signed-in employee has their standardized blueprint folder tree
  if (profile.employeeId) {
    const selfEmp = await db.employee.findUnique({
      where: { id: profile.employeeId },
      select: { id: true, employeeNumber: true, firstName: true, lastName: true },
    });
    if (selfEmp) {
      await ensureEmployeeFolderTree(db, selfEmp, auth.userId, policy).catch(() => {});
    }
  }

  const folders = await db.documentFolder.findMany({
    where: scope ? { scope } : undefined,
    orderBy: [{ scope: 'asc' }, { name: 'asc' }],
  });

  const visibleFolders = [];
  for (const folder of folders) {
    if (await canViewFolder(db, auth, folder, profile)) {
      visibleFolders.push(folder);
    }
  }

  const visibleFolderIds = visibleFolders.map((f) => f.id);
  const countMap = new Map<string, number>();

  if (visibleFolderIds.length > 0) {
    const folderDocs = await db.documentRecord.findMany({
      where: { folderId: { in: visibleFolderIds }, isArchived: false },
      include: DOC_ACCESS_INCLUDE,
    });
    for (const doc of folderDocs) {
      if (!doc.folderId) continue;
      const decision = await evaluateDocumentAccess(db, auth, doc, { profile, policy });
      if (decision.canView) {
        countMap.set(doc.folderId, (countMap.get(doc.folderId) || 0) + 1);
      }
    }
  }

  // Resolve employee owner details so subfolders display clear employee context
  const ownerEmpIds = Array.from(
    new Set(visibleFolders.map((f) => f.ownerEmployeeId).filter(Boolean))
  ) as string[];
  const ownerEmpMap = new Map<string, { name: string; number: string }>();

  if (ownerEmpIds.length > 0) {
    const emps = await db.employee.findMany({
      where: { id: { in: ownerEmpIds } },
      select: { id: true, firstName: true, lastName: true, employeeNumber: true },
    });
    for (const e of emps) {
      ownerEmpMap.set(e.id, {
        name: `${e.firstName} ${e.lastName}`.trim(),
        number: e.employeeNumber,
      });
    }
  }

  return visibleFolders.map((f) => {
    const isSelfFolder = Boolean(profile.employeeId && f.ownerEmployeeId === profile.employeeId);
    const ownerEmp = f.ownerEmployeeId ? ownerEmpMap.get(f.ownerEmployeeId) : undefined;
    let displayName = f.name;
    if (f.ownerEmployeeId && !isSelfFolder && ownerEmp) {
      displayName = `${ownerEmp.name} (${ownerEmp.number}) • ${f.name}`;
    }
    return {
      id: f.id,
      code: f.code,
      name: f.name,
      displayName,
      ownerEmployeeName: ownerEmp?.name || null,
      ownerEmployeeNumber: ownerEmp?.number || null,
      scope: f.scope,
      parentId: f.parentId,
      ownerEmployeeId: f.ownerEmployeeId,
      isSelfFolder,
      defaultVisibility: f.defaultVisibility,
      defaultClassification: f.defaultClassification,
      allowEmployeeSelfUpload: f.allowEmployeeSelfUpload,
      allowedRoleKeys: parseJsonStringArray(f.allowedRoleKeysJson),
      cloudLibraryKey: f.cloudLibraryKey,
      description: f.description,
      documentCount: countMap.get(f.id) || 0,
      createdAt: f.createdAt,
    };
  });
}

export async function listUnifiedFiles(
  db: PrismaClient,
  auth: AuthActor,
  query: FileFilterQuery,
) {
  const tab = query.tab || 'org';
  const [profile, policy, departments, locations] = await Promise.all([
    resolveActorDirectoryProfile(db, auth),
    getDocumentAccessPolicy(db),
    db.department.findMany({ select: { id: true, name: true } }),
    db.location.findMany({ select: { id: true, name: true } }),
  ]);
  const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
  const locNameMap = new Map(locations.map((l) => [l.id, l.name]));

  const where: any = {};

  if (query.fileAccess === 'ARCHIVED') {
    where.isArchived = true;
  } else if (query.fileAccess !== 'ALL') {
    where.isArchived = false;
  }

  if (query.folderId && query.folderId !== 'ALL') {
    where.folderId = query.folderId;
  }
  if (query.locationId && query.locationId !== 'ALL') {
    where.locationId = query.locationId;
  }
  if (query.departmentId && query.departmentId !== 'ALL') {
    where.departmentId = query.departmentId;
  }
  if (query.updatedFrom || query.updatedTo) {
    where.updatedAt = {};
    if (query.updatedFrom) where.updatedAt.gte = new Date(query.updatedFrom);
    if (query.updatedTo) {
      const d = new Date(query.updatedTo);
      d.setHours(23, 59, 59, 999);
      where.updatedAt.lte = d;
    }
  }
  if (query.expiryFrom || query.expiryTo) {
    where.expiryDate = {};
    if (query.expiryFrom) where.expiryDate.gte = new Date(query.expiryFrom);
    if (query.expiryTo) {
      const d = new Date(query.expiryTo);
      d.setHours(23, 59, 59, 999);
      where.expiryDate.lte = d;
    }
  }

  if (tab === 'employee') {
    where.category = 'EMPLOYEE';
  } else if (tab === 'org') {
    where.category = { in: ['ORGANISATION', 'POLICY', 'COMPLIANCE'] };
  }

  const allDocs = await db.documentRecord.findMany({
    where,
    include: DOC_ACCESS_INCLUDE,
    orderBy: { updatedAt: 'desc' },
  });

  const nameTerm = (query.fileName || '').trim().toLowerCase();
  const formatFilter = (query.fileFormat || 'ALL').toUpperCase();

  const evaluated: Array<{ doc: any; decision: DocumentAccessDecision }> = [];

  for (const doc of allDocs) {
    if (nameTerm) {
      const hay = `${doc.fileName} ${doc.description || ''} ${doc.folder?.name || ''}`.toLowerCase();
      if (!hay.includes(nameTerm)) continue;
    }
    const fmt = getFileExtensionFormat(doc.fileName, doc.mimeType);
    if (formatFilter && formatFilter !== 'ALL' && fmt !== formatFilter) {
      continue;
    }

    const decision = await evaluateDocumentAccess(db, auth, doc, { profile, policy });
    if (!decision.canView) continue;

    const sharedEmps = parseJsonStringArray(doc.sharedEmployeeIdsJson);
    const sharedRoles = parseJsonStringArray(doc.sharedRoleKeysJson);
    const sharedDepts = parseJsonStringArray(doc.sharedDepartmentIdsJson);
    const sharedLocs = parseJsonStringArray(doc.sharedLocationIdsJson);

    if (tab === 'shared_with_me') {
      const explicitMe = profile.employeeId ? sharedEmps.includes(profile.employeeId) : false;
      if (!decision.isOwner && !explicitMe) continue;
    } else if (tab === 'shared_with_role') {
      if (doc.category === 'EMPLOYEE') continue;
      const roleDeptMatch =
        doc.shareScope === 'ORG' ||
        sharedRoles.some((r) => auth.roles.includes(r)) ||
        Boolean(profile.departmentId && sharedDepts.includes(profile.departmentId)) ||
        Boolean(profile.locationId && sharedLocs.includes(profile.locationId));
      if (!roleDeptMatch) continue;
    }

    evaluated.push({ doc, decision });
  }

  return evaluated.map(({ doc, decision }) => {
    const sharedRoles = parseJsonStringArray(doc.sharedRoleKeysJson);
    const sharedDepts = parseJsonStringArray(doc.sharedDepartmentIdsJson);
    const sharedLocs = parseJsonStringArray(doc.sharedLocationIdsJson);
    const empLink = doc.employeeDocuments[0];

    let sharedWithLabel = 'Entire Organization';
    if (doc.category === 'EMPLOYEE' && empLink) {
      sharedWithLabel = `${empLink.employee.firstName} ${empLink.employee.lastName} (${empLink.employee.employeeNumber})`;
    } else if (doc.shareScope !== 'ORG') {
      const badges: string[] = [];
      if (sharedRoles.length) badges.push(`Roles: ${sharedRoles.join(', ')}`);
      if (sharedDepts.length) badges.push(sharedDepts.map((id) => deptNameMap.get(id) || id).join(', '));
      if (sharedLocs.length) badges.push(sharedLocs.map((id) => locNameMap.get(id) || id).join(', '));
      if (doc.departmentId && !sharedDepts.length) badges.push(deptNameMap.get(doc.departmentId) || 'Department');
      if (doc.locationId && !sharedLocs.length) badges.push(locNameMap.get(doc.locationId) || 'Location');
      sharedWithLabel = badges.join(' • ') || 'Selected Audience';
    }

    return {
      id: doc.id,
      fileName: doc.fileName,
      description: doc.description,
      mimeType: doc.mimeType,
      fileFormat: getFileExtensionFormat(doc.fileName, doc.mimeType),
      fileSizeBytes: doc.fileSizeBytes,
      category: doc.category,
      securityClassification: doc.securityClassification,
      version: doc.version,
      folderId: doc.folderId,
      folderName: doc.folder?.name || 'Root',
      sharedWith: sharedWithLabel,
      shareScope: doc.shareScope,
      locationId: doc.locationId,
      locationName: doc.locationId ? locNameMap.get(doc.locationId) || null : null,
      departmentId: doc.departmentId,
      departmentName: doc.departmentId ? deptNameMap.get(doc.departmentId) || null : null,
      expiryDate: doc.expiryDate,
      isArchived: doc.isArchived,
      externalProvider: doc.externalProvider,
      sharepointItemId: doc.sharepointItemId,
      cloudEncrypted: Boolean(doc.cloudEncrypted),
      lastSyncedAt: doc.lastSyncedAt,
      localStoragePurged: doc.localStoragePurged,
      inlinePreviewOnly: doc.category === 'EMPLOYEE' || doc.securityClassification !== 'PUBLIC',
      employeeDocumentId: empLink?.id || null,
      employeeId: empLink?.employeeId || null,
      visibility: empLink?.visibility || doc.folder?.defaultVisibility || null,
      verificationStatus: empLink?.verificationStatus || null,
      uploadedById: doc.uploadedById,
      canDownload: decision.canDownload,
      canManage: decision.canManage,
      canVerify: decision.canVerify,
      canDelete: decision.canDelete,
      isOwner: decision.isOwner,
      updatedAt: doc.updatedAt,
      createdAt: doc.createdAt,
    };
  });
}

export async function uploadOrganizationFile(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  input: {
    fileName: string;
    mimeType: string;
    fileBase64: string;
    description?: string;
    category?: 'ORGANISATION' | 'POLICY' | 'COMPLIANCE' | 'EMPLOYEE';
    securityClassification?: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
    visibility?: 'HR_EMPLOYEE_MANAGER' | 'HR_AND_EMPLOYEE' | 'CONFIDENTIAL' | 'HR_ONLY' | 'MEDICAL_RESTRICTED';
    documentType?: string;
    folderId?: string | null;
    expiryDate?: string | null;
    locationId?: string | null;
    departmentId?: string | null;
    shareScope?: 'ORG' | 'SPECIFIC' | 'ROLE' | 'EMPLOYEE';
    sharedRoleKeys?: string[];
    sharedDepartmentIds?: string[];
    sharedLocationIds?: string[];
    sharedEmployeeIds?: string[];
    employeeId?: string | null;
  },
) {
  const buffer = Buffer.from(input.fileBase64, 'base64');
  validateUploadFile(input.fileName, input.mimeType, buffer.length);

  const policy = await getDocumentAccessPolicy(db);
  const { storageKey, storagePath, checksumSha256 } = storeFile(buffer, input.fileName);

  let folder = input.folderId
    ? await db.documentFolder.findUnique({ where: { id: input.folderId } })
    : null;

  const category = input.category || 'ORGANISATION';
  let employeeNumber: string | null = null;
  let targetEmp: { id: string; employeeNumber: string; firstName: string; lastName: string } | null = null;

  if (category === 'EMPLOYEE' && input.employeeId) {
    targetEmp = await db.employee.findUnique({
      where: { id: input.employeeId },
      select: { id: true, employeeNumber: true, firstName: true, lastName: true },
    });
    if (targetEmp) {
      employeeNumber = targetEmp.employeeNumber;
      if (!folder) {
        const defaultSlug =
          input.visibility === 'HR_ONLY'
            ? 'hr-internal-disciplinary'
            : input.visibility === 'MEDICAL_RESTRICTED'
              ? 'medical-leave-evidence'
              : 'contracts-onboarding';
        folder = await resolveEmployeeBlueprintFolder(db, targetEmp.id, defaultSlug, auth.userId).catch(() => null);
      }
    }
  }

  const effectiveClassification =
    input.securityClassification ||
    (folder?.defaultClassification as 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED' | undefined) ||
    'INTERNAL';

  const effectiveVisibility =
    input.visibility ||
    folder?.defaultVisibility ||
    (effectiveClassification === 'RESTRICTED' ? 'HR_ONLY' : 'HR_AND_EMPLOYEE');

  const record = await db.documentRecord.create({
    data: {
      fileName: input.fileName,
      description: input.description || null,
      mimeType: input.mimeType,
      fileSizeBytes: buffer.length,
      storageKey,
      storagePath,
      checksumSha256,
      category,
      securityClassification: effectiveClassification,
      uploadedById: auth.userId,
      updatedById: auth.userId,
      folderId: folder ? folder.id : null,
      expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
      locationId: input.locationId || null,
      departmentId: input.departmentId || null,
      shareScope: input.shareScope || (category === 'EMPLOYEE' ? 'EMPLOYEE' : 'ORG'),
      sharedRoleKeysJson: input.sharedRoleKeys?.length ? JSON.stringify(input.sharedRoleKeys) : null,
      sharedDepartmentIdsJson: input.sharedDepartmentIds?.length ? JSON.stringify(input.sharedDepartmentIds) : null,
      sharedLocationIdsJson: input.sharedLocationIds?.length ? JSON.stringify(input.sharedLocationIds) : null,
      sharedEmployeeIdsJson: input.sharedEmployeeIds?.length ? JSON.stringify(input.sharedEmployeeIds) : null,
      lastAccessedAt: new Date(),
    },
  });

  if (category === 'EMPLOYEE' && targetEmp) {
    await db.employeeDocument.create({
      data: {
        employeeId: targetEmp.id,
        documentRecordId: record.id,
        documentType: input.documentType || 'OTHER',
        visibility: effectiveVisibility,
        verificationStatus: 'VERIFIED',
        verifiedById: auth.userId,
        verifiedAt: new Date(),
        notes: input.description || input.fileName,
        uploadedById: auth.userId,
      },
    });
  }

  const isRestrictedVault =
    effectiveClassification === 'RESTRICTED' ||
    effectiveVisibility === 'MEDICAL_RESTRICTED' ||
    effectiveVisibility === 'HR_ONLY';

  const spFolder = resolveSharePointFolderForCategory(category, folder?.name, employeeNumber, {
    subFolderName: category === 'EMPLOYEE' ? folder?.name : undefined,
    folderMap: policy.cloudFolderMap,
    isRestrictedVault,
  });

  const libraryKey: CloudSyncMetadata['libraryKey'] = isRestrictedVault
    ? 'restricted'
    : category === 'EMPLOYEE'
      ? 'employee'
      : 'org';

  const spResult = await dualWriteToSharePointIfEnabled(
    db,
    record.id,
    buffer,
    spFolder,
    input.fileName,
    input.mimeType,
    {
      category,
      securityClassification: effectiveClassification,
      visibility: category === 'EMPLOYEE' ? effectiveVisibility : null,
      libraryKey,
    },
  );

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId, ip: req.ip },
    {
      action: 'FILE_HUB_UPLOAD',
      targetType: 'DocumentRecord',
      targetId: record.id,
      outcome: 'SUCCESS',
      after: {
        fileName: record.fileName,
        category,
        securityClassification: effectiveClassification,
        visibility: category === 'EMPLOYEE' ? effectiveVisibility : null,
        folderName: folder?.name || 'Root',
        shareScope: record.shareScope,
        sharepointSynced: Boolean(spResult),
        cloudEncrypted: Boolean(spResult?.cloudEncrypted),
        sharepointItemId: spResult?.itemId || null,
      },
    },
  );

  return {
    id: record.id,
    fileName: record.fileName,
    checksumSha256: record.checksumSha256,
    sharepointSynced: Boolean(spResult),
    cloudEncrypted: Boolean(spResult?.cloudEncrypted),
    sharepointItemId: spResult?.itemId || null,
  };
}

/**
 * Employee Self-Service Upload into one of their own policy-permitted subfolders
 * (e.g. 02 - Personal & Statutory IDs, 03 - Qualifications & Training, 04 - Medical & Leave Evidence).
 */
export async function uploadSelfEmployeeDocument(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  input: {
    fileName: string;
    mimeType: string;
    fileBase64: string;
    folderId: string;
    documentType?: string;
    description?: string;
    expiryDate?: string | null;
  },
) {
  const policy = await getDocumentAccessPolicy(db);
  if (!policy.allowEmployeeSelfUpload) {
    throw forbidden('Employee self-service file uploads are disabled by organization policy');
  }

  const profile = await resolveActorDirectoryProfile(db, auth);
  if (!profile.employeeId) {
    throw forbidden('No active employee profile is linked to your account');
  }

  const emp = await db.employee.findUnique({
    where: { id: profile.employeeId },
    select: { id: true, employeeNumber: true, firstName: true, lastName: true },
  });
  if (!emp) {
    throw forbidden('No active employee profile is linked to your account');
  }

  // Ensure folders exist before checking target
  await ensureEmployeeFolderTree(db, emp, auth.userId, policy);

  const folder = await db.documentFolder.findUnique({ where: { id: input.folderId } });
  if (!folder) {
    throw notFound('DocumentFolder', input.folderId);
  }
  if (folder.ownerEmployeeId !== emp.id) {
    throw forbidden('Access denied: you may only upload documents into your own personal folders');
  }
  if (!folder.allowEmployeeSelfUpload) {
    throw forbidden(`Access denied: self-upload is not permitted for folder '${folder.name}'`);
  }

  const buffer = Buffer.from(input.fileBase64, 'base64');
  validateUploadFile(input.fileName, input.mimeType, buffer.length);
  const { storageKey, storagePath, checksumSha256 } = storeFile(buffer, input.fileName);

  const effectiveVisibility = folder.defaultVisibility || 'CONFIDENTIAL';
  const effectiveClassification =
    (folder.defaultClassification as 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED') || 'CONFIDENTIAL';
  const verificationStatus = policy.selfUploadRequiresHrVerification ? 'PENDING' : 'VERIFIED';

  const blueprintMatch = policy.employeeFolderBlueprint.find(
    (b) => folder.code === `EMP-${emp.employeeNumber}-${b.slug}`,
  );
  const docType = input.documentType || blueprintMatch?.defaultDocumentType || 'OTHER';

  const record = await db.documentRecord.create({
    data: {
      fileName: input.fileName,
      description: input.description || null,
      mimeType: input.mimeType,
      fileSizeBytes: buffer.length,
      storageKey,
      storagePath,
      checksumSha256,
      category: 'EMPLOYEE',
      securityClassification: effectiveClassification,
      uploadedById: auth.userId,
      updatedById: auth.userId,
      folderId: folder.id,
      expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
      shareScope: 'EMPLOYEE',
      lastAccessedAt: new Date(),
    },
  });

  const empDoc = await db.employeeDocument.create({
    data: {
      employeeId: emp.id,
      documentRecordId: record.id,
      documentType: docType,
      visibility: effectiveVisibility,
      verificationStatus,
      verifiedById: verificationStatus === 'VERIFIED' ? auth.userId : null,
      verifiedAt: verificationStatus === 'VERIFIED' ? new Date() : null,
      notes: input.description || `Self-uploaded into ${folder.name}`,
      uploadedById: auth.userId,
    },
  });

  const isRestrictedVault =
    effectiveClassification === 'RESTRICTED' || effectiveVisibility === 'MEDICAL_RESTRICTED';
  const spFolder = resolveSharePointFolderForCategory('EMPLOYEE', folder.name, emp.employeeNumber, {
    subFolderName: folder.name,
    folderMap: policy.cloudFolderMap,
    isRestrictedVault,
  });

  const spResult = await dualWriteToSharePointIfEnabled(
    db,
    record.id,
    buffer,
    spFolder,
    input.fileName,
    input.mimeType,
    {
      category: effectiveVisibility === 'MEDICAL_RESTRICTED' ? 'MEDICAL' : 'EMPLOYEE',
      securityClassification: effectiveClassification,
      visibility: effectiveVisibility,
      libraryKey: isRestrictedVault ? 'restricted' : 'employee',
    },
  );

  if (verificationStatus === 'PENDING') {
    await notifyRole(db, 'head_of_hr', {
      title: 'Employee Document Pending Verification',
      message: `${emp.firstName} ${emp.lastName} (${emp.employeeNumber}) uploaded '${input.fileName}' to '${folder.name}' for HR verification.`,
      deepLink: '/files',
      idempotencyKey: `emp-self-upload:${empDoc.id}`,
    }).catch(() => {});
  }

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId, ip: req.ip },
    {
      action: 'EMPLOYEE_SELF_DOCUMENT_UPLOAD',
      targetType: 'DocumentRecord',
      targetId: record.id,
      outcome: 'SUCCESS',
      after: {
        employeeId: emp.id,
        employeeDocumentId: empDoc.id,
        fileName: record.fileName,
        folderName: folder.name,
        visibility: effectiveVisibility,
        securityClassification: effectiveClassification,
        verificationStatus,
        sharepointSynced: Boolean(spResult),
        cloudEncrypted: Boolean(spResult?.cloudEncrypted),
      },
    },
  );

  return {
    id: record.id,
    employeeDocumentId: empDoc.id,
    fileName: record.fileName,
    folderId: folder.id,
    folderName: folder.name,
    visibility: effectiveVisibility,
    securityClassification: effectiveClassification,
    verificationStatus,
    sharepointSynced: Boolean(spResult),
    cloudEncrypted: Boolean(spResult?.cloudEncrypted),
  };
}

/**
 * HR verification / rejection of an employee self-uploaded document.
 */
export async function verifyEmployeeDocument(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  empDocId: string,
  input: { decision: 'VERIFIED' | 'REJECTED'; notes?: string },
) {
  if (!auth.permissions.has('employees.update') && !auth.permissions.has('documents.manage')) {
    throw forbidden('Access denied: HR document verification requires employees.update or documents.manage permission');
  }

  const empDoc = await db.employeeDocument.findUnique({
    where: { id: empDocId },
    include: {
      employee: { select: { id: true, userId: true, firstName: true, lastName: true, employeeNumber: true } },
      documentRecord: { select: { id: true, fileName: true } },
    },
  });
  if (!empDoc) {
    throw notFound('EmployeeDocument', empDocId);
  }
  if (empDoc.employee.userId && empDoc.employee.userId === auth.userId) {
    throw forbidden('Segregation of duties: you cannot verify your own uploaded document');
  }

  const updated = await db.employeeDocument.update({
    where: { id: empDoc.id },
    data: {
      verificationStatus: input.decision,
      verifiedById: auth.userId,
      verifiedAt: new Date(),
      notes: input.notes?.trim() ? input.notes.trim() : empDoc.notes,
    },
  });

  if (empDoc.employee.userId) {
    await notifyUser(db, empDoc.employee.userId, {
      title: `Document ${input.decision === 'VERIFIED' ? 'Verified' : 'Returned'} by HR`,
      message: `Your uploaded file '${empDoc.documentRecord.fileName}' has been marked ${input.decision} by HR.${input.notes ? ` Note: ${input.notes}` : ''}`,
      deepLink: '/files',
      idempotencyKey: `emp-doc-verify:${empDoc.id}:${input.decision}:${Date.now()}`,
    }).catch(() => {});
  }

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId, ip: req.ip },
    {
      action: input.decision === 'VERIFIED' ? 'EMPLOYEE_DOCUMENT_VERIFIED' : 'EMPLOYEE_DOCUMENT_REJECTED',
      targetType: 'EmployeeDocument',
      targetId: empDoc.id,
      outcome: 'SUCCESS',
      after: {
        documentRecordId: empDoc.documentRecordId,
        employeeId: empDoc.employeeId,
        verificationStatus: input.decision,
        notes: input.notes || null,
      },
    },
  );

  return {
    id: updated.id,
    documentRecordId: updated.documentRecordId,
    verificationStatus: updated.verificationStatus,
    verifiedById: updated.verifiedById,
    verifiedAt: updated.verifiedAt,
  };
}

/**
 * Allows an employee to delete their own PENDING self-uploaded document (subject to Legal Hold),
 * or an authorized HR custodian to delete an employee document.
 */
export async function deleteSelfPendingDocument(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  docId: string,
) {
  const doc = await assertCanAccessDocument(db, auth, docId, 'VIEW');
  if (!doc._access.canDelete) {
    throw forbidden('Access denied: only unverified self-uploaded files or HR custodians may delete this document');
  }

  const empIds = [
    ...doc.employeeDocuments.map((ed: any) => ed.employeeId),
    ...parseJsonStringArray(doc.sharedEmployeeIdsJson),
  ];
  if (empIds.length > 0) {
    const activeHold = await db.privacyLegalHold.findFirst({
      where: { status: 'ACTIVE', employeeId: { in: empIds } },
      select: { holdReference: true },
    });
    if (activeHold) {
      throw conflict(
        `Legal Hold block: File '${doc.fileName}' cannot be deleted while active PrivacyLegalHold (${activeHold.holdReference}) applies.`,
      );
    }
  }

  if (doc.sharepointDriveId && doc.sharepointItemId) {
    const m365 = await getActiveM365Config(db);
    if (m365) {
      await deleteSharePointFile(m365, doc.sharepointDriveId, doc.sharepointItemId).catch(() => {});
    }
  }

  await db.hrTemplate.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
  await db.policyVersion.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
  await db.documentException.deleteMany({ where: { employeeDocument: { documentRecordId: doc.id } } });
  await db.employeeDocument.deleteMany({ where: { documentRecordId: doc.id } });
  if (localFileExists(doc.storageKey)) {
    purgeLocalFile(doc.storageKey);
  }
  await db.documentRecord.delete({ where: { id: doc.id } });

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId, ip: req.ip },
    {
      action: 'EMPLOYEE_SELF_DOCUMENT_DELETED',
      targetType: 'DocumentRecord',
      targetId: doc.id,
      outcome: 'SUCCESS',
      after: { fileName: doc.fileName },
    },
  );

  return { deleted: true, id: doc.id };
}

export async function bulkFilesAction(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  input: {
    action: 'DELETE' | 'ARCHIVE' | 'UNARCHIVE' | 'COPY' | 'MOVE';
    documentIds: string[];
    targetFolderId?: string | null;
  },
) {
  if (!input.documentIds.length) {
    throw validation('Select at least one file to perform a bulk action');
  }

  const [profile, policy, docs] = await Promise.all([
    resolveActorDirectoryProfile(db, auth),
    getDocumentAccessPolicy(db),
    db.documentRecord.findMany({
      where: { id: { in: input.documentIds } },
      include: DOC_ACCESS_INCLUDE,
    }),
  ]);
  if (docs.length === 0) {
    throw notFound('DocumentRecord', input.documentIds[0]);
  }

  // Enforce permission- and policy-driven RBAC on EVERY selected document
  for (const doc of docs) {
    const decision = await evaluateDocumentAccess(db, auth, doc, { profile, policy });
    const allowed = input.action === 'DELETE' ? decision.canDelete : decision.canManage;
    if (!allowed) {
      throw forbidden(`Access denied: you do not have permission to ${input.action.toLowerCase()} '${doc.fileName}'`);
    }
  }

  // Enforce Privacy Legal Hold on DELETE
  if (input.action === 'DELETE') {
    const activeHolds = await db.privacyLegalHold.findMany({
      where: { status: 'ACTIVE' },
      select: { employeeId: true, holdReference: true },
    });
    const heldMap = new Map(activeHolds.map((h) => [h.employeeId, h.holdReference]));

    for (const doc of docs) {
      const empIds = [
        ...doc.employeeDocuments.map((ed) => ed.employeeId),
        ...parseJsonStringArray(doc.sharedEmployeeIdsJson),
      ];
      const holdRef = empIds.map((eid) => heldMap.get(eid)).find(Boolean);
      if (holdRef) {
        throw conflict(
          `Legal Hold block: File '${doc.fileName}' cannot be deleted while active PrivacyLegalHold (${holdRef}) applies.`,
        );
      }
    }
  }

  const targetFolder = input.targetFolderId
    ? await db.documentFolder.findUnique({ where: { id: input.targetFolderId } })
    : null;
  const m365 = await getActiveM365Config(db);

  let affected = 0;
  const createdCopies: string[] = [];

  for (const doc of docs) {
    const empNo = doc.employeeDocuments[0]?.employee?.employeeNumber || null;
    const visibility = doc.employeeDocuments[0]?.visibility || doc.folder?.defaultVisibility || null;
    const isRestrictedVault =
      doc.securityClassification === 'RESTRICTED' ||
      visibility === 'MEDICAL_RESTRICTED' ||
      visibility === 'HR_ONLY';

    if (input.action === 'ARCHIVE') {
      await db.documentRecord.update({
        where: { id: doc.id },
        data: { isArchived: true, updatedById: auth.userId },
      });
      affected++;
    } else if (input.action === 'UNARCHIVE') {
      await db.documentRecord.update({
        where: { id: doc.id },
        data: { isArchived: false, updatedById: auth.userId },
      });
      affected++;
    } else if (input.action === 'MOVE') {
      await db.documentRecord.update({
        where: { id: doc.id },
        data: { folderId: input.targetFolderId ?? null, updatedById: auth.userId },
      });
      if (m365 && doc.sharepointDriveId && doc.sharepointItemId) {
        const spTarget = resolveSharePointFolderForCategory(doc.category, targetFolder?.name, empNo, {
          subFolderName: doc.category === 'EMPLOYEE' ? targetFolder?.name : undefined,
          folderMap: policy.cloudFolderMap,
          isRestrictedVault,
        });
        await moveSharePointFile(
          m365,
          doc.sharepointDriveId,
          doc.sharepointItemId,
          spTarget,
          undefined,
          policy.cloudRootFolder,
        ).catch(() => {});
      }
      affected++;
    } else if (input.action === 'COPY') {
      const { buffer } = await readDocumentStreamBuffer(db, doc);
      const copyName = `Copy of ${doc.fileName}`;
      const stored = storeFile(buffer, copyName);
      const copyFolderId = input.targetFolderId !== undefined ? input.targetFolderId : doc.folderId;
      const copyRec = await db.documentRecord.create({
        data: {
          fileName: copyName,
          description: doc.description,
          mimeType: doc.mimeType,
          fileSizeBytes: doc.fileSizeBytes,
          storageKey: stored.storageKey,
          storagePath: stored.storagePath,
          checksumSha256: stored.checksumSha256,
          category: doc.category,
          securityClassification: doc.securityClassification,
          uploadedById: auth.userId,
          updatedById: auth.userId,
          folderId: copyFolderId,
          expiryDate: doc.expiryDate,
          locationId: doc.locationId,
          departmentId: doc.departmentId,
          shareScope: doc.shareScope,
          sharedRoleKeysJson: doc.sharedRoleKeysJson,
          sharedDepartmentIdsJson: doc.sharedDepartmentIdsJson,
          sharedLocationIdsJson: doc.sharedLocationIdsJson,
          sharedEmployeeIdsJson: doc.sharedEmployeeIdsJson,
          lastAccessedAt: new Date(),
        },
      });
      if (doc.employeeDocuments.length > 0) {
        for (const ed of doc.employeeDocuments) {
          await db.employeeDocument.create({
            data: {
              employeeId: ed.employeeId,
              documentRecordId: copyRec.id,
              documentType: ed.documentType,
              visibility: ed.visibility,
              verificationStatus: ed.verificationStatus,
              notes: ed.notes,
              uploadedById: auth.userId,
            },
          });
        }
      }
      const copySpFolder = resolveSharePointFolderForCategory(
        doc.category,
        targetFolder?.name || doc.folder?.name,
        empNo,
        {
          subFolderName: doc.category === 'EMPLOYEE' ? targetFolder?.name || doc.folder?.name : undefined,
          folderMap: policy.cloudFolderMap,
          isRestrictedVault,
        },
      );
      await dualWriteToSharePointIfEnabled(db, copyRec.id, buffer, copySpFolder, copyName, doc.mimeType, {
        category: doc.category,
        securityClassification: doc.securityClassification,
        visibility,
        libraryKey: isRestrictedVault ? 'restricted' : doc.category === 'EMPLOYEE' ? 'employee' : 'org',
      });
      createdCopies.push(copyRec.id);
      affected++;
    } else if (input.action === 'DELETE') {
      if (m365 && doc.sharepointDriveId && doc.sharepointItemId) {
        await deleteSharePointFile(m365, doc.sharepointDriveId, doc.sharepointItemId).catch(() => {});
      }
      await db.hrTemplate.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
      await db.policyVersion.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
      await db.documentException.deleteMany({ where: { employeeDocument: { documentRecordId: doc.id } } });
      await db.employeeDocument.deleteMany({ where: { documentRecordId: doc.id } });
      if (localFileExists(doc.storageKey)) {
        purgeLocalFile(doc.storageKey);
      }
      await db.documentRecord.delete({ where: { id: doc.id } });
      affected++;
    }
  }

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
    {
      action: `FILES_BULK_${input.action}`,
      targetType: 'DocumentRecord',
      targetId: input.documentIds[0],
      outcome: 'SUCCESS',
      after: { count: affected, documentIds: input.documentIds, targetFolderId: input.targetFolderId ?? null },
    },
  );

  return { action: input.action, affected, createdCopies };
}

function csvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportFilesCsv(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  query: FileFilterQuery,
) {
  const rows = await listUnifiedFiles(db, auth, query);
  const headers = [
    'Name',
    'Format',
    'Category',
    'Shared with',
    'Folder',
    'Updated on',
    'Expiry',
    'Access Status',
    'Storage Sync',
    'Size (Bytes)',
  ];
  const lines = [headers.map(csvCell).join(',')];

  for (const r of rows) {
    lines.push(
      [
        r.fileName,
        r.fileFormat,
        r.category,
        r.sharedWith,
        r.folderName,
        new Date(r.updatedAt).toISOString().slice(0, 10),
        r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : 'No Expiry',
        r.isArchived ? 'Archived' : 'Active',
        r.externalProvider,
        r.fileSizeBytes,
      ]
        .map(csvCell)
        .join(','),
    );
  }

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
    {
      action: 'FILES_EXPORT_CSV',
      targetType: 'DocumentRecord',
      outcome: 'SUCCESS',
      after: { rowCount: rows.length, tab: query.tab || 'org' },
    },
  );

  return {
    fileName: `ndakala_files_${query.tab || 'organization'}_${new Date().toISOString().slice(0, 10)}.csv`,
    rowCount: rows.length,
    csvContent: lines.join('\r\n'),
  };
}

export async function generateTemplatePdf(
  db: PrismaClient,
  auth: AuthActor,
  req: Request,
  templateId: string,
  input: {
    formValues: Record<string, string>;
    employeeId?: string | null;
    saveToVault?: boolean;
  },
) {
  const template = await db.hrTemplate.findUnique({ where: { id: templateId } });
  if (!template) throw notFound('HrTemplate', templateId);

  const [profile, policy] = await Promise.all([
    resolveActorDirectoryProfile(db, auth),
    getDocumentAccessPolicy(db),
  ]);

  const org = await db.organisation.findFirst();
  let targetEmp: any = null;
  if (input.employeeId) {
    // Prevent IDOR: non-HR users may only compile employee-targeted templates for themselves
    if (input.employeeId !== profile.employeeId && !isHrEmployeeCustodian(auth)) {
      throw forbidden('Access denied: you cannot generate HR documents targeting another employee');
    }
    targetEmp = await db.employee.findUnique({
      where: { id: input.employeeId },
      include: { department: true, position: true },
    });
    if (!targetEmp) throw notFound('Employee', input.employeeId);
  } else if (!isDocumentCustodian(auth) && !isHrEmployeeCustodian(auth)) {
    // Non-custodian compiling an untargeted template: attach to own employee profile if linked so it doesn't publish org-wide
    if (profile.employeeId) {
      targetEmp = await db.employee.findUnique({
        where: { id: profile.employeeId },
        include: { department: true, position: true },
      });
    }
  }

  const sections: Array<{ heading: string; body: string }> = [];
  if (template.bodyTemplate) {
    let rendered = template.bodyTemplate;
    for (const [key, val] of Object.entries(input.formValues || {})) {
      rendered = rendered.replaceAll(`{{${key}}}`, String(val || ''));
    }
    if (targetEmp) {
      rendered = rendered
        .replaceAll('{{employeeName}}', `${targetEmp.firstName} ${targetEmp.lastName}`)
        .replaceAll('{{employeeNumber}}', targetEmp.employeeNumber)
        .replaceAll('{{department}}', targetEmp.department?.name || 'Advisory')
        .replaceAll('{{position}}', targetEmp.position?.title || 'Staff');
    }
    sections.push({ heading: 'Document Content', body: rendered });
  }

  const fieldEntries = Object.entries(input.formValues || {}).filter(([, v]) => String(v || '').trim() !== '');
  if (fieldEntries.length > 0) {
    sections.push({
      heading: 'Submitted Form Fields (PostgreSQL Verified)',
      body: fieldEntries.map(([k, v]) => `${k}: ${v}`).join('\n'),
    });
  }

  const pdfBuffer = buildStructuredPdf({
    title: input.formValues?.documentTitle || template.name,
    subtitle: template.description,
    organizationName: org?.legalName || 'Ndakala Advisory LLP',
    referenceNumber: `NDK-FRM-${Date.now().toString().slice(-6)}`,
    generatedBy: `${auth.email}`,
    sections,
    footerNote:
      'Generated natively inside Ndakala HR Portal (Zero-Trust Backend Compiler). Recorded cleanly in immutable AuditLog; Word Online cloud editing disabled for PII protection.',
  });

  const safeSlug = (input.formValues?.documentTitle || template.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const fileName = `${safeSlug || 'hr_document'}_${new Date().toISOString().slice(0, 10)}.pdf`;

  const stored = storeFile(pdfBuffer, fileName);
  const category = targetEmp ? 'EMPLOYEE' : 'ORGANISATION';

  let targetFolderId: string | null = null;
  let targetFolderName = 'HR Forms & Templates';

  if (targetEmp) {
    const empFolder = await resolveEmployeeBlueprintFolder(
      db,
      targetEmp.id,
      'contracts-onboarding',
      auth.userId,
    ).catch(() => null);
    targetFolderId = empFolder?.id || null;
    targetFolderName = empFolder?.name || '01 - Contracts & Onboarding';
  } else {
    let templatesFolder = await db.documentFolder.findFirst({ where: { code: 'FOLDER-HR-TEMPLATES' } });
    if (!templatesFolder) {
      templatesFolder = await db.documentFolder.create({
        data: {
          code: 'FOLDER-HR-TEMPLATES',
          name: 'HR Forms & Templates',
          scope: 'ORG',
          description: 'Compiled HR Forms, Handbooks and Letters',
          createdById: auth.userId,
        },
      });
    }
    targetFolderId = templatesFolder.id;
    targetFolderName = templatesFolder.name;
  }

  const securityClassification = targetEmp ? 'CONFIDENTIAL' : 'INTERNAL';

  const doc = await db.documentRecord.create({
    data: {
      fileName,
      description: `Compiled from template: ${template.name}`,
      mimeType: 'application/pdf',
      fileSizeBytes: pdfBuffer.length,
      storageKey: stored.storageKey,
      storagePath: stored.storagePath,
      checksumSha256: stored.checksumSha256,
      category,
      securityClassification,
      uploadedById: auth.userId,
      updatedById: auth.userId,
      folderId: targetFolderId,
      shareScope: targetEmp ? 'EMPLOYEE' : 'ORG',
      sharedEmployeeIdsJson: targetEmp ? JSON.stringify([targetEmp.id]) : null,
      lastAccessedAt: new Date(),
    },
  });

  if (targetEmp) {
    await db.employeeDocument.create({
      data: {
        employeeId: targetEmp.id,
        documentRecordId: doc.id,
        documentType: 'STATUTORY_FORM',
        visibility: 'HR_AND_EMPLOYEE',
        verificationStatus: isHrEmployeeCustodian(auth) ? 'VERIFIED' : 'PENDING',
        notes: fileName,
        uploadedById: auth.userId,
      },
    });
  }

  const spFolder = resolveSharePointFolderForCategory(
    targetEmp ? 'EMPLOYEE' : 'TEMPLATE',
    targetFolderName,
    targetEmp?.employeeNumber,
    {
      subFolderName: targetEmp ? targetFolderName : undefined,
      folderMap: policy.cloudFolderMap,
    },
  );
  const spSync = await dualWriteToSharePointIfEnabled(db, doc.id, pdfBuffer, spFolder, fileName, 'application/pdf', {
    category,
    securityClassification,
    visibility: targetEmp ? 'HR_AND_EMPLOYEE' : null,
    libraryKey: targetEmp ? 'employee' : 'template',
  });

  await writeAudit(
    db,
    { userId: auth.userId, email: auth.email, role: auth.roles[0], correlationId: req.requestId },
    {
      action: 'HR_FORM_PDF_GENERATED',
      targetType: 'DocumentRecord',
      targetId: doc.id,
      outcome: 'SUCCESS',
      after: { templateCode: template.code, templateName: template.name, fileName, targetEmployeeId: targetEmp?.id || null },
    },
  );

  const downloadToken = generateSignedDownloadToken(doc.id, 300, auth.userId);
  return {
    documentId: doc.id,
    fileName,
    downloadToken,
    inlineUrl: `/api/v1/files/${doc.id}/inline?token=${downloadToken}`,
    downloadUrl: `/api/v1/documents/download?token=${downloadToken}`,
    sharepointSynced: Boolean(spSync),
  };
}
