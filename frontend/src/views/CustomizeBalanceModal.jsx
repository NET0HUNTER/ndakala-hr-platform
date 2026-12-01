import React, { useState, useEffect } from 'react';
import { X, Check, AlertCircle, Clock, Sliders } from '../components/Icons';

export default function CustomizeBalanceModal({
  isOpen,
  onClose,
  employees = [],
  leaveTypes = [],
  leaveBalances = [],
  onSaved,
  apiFetch,
}) {
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [existingBalance, setExistingBalance] = useState(0);
  const [newBalance, setNewBalance] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Set default employee and leave type
  useEffect(() => {
    if (employees.length > 0 && !selectedEmpId) {
      setSelectedEmpId(employees[0].id);
    }
  }, [employees, selectedEmpId]);

  useEffect(() => {
    if (leaveTypes.length > 0 && !selectedTypeId) {
      setSelectedTypeId(leaveTypes[0].id);
    }
  }, [leaveTypes, selectedTypeId]);

  // Find existing balance
  useEffect(() => {
    if (selectedEmpId && selectedTypeId) {
      const match = leaveBalances.find(
        (b) =>
          b.employeeId === selectedEmpId &&
          (b.leaveTypeId === selectedTypeId || b.leaveType?.id === selectedTypeId)
      );
      const cur = match ? Number(match.closingBalance) : 0;
      setExistingBalance(cur);
      if (newBalance === '') {
        setNewBalance(String(cur));
      }
    }
  }, [selectedEmpId, selectedTypeId, leaveBalances]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (newBalance === '' || isNaN(Number(newBalance)) || Number(newBalance) < 0) {
      setErrorMsg('Please enter a valid non-negative number for the new balance.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('A mandatory justification reason is required for balance customization.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiFetch('/api/v1/leave/customize-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: selectedEmpId,
          leaveTypeId: selectedTypeId,
          leaveYear: new Date(effectiveDate).getFullYear(),
          newBalance: Number(newBalance),
          reason: reason.trim(),
        }),
      });

      if (!res.ok) {
        throw new Error(res.error?.message || 'Failed to customize balance');
      }

      onSaved?.(res.data);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Customization failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative z-50 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="h-14 px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center space-x-2.5">
            <span className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600">
              <Sliders className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-800">Customize Balance</h2>
              <p className="text-[11px] text-slate-500">
                Zoho People Operations: direct ledger adjustment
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
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Employee Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Employee <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName} ({emp.employeeNumber || 'STAFF'}) —{' '}
                  {emp.department?.name || 'Firm Wide'}
                </option>
              ))}
            </select>
          </div>

          {/* Leave Type Picker */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Leave Type <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedTypeId}
              onChange={(e) => setSelectedTypeId(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
            >
              {leaveTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>

          {/* Effective Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Effective Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              required
            />
          </div>

          {/* Balances Comparison */}
          <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Existing Balance
              </label>
              <div className="h-9 px-3 flex items-center bg-slate-100 rounded-lg text-xs font-semibold text-slate-700">
                {existingBalance} days
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-teal-700 mb-1">
                New Balance <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                placeholder="e.g. 21.0"
                className="w-full h-9 px-3 text-xs font-semibold border border-teal-300 rounded-lg bg-white text-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
                required
              />
            </div>
          </div>

          {/* Reason for Customization */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Reason / Justification <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              placeholder="Provide reason for balance customization (e.g. carry-over grant, compensation audit)..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full p-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              required
            />
          </div>

          {/* Footer */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Clock className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Balance</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
