import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle,
  Plus,
  Users,
  Target,
  Award,
  X,
  Check,
  Shield,
} from '../components/Icons';
import { apiGet, apiPost, apiPut, unwrapList } from '../utils/api';
import ScorecardBuilderModal from './ScorecardBuilderModal';

const REL_BADGE = {
  PEER: { label: 'Peer', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  UPWARD: { label: 'Manager ↑ (Upward)', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  DOWNWARD: { label: 'Direct Report ↓', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  CROSS_FUNCTIONAL: { label: 'Cross-Functional', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
};

export default function Scorecard360View({
  currentUser,
  employees = [],
  departments = [],
  performanceCycles = [],
  canManageCycles = false,
  canReview = false,
  onShowToast,
}) {
  const [subView, setSubView] = useState('formA'); // formA | matrix | overview | templates
  const [loading, setLoading] = useState(true);

  const [templates, setTemplates] = useState([]);
  const [deptList, setDeptList] = useState(departments);
  const [workspace, setWorkspace] = useState({ employee: null, submissions: [], matrixGroups: [] });
  const [allSubmissions, setAllSubmissions] = useState([]);

  // Form A editing state
  const [activeSubId, setActiveSubId] = useState('');
  const [formAResponses, setFormAResponses] = useState({});
  const [formAStrengths, setFormAStrengths] = useState('');
  const [formAImprovement, setFormAImprovement] = useState('');
  const [savingFormA, setSavingFormA] = useState(false);

  // Matrix Grid editing state: { [assignmentId]: { overallComment, scores: { [metricId]: number } } }
  const [matrixEdits, setMatrixEdits] = useState({});
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Summary / Calibration Packet modal
  const [packetData, setPacketData] = useState(null);
  const [mgrScores, setMgrScores] = useState({});
  const [reviewerRemarks, setReviewerRemarks] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  // Launch Cycle Modal
  const [launchOpen, setLaunchOpen] = useState(false);
  const [launchForm, setLaunchForm] = useState({
    templateId: '',
    cycleId: '',
    departmentId: '',
    reviewPeriodLabel: 'July – September 2026',
  });
  const [launching, setLaunching] = useState(false);

  // Builder Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, wsRes, subsRes, deptRes] = await Promise.all([
        apiGet('/api/v1/performance/scorecards/templates').catch(() => []),
        apiGet('/api/v1/performance/scorecards/my').catch(() => ({
          employee: null,
          submissions: [],
          matrixGroups: [],
        })),
        apiGet('/api/v1/performance/scorecards/submissions').catch(() => []),
        departments.length
          ? Promise.resolve(departments)
          : apiGet('/api/v1/departments').catch(() => []),
      ]);
      const tplList = unwrapList(tplRes);
      setTemplates(tplList);
      setDeptList(unwrapList(deptRes));
      setWorkspace(wsRes || { employee: null, submissions: [], matrixGroups: [] });
      setAllSubmissions(unwrapList(subsRes));

      if (tplList.length && !launchForm.templateId) {
        setLaunchForm((p) => ({
          ...p,
          templateId: tplList[0].id,
          cycleId: performanceCycles[0]?.id || '',
        }));
      }

      const firstSub = wsRes?.submissions?.[0];
      if (firstSub) {
        setActiveSubId((prev) => prev || firstSub.id);
      }
    } finally {
      setLoading(false);
    }
  }, [performanceCycles]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Hydrate Form A inputs whenever active submission changes
  const activeSub =
    workspace.submissions.find((s) => s.id === activeSubId) || workspace.submissions[0] || null;

  useEffect(() => {
    if (!activeSub) return;
    const map = {};
    for (const k of activeSub.template?.kpis || []) {
      const existing = activeSub.responses?.find((r) => r.kpiItemId === k.id);
      map[k.id] = {
        selfScore: existing?.selfScore ?? '',
        evidenceNotes: existing?.evidenceNotes || '',
      };
    }
    setFormAResponses(map);
    setFormAStrengths(activeSub.strengths || '');
    setFormAImprovement(activeSub.improvementAreas || '');
  }, [activeSub]);

  // Hydrate Matrix Grid inputs whenever workspace.matrixGroups changes
  useEffect(() => {
    const next = {};
    for (const g of workspace.matrixGroups || []) {
      for (const a of g.assignments || []) {
        const scoreMap = {};
        for (const s of a.scores || []) {
          scoreMap[s.metricId] = s.score;
        }
        next[a.id] = {
          overallComment: a.overallComment || '',
          scores: scoreMap,
        };
      }
    }
    setMatrixEdits(next);
  }, [workspace.matrixGroups]);

  const handleSaveFormA = async (submit) => {
    if (!activeSub) return;
    setSavingFormA(true);
    try {
      const responses = (activeSub.template?.kpis || []).map((k) => ({
        kpiItemId: k.id,
        selfScore: Number(formAResponses[k.id]?.selfScore || 0),
        evidenceNotes: formAResponses[k.id]?.evidenceNotes || '',
      }));
      await apiPut(`/api/v1/performance/scorecards/submissions/${activeSub.id}`, {
        submit,
        strengths: formAStrengths,
        improvementAreas: formAImprovement,
        responses,
      });
      onShowToast?.(submit ? 'Form A submitted successfully!' : 'Form A draft saved.');
      await loadAll();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to save Form A.', 'error');
    } finally {
      setSavingFormA(false);
    }
  };

  const handleSubmitMatrixGroup = async (group) => {
    setSavingMatrix(true);
    try {
      const entries = group.assignments.map((a) => {
        const edit = matrixEdits[a.id] || { overallComment: '', scores: {} };
        const applicableMetrics = group.metrics.filter((m) =>
          (m.applicableDirections || []).includes(a.relationship)
        );
        return {
          assignmentId: a.id,
          overallComment: edit.overallComment || '',
          scores: applicableMetrics.map((m) => ({
            metricId: m.id,
            score: Number(edit.scores?.[m.id] ?? 0),
          })),
        };
      });

      await apiPost('/api/v1/performance/scorecards/matrix/submit', {
        templateId: group.templateId,
        cycleId: group.cycleId,
        entries,
      });
      onShowToast?.(`Team Evaluation Matrix submitted for ${entries.length} colleague(s).`);
      await loadAll();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to submit Team Matrix.', 'error');
    } finally {
      setSavingMatrix(false);
    }
  };

  const openSummaryPacket = async (subId) => {
    try {
      const pkt = await apiGet(`/api/v1/performance/scorecards/submissions/${subId}/summary`);
      setPacketData(pkt);
      const mMap = {};
      for (const k of pkt.submission?.template?.kpis || []) {
        const resp = pkt.submission?.responses?.find((r) => r.kpiItemId === k.id);
        mMap[k.id] = {
          managerScore: resp?.managerScore ?? resp?.selfScore ?? 0,
          managerRemarks: resp?.managerRemarks || '',
        };
      }
      setMgrScores(mMap);
      setReviewerRemarks(pkt.submission?.reviewerRemarks || '');
    } catch (err) {
      onShowToast?.(err.message || 'Unable to load 360 summary packet.', 'error');
    }
  };

  const handleApproveSubmission = async (status) => {
    if (!packetData?.submission) return;
    setSavingReview(true);
    try {
      const managerScores = (packetData.submission.template?.kpis || []).map((k) => ({
        kpiItemId: k.id,
        managerScore: Number(mgrScores[k.id]?.managerScore ?? 0),
        managerRemarks: mgrScores[k.id]?.managerRemarks || '',
      }));
      await apiPost(`/api/v1/performance/scorecards/submissions/${packetData.submission.id}/review`, {
        managerScores,
        reviewerRemarks,
        status,
      });
      onShowToast?.(`Scorecard ${status.toLowerCase()} and composite rating calculated.`);
      setPacketData(null);
      await loadAll();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to finalize scorecard review.', 'error');
    } finally {
      setSavingReview(false);
    }
  };

  const handleLaunchCycle = async (e) => {
    e.preventDefault();
    if (!launchForm.templateId || !launchForm.cycleId) {
      onShowToast?.('Please select both a Scorecard Template and Performance Cycle.', 'error');
      return;
    }
    setLaunching(true);
    try {
      const res = await apiPost(
        `/api/v1/performance/scorecards/cycles/${launchForm.cycleId}/launch`,
        {
          templateId: launchForm.templateId,
          reviewPeriodLabel: launchForm.reviewPeriodLabel,
          departmentId: launchForm.departmentId || undefined,
        }
      );
      onShowToast?.(
        `Launched 360° Scorecard: ${res.submissionsCreated} Form A sheets & ${res.assignmentsCreated} Matrix assignments created.${
          res.flatDepartmentMode ? ' (Flat/Manager-less Department Mode active)' : ''
        }`
      );
      setLaunchOpen(false);
      await loadAll();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to launch scorecard cycle.', 'error');
    } finally {
      setLaunching(false);
    }
  };

  const handleCloneTemplate = async (tpl) => {
    try {
      await apiPost(`/api/v1/performance/scorecards/templates/${tpl.id}/clone`, {
        code: `${tpl.code}-${Date.now().toString().slice(-3)}`,
        title: `${tpl.title} (Copy)`,
        departmentId: tpl.departmentId || null,
      });
      onShowToast?.('Scorecard template cloned. You can now customize it.');
      await loadAll();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to clone template.', 'error');
    }
  };

  const liveFormASum = (activeSub?.template?.kpis || []).reduce(
    (sum, k) => sum + Number(formAResponses[k.id]?.selfScore || 0),
    0
  );

  return (
    <div className="space-y-4 text-[13px]">
      {/* Top Sub-Navigation Bar */}
      <div className="bg-white rounded-md border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-semibold text-slate-800 flex items-center gap-2">
            <Users size={16} className="text-[#0088ff]" />
            <span>360° Non-Financial Scorecard &amp; Team Evaluation Matrix</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Configurable Form A point-based KPIs + Peer, Upward (Manager), and Downward Matrix grid
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'formA', label: `1.0 Form A Self-Assessment (${workspace.submissions.length})` },
            {
              id: 'matrix',
              label: `2.0 Team Evaluation Matrix (${(workspace.matrixGroups || []).reduce(
                (acc, g) => acc + g.assignments.length,
                0
              )})`,
            },
            { id: 'overview', label: `Calibration & Packets (${allSubmissions.length})` },
            ...(canManageCycles ? [{ id: 'templates', label: `Scorecard Builder (${templates.length})` }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id)}
              className={`px-3 py-1.5 rounded font-medium text-xs ${
                subView === t.id
                  ? 'bg-[#191f3a] text-white'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
          {canManageCycles && (
            <button
              type="button"
              onClick={() => setLaunchOpen(true)}
              className="px-3.5 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white font-semibold rounded text-xs flex items-center gap-1"
            >
              <Plus size={13} />
              <span>Launch 360° Cycle</span>
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="bg-white rounded-md border border-slate-200 p-8 text-center text-slate-400">
          Loading 360° Scorecard workspace...
        </div>
      )}

      {/* TAB 1: FORM A SELF-ASSESSMENT */}
      {!loading && subView === 'formA' && (
        <div className="space-y-4">
          {!activeSub ? (
            <div className="bg-white rounded-md border border-slate-200 p-8 text-center space-y-2">
              <p className="font-semibold text-slate-700">No 360° Scorecard assigned to you yet.</p>
              <p className="text-xs text-slate-500">
                {canManageCycles
                  ? 'Click "Launch 360° Cycle" above to assign Form A & Team Matrix scorecards to a department.'
                  : 'HR or your Practice Leader will launch your quarterly/annual scorecard shortly.'}
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-md border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800">{activeSub.template?.title}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0088ff] text-[11px] font-semibold">
                      {activeSub.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Employee: <strong>{workspace.employee?.name}</strong> • Department:{' '}
                    <strong>{workspace.employee?.departmentName}</strong> • Review Period:{' '}
                    <strong>{activeSub.reviewPeriodLabel}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {workspace.submissions.length > 1 && (
                    <select
                      value={activeSub.id}
                      onChange={(e) => setActiveSubId(e.target.value)}
                      className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-white"
                    >
                      {workspace.submissions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.template?.title} ({s.reviewPeriodLabel})
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="px-3.5 py-1.5 rounded-md bg-[#191f3a] text-white font-mono text-xs font-semibold">
                    Total Score: {liveFormASum} / {activeSub.template?.formAScaleMax} pts
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <th className="py-2.5 px-4 w-10">#</th>
                      <th className="py-2.5 px-4 w-5/12">Sub-KPI &amp; Criteria</th>
                      <th className="py-2.5 px-4 w-28 text-center">Self Score</th>
                      <th className="py-2.5 px-4">Evidence Required / Notes / Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(activeSub.template?.kpis || []).map((k, idx) => {
                      const val = formAResponses[k.id] || { selfScore: '', evidenceNotes: '' };
                      const locked = activeSub.status === 'APPROVED' || activeSub.status === 'CALIBRATED';
                      return (
                        <tr key={k.id} className="align-top hover:bg-slate-50/50">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-800">{k.title}</p>
                            {k.description && (
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                {k.description}
                              </p>
                            )}
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono">
                              Max {k.maxPoints} points
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <input
                              type="number"
                              min={0}
                              max={k.maxPoints}
                              step="0.5"
                              disabled={locked}
                              value={val.selfScore}
                              onChange={(e) =>
                                setFormAResponses((p) => ({
                                  ...p,
                                  [k.id]: { ...p[k.id], selfScore: e.target.value },
                                }))
                              }
                              className="w-20 px-2 py-1.5 border border-slate-300 rounded text-center font-mono font-semibold text-slate-800 disabled:bg-slate-100"
                            />
                            <div className="text-[10px] text-slate-400 mt-0.5">/ {k.maxPoints}</div>
                          </td>
                          <td className="py-3 px-4">
                            <textarea
                              rows={2}
                              disabled={locked}
                              value={val.evidenceNotes}
                              onChange={(e) =>
                                setFormAResponses((p) => ({
                                  ...p,
                                  [k.id]: { ...p[k.id], evidenceNotes: e.target.value },
                                }))
                              }
                              placeholder="Provide engagement evidence, metrics, certifications, or notes..."
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-5 bg-slate-50 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Areas of Strengths Identified
                  </label>
                  <textarea
                    rows={3}
                    value={formAStrengths}
                    onChange={(e) => setFormAStrengths(e.target.value)}
                    placeholder="Key strengths demonstrated during this review period..."
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Areas of Improvement / Training to Strengthen Performance
                  </label>
                  <textarea
                    rows={3}
                    value={formAImprovement}
                    onChange={(e) => setFormAImprovement(e.target.value)}
                    placeholder="Skills, certifications, or coaching support needed..."
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>
              </div>

              {activeSub.status !== 'APPROVED' && activeSub.status !== 'CALIBRATED' && (
                <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={savingFormA}
                    onClick={() => handleSaveFormA(false)}
                    className="px-4 py-1.5 border border-slate-300 rounded text-slate-700 font-medium hover:bg-slate-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={savingFormA}
                    onClick={() => handleSaveFormA(true)}
                    className="px-4 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded font-semibold flex items-center gap-1.5"
                  >
                    <CheckCircle size={14} />
                    <span>{savingFormA ? 'Submitting...' : 'Submit Form A Self-Assessment'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SECTION 2.0 TEAM EVALUATION MATRIX */}
      {!loading && subView === 'matrix' && (
        <div className="space-y-4">
          {!workspace.matrixGroups?.length ? (
            <div className="bg-white rounded-md border border-slate-200 p-8 text-center text-slate-500">
              No Team Evaluation Matrix assignments are pending for you right now.
            </div>
          ) : (
            workspace.matrixGroups.map((group) => (
              <div
                key={`${group.templateId}-${group.cycleId}`}
                className="bg-white rounded-md border border-slate-200 overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="font-semibold text-slate-800">
                      2.0 Team Evaluation Matrix — {group.templateTitle}
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Evaluate your assigned Peers, Manager (Upward), and/or Direct Reports side-by-side (Scale: 1 to {group.matrixScaleMax})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingMatrix}
                    onClick={() => handleSubmitMatrixGroup(group)}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold text-xs flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>{savingMatrix ? 'Submitting...' : 'Submit Team Matrix'}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100/70 border-b border-slate-200 text-xs">
                        <th className="py-3 px-4 w-80 font-semibold text-slate-700">
                          Evaluation Metric
                        </th>
                        {group.assignments.map((a) => {
                          const badge = REL_BADGE[a.relationship] || REL_BADGE.PEER;
                          return (
                            <th key={a.id} className="py-3 px-4 min-w-[170px] text-center">
                              <div className="font-semibold text-slate-800">
                                {a.subject?.firstName} {a.subject?.lastName}
                              </div>
                              <div className="mt-1 flex items-center justify-center gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                                {a.status === 'SUBMITTED' && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-semibold">
                                    ✓
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {group.metrics.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-slate-50/50">
                          <td className="py-3 px-4 align-top">
                            <p className="font-semibold text-slate-800">
                              {idx + 1}. {m.title}
                            </p>
                            {m.description && (
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                {m.description}
                              </p>
                            )}
                          </td>
                          {group.assignments.map((a) => {
                            const allowed = (m.applicableDirections || []).includes(a.relationship);
                            const currentScore = matrixEdits[a.id]?.scores?.[m.id] ?? '';
                            return (
                              <td key={a.id} className="py-3 px-4 text-center align-middle">
                                {allowed ? (
                                  <select
                                    value={currentScore}
                                    onChange={(e) =>
                                      setMatrixEdits((p) => ({
                                        ...p,
                                        [a.id]: {
                                          ...(p[a.id] || {}),
                                          scores: {
                                            ...(p[a.id]?.scores || {}),
                                            [m.id]: Number(e.target.value),
                                          },
                                        },
                                      }))
                                    }
                                    className="px-2.5 py-1.5 border border-slate-300 rounded font-mono font-semibold text-slate-800 bg-white"
                                  >
                                    <option value="">Score...</option>
                                    {Array.from({ length: m.maxScore || 5 }, (_, i) => i + 1).map(
                                      (n) => (
                                        <option key={n} value={n}>
                                          {n} / {m.maxScore || 5}
                                        </option>
                                      )
                                    )}
                                  </select>
                                ) : (
                                  <span className="text-[11px] text-slate-400 italic">N/A</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {/* Qualitative Comments Row */}
                      <tr className="bg-slate-50/60">
                        <td className="py-3 px-4 font-semibold text-slate-700 align-top">
                          Overall Remarks / Feedback
                        </td>
                        {group.assignments.map((a) => (
                          <td key={a.id} className="py-3 px-4">
                            <textarea
                              rows={2}
                              value={matrixEdits[a.id]?.overallComment || ''}
                              onChange={(e) =>
                                setMatrixEdits((p) => ({
                                  ...p,
                                  [a.id]: {
                                    ...(p[a.id] || {}),
                                    overallComment: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Optional qualitative note..."
                              className="w-full px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
                            />
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: CALIBRATION & SUMMARY PACKETS */}
      {!loading && subView === 'overview' && (
        <div className="bg-white rounded-md border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h5 className="font-semibold text-slate-800">
              360° Scorecard Submissions &amp; Calibration Packets
            </h5>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Review Period</th>
                  <th className="py-2.5 px-4 text-center">Form A Self</th>
                  <th className="py-2.5 px-4 text-center">Composite %</th>
                  <th className="py-2.5 px-4 text-center">Policy Band</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allSubmissions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No 360° scorecard submissions found yet.
                    </td>
                  </tr>
                ) : (
                  allSubmissions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-800">
                        {s.employee?.firstName} {s.employee?.lastName}
                        <span className="ml-1.5 text-[11px] text-slate-400 font-mono">
                          ({s.employee?.employeeNumber})
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {s.employee?.department?.name || 'General'}
                        {!s.employee?.managerId && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px]">
                            Flat Team
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{s.reviewPeriodLabel}</td>
                      <td className="py-2.5 px-4 text-center font-mono">
                        {s.totalSelfScore ?? '—'} / {s.template?.formAScaleMax}
                      </td>
                      <td className="py-2.5 px-4 text-center font-mono font-semibold text-[#0088ff]">
                        {s.weightedCompositeScore !== null && s.weightedCompositeScore !== undefined
                          ? `${s.weightedCompositeScore}%`
                          : 'Pending'}
                      </td>
                      <td className="py-2.5 px-4 text-center font-mono font-semibold">
                        {s.suggestedRatingCode ? `Rating ${s.suggestedRatingCode}` : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {s.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openSummaryPacket(s.id)}
                          className="px-3 py-1 bg-blue-50 text-[#0088ff] border border-blue-200 rounded text-xs font-medium hover:bg-blue-100"
                        >
                          View 360° Packet
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CONFIGURABLE SCORECARD BUILDER */}
      {!loading && subView === 'templates' && canManageCycles && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingTemplate(null);
                setBuilderOpen(true);
              }}
              className="px-4 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded font-semibold text-xs flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Create New 360° Scorecard Template</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white rounded-lg border border-slate-200 p-5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                      {tpl.code}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {tpl.cycleType} • {tpl.anonymityMode}
                    </span>
                  </div>
                  <h5 className="font-semibold text-slate-800 mt-2">{tpl.title}</h5>
                  {tpl.description && (
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tpl.description}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0088ff] font-medium">
                      Form A: {tpl.kpis?.length || 0} Sub-KPIs ({tpl.formAScaleMax} pts)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                      Team Matrix: {tpl.metrics?.length || 0} Metrics (/{tpl.matrixScaleMax})
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleCloneTemplate(tpl)}
                    className="px-3 py-1 border border-slate-300 rounded text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Clone
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTemplate(tpl);
                      setBuilderOpen(true);
                    }}
                    className="px-3 py-1 bg-[#191f3a] text-white rounded text-xs font-medium hover:bg-slate-800"
                  >
                    Configure KPIs &amp; Matrix
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LAUNCH 360 CYCLE MODAL */}
      {launchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleLaunchCycle}
            className="bg-white rounded-lg shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <h4 className="font-semibold text-slate-800">Launch 360° Non-Financial Scorecard</h4>
              <button type="button" onClick={() => setLaunchOpen(false)} className="text-slate-400">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Scorecard Template *</label>
              <select
                required
                value={launchForm.templateId}
                onChange={(e) => setLaunchForm({ ...launchForm, templateId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.formAScaleMax} pts)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Performance Cycle *</label>
              <select
                required
                value={launchForm.cycleId}
                onChange={(e) => setLaunchForm({ ...launchForm, cycleId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {performanceCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department / Practice Area</label>
              <select
                value={launchForm.departmentId}
                onChange={(e) => setLaunchForm({ ...launchForm, departmentId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="">All Departments (Firm-Wide)</option>
                {deptList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Review Period Label *</label>
              <input
                required
                value={launchForm.reviewPeriodLabel}
                onChange={(e) =>
                  setLaunchForm({ ...launchForm, reviewPeriodLabel: e.target.value })
                }
                placeholder="e.g. July - September 2026"
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setLaunchOpen(false)}
                className="px-3.5 py-1.5 border border-slate-300 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={launching}
                className="px-4 py-1.5 bg-[#0088ff] text-white rounded font-semibold"
              >
                {launching ? 'Launching...' : 'Launch Scorecard'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 360 CALIBRATION SUMMARY PACKET MODAL */}
      {packetData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-lg shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#191f3a] text-white flex items-center justify-between rounded-t-lg">
              <div>
                <h4 className="font-semibold text-sm">
                  360° Scorecard Summary &amp; Calibration Packet —{' '}
                  {packetData.submission?.employee?.firstName}{' '}
                  {packetData.submission?.employee?.lastName}
                </h4>
                <p className="text-[11px] text-slate-300">
                  {packetData.submission?.template?.title} •{' '}
                  {packetData.submission?.reviewPeriodLabel}
                  {packetData.flatDepartmentMode
                    ? ' • Flat Team Mode (Fallback Reviewer Enabled)'
                    : ''}
                </p>
              </div>
              <button type="button" onClick={() => setPacketData(null)} className="text-slate-300">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Direction Averages Banner */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-3 rounded border border-slate-200 bg-slate-50">
                  <div className="text-[10px] uppercase text-slate-500">Form A Self</div>
                  <div className="text-base font-bold font-mono text-slate-800">
                    {packetData.submission?.totalSelfScore ?? '—'} /{' '}
                    {packetData.submission?.template?.formAScaleMax}
                  </div>
                </div>
                {['PEER', 'UPWARD', 'DOWNWARD'].map((dir) => {
                  const stat = packetData.directionAverages?.[dir];
                  return (
                    <div key={dir} className="p-3 rounded border border-slate-200 bg-slate-50">
                      <div className="text-[10px] uppercase text-slate-500">
                        {dir} ({stat?.count || 0})
                      </div>
                      <div className="text-base font-bold font-mono text-slate-800">
                        {stat?.redactedForAnonymity
                          ? 'Protected'
                          : stat?.count
                            ? `${stat.avg} / ${packetData.submission?.template?.matrixScaleMax}`
                            : '—'}
                      </div>
                    </div>
                  );
                })}
                <div className="p-3 rounded border border-blue-200 bg-blue-50">
                  <div className="text-[10px] uppercase text-[#0088ff] font-semibold">
                    Policy Band Match
                  </div>
                  <div className="text-base font-bold font-mono text-[#0088ff]">
                    {packetData.computedCompositePct !== null
                      ? `${packetData.computedCompositePct}% → Rating ${packetData.computedSuggestedRatingCode}`
                      : 'Pending'}
                  </div>
                </div>
              </div>

              {/* KPI Review Table */}
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3">Form A Sub-KPI</th>
                      <th className="py-2 px-3 text-center">Self</th>
                      <th className="py-2 px-3 text-center">Reviewer Score</th>
                      <th className="py-2 px-3">Evidence &amp; Reviewer Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(packetData.submission?.template?.kpis || []).map((k) => {
                      const resp = packetData.submission?.responses?.find(
                        (r) => r.kpiItemId === k.id
                      );
                      return (
                        <tr key={k.id}>
                          <td className="py-2 px-3 font-medium text-slate-800">
                            {k.title} <span className="text-slate-400">(/ {k.maxPoints})</span>
                          </td>
                          <td className="py-2 px-3 text-center font-mono">
                            {resp?.selfScore ?? '—'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {canReview ? (
                              <input
                                type="number"
                                min={0}
                                max={k.maxPoints}
                                step="0.5"
                                value={mgrScores[k.id]?.managerScore ?? ''}
                                onChange={(e) =>
                                  setMgrScores((p) => ({
                                    ...p,
                                    [k.id]: { ...p[k.id], managerScore: e.target.value },
                                  }))
                                }
                                className="w-16 px-1.5 py-1 border border-slate-300 rounded text-center font-mono"
                              />
                            ) : (
                              <span className="font-mono">{resp?.managerScore ?? '—'}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-600">
                            {resp?.evidenceNotes || 'No evidence provided'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Qualitative Comments */}
              {packetData.comments?.length > 0 && (
                <div className="space-y-2">
                  <h6 className="font-semibold text-slate-700 text-xs flex items-center gap-1.5">
                    <Shield size={13} className="text-[#0088ff]" />
                    <span>Multi-Rater Qualitative Feedback</span>
                  </h6>
                  <div className="space-y-1.5">
                    {packetData.comments.map((c, i) => (
                      <div key={i} className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs">
                        <span className="font-semibold text-slate-700">
                          [{c.relationship}] {c.evaluatorName}:{' '}
                        </span>
                        <span className="text-slate-600">{c.comment}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {canReview && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Calibration / Reviewer Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={reviewerRemarks}
                    onChange={(e) => setReviewerRemarks(e.target.value)}
                    placeholder="Document calibration decision or final sign-off remarks..."
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs"
                  />
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPacketData(null)}
                className="px-4 py-1.5 border border-slate-300 rounded"
              >
                Close
              </button>
              {canReview && (
                <>
                  <button
                    type="button"
                    disabled={savingReview}
                    onClick={() => handleApproveSubmission('CALIBRATED')}
                    className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded font-medium"
                  >
                    Mark Calibrated
                  </button>
                  <button
                    type="button"
                    disabled={savingReview}
                    onClick={() => handleApproveSubmission('APPROVED')}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold"
                  >
                    Final Approve
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ScorecardBuilderModal
        isOpen={builderOpen}
        onClose={() => setBuilderOpen(false)}
        template={editingTemplate}
        departments={deptList}
        onSaved={loadAll}
        onShowToast={onShowToast}
      />
    </div>
  );
}
