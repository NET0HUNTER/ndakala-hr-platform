import { Router } from 'express';
import { z } from 'zod';
import { registerRoute } from '../../core/http/route.js';
import type { AppDeps } from '../../core/http/context.js';
import { SeparationService } from './service.js';
import { auditCtx } from '../employees/util.js';
import { getActorEmployeeId, getReportingLineIds } from '../employees/access.js';
import { forbidden } from '../../core/errors/errors.js';
import { buildStructuredPdf } from '../../core/documents/pdfBuilder.js';

export function createSeparationRouter(deps: AppDeps): Router {
  const router = Router();
  const service = new SeparationService(deps.prisma);

  // 1. List Separations (Role-Scoped)
  registerRoute(router, deps, {
    method: 'get',
    path: '/separation',
    auth: 'session',
    handler: async ({ auth, deps }) => {
      const isHrOrExec =
        auth.roles.includes('managing_partner') ||
        auth.roles.includes('head_of_hr') ||
        auth.roles.includes('operations_director') ||
        auth.permissions.has('separation.initiate') ||
        auth.permissions.has('separation.approve') ||
        auth.permissions.has('separation.clearance');

      const actorEmpId = await getActorEmployeeId(deps.prisma, auth.userId);
      let where: any = {};
      if (!isHrOrExec) {
        if (!actorEmpId) return [];
        if (auth.roles.includes('line_manager')) {
          const reportIds = await getReportingLineIds(deps.prisma, actorEmpId);
          reportIds.add(actorEmpId);
          where = { employeeId: { in: Array.from(reportIds) } };
        } else {
          where = { employeeId: actorEmpId };
        }
      }

      return deps.prisma.employeeSeparation.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeNumber: true,
              workEmail: true,
              createdAt: true,
              department: { select: { name: true } },
              position: { select: { title: true } },
            },
          },
          clearanceItems: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    },
  });

  // 2. Initiate Separation (HR/Admin or Self-Service Resignation Notice)
  registerRoute(router, deps, {
    method: 'post',
    path: '/separation/initiate',
    auth: 'session',
    body: z.object({
      employeeId: z.string(),
      triggerType: z.string(),
      reason: z.string().min(5),
      sensitiveReasonCategory: z.string().optional(),
      noticeDate: z.string(),
      intendedLastDay: z.string(),
      effectiveDate: z.string(),
      noticeServedDays: z.number().int().default(0),
      noticeRequiredDays: z.number().int().optional(),
      noticeWaived: z.boolean().default(false),
      payInLieuOfNotice: z.boolean().default(false),
    }),
    successStatus: 201,
    handler: async ({ body, auth, req, deps }) => {
      const actorEmpId = await getActorEmployeeId(deps.prisma, auth.userId);
      const isSelfResignation =
        actorEmpId &&
        body.employeeId === actorEmpId &&
        body.triggerType === 'RESIGNATION';

      if (!isSelfResignation && !auth.permissions.has('separation.initiate')) {
        throw forbidden('Only HR/Authorized roles can initiate separation for another employee.');
      }

      return service.initiateSeparation({
        ...body,
        initiatorUserId: auth.userId,
        auditCtx: auditCtx(auth, req),
      });
    },
  });

  // 3. Get Separation Details + Statutory Final Settlement Breakdown
  registerRoute(router, deps, {
    method: 'get',
    path: '/separation/:id',
    auth: 'session',
    params: z.object({ id: z.string() }),
    handler: async ({ params, auth, deps }) => {
      const separation = await deps.prisma.employeeSeparation.findUniqueOrThrow({
        where: { id: params.id },
        include: {
          employee: {
            include: {
              department: { select: { name: true } },
            },
          },
          clearanceItems: true,
          exitInterview: true,
        },
      });

      const canViewRestricted =
        auth.roles.includes('managing_partner') ||
        auth.roles.includes('head_of_hr') ||
        auth.permissions.has('exit_interview.conduct');

      if (separation.exitInterview && !canViewRestricted) {
        separation.exitInterview.confidentialComments = '[RESTRICTED — HR PARTNER ONLY]';
      }

      // Compute Statutory Final Settlement Summary
      const leaveBalances = await deps.prisma.leaveBalance.findMany({
        where: { employeeId: separation.employeeId },
        include: { leaveType: true },
      });
      const annualBal = leaveBalances.find((b) => b.leaveType?.code === 'ANNUAL') || leaveBalances[0];
      const unusedLeaveDays = annualBal ? Math.max(0, Number(annualBal.closingBalanceDays || 0)) : 0;

      const clearanceItems = separation.clearanceItems || [];
      const totalClearanceCount = clearanceItems.length;
      const completedClearanceCount = clearanceItems.filter((c) => c.isCompleted).length;
      const totalDeductions = clearanceItems.reduce(
        (sum, c) => sum + (c.hasFinancialDeduction ? Number(c.proposedDeductionAmount || 0) : 0),
        0,
      );

      const settlementSummary = {
        noticeRequiredDays: separation.noticeRequiredDays ?? 30,
        noticeServedDays: separation.noticeServedDays ?? 30,
        noticeShortfallDays: Math.max(0, (separation.noticeRequiredDays ?? 30) - (separation.noticeServedDays ?? 0)),
        noticeWaived: Boolean(separation.noticeWaived),
        payInLieuOfNotice: Boolean(separation.payInLieuOfNotice),
        unusedAnnualLeaveDays: Number(unusedLeaveDays.toFixed(2)),
        totalClearanceItems: totalClearanceCount,
        completedClearanceItems: completedClearanceCount,
        allDepartmentsCleared: totalClearanceCount > 0 && completedClearanceCount === totalClearanceCount,
        totalClearanceDeductionsKes: totalDeductions,
        certificateEligible: separation.status === 'COMPLETED' || (totalClearanceCount > 0 && completedClearanceCount === totalClearanceCount),
      };

      return { ...separation, settlementSummary };
    },
  });

  // 4. Update Clearance Checklist Item
  registerRoute(router, deps, {
    method: 'patch',
    path: '/separation/:id/clearance/:itemId',
    auth: { permission: 'separation.clearance' },
    params: z.object({ id: z.string(), itemId: z.string() }),
    body: z.object({
      isCompleted: z.boolean(),
      hasFinancialDeduction: z.boolean().optional(),
      proposedDeductionAmount: z.number().optional(),
      deductionLawfulBasis: z.string().optional(),
      deductionApproved: z.boolean().optional(),
      notes: z.string().optional(),
    }),
    handler: async ({ params, body, auth, req }) => {
      return service.updateClearanceItem({
        separationId: params.id,
        clearanceItemId: params.itemId,
        ...body,
        actorUserId: auth.userId,
        auditCtx: auditCtx(auth, req),
      });
    },
  });

  // 5. Conduct Exit Interview
  registerRoute(router, deps, {
    method: 'post',
    path: '/separation/:id/exit-interview',
    auth: { permission: 'exit_interview.conduct' },
    params: z.object({ id: z.string() }),
    body: z.object({
      primaryReason: z.string().min(3),
      cultureRating: z.number().int().min(1).max(5).optional(),
      managementRating: z.number().int().min(1).max(5).optional(),
      compensationRating: z.number().int().min(1).max(5).optional(),
      confidentialComments: z.string().min(5),
    }),
    successStatus: 201,
    handler: async ({ params, body, auth, req }) => {
      return service.conductExitInterview({
        separationId: params.id,
        ...body,
        interviewerUserId: auth.userId,
        auditCtx: auditCtx(auth, req),
      });
    },
  });

  // 6. Finalize Separation & Issue Certificate of Service
  registerRoute(router, deps, {
    method: 'post',
    path: '/separation/:id/finalize',
    auth: { permission: 'separation.approve' },
    params: z.object({ id: z.string() }),
    handler: async ({ params, auth, req }) => {
      return service.finalizeSeparation({
        separationId: params.id,
        approverUserId: auth.userId,
        auditCtx: auditCtx(auth, req),
      });
    },
  });

  // 7. Download Official Certificate of Service PDF
  registerRoute(router, deps, {
    method: 'get',
    path: '/separation/:id/certificate-pdf',
    auth: 'session',
    params: z.object({ id: z.string() }),
    handler: async ({ params, auth, res, deps }) => {
      const separation = await deps.prisma.employeeSeparation.findUniqueOrThrow({
        where: { id: params.id },
        include: {
          employee: {
            include: {
              department: { select: { name: true } },
              position: { select: { title: true } },
              agreements: { orderBy: { startDate: 'asc' }, take: 1 },
            },
          },
          clearanceItems: true,
        },
      });

      const org = await deps.prisma.organisation.findFirst();
      const orgName = org?.legalName || 'Ndakala Advisory LLP';
      const emp = separation.employee;
      const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || 'Employee';
      const empNum = emp.employeeNumber || 'NDK-STAFF';
      const jobTitle = emp.position?.title || emp.agreements?.[0]?.jobTitle || 'Associate';
      const deptName = emp.department?.name || 'Advisory';
      const rawStartDate = emp.agreements?.[0]?.startDate || emp.createdAt;
      const startDateStr = rawStartDate ? new Date(rawStartDate).toISOString().slice(0, 10) : '2024-01-15';
      const endDateStr = separation.effectiveDate ? new Date(separation.effectiveDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);

      const pdfBuffer = buildStructuredPdf({
        title: 'CERTIFICATE OF SERVICE',
        subtitle: 'Issued Pursuant to Section 51 of the Employment Act',
        organizationName: orgName,
        referenceNumber: `NDK-COS-${separation.id.slice(0, 8).toUpperCase()}`,
        generatedBy: auth.email,
        sections: [
          {
            heading: '1. Record of Employment',
            body: [
              `Employer: ${orgName} (${org?.address || '246 Owashika Road, Lavington, Nairobi, Kenya'})`,
              `Employee Full Name: ${empName}`,
              `Employee Number: ${empNum}`,
              `Department / Practice Area: ${deptName}`,
              `Designation Held: ${jobTitle}`,
              `Date of Commencement of Employment: ${startDateStr}`,
              `Date of Cessation of Employment: ${endDateStr}`,
            ].join('\n'),
          },
          {
            heading: '2. Nature of Work & Separation Clearance',
            body: `During the period of service from ${startDateStr} to ${endDateStr}, ${empName} performed professional duties in the capacity of ${jobTitle} within the ${deptName} department. All departmental handover and clearance obligations (${(separation.clearanceItems || []).filter((c) => c.isCompleted).length}/${(separation.clearanceItems || []).length} items cleared) have been recorded.`,
          },
          {
            heading: '3. Authorized Signatory',
            body: `Issued under the seal of People & Operations, ${orgName}, Nairobi, Kenya.`,
          },
        ],
        footerNote: `Certificate of Service | Status: ${separation.status} | Ref: NDK-COS-${separation.id.slice(0, 8).toUpperCase()}`,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="certificate_of_service_${empNum}.pdf"`
      );
      res.send(pdfBuffer);
      return;
    },
  });

  return router;
}
