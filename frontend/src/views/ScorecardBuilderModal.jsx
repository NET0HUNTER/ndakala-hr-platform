import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Check } from '../components/Icons';
import { apiPost, apiPut } from '../utils/api';

const EMPTY_KPI = { title: '', description: '', maxPoints: 5, requiresEvidence: true };
const EMPTY_METRIC = {
  title: '',
  description: '',
  maxScore: 5,
  applicableDirections: ['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL'],
};

export default function ScorecardBuilderModal({
  isOpen,
  onClose,
  template = null, // null = create new, object = edit
  departments = [],
  onSaved,
  onShowToast,
}) {
  const isEdit = Boolean(template?.id);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [cycleType, setCycleType] = useState('QUARTERLY');
  const [matrixScaleMax, setMatrixScaleMax] = useState(5);
  const [anonymityMode, setAnonymityMode] = useState('ANONYMOUS_AGGREGATED');
  const [minRatersForDisplay, setMinRatersForDisplay] = useState(2);
  const [managerlessFallbackRole, setManagerlessFallbackRole] = useState('operations_director');
  const [directionWeights, setDirectionWeights] = useState({
    SELF: 40,
    PEER: 30,
    UPWARD: 15,
    DOWNWARD: 15,
  });
  const [kpis, setKpis] = useState([{ ...EMPTY_KPI }]);
  const [metrics, setMetrics] = useState([{ ...EMPTY_METRIC }]);

  useEffect(() => {
    if (!isOpen) return;
    if (template) {
      setCode(template.code || '');
      setTitle(template.title || '');
      setDescription(template.description || '');
      setDepartmentId(template.departmentId || '');
      setCycleType(template.cycleType || 'QUARTERLY');
      setMatrixScaleMax(template.matrixScaleMax || 5);
      setAnonymityMode(template.anonymityMode || 'ANONYMOUS_AGGREGATED');
      setMinRatersForDisplay(template.minRatersForDisplay ?? 2);
      setManagerlessFallbackRole(template.managerlessFallbackRole || 'operations_director');
      setDirectionWeights(
        template.directionWeights || { SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 }
      );
      setKpis(
        template.kpis?.length
          ? template.kpis.map((k) => ({
              title: k.title,
              description: k.description || '',
              maxPoints: k.maxPoints,
              requiresEvidence: k.requiresEvidence ?? true,
            }))
          : [{ ...EMPTY_KPI }]
      );
      setMetrics(
        template.metrics?.length
          ? template.metrics.map((m) => ({
              title: m.title,
              description: m.description || '',
              maxScore: m.maxScore || 5,
              applicableDirections: m.applicableDirections || [
                'PEER',
                'UPWARD',
                'DOWNWARD',
                'CROSS_FUNCTIONAL',
              ],
            }))
          : [{ ...EMPTY_METRIC }]
      );
    } else {
      setCode(`TPL-NDA-360-${Date.now().toString().slice(-4)}`);
      setTitle('');
      setDescription('');
      setDepartmentId('');
      setCycleType('QUARTERLY');
      setMatrixScaleMax(5);
      setAnonymityMode('ANONYMOUS_AGGREGATED');
      setMinRatersForDisplay(2);
      setManagerlessFallbackRole('operations_director');
      setDirectionWeights({ SELF: 40, PEER: 30, UPWARD: 15, DOWNWARD: 15 });
      setKpis([{ ...EMPTY_KPI }]);
      setMetrics([{ ...EMPTY_METRIC }]);
    }
  }, [isOpen, template]);

  if (!isOpen) return null;

  const totalFormAPoints = kpis.reduce((sum, k) => sum + Number(k.maxPoints || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      onShowToast?.('Template title is required.', 'error');
      return;
    }
    if (totalFormAPoints <= 0) {
      onShowToast?.('Total Form A points must be greater than 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(isEdit ? {} : { code: code.trim().toUpperCase() }),
        title: title.trim(),
        description: description.trim() || undefined,
        departmentId: departmentId || null,
        cycleType,
        matrixScaleMax: Number(matrixScaleMax) || 5,
        anonymityMode,
        minRatersForDisplay: Number(minRatersForDisplay) || 2,
        managerlessFallbackRole,
        directionWeights: {
          SELF: Number(directionWeights.SELF || 0),
          PEER: Number(directionWeights.PEER || 0),
          UPWARD: Number(directionWeights.UPWARD || 0),
          DOWNWARD: Number(directionWeights.DOWNWARD || 0),
        },
        kpis: kpis
          .filter((k) => k.title.trim())
          .map((k) => ({
            title: k.title.trim(),
            description: k.description.trim() || undefined,
            maxPoints: Number(k.maxPoints) || 1,
            requiresEvidence: Boolean(k.requiresEvidence),
          })),
        metrics: metrics
          .filter((m) => m.title.trim())
          .map((m) => ({
            title: m.title.trim(),
            description: m.description.trim() || undefined,
            maxScore: Number(m.maxScore || matrixScaleMax) || 5,
            applicableDirections: m.applicableDirections,
          })),
      };

      if (isEdit) {
        await apiPut(`/api/v1/performance/scorecards/templates/${template.id}`, payload);
        onShowToast?.('360° Scorecard template updated.');
      } else {
        await apiPost('/api/v1/performance/scorecards/templates', payload);
        onShowToast?.('360° Scorecard template created.');
      }
      onSaved?.();
      onClose();
    } catch (err) {
      onShowToast?.(err.message || 'Failed to save scorecard template.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDirection = (mIdx, dir) => {
    setMetrics((prev) =>
      prev.map((m, i) => {
        if (i !== mIdx) return m;
        const has = m.applicableDirections.includes(dir);
        const nextDirs = has
          ? m.applicableDirections.filter((d) => d !== dir)
          : [...m.applicableDirections, dir];
        return { ...m, applicableDirections: nextDirs.length ? nextDirs : [dir] };
      })
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-lg shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col text-[13px]">
        <div className="px-5 py-3.5 bg-[#191f3a] text-white flex items-center justify-between rounded-t-lg">
          <div>
            <h4 className="font-semibold text-sm">
              {isEdit ? 'Configure 360° Scorecard Template' : 'Create 360° Non-Financial Scorecard Template'}
            </h4>
            <p className="text-[11px] text-slate-300">
              Zero-hardcoding builder for Form A Sub-KPIs, Team Matrix Metrics, and Anonymity Rules
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white p-1">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Core Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Template Code *</label>
              <input
                required
                disabled={isEdit}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono text-xs uppercase disabled:bg-slate-100"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Template Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. ICT Department Q3 Non-Financial Scorecard"
                className="w-full px-3 py-1.5 border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department Scope</label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="">Firm-Wide (All Departments)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Cycle Type</label>
              <select
                value={cycleType}
                onChange={(e) => setCycleType(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
                <option value="PROBATION">Probation</option>
                <option value="PROJECT">Project / Engagement</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Anonymity Policy</label>
              <select
                value={anonymityMode}
                onChange={(e) => setAnonymityMode(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="ANONYMOUS_AGGREGATED">Anonymous Aggregated (Recommended)</option>
                <option value="HR_RESTRICTED">HR / Partner Audit Only</option>
                <option value="OPEN">Open Transparency</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Min Raters for Display</label>
              <input
                type="number"
                min={1}
                max={10}
                value={minRatersForDisplay}
                onChange={(e) => setMinRatersForDisplay(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded"
              />
            </div>
          </div>

          {/* Direction Weights & Flat-Team Fallback */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 text-xs">
                Multi-Rater Direction Weights (%) &amp; Manager-less Fallback
              </span>
              <span className="text-[11px] text-slate-500">
                Missing directions (e.g., no Manager in flat teams) auto-renormalize across active raters.
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {['SELF', 'PEER', 'UPWARD', 'DOWNWARD'].map((dir) => (
                <div key={dir}>
                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                    {dir} (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={directionWeights[dir] ?? 0}
                    onChange={(e) =>
                      setDirectionWeights((p) => ({ ...p, [dir]: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-1 border border-slate-300 rounded bg-white"
                  />
                </div>
              ))}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  Flat-Team Fallback Role
                </label>
                <select
                  value={managerlessFallbackRole}
                  onChange={(e) => setManagerlessFallbackRole(e.target.value)}
                  className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                >
                  <option value="operations_director">Operations Director</option>
                  <option value="managing_partner">Managing Partner</option>
                  <option value="head_of_hr">HR Lead</option>
                </select>
              </div>
            </div>
          </div>

          {/* Form A Sub-KPIs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h5 className="font-semibold text-slate-800">
                  1.0 Form A — Self-Assessment Sub-KPIs (Total: {totalFormAPoints} pts)
                </h5>
                <p className="text-[11px] text-slate-500">
                  Configure each KPI item and its maximum point allocation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKpis((p) => [...p, { ...EMPTY_KPI }])}
                className="px-3 py-1 bg-blue-50 text-[#0088ff] border border-blue-200 rounded font-medium flex items-center gap-1 hover:bg-blue-100"
              >
                <Plus size={13} />
                <span>Add Sub-KPI</span>
              </button>
            </div>

            <div className="space-y-2">
              {kpis.map((k, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-start bg-white border border-slate-200 p-2.5 rounded"
                >
                  <div className="col-span-1 pt-1.5 text-center font-mono text-xs text-slate-500">
                    #{idx + 1}
                  </div>
                  <div className="col-span-7 space-y-1.5">
                    <input
                      required
                      value={k.title}
                      onChange={(e) =>
                        setKpis((p) =>
                          p.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                        )
                      }
                      placeholder="Sub-KPI Title"
                      className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs font-medium"
                    />
                    <input
                      value={k.description}
                      onChange={(e) =>
                        setKpis((p) =>
                          p.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Description / Evidence criteria"
                      className="w-full px-2.5 py-1 border border-slate-200 rounded text-[11px] text-slate-600"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] text-slate-400">Max Points</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step="0.5"
                      value={k.maxPoints}
                      onChange={(e) =>
                        setKpis((p) =>
                          p.map((row, i) =>
                            i === idx ? { ...row, maxPoints: Number(e.target.value) } : row
                          )
                        )
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                    />
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-2 pt-3">
                    <label className="flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={k.requiresEvidence}
                        onChange={(e) =>
                          setKpis((p) =>
                            p.map((row, i) =>
                              i === idx ? { ...row, requiresEvidence: e.target.checked } : row
                            )
                          )
                        }
                      />
                      <span>Evidence</span>
                    </label>
                    {kpis.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setKpis((p) => p.filter((_, i) => i !== idx))}
                        className="text-rose-500 hover:text-rose-700 p-1"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2.0 Team Matrix Metrics */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h5 className="font-semibold text-slate-800">
                  2.0 Team Evaluation Matrix Metrics (Scale: 1–{matrixScaleMax})
                </h5>
                <p className="text-[11px] text-slate-500">
                  Configure behavioral metrics and which rater directions evaluate each metric.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMetrics((p) => [...p, { ...EMPTY_METRIC, maxScore: Number(matrixScaleMax) || 5 }])
                }
                className="px-3 py-1 bg-blue-50 text-[#0088ff] border border-blue-200 rounded font-medium flex items-center gap-1 hover:bg-blue-100"
              >
                <Plus size={13} />
                <span>Add Matrix Metric</span>
              </button>
            </div>

            <div className="space-y-2">
              {metrics.map((m, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 p-2.5 rounded space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-1 text-center font-mono text-xs text-slate-500">
                      #{idx + 1}
                    </div>
                    <div className="col-span-5">
                      <input
                        required
                        value={m.title}
                        onChange={(e) =>
                          setMetrics((p) =>
                            p.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                          )
                        }
                        placeholder="Metric Name (e.g. Teamwork and collaboration)"
                        className="w-full px-2.5 py-1 border border-slate-300 rounded text-xs font-medium"
                      />
                    </div>
                    <div className="col-span-4">
                      <input
                        value={m.description}
                        onChange={(e) =>
                          setMetrics((p) =>
                            p.map((row, i) =>
                              i === idx ? { ...row, description: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Behavioral rubric description"
                        className="w-full px-2.5 py-1 border border-slate-200 rounded text-[11px]"
                      />
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-2">
                      <span className="text-[11px] text-slate-500">/{m.maxScore}</span>
                      {metrics.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setMetrics((p) => p.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-8">
                    <span className="text-[10px] font-semibold uppercase text-slate-400">
                      Visible to:
                    </span>
                    {['PEER', 'UPWARD', 'DOWNWARD', 'CROSS_FUNCTIONAL'].map((dir) => {
                      const active = m.applicableDirections.includes(dir);
                      return (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => toggleDirection(idx, dir)}
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                            active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {dir}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 border border-slate-300 rounded text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Check size={14} />
              <span>{saving ? 'Saving...' : isEdit ? 'Save Configuration' : 'Create Template'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
