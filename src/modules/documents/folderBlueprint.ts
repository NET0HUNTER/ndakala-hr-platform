import type { PrismaClient } from '@prisma/client';
import { getDocumentAccessPolicy, type DocumentAccessPolicyConfig } from './policy.js';

export interface EmployeeFolderTarget {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
}

/**
 * Ensures an employee has their standardized root folder + configurable blueprint subfolders
 * in `DocumentFolder`. Idempotent: safe to invoke on hire, backfill, or upload.
 */
export async function ensureEmployeeFolderTree(
  db: PrismaClient,
  employee: EmployeeFolderTarget,
  actorUserId: string,
  policyOverride?: DocumentAccessPolicyConfig,
) {
  const policy = policyOverride || (await getDocumentAccessPolicy(db));
  const rootCode = `EMP-${employee.employeeNumber}`;
  const rootName = `${employee.employeeNumber} — ${employee.firstName} ${employee.lastName}`;

  let rootFolder = await db.documentFolder.findUnique({ where: { code: rootCode } });
  if (!rootFolder) {
    rootFolder = await db.documentFolder.create({
      data: {
        code: rootCode,
        name: rootName,
        scope: 'EMPLOYEE',
        ownerEmployeeId: employee.id,
        defaultVisibility: 'HR_AND_EMPLOYEE',
        defaultClassification: 'CONFIDENTIAL',
        allowEmployeeSelfUpload: false,
        cloudLibraryKey: 'employee',
        description: `Personal HR document repository for ${employee.firstName} ${employee.lastName} (${employee.employeeNumber})`,
        createdById: actorUserId,
      },
    });
  } else if (!rootFolder.ownerEmployeeId) {
    rootFolder = await db.documentFolder.update({
      where: { id: rootFolder.id },
      data: { ownerEmployeeId: employee.id, cloudLibraryKey: 'employee' },
    });
  }

  const subfolders = [];
  for (const item of policy.employeeFolderBlueprint) {
    const subCode = `EMP-${employee.employeeNumber}-${item.slug}`;
    let sub = await db.documentFolder.findUnique({ where: { code: subCode } });
    const isRestricted = item.defaultClassification === 'RESTRICTED' || item.defaultVisibility === 'MEDICAL_RESTRICTED' || item.defaultVisibility === 'HR_ONLY';
    if (!sub) {
      sub = await db.documentFolder.create({
        data: {
          code: subCode,
          name: item.name,
          scope: 'EMPLOYEE',
          parentId: rootFolder.id,
          ownerEmployeeId: employee.id,
          defaultVisibility: item.defaultVisibility,
          defaultClassification: item.defaultClassification,
          allowEmployeeSelfUpload: item.allowEmployeeSelfUpload,
          cloudLibraryKey: isRestricted ? 'restricted' : 'employee',
          description: item.description,
          createdById: actorUserId,
        },
      });
    }
    subfolders.push(sub);
  }

  return { rootFolder, subfolders };
}

/**
 * Finds or provisions a specific blueprint subfolder (by slug, e.g. 'medical-leave-evidence')
 * for an employee.
 */
export async function resolveEmployeeBlueprintFolder(
  db: PrismaClient,
  employeeId: string,
  slug: string,
  actorUserId: string,
) {
  const emp = await db.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, employeeNumber: true, firstName: true, lastName: true },
  });
  if (!emp) return null;

  const { subfolders } = await ensureEmployeeFolderTree(db, emp, actorUserId);
  const expectedCode = `EMP-${emp.employeeNumber}-${slug}`;
  return subfolders.find((f) => f.code === expectedCode) || subfolders[0] || null;
}

/**
 * Idempotently backfills standardized per-employee folders for all active employees.
 */
export async function backfillAllEmployeeFolders(
  db: PrismaClient,
  actorUserId: string,
): Promise<{ employeesProcessed: number; foldersEnsured: number }> {
  const policy = await getDocumentAccessPolicy(db);
  const employees = await db.employee.findMany({
    where: { isActive: true },
    select: { id: true, employeeNumber: true, firstName: true, lastName: true },
  });

  let foldersEnsured = 0;
  for (const emp of employees) {
    const { subfolders } = await ensureEmployeeFolderTree(db, emp, actorUserId, policy);
    foldersEnsured += 1 + subfolders.length;
  }

  return { employeesProcessed: employees.length, foldersEnsured };
}
