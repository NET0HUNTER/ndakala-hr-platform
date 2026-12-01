import type { PrismaClient } from '@prisma/client';
import type { AuthContext } from '../../core/auth/session.js';
import {
  canAccessDocument as canAccessEmployeeVisibility,
  getReportingLineIds,
  resolveEmployeeAccess,
  type DocumentVisibility,
} from '../employees/access.js';

export interface AuthActor {
  userId: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
}

export interface EmployeeFolderBlueprintItem {
  slug: string;
  name: string;
  defaultVisibility: DocumentVisibility;
  defaultClassification: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  allowEmployeeSelfUpload: boolean;
  defaultDocumentType: string;
  description: string;
}

export interface DocumentAccessPolicyConfig {
  requireSessionOnDownload: boolean;
  encryptRestrictedInCloud: boolean;
  cloudEncryptedClassifications: string[];
  cloudEncryptedVisibilities: string[];
  cloudEncryptedCategories: string[];
  allowEmployeeSelfUpload: boolean;
  selfUploadRequiresHrVerification: boolean;
  allowSelfDeleteWhilePending: boolean;
  cloudRootFolder: string;
  cloudFolderMap: {
    org: string;
    employee: string;
    template: string;
    restricted: string;
    archived: string;
  };
  sharepointLibraries: {
    org?: string;
    employee?: string;
    template?: string;
    restricted?: string;
  };
  employeeFolderBlueprint: EmployeeFolderBlueprintItem[];
}

export const DOCUMENT_POLICY_CODE = 'DOCUMENT_ACCESS_POLICY';

export const DEFAULT_DOCUMENT_ACCESS_POLICY: DocumentAccessPolicyConfig = {
  requireSessionOnDownload: true,
  encryptRestrictedInCloud: true,
  cloudEncryptedClassifications: ['RESTRICTED'],
  cloudEncryptedVisibilities: ['MEDICAL_RESTRICTED', 'HR_ONLY'],
  cloudEncryptedCategories: ['ER_EVIDENCE', 'MEDICAL', 'PRIVACY_DSR'],
  allowEmployeeSelfUpload: true,
  selfUploadRequiresHrVerification: true,
  allowSelfDeleteWhilePending: true,
  cloudRootFolder: 'NdakalaHR',
  cloudFolderMap: {
    org: '01-Organization-Files',
    employee: '02-Employee-Files',
    template: '03-HR-Forms-Templates',
    restricted: '04-Restricted-HR-Vault',
    archived: '99-Archived',
  },
  sharepointLibraries: {},
  employeeFolderBlueprint: [
    {
      slug: 'contracts-onboarding',
      name: '01 - Contracts & Onboarding',
      defaultVisibility: 'HR_AND_EMPLOYEE',
      defaultClassification: 'CONFIDENTIAL',
      allowEmployeeSelfUpload: false,
      defaultDocumentType: 'CONTRACT',
      description: 'Employment contracts, addenda, job descriptions, and onboarding letters.',
    },
    {
      slug: 'personal-statutory-ids',
      name: '02 - Personal & Statutory IDs',
      defaultVisibility: 'CONFIDENTIAL',
      defaultClassification: 'CONFIDENTIAL',
      allowEmployeeSelfUpload: true,
      defaultDocumentType: 'ID_EVIDENCE',
      description: 'National ID / Passport, KRA PIN, NSSF, SHIF, and bank proof.',
    },
    {
      slug: 'qualifications-training',
      name: '03 - Qualifications & Training',
      defaultVisibility: 'HR_EMPLOYEE_MANAGER',
      defaultClassification: 'INTERNAL',
      allowEmployeeSelfUpload: true,
      defaultDocumentType: 'QUALIFICATION',
      description: 'Academic degrees, practicing certificates, CPD, and performance records.',
    },
    {
      slug: 'medical-leave-evidence',
      name: '04 - Medical & Leave Evidence',
      defaultVisibility: 'MEDICAL_RESTRICTED',
      defaultClassification: 'RESTRICTED',
      allowEmployeeSelfUpload: true,
      defaultDocumentType: 'MEDICAL',
      description: 'Sick notes, medical certificates, and restricted leave documentation.',
    },
    {
      slug: 'hr-internal-disciplinary',
      name: '05 - HR Internal & Disciplinary',
      defaultVisibility: 'HR_ONLY',
      defaultClassification: 'RESTRICTED',
      allowEmployeeSelfUpload: false,
      defaultDocumentType: 'OTHER',
      description: 'Internal HR notes, background checks, and confidential HR-only records.',
    },
  ],
};

function parseJsonStringArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function mergeDocumentPolicy(raw?: Partial<DocumentAccessPolicyConfig> | null): DocumentAccessPolicyConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_DOCUMENT_ACCESS_POLICY,
      cloudFolderMap: { ...DEFAULT_DOCUMENT_ACCESS_POLICY.cloudFolderMap },
      sharepointLibraries: { ...DEFAULT_DOCUMENT_ACCESS_POLICY.sharepointLibraries },
      employeeFolderBlueprint: DEFAULT_DOCUMENT_ACCESS_POLICY.employeeFolderBlueprint.map((item) => ({ ...item })),
    };
  }

  return {
    requireSessionOnDownload:
      typeof raw.requireSessionOnDownload === 'boolean'
        ? raw.requireSessionOnDownload
        : DEFAULT_DOCUMENT_ACCESS_POLICY.requireSessionOnDownload,
    encryptRestrictedInCloud:
      typeof raw.encryptRestrictedInCloud === 'boolean'
        ? raw.encryptRestrictedInCloud
        : DEFAULT_DOCUMENT_ACCESS_POLICY.encryptRestrictedInCloud,
    cloudEncryptedClassifications: Array.isArray(raw.cloudEncryptedClassifications)
      ? raw.cloudEncryptedClassifications.map(String)
      : [...DEFAULT_DOCUMENT_ACCESS_POLICY.cloudEncryptedClassifications],
    cloudEncryptedVisibilities: Array.isArray(raw.cloudEncryptedVisibilities)
      ? raw.cloudEncryptedVisibilities.map(String)
      : [...DEFAULT_DOCUMENT_ACCESS_POLICY.cloudEncryptedVisibilities],
    cloudEncryptedCategories: Array.isArray(raw.cloudEncryptedCategories)
      ? raw.cloudEncryptedCategories.map(String)
      : [...DEFAULT_DOCUMENT_ACCESS_POLICY.cloudEncryptedCategories],
    allowEmployeeSelfUpload:
      typeof raw.allowEmployeeSelfUpload === 'boolean'
        ? raw.allowEmployeeSelfUpload
        : DEFAULT_DOCUMENT_ACCESS_POLICY.allowEmployeeSelfUpload,
    selfUploadRequiresHrVerification:
      typeof raw.selfUploadRequiresHrVerification === 'boolean'
        ? raw.selfUploadRequiresHrVerification
        : DEFAULT_DOCUMENT_ACCESS_POLICY.selfUploadRequiresHrVerification,
    allowSelfDeleteWhilePending:
      typeof raw.allowSelfDeleteWhilePending === 'boolean'
        ? raw.allowSelfDeleteWhilePending
        : DEFAULT_DOCUMENT_ACCESS_POLICY.allowSelfDeleteWhilePending,
    cloudRootFolder:
      typeof raw.cloudRootFolder === 'string' && raw.cloudRootFolder.trim()
        ? raw.cloudRootFolder.trim()
        : DEFAULT_DOCUMENT_ACCESS_POLICY.cloudRootFolder,
    cloudFolderMap: {
      ...DEFAULT_DOCUMENT_ACCESS_POLICY.cloudFolderMap,
      ...(raw.cloudFolderMap || {}),
    },
    sharepointLibraries: {
      ...DEFAULT_DOCUMENT_ACCESS_POLICY.sharepointLibraries,
      ...(raw.sharepointLibraries || {}),
    },
    employeeFolderBlueprint:
      Array.isArray(raw.employeeFolderBlueprint) && raw.employeeFolderBlueprint.length > 0
        ? raw.employeeFolderBlueprint
        : DEFAULT_DOCUMENT_ACCESS_POLICY.employeeFolderBlueprint.map((item) => ({ ...item })),
  };
}

export async function getDocumentAccessPolicy(db: PrismaClient): Promise<DocumentAccessPolicyConfig> {
  const row = await db.policyConfiguration.findFirst({
    where: { code: DOCUMENT_POLICY_CODE, status: 'ACTIVE' },
    orderBy: [{ version: 'desc' }, { updatedAt: 'desc' }],
  });
  if (!row?.values) {
    return mergeDocumentPolicy(null);
  }
  try {
    return mergeDocumentPolicy(JSON.parse(row.values));
  } catch {
    return mergeDocumentPolicy(null);
  }
}

export async function saveDocumentAccessPolicy(
  db: PrismaClient,
  actorUserId: string,
  partial: Partial<DocumentAccessPolicyConfig>,
): Promise<DocumentAccessPolicyConfig> {
  const current = await getDocumentAccessPolicy(db);
  const merged = mergeDocumentPolicy({ ...current, ...partial });

  const latest = await db.policyConfiguration.findFirst({
    where: { code: DOCUMENT_POLICY_CODE },
    orderBy: { version: 'desc' },
  });

  if (latest && latest.status === 'ACTIVE') {
    await db.policyConfiguration.update({
      where: { id: latest.id },
      data: { status: 'SUPERSEDED' },
    });
  }

  await db.policyConfiguration.create({
    data: {
      code: DOCUMENT_POLICY_CODE,
      title: 'Enterprise Document Access, Folder Blueprint & Cloud Encryption Policy',
      layer: 'ORGANISATION',
      version: (latest?.version || 0) + 1,
      status: 'ACTIVE',
      values: JSON.stringify(merged),
      sourceReference: 'FILES_RBAC_M365_ARCHITECTURE_PLAN',
      owner: 'HR & Data Protection Governance',
      effectiveFrom: new Date(),
      createdById: actorUserId,
      approvedById: actorUserId,
      approvedAt: new Date(),
    },
  });

  return merged;
}

/**
 * Pure permission-based custodian checks (ZERO hardcoded role-name bypasses).
 * Ensures Separation of Duties: IT admins (`ict_admin`) with only `integrations.manage`
 * or `users.manage` never inherit HR/Employee/Medical file access.
 */
export function isDocumentCustodian(auth: AuthActor): boolean {
  return auth.permissions.has('documents.upload') || auth.permissions.has('documents.manage');
}

export function isHrEmployeeCustodian(auth: AuthActor): boolean {
  return (
    auth.permissions.has('employees.update') ||
    auth.permissions.has('employees.view_sensitive') ||
    auth.permissions.has('documents.manage')
  );
}

export function shouldEncryptInCloud(
  policy: DocumentAccessPolicyConfig,
  meta: { category?: string | null; securityClassification?: string | null; visibility?: string | null },
): boolean {
  if (!policy.encryptRestrictedInCloud) return false;
  const cls = String(meta.securityClassification || '').toUpperCase();
  const vis = String(meta.visibility || '').toUpperCase();
  const cat = String(meta.category || '').toUpperCase();
  return (
    policy.cloudEncryptedClassifications.includes(cls) ||
    policy.cloudEncryptedVisibilities.includes(vis) ||
    policy.cloudEncryptedCategories.includes(cat)
  );
}

export interface ActorDirectoryProfile {
  employeeId: string | null;
  employeeNumber: string | null;
  departmentId: string | null;
  locationId: string | null;
  reportingLineIds: Set<string>;
}

export async function resolveActorDirectoryProfile(
  db: PrismaClient,
  auth: AuthActor,
): Promise<ActorDirectoryProfile> {
  const [emp, user] = await Promise.all([
    db.employee.findFirst({
      where: { OR: [{ userId: auth.userId }, { workEmail: auth.email }] },
      select: { id: true, departmentId: true, locationId: true, employeeNumber: true },
    }),
    db.user.findUnique({
      where: { id: auth.userId },
      select: { departmentId: true },
    }),
  ]);

  const reportingLineIds =
    emp?.id && auth.permissions.has('employees.view_team')
      ? await getReportingLineIds(db, emp.id)
      : new Set<string>();

  return {
    employeeId: emp?.id || null,
    employeeNumber: emp?.employeeNumber || null,
    departmentId: emp?.departmentId || user?.departmentId || null,
    locationId: emp?.locationId || null,
    reportingLineIds,
  };
}

export interface DocumentAccessDecision {
  canView: boolean;
  canDownload: boolean;
  canManage: boolean;
  canVerify: boolean;
  canDelete: boolean;
  isOwner: boolean;
  reason?: string;
}

export async function evaluateDocumentAccess(
  db: PrismaClient,
  auth: AuthActor,
  doc: any,
  ctx?: {
    profile?: ActorDirectoryProfile;
    policy?: DocumentAccessPolicyConfig;
  },
): Promise<DocumentAccessDecision> {
  const policy = ctx?.policy || (await getDocumentAccessPolicy(db));
  const profile = ctx?.profile || (await resolveActorDirectoryProfile(db, auth));
  const docCustodian = isDocumentCustodian(auth);
  const hrCustodian = isHrEmployeeCustodian(auth);
  const canDownloadPerm = auth.permissions.has('documents.download');

  // 1. ER Evidence & Whistleblower Isolation (strictly case-scoped or ER handler/investigator)
  if (doc.category === 'ER_EVIDENCE') {
    const hasErRole =
      auth.permissions.has('er.case.handle') ||
      auth.permissions.has('er.case.investigate') ||
      auth.permissions.has('er.whistleblower.oversee');
    const isUploader = doc.uploadedById === auth.userId;
    if (!hasErRole && !isUploader) {
      return {
        canView: false,
        canDownload: false,
        canManage: false,
        canVerify: false,
        canDelete: false,
        isOwner: false,
        reason: 'ER evidence is restricted to authorized case handlers and investigators',
      };
    }
    return {
      canView: true,
      canDownload: hasErRole || isUploader,
      canManage: hasErRole,
      canVerify: false,
      canDelete: false,
      isOwner: isUploader,
    };
  }

  // 2. Employee-Scoped Documents (linked via EmployeeDocument OR folder.ownerEmployeeId OR category === 'EMPLOYEE')
  const empDocs: any[] = Array.isArray(doc.employeeDocuments) ? doc.employeeDocuments : [];
  const ownerEmpId: string | null =
    empDocs[0]?.employeeId || doc.folder?.ownerEmployeeId || null;

  if (doc.category === 'EMPLOYEE' || empDocs.length > 0 || ownerEmpId) {
    // Resolve employee access via the authoritative employees/access.ts matrix
    const targetEmp = empDocs[0]?.employee || (
      ownerEmpId
        ? await db.employee.findUnique({
            where: { id: ownerEmpId },
            select: { id: true, userId: true, managerId: true },
          })
        : null
    );

    const visibility: string =
      empDocs[0]?.visibility ||
      doc.folder?.defaultVisibility ||
      (doc.securityClassification === 'RESTRICTED' ? 'MEDICAL_RESTRICTED' : 'HR_AND_EMPLOYEE');

    if (targetEmp) {
      const authCtx: AuthContext = {
        userId: auth.userId,
        email: auth.email,
        name: auth.email,
        sessionId: '',
        csrfToken: '',
        mustChangePassword: false,
        roles: auth.roles,
        permissions: auth.permissions,
      };
      const empAccess = await resolveEmployeeAccess(db, authCtx, {
        id: targetEmp.id,
        userId: targetEmp.userId ?? null,
        managerId: targetEmp.managerId ?? null,
      });

      const isSelf = empAccess.isSelf || (profile.employeeId !== null && profile.employeeId === targetEmp.id);
      const effectiveAccess = {
        ...empAccess,
        isSelf,
        canViewPersonal: empAccess.canViewPersonal || isSelf,
        canViewSensitive: empAccess.canViewSensitive || isSelf,
        canViewMedical: empAccess.canViewMedical || isSelf,
      };

      // Archived employee documents are only visible to HR custodians with matching visibility authority
      if (doc.isArchived && !(docCustodian && canAccessEmployeeVisibility(effectiveAccess, visibility))) {
        return {
          canView: false,
          canDownload: false,
          canManage: false,
          canVerify: false,
          canDelete: false,
          isOwner: isSelf,
          reason: 'Archived employee document requires HR custodian authorization',
        };
      }

      const permittedByVisibility = canAccessEmployeeVisibility(effectiveAccess, visibility);
      const sharedEmpIds = parseJsonStringArray(doc.sharedEmployeeIdsJson);
      const explicitlyShared =
        !['HR_ONLY', 'MEDICAL_RESTRICTED'].includes(visibility) &&
        profile.employeeId !== null &&
        sharedEmpIds.includes(profile.employeeId);

      if (!permittedByVisibility && !explicitlyShared) {
        return {
          canView: false,
          canDownload: false,
          canManage: false,
          canVerify: false,
          canDelete: false,
          isOwner: isSelf,
          reason: `Access denied: document visibility '${visibility}' restricts access`,
        };
      }

      const verificationStatus = empDocs[0]?.verificationStatus || 'VERIFIED';
      const canSelfDeletePending =
        isSelf &&
        policy.allowSelfDeleteWhilePending &&
        doc.uploadedById === auth.userId &&
        verificationStatus === 'PENDING';

      const canManageDoc = docCustodian && (effectiveAccess.isHr || effectiveAccess.canViewSensitive);
      const canVerifyDoc =
        !isSelf && (effectiveAccess.isHr || auth.permissions.has('documents.manage'));

      return {
        canView: true,
        canDownload: isSelf || canDownloadPerm || canManageDoc,
        canManage: canManageDoc,
        canVerify: canVerifyDoc,
        canDelete: canManageDoc || canSelfDeletePending,
        isOwner: isSelf,
      };
    }

    // Unlinked EMPLOYEE-category doc (e.g., general employee template without target employee)
    if (!docCustodian || !hrCustodian) {
      return {
        canView: false,
        canDownload: false,
        canManage: false,
        canVerify: false,
        canDelete: false,
        isOwner: false,
        reason: 'Employee-scoped document requires HR authorization',
      };
    }
    return {
      canView: true,
      canDownload: true,
      canManage: true,
      canVerify: false,
      canDelete: true,
      isOwner: false,
    };
  }

  // 3. Organization / Policy / Compliance / Template Documents
  if (doc.isArchived && !docCustodian) {
    return {
      canView: false,
      canDownload: false,
      canManage: false,
      canVerify: false,
      canDelete: false,
      isOwner: false,
      reason: 'Archived document is restricted to document custodians',
    };
  }

  const sharedRoles = parseJsonStringArray(doc.sharedRoleKeysJson);
  const sharedDepts = parseJsonStringArray(doc.sharedDepartmentIdsJson);
  const sharedLocs = parseJsonStringArray(doc.sharedLocationIdsJson);
  const sharedEmps = parseJsonStringArray(doc.sharedEmployeeIdsJson);
  const folderAllowedRoles = parseJsonStringArray(doc.folder?.allowedRoleKeysJson);

  // RESTRICTED org documents require elevated HR/document authority or explicit grant
  if (doc.securityClassification === 'RESTRICTED') {
    const elevated =
      auth.permissions.has('documents.manage') ||
      auth.permissions.has('employees.view_sensitive') ||
      auth.permissions.has('privacy.dsr.manage') ||
      (docCustodian && doc.uploadedById === auth.userId);
    const explicitlyGranted =
      sharedRoles.some((r) => auth.roles.includes(r)) ||
      (profile.employeeId !== null && sharedEmps.includes(profile.employeeId));

    if (!elevated && !explicitlyGranted) {
      return {
        canView: false,
        canDownload: false,
        canManage: false,
        canVerify: false,
        canDelete: false,
        isOwner: doc.uploadedById === auth.userId,
        reason: 'Access denied: document carries RESTRICTED classification',
      };
    }
    return {
      canView: true,
      canDownload: canDownloadPerm || elevated,
      canManage: docCustodian && elevated,
      canVerify: false,
      canDelete: docCustodian && elevated,
      isOwner: doc.uploadedById === auth.userId,
    };
  }

  if (docCustodian) {
    return {
      canView: true,
      canDownload: true,
      canManage: true,
      canVerify: false,
      canDelete: true,
      isOwner: doc.uploadedById === auth.userId,
    };
  }

  // Enforce optional folder-level role ACL if configured on the folder
  if (folderAllowedRoles.length > 0 && !folderAllowedRoles.some((r) => auth.roles.includes(r))) {
    return {
      canView: false,
      canDownload: false,
      canManage: false,
      canVerify: false,
      canDelete: false,
      isOwner: false,
      reason: 'Access denied: folder is restricted to designated roles',
    };
  }

  if (doc.shareScope === 'ORG') {
    return {
      canView: true,
      canDownload: true,
      canManage: false,
      canVerify: false,
      canDelete: false,
      isOwner: doc.uploadedById === auth.userId,
    };
  }

  const audienceMatch =
    sharedRoles.some((r) => auth.roles.includes(r)) ||
    (profile.departmentId !== null && sharedDepts.includes(profile.departmentId)) ||
    (profile.locationId !== null && sharedLocs.includes(profile.locationId)) ||
    (profile.employeeId !== null && sharedEmps.includes(profile.employeeId));

  if (!audienceMatch) {
    return {
      canView: false,
      canDownload: false,
      canManage: false,
      canVerify: false,
      canDelete: false,
      isOwner: false,
      reason: 'Access denied: document is not shared with your role, department, location, or account',
    };
  }

  return {
    canView: true,
    canDownload: canDownloadPerm || doc.securityClassification === 'PUBLIC' || doc.securityClassification === 'INTERNAL',
    canManage: false,
    canVerify: false,
    canDelete: false,
    isOwner: doc.uploadedById === auth.userId,
  };
}

export async function canViewFolder(
  db: PrismaClient,
  auth: AuthActor,
  folder: {
    id: string;
    scope: string;
    ownerEmployeeId?: string | null;
    defaultVisibility?: string | null;
    allowedRoleKeysJson?: string | null;
  },
  profile?: ActorDirectoryProfile,
): Promise<boolean> {
  const actorProfile = profile || (await resolveActorDirectoryProfile(db, auth));
  const docCustodian = isDocumentCustodian(auth);

  // Employee-owned folders
  if (folder.ownerEmployeeId) {
    const isSelf = actorProfile.employeeId !== null && actorProfile.employeeId === folder.ownerEmployeeId;
    const visibility = folder.defaultVisibility || 'HR_AND_EMPLOYEE';

    if (visibility === 'HR_ONLY') {
      return auth.permissions.has('employees.update') && auth.permissions.has('employees.view_sensitive');
    }
    if (visibility === 'MEDICAL_RESTRICTED') {
      return isSelf || auth.permissions.has('employees.view_medical');
    }
    if (visibility === 'CONFIDENTIAL') {
      return isSelf || auth.permissions.has('employees.view_sensitive');
    }
    if (visibility === 'HR_EMPLOYEE_MANAGER') {
      return (
        isSelf ||
        auth.permissions.has('employees.update') ||
        auth.permissions.has('employees.view_sensitive') ||
        actorProfile.reportingLineIds.has(folder.ownerEmployeeId)
      );
    }
    return isSelf || auth.permissions.has('employees.update') || auth.permissions.has('employees.view_sensitive');
  }

  // Organization / Template folders
  if (docCustodian) return true;
  const allowedRoles = parseJsonStringArray(folder.allowedRoleKeysJson);
  if (allowedRoles.length > 0 && !allowedRoles.some((r) => auth.roles.includes(r))) {
    return false;
  }
  return true;
}
