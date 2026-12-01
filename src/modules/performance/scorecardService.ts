import { PrismaClient } from '@prisma/client';
import { writeAudit, type AuditContext } from '../../core/audit/audit.js';
import { forbidden, notFound, validation } from '../../core/errors/errors.js';

export interface KpiItemInput {
  title: string;
  description?: string;
  maxPoints: number;
  requiresEvidence?: boolean;
  applicableRoles?: string[];
}

export interface MatrixMetricInput {
  title: string;
  description?: string;
  maxScore: number;
  applicableDirections?: string[];
}

export interface CreateScorecardTemplateParams {
  code: string;
  title: string;
  description?: string;
  departmentId?: string | null;
  cycleType?: string;
  matrixScaleMax?: number;
  anonymityMode?: 'ANONYMOUS_AGGREGATED' | 'HR_RESTRICTED' | 'OPEN';
  minRatersForDisplay?: number;
  directionWeights?: Record<string, number>;
  ratingBandMapping?: Array<{ minPct: number; ratingCode: number }>;
  managerlessFallbackRole?: string;
  kpis: KpiItemInput[];
  metrics: MatrixMetricInput[];
  createdById: string;
  auditCtx: AuditContext;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isHrOrExecutive(roles: string[]): boolean {
  const set = new Set(roles.map((r) => r.toLowerCase()));
  return (
    set.has('managing_partner') ||
    set.has('operations_director') ||
    set.has('head_of_hr') ||
    set.has('hr_lead') ||
    set.has('hr_manager') ||
    set.has('system_admin')
  );
}

/**
 * Computes normalized composite percentage (0..100) across active rater directions
 * and maps it to the configured POL-NDA-07 rating scale (2..6).
 */
export function computeCompositeAndRating(params: {
  formAScore: number | null;
  formAMax: number;
  matrixScaleMax: number;
  directionAverages: Record<string, { avg: number; count: number }>;
  directionWeights: Record<string, number>;
  ratingBandMapping: Array<{ minPct: number; ratingCode: number }>;
}): { compositePct: number | null; suggestedRatingCode: number | null } {
  const activeScores: Array<{ weight: number; pct: number }> = [];

  if (params.formAScore !== null && params.formAMax > 0 && (params.directionWeights.SELF ?? 0) > 0) {
    activeScores.push({
      weight: params.directionWeights.SELF,
      pct: Math.min(100, Math.max(0, (params.formAScore / params.formAMax) * 100)),
    });
  }

  for (const dir of ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']) {
    const stat = params.directionAverages[dir];
    const weight = params.directionWeights[dir] ?? 0;
    if (stat && stat.count > 0 && weight > 0 && params.matrixScaleMax > 0) {
      activeScores.push({
        weight,
        pct: Math.min(100, Math.max(0, (stat.avg / params.matrixScaleMax) * 100)),
      });
    }
  }

  if (activeScores.length === 0) {
    return { compositePct: null, suggestedRatingCode: null };
  }

  const totalWeight = activeScores.reduce((sum, s) => sum + s.weight, 0);
  const compositePct = Number(
    activeScores.reduce((sum, s) => sum + (s.pct * s.weight) / totalWeight, 0).toFixed(2)
  );

  const sortedBands = [...params.ratingBandMapping].sort((a, b) => b.minPct - a.minPct);
  const matched = sortedBands.find((b) => compositePct >= b.minPct);
  return {
    compositePct,
    suggestedRatingCode: matched ? matched.ratingCode : 2,
  };
}

export class ScorecardService {
  constructor(private prisma: PrismaClient) {}

  // ---------------------------------------------------------------------------
  // 1. Configurable Scorecard Templates
  // ---------------------------------------------------------------------------

  async listTemplates(departmentId?: string) {
    const templates = await this.prisma.scorecardTemplate.findMany({
      where: {
        isActive: true,
        ...(departmentId ? { OR: [{ departmentId }, { departmentId: null }] } : {}),
      },
      include: {
        kpis: { orderBy: { orderIndex: 'asc' } },
        metrics: { orderBy: { orderIndex: 'asc' } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return templates.map((t) => ({
      ...t,
      directionWeights: safeJsonParse(t.directionWeightsJson, { SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 }),
      ratingBandMapping: safeJsonParse(t.ratingBandMappingJson, []),
    }));
  }

  async createTemplate(params: CreateScorecardTemplateParams) {
    if (!params.kpis.length) throw validation('At least one Form A Sub-KPI is required.');
    if (!params.metrics.length) throw validation('At least one Team Matrix Metric is required.');

    const formAScaleMax = params.kpis.reduce((sum, k) => sum + Number(k.maxPoints || 0), 0);
    if (formAScaleMax <= 0) throw validation('Total Form A max points must be greater than zero.');

    const created = await this.prisma.scorecardTemplate.create({
      data: {
        code: params.code.trim().toUpperCase(),
        title: params.title.trim(),
        description: params.description?.trim() || null,
        departmentId: params.departmentId || null,
        cycleType: params.cycleType || 'QUARTERLY',
        formAScaleMax,
        matrixScaleMax: params.matrixScaleMax ?? 5,
        anonymityMode: params.anonymityMode || 'ANONYMOUS_AGGREGATED',
        minRatersForDisplay: params.minRatersForDisplay ?? 2,
        directionWeightsJson: JSON.stringify(
          params.directionWeights || { SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 }
        ),
        ratingBandMappingJson: JSON.stringify(
          params.ratingBandMapping || [
            { minPct: 90, ratingCode: 6 },
            { minPct: 75, ratingCode: 5 },
            { minPct: 60, ratingCode: 4 },
            { minPct: 45, ratingCode: 3 },
            { minPct: 0, ratingCode: 2 },
          ]
        ),
        managerlessFallbackRole: params.managerlessFallbackRole || 'operations_director',
        createdById: params.createdById,
        kpis: {
          create: params.kpis.map((k, idx) => ({
            orderIndex: idx + 1,
            title: k.title.trim(),
            description: k.description?.trim() || null,
            maxPoints: Number(k.maxPoints),
            requiresEvidence: k.requiresEvidence ?? true,
            applicableRolesJson: k.applicableRoles ? JSON.stringify(k.applicableRoles) : null,
          })),
        },
        metrics: {
          create: params.metrics.map((m, idx) => ({
            orderIndex: idx + 1,
            title: m.title.trim(),
            description: m.description?.trim() || null,
            maxScore: Number(m.maxScore || 5),
            applicableDirectionsJson: JSON.stringify(
              m.applicableDirections || ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']
            ),
          })),
        },
      },
      include: {
        kpis: { orderBy: { orderIndex: 'asc' } },
        metrics: { orderBy: { orderIndex: 'asc' } },
      },
    });

    await writeAudit(this.prisma, params.auditCtx, {
      action: 'SCORECARD_TEMPLATE_CREATED',
      targetType: 'ScorecardTemplate',
      targetId: created.id,
      outcome: 'SUCCESS',
      after: { code: created.code, formAScaleMax },
    });

    return created;
  }

  async updateTemplate(
    id: string,
    params: Partial<Omit<CreateScorecardTemplateParams, 'code' | 'createdById'>> & { auditCtx: AuditContext }
  ) {
    const existing = await this.prisma.scorecardTemplate.findUnique({ where: { id } });
    if (!existing) throw notFound('Scorecard template not found.');

    const formAScaleMax = params.kpis
      ? params.kpis.reduce((sum, k) => sum + Number(k.maxPoints || 0), 0)
      : existing.formAScaleMax;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (params.kpis) {
        await tx.scorecardKpiItem.deleteMany({ where: { templateId: id } });
      }
      if (params.metrics) {
        await tx.scorecardMatrixMetric.deleteMany({ where: { templateId: id } });
      }

      return tx.scorecardTemplate.update({
        where: { id },
        data: {
          title: params.title?.trim() ?? existing.title,
          description: params.description !== undefined ? params.description?.trim() || null : existing.description,
          departmentId: params.departmentId !== undefined ? params.departmentId : existing.departmentId,
          cycleType: params.cycleType ?? existing.cycleType,
          formAScaleMax,
          matrixScaleMax: params.matrixScaleMax ?? existing.matrixScaleMax,
          anonymityMode: params.anonymityMode ?? existing.anonymityMode,
          minRatersForDisplay: params.minRatersForDisplay ?? existing.minRatersForDisplay,
          directionWeightsJson: params.directionWeights
            ? JSON.stringify(params.directionWeights)
            : existing.directionWeightsJson,
          ratingBandMappingJson: params.ratingBandMapping
            ? JSON.stringify(params.ratingBandMapping)
            : existing.ratingBandMappingJson,
          managerlessFallbackRole: params.managerlessFallbackRole ?? existing.managerlessFallbackRole,
          ...(params.kpis
            ? {
                kpis: {
                  create: params.kpis.map((k, idx) => ({
                    orderIndex: idx + 1,
                    title: k.title.trim(),
                    description: k.description?.trim() || null,
                    maxPoints: Number(k.maxPoints),
                    requiresEvidence: k.requiresEvidence ?? true,
                    applicableRolesJson: k.applicableRoles ? JSON.stringify(k.applicableRoles) : null,
                  })),
                },
              }
            : {}),
          ...(params.metrics
            ? {
                metrics: {
                  create: params.metrics.map((m, idx) => ({
                    orderIndex: idx + 1,
                    title: m.title.trim(),
                    description: m.description?.trim() || null,
                    maxScore: Number(m.maxScore || 5),
                    applicableDirectionsJson: JSON.stringify(
                      m.applicableDirections || ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']
                    ),
                  })),
                },
              }
            : {}),
        },
        include: {
          kpis: { orderBy: { orderIndex: 'asc' } },
          metrics: { orderBy: { orderIndex: 'asc' } },
        },
      });
    });

    await writeAudit(this.prisma, params.auditCtx, {
      action: 'SCORECARD_TEMPLATE_UPDATED',
      targetType: 'ScorecardTemplate',
      targetId: updated.id,
      outcome: 'SUCCESS',
      after: { title: updated.title, formAScaleMax: updated.formAScaleMax },
    });

    return updated;
  }

  async cloneTemplate(
    sourceId: string,
    params: { code: string; title: string; departmentId?: string | null; userId: string; auditCtx: AuditContext }
  ) {
    const src = await this.prisma.scorecardTemplate.findUnique({
      where: { id: sourceId },
      include: { kpis: { orderBy: { orderIndex: 'asc' } }, metrics: { orderBy: { orderIndex: 'asc' } } },
    });
    if (!src) throw notFound('Source scorecard template not found.');

    return this.createTemplate({
      code: params.code,
      title: params.title,
      description: src.description || undefined,
      departmentId: params.departmentId !== undefined ? params.departmentId : src.departmentId,
      cycleType: src.cycleType,
      matrixScaleMax: src.matrixScaleMax,
      anonymityMode: src.anonymityMode as any,
      minRatersForDisplay: src.minRatersForDisplay,
      directionWeights: safeJsonParse(src.directionWeightsJson, { SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 }),
      ratingBandMapping: safeJsonParse(src.ratingBandMappingJson, []),
      managerlessFallbackRole: src.managerlessFallbackRole,
      kpis: src.kpis.map((k) => ({
        title: k.title,
        description: k.description || undefined,
        maxPoints: k.maxPoints,
        requiresEvidence: k.requiresEvidence,
        applicableRoles: safeJsonParse(k.applicableRolesJson, undefined),
      })),
      metrics: src.metrics.map((m) => ({
        title: m.title,
        description: m.description || undefined,
        maxScore: m.maxScore,
        applicableDirections: safeJsonParse(m.applicableDirectionsJson, ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']),
      })),
      createdById: params.userId,
      auditCtx: params.auditCtx,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Cycle Launch & Dynamic Matrix Assignment Generator (Flat + Hierarchical)
  // ---------------------------------------------------------------------------

  async launchScorecardCycle(params: {
    templateId: string;
    cycleId: string;
    reviewPeriodLabel: string;
    departmentId?: string;
    employeeIds?: string[];
    includeCrossFunctionalPairs?: Array<{ evaluatorEmployeeId: string; subjectEmployeeId: string }>;
    actorUserId: string;
    auditCtx: AuditContext;
  }) {
    const template = await this.prisma.scorecardTemplate.findUnique({ where: { id: params.templateId } });
    if (!template) throw notFound('Scorecard template not found.');

    const cycle = await this.prisma.performanceCycle.findUnique({ where: { id: params.cycleId } });
    if (!cycle) throw notFound('Performance cycle not found.');

    const targetEmployees = await this.prisma.employee.findMany({
      where: {
        status: { in: ['ACTIVE', 'PROBATION'] },
        ...(params.employeeIds?.length
          ? { id: { in: params.employeeIds } }
          : params.departmentId
            ? { departmentId: params.departmentId }
            : {}),
      },
      select: { id: true, firstName: true, lastName: true, departmentId: true, managerId: true },
    });

    if (targetEmployees.length === 0) {
      throw validation('No eligible active employees found for this scorecard launch.');
    }

    const empSet = new Set(targetEmployees.map((e) => e.id));
    let submissionsCreated = 0;
    let assignmentsCreated = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const emp of targetEmployees) {
        const existingSub = await tx.scorecardSubmission.findUnique({
          where: {
            templateId_cycleId_employeeId: {
              templateId: template.id,
              cycleId: cycle.id,
              employeeId: emp.id,
            },
          },
        });
        if (!existingSub) {
          await tx.scorecardSubmission.create({
            data: {
              templateId: template.id,
              cycleId: cycle.id,
              employeeId: emp.id,
              reviewPeriodLabel: params.reviewPeriodLabel,
              status: 'DRAFT',
            },
          });
          submissionsCreated++;
        }
      }

      // Generate Peer, Upward, and Downward pairs among target employees
      for (const evaluator of targetEmployees) {
        for (const subject of targetEmployees) {
          if (evaluator.id === subject.id) continue;

          let relationship: string | null = null;
          if (subject.managerId === evaluator.id) {
            relationship = 'DOWNWARD';
          } else if (evaluator.managerId === subject.id) {
            relationship = 'UPWARD';
          } else if (evaluator.departmentId && evaluator.departmentId === subject.departmentId) {
            relationship = 'PEER';
          }

          if (!relationship) continue;

          const exists = await tx.matrixEvaluationAssignment.findUnique({
            where: {
              templateId_cycleId_evaluatorEmployeeId_subjectEmployeeId: {
                templateId: template.id,
                cycleId: cycle.id,
                evaluatorEmployeeId: evaluator.id,
                subjectEmployeeId: subject.id,
              },
            },
          });
          if (!exists) {
            await tx.matrixEvaluationAssignment.create({
              data: {
                templateId: template.id,
                cycleId: cycle.id,
                evaluatorEmployeeId: evaluator.id,
                subjectEmployeeId: subject.id,
                relationship,
                status: 'PENDING',
              },
            });
            assignmentsCreated++;
          }
        }
      }

      // Optional Cross-Functional pairs
      for (const pair of params.includeCrossFunctionalPairs || []) {
        if (pair.evaluatorEmployeeId === pair.subjectEmployeeId) continue;
        if (!empSet.has(pair.subjectEmployeeId)) continue;
        const exists = await tx.matrixEvaluationAssignment.findUnique({
          where: {
            templateId_cycleId_evaluatorEmployeeId_subjectEmployeeId: {
              templateId: template.id,
              cycleId: cycle.id,
              evaluatorEmployeeId: pair.evaluatorEmployeeId,
              subjectEmployeeId: pair.subjectEmployeeId,
            },
          },
        });
        if (!exists) {
          await tx.matrixEvaluationAssignment.create({
            data: {
              templateId: template.id,
              cycleId: cycle.id,
              evaluatorEmployeeId: pair.evaluatorEmployeeId,
              subjectEmployeeId: pair.subjectEmployeeId,
              relationship: 'CROSS_FUNCTIONAL',
              status: 'PENDING',
            },
          });
          assignmentsCreated++;
        }
      }
    });

    const hasInternalManagers = targetEmployees.some((e) => e.managerId && empSet.has(e.managerId));

    await writeAudit(this.prisma, params.auditCtx, {
      action: 'SCORECARD_CYCLE_LAUNCHED',
      targetType: 'ScorecardTemplate',
      targetId: template.id,
      outcome: 'SUCCESS',
      after: {
        cycleId: cycle.id,
        submissionsCreated,
        assignmentsCreated,
        flatDepartmentMode: !hasInternalManagers,
      },
    });

    return {
      templateId: template.id,
      cycleId: cycle.id,
      targetEmployeeCount: targetEmployees.length,
      submissionsCreated,
      assignmentsCreated,
      flatDepartmentMode: !hasInternalManagers,
      fallbackReviewerRole: !hasInternalManagers ? template.managerlessFallbackRole : null,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Employee Workspace: Form A + Team Evaluation Matrix Grid
  // ---------------------------------------------------------------------------

  async getMyScorecardWorkspace(userId: string, cycleId?: string) {
    const emp = await this.prisma.employee.findUnique({
      where: { userId },
      include: { department: true },
    });
    if (!emp) {
      return { employee: null, submissions: [], matrixGroups: [] };
    }

    const submissions = await this.prisma.scorecardSubmission.findMany({
      where: {
        employeeId: emp.id,
        ...(cycleId ? { cycleId } : {}),
      },
      include: {
        template: {
          include: {
            kpis: { orderBy: { orderIndex: 'asc' } },
          },
        },
        responses: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const assignments = await this.prisma.matrixEvaluationAssignment.findMany({
      where: {
        evaluatorEmployeeId: emp.id,
        ...(cycleId ? { cycleId } : {}),
      },
      include: {
        template: {
          include: {
            metrics: { orderBy: { orderIndex: 'asc' } },
          },
        },
        subject: {
          select: { id: true, firstName: true, lastName: true, employeeNumber: true, department: { select: { name: true } } },
        },
        scores: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    // Group matrix assignments by (templateId, cycleId) for side-by-side grid rendering
    const groupMap = new Map<string, any>();
    for (const a of assignments) {
      const key = `${a.templateId}::${a.cycleId}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          templateId: a.templateId,
          cycleId: a.cycleId,
          templateTitle: a.template.title,
          matrixScaleMax: a.template.matrixScaleMax,
          metrics: a.template.metrics.map((m) => ({
            ...m,
            applicableDirections: safeJsonParse(m.applicableDirectionsJson, ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']),
          })),
          assignments: [],
        });
      }
      groupMap.get(key).assignments.push(a);
    }

    return {
      employee: {
        id: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        employeeNumber: emp.employeeNumber,
        departmentName: emp.department?.name || 'General',
      },
      submissions,
      matrixGroups: Array.from(groupMap.values()),
    };
  }

  async saveOrSubmitFormA(params: {
    submissionId: string;
    userId: string;
    submit: boolean;
    strengths?: string;
    improvementAreas?: string;
    responses: Array<{
      kpiItemId: string;
      selfScore: number;
      evidenceNotes?: string;
    }>;
    auditCtx: AuditContext;
  }) {
    const sub = await this.prisma.scorecardSubmission.findUnique({
      where: { id: params.submissionId },
      include: {
        employee: true,
        template: { include: { kpis: true } },
      },
    });
    if (!sub) throw notFound('Scorecard submission not found.');
    if (sub.employee.userId !== params.userId) {
      throw forbidden('You can only edit your own Form A Self-Assessment.');
    }
    if (sub.status === 'APPROVED' || sub.status === 'CALIBRATED') {
      throw validation(`Cannot modify Form A once status is ${sub.status}.`);
    }

    const kpiMap = new Map(sub.template.kpis.map((k) => [k.id, k]));
    let totalSelfScore = 0;

    for (const r of params.responses) {
      const kpi = kpiMap.get(r.kpiItemId);
      if (!kpi) throw validation(`Invalid KPI item ID: ${r.kpiItemId}`);
      if (r.selfScore < 0 || r.selfScore > kpi.maxPoints) {
        throw validation(`Score for "${kpi.title}" must be between 0 and ${kpi.maxPoints} points.`);
      }
      if (params.submit && kpi.requiresEvidence && (!r.evidenceNotes || r.evidenceNotes.trim().length < 3)) {
        throw validation(`Evidence / remarks required for "${kpi.title}" before submitting.`);
      }
      totalSelfScore += Number(r.selfScore);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const r of params.responses) {
        await tx.scorecardKpiResponse.upsert({
          where: {
            submissionId_kpiItemId: {
              submissionId: sub.id,
              kpiItemId: r.kpiItemId,
            },
          },
          create: {
            submissionId: sub.id,
            kpiItemId: r.kpiItemId,
            selfScore: Number(r.selfScore),
            evidenceNotes: r.evidenceNotes?.trim() || null,
          },
          update: {
            selfScore: Number(r.selfScore),
            evidenceNotes: r.evidenceNotes?.trim() || null,
          },
        });
      }

      return tx.scorecardSubmission.update({
        where: { id: sub.id },
        data: {
          totalSelfScore: Number(totalSelfScore.toFixed(2)),
          strengths: params.strengths?.trim() ?? sub.strengths,
          improvementAreas: params.improvementAreas?.trim() ?? sub.improvementAreas,
          status: params.submit ? 'SUBMITTED' : 'DRAFT',
          submittedAt: params.submit ? new Date() : sub.submittedAt,
        },
        include: { responses: true },
      });
    });

    await writeAudit(this.prisma, params.auditCtx, {
      action: params.submit ? 'SCORECARD_FORMA_SUBMITTED' : 'SCORECARD_FORMA_SAVED',
      targetType: 'ScorecardSubmission',
      targetId: sub.id,
      outcome: 'SUCCESS',
      after: { totalSelfScore: updated.totalSelfScore, status: updated.status },
    });

    return updated;
  }

  async submitMatrixGrid(params: {
    userId: string;
    templateId: string;
    cycleId: string;
    entries: Array<{
      assignmentId: string;
      overallComment?: string;
      scores: Array<{ metricId: string; score: number; comment?: string }>;
    }>;
    auditCtx: AuditContext;
  }) {
    const emp = await this.prisma.employee.findUnique({ where: { userId: params.userId } });
    if (!emp) throw forbidden('Only employees with a linked profile can submit matrix evaluations.');

    const template = await this.prisma.scorecardTemplate.findUnique({
      where: { id: params.templateId },
      include: { metrics: true },
    });
    if (!template) throw notFound('Scorecard template not found.');

    const metricMap = new Map(template.metrics.map((m) => [m.id, m]));

    const results = await this.prisma.$transaction(async (tx) => {
      const updatedAssignments = [];
      for (const entry of params.entries) {
        const assignment = await tx.matrixEvaluationAssignment.findUnique({
          where: { id: entry.assignmentId },
        });
        if (!assignment) throw notFound(`Matrix assignment ${entry.assignmentId} not found.`);
        if (assignment.evaluatorEmployeeId !== emp.id) {
          throw forbidden('You can only submit your own assigned Team Matrix evaluations.');
        }

        for (const s of entry.scores) {
          const metric = metricMap.get(s.metricId);
          if (!metric) throw validation(`Invalid matrix metric ID: ${s.metricId}`);
          if (s.score < 0 || s.score > metric.maxScore) {
            throw validation(`Score for "${metric.title}" must be between 0 and ${metric.maxScore}.`);
          }

          await tx.matrixEvaluationScore.upsert({
            where: {
              assignmentId_metricId: {
                assignmentId: assignment.id,
                metricId: s.metricId,
              },
            },
            create: {
              assignmentId: assignment.id,
              metricId: s.metricId,
              score: Number(s.score),
              comment: s.comment?.trim() || null,
            },
            update: {
              score: Number(s.score),
              comment: s.comment?.trim() || null,
            },
          });
        }

        const upd = await tx.matrixEvaluationAssignment.update({
          where: { id: assignment.id },
          data: {
            overallComment: entry.overallComment?.trim() || null,
            status: 'SUBMITTED',
            submittedAt: new Date(),
          },
          include: { scores: true },
        });
        updatedAssignments.push(upd);
      }
      return updatedAssignments;
    });

    await writeAudit(this.prisma, params.auditCtx, {
      action: 'SCORECARD_MATRIX_SUBMITTED',
      targetType: 'ScorecardTemplate',
      targetId: template.id,
      outcome: 'SUCCESS',
      after: { cycleId: params.cycleId, evaluatedCount: results.length },
    });

    return { submittedCount: results.length, assignments: results };
  }

  // ---------------------------------------------------------------------------
  // 4. Aggregated 360 Summary Packet & Calibration / Approval
  // ---------------------------------------------------------------------------

  async getScorecardSummaryPacket(submissionId: string, actorUserId: string, actorRoles: string[]) {
    const sub = await this.prisma.scorecardSubmission.findUnique({
      where: { id: submissionId },
      include: {
        employee: { include: { department: true, manager: true } },
        template: {
          include: {
            kpis: { orderBy: { orderIndex: 'asc' } },
            metrics: { orderBy: { orderIndex: 'asc' } },
          },
        },
        responses: true,
      },
    });
    if (!sub) throw notFound('Scorecard submission not found.');

    const isPrivileged =
      isHrOrExecutive(actorRoles) || sub.employee.manager?.userId === actorUserId;
    const isOwner = sub.employee.userId === actorUserId;

    if (!isPrivileged && !isOwner) {
      throw forbidden('You do not have permission to view this 360 scorecard summary.');
    }

    const receivedAssignments = await this.prisma.matrixEvaluationAssignment.findMany({
      where: {
        templateId: sub.templateId,
        cycleId: sub.cycleId,
        subjectEmployeeId: sub.employeeId,
        status: 'SUBMITTED',
      },
      include: {
        evaluator: { select: { id: true, firstName: true, lastName: true, employeeNumber: true } },
        scores: true,
      },
    });

    const directionAverages: Record<string, { avg: number; count: number; redactedForAnonymity: boolean }> = {};
    const metricBreakdown: Record<string, Record<string, number>> = {};

    for (const dir of ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']) {
      const dirAssignments = receivedAssignments.filter((a) => a.relationship === dir);
      const count = dirAssignments.length;
      const meetsThreshold =
        sub.template.anonymityMode === 'OPEN' || isPrivileged || count >= sub.template.minRatersForDisplay;

      if (count === 0) {
        directionAverages[dir] = { avg: 0, count: 0, redactedForAnonymity: false };
        continue;
      }

      const allScores = dirAssignments.flatMap((a) => a.scores.map((s) => s.score));
      const avg = allScores.length
        ? Number((allScores.reduce((acc, v) => acc + v, 0) / allScores.length).toFixed(2))
        : 0;

      directionAverages[dir] = {
        avg: meetsThreshold ? avg : 0,
        count,
        redactedForAnonymity: !meetsThreshold,
      };

      if (meetsThreshold) {
        for (const m of sub.template.metrics) {
          const mScores = dirAssignments
            .flatMap((a) => a.scores.filter((s) => s.metricId === m.id).map((s) => s.score));
          if (mScores.length) {
            metricBreakdown[m.id] = metricBreakdown[m.id] || {};
            metricBreakdown[m.id][dir] = Number(
              (mScores.reduce((acc, v) => acc + v, 0) / mScores.length).toFixed(2)
            );
          }
        }
      }
    }

    const directionWeights = safeJsonParse(sub.template.directionWeightsJson, {
      SELF: 40,
      PEER: 30,
      UPWARD: 15,
      DOWNWARD: 15,
    });
    const ratingBandMapping = safeJsonParse(sub.template.ratingBandMappingJson, [
      { minPct: 90, ratingCode: 6 },
      { minPct: 75, ratingCode: 5 },
      { minPct: 60, ratingCode: 4 },
      { minPct: 45, ratingCode: 3 },
      { minPct: 0, ratingCode: 2 },
    ]);

    const rawDirAverages: Record<string, { avg: number; count: number }> = {};
    for (const dir of ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL']) {
      const dirAssignments = receivedAssignments.filter((a) => a.relationship === dir);
      const allScores = dirAssignments.flatMap((a) => a.scores.map((s) => s.score));
      rawDirAverages[dir] = {
        count: dirAssignments.length,
        avg: allScores.length ? allScores.reduce((a, b) => a + b, 0) / allScores.length : 0,
      };
    }

    const { compositePct, suggestedRatingCode } = computeCompositeAndRating({
      formAScore: sub.totalManagerScore ?? sub.totalSelfScore,
      formAMax: sub.template.formAScaleMax,
      matrixScaleMax: sub.template.matrixScaleMax,
      directionAverages: rawDirAverages,
      directionWeights,
      ratingBandMapping,
    });

    const comments = receivedAssignments
      .filter((a) => a.overallComment)
      .map((a) => ({
        relationship: a.relationship,
        comment: a.overallComment,
        evaluatorName:
          isPrivileged || sub.template.anonymityMode === 'OPEN'
            ? `${a.evaluator.firstName} ${a.evaluator.lastName}`
            : 'Anonymous Rater',
      }));

    return {
      submission: sub,
      directionAverages,
      metricBreakdown,
      comments,
      computedCompositePct: compositePct,
      computedSuggestedRatingCode: suggestedRatingCode,
      flatDepartmentMode: !sub.employee.managerId,
    };
  }

  async listSubmissions(params: { cycleId?: string; departmentId?: string; actorUserId: string; actorRoles: string[] }) {
    const privileged = isHrOrExecutive(params.actorRoles);
    const emp = await this.prisma.employee.findUnique({ where: { userId: params.actorUserId } });

    return this.prisma.scorecardSubmission.findMany({
      where: {
        ...(params.cycleId ? { cycleId: params.cycleId } : {}),
        ...(params.departmentId ? { employee: { departmentId: params.departmentId } } : {}),
        ...(!privileged && emp
          ? { OR: [{ employeeId: emp.id }, { employee: { managerId: emp.id } }] }
          : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeNumber: true,
            managerId: true,
            department: { select: { id: true, name: true } },
          },
        },
        template: { select: { id: true, code: true, title: true, formAScaleMax: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async reviewAndApproveSubmission(params: {
    submissionId: string;
    actorUserId: string;
    actorRoles: string[];
    managerScores?: Array<{ kpiItemId: string; managerScore: number; managerRemarks?: string }>;
    reviewerRemarks?: string;
    status: 'CALIBRATED' | 'APPROVED';
    auditCtx: AuditContext;
  }) {
    const sub = await this.prisma.scorecardSubmission.findUnique({
      where: { id: params.submissionId },
      include: { employee: true, template: { include: { kpis: true } } },
    });
    if (!sub) throw notFound('Scorecard submission not found.');

    if (sub.employee.userId === params.actorUserId) {
      throw forbidden('Maker-Checker Violation: Employee cannot review or approve their own scorecard.');
    }

    // Allowed reviewers: HR/Executive, the employee's own line manager, or — for flat /
    // manager-less teams — the template's configured fallback reviewer role.
    const actorEmp = await this.prisma.employee.findUnique({
      where: { userId: params.actorUserId },
      select: { id: true },
    });
    const isOwnManager = Boolean(actorEmp && sub.employee.managerId === actorEmp.id);
    const fallbackRole = (sub.template.managerlessFallbackRole || '').toLowerCase();
    const hasFallbackRole =
      !sub.employee.managerId &&
      Boolean(fallbackRole) &&
      params.actorRoles.map((r) => r.toLowerCase()).includes(fallbackRole);
    if (!isHrOrExecutive(params.actorRoles) && !isOwnManager && !hasFallbackRole) {
      throw forbidden(
        'Only HR, an executive, the employee\'s line manager, or the configured flat-team fallback reviewer may review this scorecard.'
      );
    }

    let totalManagerScore = sub.totalManagerScore;
    if (params.managerScores?.length) {
      const kpiMap = new Map(sub.template.kpis.map((k) => [k.id, k]));
      let sum = 0;
      for (const ms of params.managerScores) {
        const kpi = kpiMap.get(ms.kpiItemId);
        if (!kpi) throw validation(`Invalid KPI item ID: ${ms.kpiItemId}`);
        if (ms.managerScore < 0 || ms.managerScore > kpi.maxPoints) {
          throw validation(`Manager score for "${kpi.title}" must be between 0 and ${kpi.maxPoints}.`);
        }
        sum += Number(ms.managerScore);
        await this.prisma.scorecardKpiResponse.upsert({
          where: { submissionId_kpiItemId: { submissionId: sub.id, kpiItemId: ms.kpiItemId } },
          create: {
            submissionId: sub.id,
            kpiItemId: ms.kpiItemId,
            managerScore: Number(ms.managerScore),
            managerRemarks: ms.managerRemarks?.trim() || null,
          },
          update: {
            managerScore: Number(ms.managerScore),
            managerRemarks: ms.managerRemarks?.trim() || null,
          },
        });
      }
      totalManagerScore = Number(sum.toFixed(2));
    }

    const packet = await this.getScorecardSummaryPacket(sub.id, params.actorUserId, params.actorRoles);

    const updated = await this.prisma.scorecardSubmission.update({
      where: { id: sub.id },
      data: {
        totalManagerScore,
        weightedCompositeScore: packet.computedCompositePct,
        suggestedRatingCode: packet.computedSuggestedRatingCode,
        reviewerRemarks: params.reviewerRemarks?.trim() ?? sub.reviewerRemarks,
        status: params.status,
        approvedAt: params.status === 'APPROVED' ? new Date() : sub.approvedAt,
        approvedById: params.status === 'APPROVED' ? params.actorUserId : sub.approvedById,
      },
      include: { responses: true },
    });

    await writeAudit(this.prisma, params.auditCtx, {
      action: `SCORECARD_${params.status}`,
      targetType: 'ScorecardSubmission',
      targetId: sub.id,
      outcome: 'SUCCESS',
      after: {
        status: updated.status,
        totalManagerScore: updated.totalManagerScore,
        weightedCompositeScore: updated.weightedCompositeScore,
        suggestedRatingCode: updated.suggestedRatingCode,
      },
    });

    return updated;
  }
}
