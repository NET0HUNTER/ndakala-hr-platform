import React, { useState, useEffect } from 'react';
import {
  X,
  Upload,
  Calendar,
  AlertCircle,
  Clock,
  CheckCircle,
  FileText,
  Users,
} from '../components/Icons';

export default function ApplyLeaveDrawer({
  isOpen,
  onClose,
  currentUser,
  employees = [],
  leaveTypes = [],
  leaveBalances = [],
  onSubmitted,
  apiFetch,
}) {
  const isPrivileged =
    currentUser?.roles?.includes('head_of_hr') ||
    currentUser?.roles?.includes('managing_partner') ||
    currentUser?.roles?.includes('operations_director') ||
    currentUser?.roles?.includes('line_manager');

  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [leaveTypeCode, setLeaveTypeCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDayType, setHalfDayType] = useState('MORNING'); // MORNING (Session 1) | AFTERNOON (Session 2)
  const [durationType, setDurationType] = useState('FULL'); // FULL | HALF_S1 | HALF_S2 | QUARTER | HOURLY
  const [handoverEmployeeId, setHandoverEmployeeId] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [teamEmailCc, setTeamEmailCc] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [calculatedDays, setCalculatedDays] = useState(0);

  // Initialize selected employee
  useEffect(() => {
    if (currentUser?.employeeId) {
      setSelectedEmpId(currentUser.employeeId);
    } else if (employees.length > 0) {
      setSelectedEmpId(employees[0].id);
    }
  }, [currentUser, employees]);

  // Set default leave type
  useEffect(() => {
    if (leaveTypes.length > 0 && !leaveTypeCode) {
      setLeaveTypeCode(leaveTypes[0].code);
    }
  }, [leaveTypes, leaveTypeCode]);

  // Calculate days when dates change
  useEffect(() => {
    if (!startDate || !endDate) {
      setCalculatedDays(0);
      return;
    }
    const d1 = new Date(startDate);
    const d2 = new Date(endDate);
    if (d2 < d1) {
      setCalculatedDays(0);
      return;
    }
    let count = 0;
    const cur = new Date(d1);
    while (cur <= d2) {
      const day = cur.getDay();
      if (day !== 0 && day !== 6) {
        // Mon-Fri working day
        count++;
      }
      cur.setDate(cur.getDate() + 1);
    }
    if (durationType === 'HALF_S1' || durationType === 'HALF_S2') {
      count = Math.max(0.5, count * 0.5);
    } else if (durationType === 'QUARTER') {
      count = Math.max(0.25, count * 0.25);
    }
    setCalculatedDays(count);
  }, [startDate, endDate, durationType]);

  // Get current balance for selected leave type
  const activeBalance = leaveBalances.find(
    (b) =>
      b.employeeId === selectedEmpId &&
      (b.leaveType?.code === leaveTypeCode || b.leaveTypeId === leaveTypeCode)
  );
  const closingBal = activeBalance
    ? Number(activeBalance.closingBalanceDays ?? activeBalance.closingBalance ?? 0)
    : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!startDate || !endDate) {
      setErrorMsg('Please select both From and To dates.');
      return;
    }
    if (new Date(endDate) < new Date(startDate)) {
      setErrorMsg('To Date cannot be before From Date.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Please provide a reason for the leave request.');
      return;
    }

    try {
      setSubmitting(true);
      let evidenceDocId = null;

      // Handle file upload if present
      if (file) {
        setUploading(true);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('documentCategory', 'LEAVE_EVIDENCE');
        const upRes = await apiFetch('/api/v1/documents/upload', {
          method: 'POST',
          body: formData,
        });
        if (upRes.ok && upRes.data?.id) {
          evidenceDocId = upRes.data.id;
        }
        setUploading(false);
      }

      const payload = {
        employeeId: isPrivileged ? (selectedEmpId || currentUser?.employeeId) : currentUser?.employeeId,
        leaveTypeCode,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        isHalfDay: durationType === 'HALF_S1' || durationType === 'HALF_S2',
        halfDayType:
          durationType === 'HALF_S1'
            ? 'MORNING'
            : durationType === 'HALF_S2'
            ? 'AFTERNOON'
            : null,
        reason: teamEmailCc ? `[CC: ${teamEmailCc}] ${reason}` : reason,
        evidenceDocumentId: evidenceDocId || undefined,
        handoverEmployeeId: handoverEmployeeId || undefined,
        handoverNotes: handoverNotes.trim() || undefined,
      };

      const res = await apiFetch('/api/v1/leave/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(res.error?.message || 'Failed to submit leave request');
      }

      onSubmitted?.(res.data);
      onClose();
      // Reset form
      setReason('');
      setTeamEmailCc('');
      setFile(null);
      setDurationType('FULL');
    } catch (err) {
      setErrorMsg(err.message || 'Submission error');
    } finally {
      setSubmitting(false);
      setUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Slide-out Drawer */}
      <div className="relative z-50 w-full max-w-xl bg-white shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="h-14 border-b border-slate-200 px-6 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center space-x-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-[#0088ff]">
              <Calendar className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-800">Apply Leave</h2>
              <p className="text-[11px] text-slate-500">
                Submit request with automated duration & Kenya policy rules
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* On-behalf-of Employee Picker (if Privileged Admin/Manager) */}
          {isPrivileged && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Employee <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.employeeNumber || 'STAFF'}) —{' '}
                    {emp.department?.name || 'Firm Wide'}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Leave Type Dropdown with Balance Badge */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Leave Type <span className="text-rose-500">*</span>
              </label>
              {closingBal !== null && (
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  {closingBal} day(s) available
                </span>
              )}
            </div>
            <select
              value={leaveTypeCode}
              onChange={(e) => setLeaveTypeCode(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
            >
              {leaveTypes.map((t) => (
                <option key={t.id || t.code} value={t.code}>
                  {t.name} ({t.code}) — {t.isPaid ? 'Paid' : 'Unpaid'}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Selectors */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                From Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                To Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
                required
              />
            </div>
          </div>

          {/* Duration & Per-Day Session Selector (Zoho People Parity) */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Duration & Session Mode</span>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                {calculatedDays} working day(s)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'FULL', label: 'Full Day', desc: 'Normal 8.0h shift' },
                { id: 'HALF_S1', label: 'Session 1 (AM)', desc: '08:30 – 13:00' },
                { id: 'HALF_S2', label: 'Session 2 (PM)', desc: '14:00 – 17:30' },
                { id: 'QUARTER', label: 'Quarter Day', desc: '2.0h slot' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDurationType(m.id)}
                  className={`p-2 rounded-lg text-left border transition-all ${
                    durationType === m.id
                      ? 'border-[#0088ff] bg-blue-50/50 text-[#0088ff] font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <p className="text-[11px] leading-tight">{m.label}</p>
                  <p className="text-[9px] text-slate-400 mt-0.5">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Relieving Officer / Handover Colleague (Zoho Parity) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Relieving Officer / Handover Colleague
              </span>
              <span className="text-[10px] text-slate-400 font-normal">Optional</span>
            </label>
            <select
              value={handoverEmployeeId}
              onChange={(e) => setHandoverEmployeeId(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
            >
              <option value="">-- Select colleague covering engagement responsibilities --</option>
              {employees
                .filter((emp) => emp.id !== selectedEmpId)
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.department?.name || 'Firm Colleague'})
                  </option>
                ))}
            </select>
          </div>

          {handoverEmployeeId && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Handover & Coverage Notes
              </label>
              <input
                type="text"
                placeholder="e.g. Audit files transferred, client emergency contacts briefed, workpapers updated..."
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
              />
            </div>
          )}

          {/* Team Email ID (CC Teammates) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              Team Email ID (CC Notifications)
            </label>
            <input
              type="text"
              placeholder="e.g. audit-team@ndakalaadvisory.co.ke, partner@ndakalaadvisory.co.ke"
              value={teamEmailCc}
              onChange={(e) => setTeamEmailCc(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Comma-separated emails to notify engagement members or project leads.
            </p>
          </div>

          {/* Reason for Leave */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reason for leave <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              placeholder="State the reason for taking leave, client coverage handover details, or emergency context..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full p-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#0088ff]"
              required
            />
          </div>

          {/* Supporting Document / File Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              Upload Supporting Document (Optional / Medical Certificate)
            </label>
            <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center hover:border-blue-400 transition-colors bg-slate-50/50">
              <input
                type="file"
                id="drawer-leave-doc"
                className="hidden"
                onChange={(e) => setFile(e.target.files[0] || null)}
                accept=".pdf,.png,.jpg,.jpeg,.docx"
              />
              <label htmlFor="drawer-leave-doc" className="cursor-pointer block">
                <Upload className="w-6 h-6 mx-auto text-slate-400 mb-1.5" />
                <span className="text-xs font-medium text-[#0088ff] hover:underline">
                  Click to upload
                </span>
                <span className="text-xs text-slate-500"> or drag and drop</span>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  PDF, DOCX, PNG or JPG (Max 15MB)
                </p>
              </label>
              {file && (
                <div className="mt-2.5 inline-flex items-center gap-2 px-3 py-1 bg-blue-50 border border-blue-200 rounded-lg text-xs text-[#0088ff] font-medium">
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="ml-1 text-slate-400 hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer Actions */}
        <div className="h-16 border-t border-slate-200 px-6 flex items-center justify-end gap-3 bg-slate-50/80">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting || uploading}
            className="px-5 py-2 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded-lg text-xs font-medium shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
          >
            {submitting || uploading ? (
              <>
                <Clock className="w-3.5 h-3.5 animate-spin" />
                <span>Submitting...</span>
              </>
            ) : (
              <span>Submit Request</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
