import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Filter,
  Download,
  Plus,
  Sliders,
  MoreHorizontal,
  Search,
  Users,
  Umbrella,
  FileText,
  X,
  Check,
  RefreshCw,
  Trash2,
  ShieldCheck,
} from '../components/Icons';
import ApplyLeaveDrawer from './ApplyLeaveDrawer';
import CustomizeBalanceModal from './CustomizeBalanceModal';

export default function LeaveTrackerView({
  currentUser,
  employees = [],
  leaveTypes = [],
  leaveBalances = [],
  leaveRequests = [],
  holidays = [],
  apiFetch,
  onShowToast,
  onRefreshAll,
  topContextTab,
  setTopContextTab,
}) {
  const isHRAdmin =
    currentUser?.roles?.includes('head_of_hr') ||
    currentUser?.roles?.includes('managing_partner') ||
    currentUser?.roles?.includes('operations_director');

  const isLineManager = currentUser?.roles?.includes('line_manager');
  const canViewTeam = isHRAdmin || isLineManager;
  const canCustomizeBalance = isHRAdmin;
  const canManagePolicies = isHRAdmin;
  const canManageHolidays = isHRAdmin;
  const isPrivileged = canViewTeam;

  // Top navigation tabs
  const [topTab, setTopTabState] = useState(topContextTab || 'mydata');
  const setTopTab = (tab) => {
    setTopTabState(tab);
    if (setTopContextTab) setTopContextTab(tab);
  };
  useEffect(() => {
    if (topContextTab && topContextTab !== topTab) {
      setTopTabState(topContextTab);
    }
  }, [topContextTab]);

  // Auto-redirect away from 'team' tab if basic employee
  useEffect(() => {
    if (!canViewTeam && topTab === 'team') {
      setTopTab('mydata');
    }
  }, [canViewTeam, topTab]);

  // Sub-tab under 'mydata': 'summary' | 'requests' | 'shift'
  const [mySubTab, setMySubTab] = useState('summary');
  // Sub-tab under 'team': 'reportees' | 'onleave' | 'teamrequests'
  const [teamSubTab, setTeamSubTab] = useState('reportees');

  // Summary View Mode: 'list' | 'calendar'
  const [summaryMode, setSummaryMode] = useState('list');
  // Team Reportees Scope: 'direct' | 'all'
  const [reporteesScope, setReporteesScope] = useState('direct');
  // Team Reportees View: 'grid' | 'list'
  const [reporteesView, setReporteesView] = useState('grid');
  const [teamSearch, setTeamSearch] = useState('');

  // Fallback safe leave types
  const effectiveLeaveTypes = useMemo(() => {
    if (leaveTypes && leaveTypes.length > 0) return leaveTypes;
    const extracted = (leaveBalances || []).map((b) => b.leaveType).filter(Boolean);
    if (extracted.length > 0) return extracted;
    return [
      { id: 'lt-annual', code: 'ANNUAL', name: 'Annual Leave', isPaid: true },
      { id: 'lt-sick', code: 'SICK', name: 'Sick Leave', isPaid: true },
      { id: 'lt-maternity', code: 'MATERNITY', name: 'Maternity Leave', isPaid: true },
      { id: 'lt-paternity', code: 'PATERNITY', name: 'Paternity Leave', isPaid: true },
      { id: 'lt-compassionate', code: 'COMPASSIONATE', name: 'Compassionate Leave', isPaid: true },
      { id: 'lt-study', code: 'STUDY', name: 'Study Leave', isPaid: true },
      { id: 'lt-unpaid', code: 'UNPAID', name: 'Unpaid Leave', isPaid: false },
    ];
  }, [leaveTypes, leaveBalances]);

  // Modals & Drawers state
  const [isApplyDrawerOpen, setIsApplyDrawerOpen] = useState(false);
  const [isCustomizeBalanceOpen, setIsCustomizeBalanceOpen] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isCalendarSyncOpen, setIsCalendarSyncOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Filters for Leave Requests table
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Dynamic Holidays State (100% Database-Driven)
  const [holidayYear, setHolidayYear] = useState(2026);
  const [isAddHolidayOpen, setIsAddHolidayOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({
    name: '',
    date: '2026-01-01',
    isHalfDay: false,
    sourceReference: 'Kenya Public Holidays Act / Gazette Notice',
  });
  const [submittingHoliday, setSubmittingHoliday] = useState(false);
  const [deletingHolidayId, setDeletingHolidayId] = useState(null);

  // Dynamic Policies State (100% Database-Driven)
  const [isAddPolicyOpen, setIsAddPolicyOpen] = useState(false);
  const [policyForm, setPolicyForm] = useState({
    code: '',
    name: '',
    category: 'COMPANY_ENHANCED',
    defaultEntitlementDays: 21,
    statutoryFloorDays: 0,
    accrualMethod: 'MONTHLY_ACCRUAL',
    isPaid: true,
    allowHalfDay: true,
    allowCarryForward: false,
    maxCarryForwardDays: 5,
    carryForwardExpiryMonths: 6,
    noticeDaysRequired: 14,
    handoverRequired: true,
    requiresEvidence: false,
  });
  const [submittingPolicy, setSubmittingPolicy] = useState(false);

  // Edit Policy State
  const [isEditPolicyOpen, setIsEditPolicyOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [editPolicyForm, setEditPolicyForm] = useState({
    name: '',
    category: 'COMPANY_ENHANCED',
    defaultEntitlementDays: 21,
    statutoryFloorDays: 0,
    accrualMethod: 'MONTHLY_ACCRUAL',
    isPaid: true,
    allowHalfDay: true,
    allowCarryForward: false,
    maxCarryForwardDays: 5,
    carryForwardExpiryMonths: 6,
    noticeDaysRequired: 14,
    handoverRequired: true,
    requiresEvidence: false,
  });
  const [submittingEditPolicy, setSubmittingEditPolicy] = useState(false);

  const handleOpenEditPolicy = (policy) => {
    setEditingPolicy(policy);
    setEditPolicyForm({
      name: policy.name || '',
      category: policy.category || 'COMPANY_ENHANCED',
      defaultEntitlementDays: policy.defaultEntitlementDays ?? policy.statutoryFloorDays ?? 0,
      statutoryFloorDays: policy.statutoryFloorDays ?? 0,
      accrualMethod: policy.accrualMethod || 'MONTHLY_ACCRUAL',
      isPaid: policy.isPaid !== false,
      allowHalfDay: policy.allowHalfDay !== false,
      allowCarryForward: Boolean(policy.allowCarryForward),
      maxCarryForwardDays: policy.maxCarryForwardDays || 5,
      carryForwardExpiryMonths: policy.carryForwardExpiryMonths || 6,
      noticeDaysRequired: policy.noticeDaysRequired || 0,
      handoverRequired: Boolean(policy.handoverRequired),
      requiresEvidence: Boolean(policy.requiresEvidence),
    });
    setIsEditPolicyOpen(true);
  };

  const handleUpdatePolicy = async (e) => {
    e.preventDefault();
    if (!editingPolicy?.id) return;
    if (!editPolicyForm.name.trim()) {
      onShowToast?.('Policy name is required', 'error');
      return;
    }
    setSubmittingEditPolicy(true);
    try {
      const payload = {
        name: editPolicyForm.name.trim(),
        category: editPolicyForm.category,
        isPaid: Boolean(editPolicyForm.isPaid),
        allowHalfDay: Boolean(editPolicyForm.allowHalfDay),
        accrualMethod: editPolicyForm.accrualMethod,
        defaultEntitlementDays: Number(editPolicyForm.defaultEntitlementDays),
        statutoryFloorDays: Number(editPolicyForm.statutoryFloorDays || 0),
        allowCarryForward: Boolean(editPolicyForm.allowCarryForward),
        maxCarryForwardDays: editPolicyForm.allowCarryForward ? Number(editPolicyForm.maxCarryForwardDays) : 0,
        carryForwardExpiryMonths: editPolicyForm.allowCarryForward ? Number(editPolicyForm.carryForwardExpiryMonths) : 0,
        noticeDaysRequired: Number(editPolicyForm.noticeDaysRequired || 0),
        handoverRequired: Boolean(editPolicyForm.handoverRequired),
        requiresEvidence: Boolean(editPolicyForm.requiresEvidence),
      };
      const res = await apiFetch(`/api/v1/leave/types/${editingPolicy.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        onShowToast?.(`Policy "${payload.name}" updated successfully!`, 'success');
        setIsEditPolicyOpen(false);
        setEditingPolicy(null);
        onRefreshAll?.();
      } else {
        const err = await res.json().catch(() => ({}));
        onShowToast?.(err.error?.message || err.message || 'Failed to update policy', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message || 'Failed to update policy', 'error');
    } finally {
      setSubmittingEditPolicy(false);
    }
  };

  // Filtered Holidays from database
  const displayedHolidays = useMemo(() => {
    const yr = Number(holidayYear);
    return (holidays || [])
      .filter((h) => {
        const hYear = h.year || (h.date ? new Date(h.date).getFullYear() : null);
        return hYear === yr;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [holidays, holidayYear]);

  const handleCreateHoliday = async (e) => {
    e.preventDefault();
    if (!holidayForm.name.trim() || !holidayForm.date) {
      onShowToast?.('Holiday name and date are required', 'error');
      return;
    }
    setSubmittingHoliday(true);
    try {
      const res = await apiFetch('/api/v1/leave/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: holidayForm.name.trim(),
          date: holidayForm.date,
          isHalfDay: Boolean(holidayForm.isHalfDay),
          sourceReference: holidayForm.sourceReference || 'Kenya Gazette Notice / Firm Policy',
        }),
      });
      if (res.ok) {
        onShowToast?.(`Holiday "${holidayForm.name}" saved to database!`, 'success');
        setIsAddHolidayOpen(false);
        setHolidayForm({
          name: '',
          date: `${holidayYear}-01-01`,
          isHalfDay: false,
          sourceReference: 'Kenya Public Holidays Act / Gazette Notice',
        });
        onRefreshAll?.();
      } else {
        const err = await res.json().catch(() => ({}));
        onShowToast?.(err.error?.message || err.message || 'Failed to add holiday', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message || 'Failed to add holiday', 'error');
    } finally {
      setSubmittingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete the holiday "${name}" from the database?`)) return;
    setDeletingHolidayId(id);
    try {
      const res = await apiFetch(`/api/v1/leave/holidays/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onShowToast?.(`Holiday "${name}" deleted from database`, 'success');
        onRefreshAll?.();
      } else {
        const err = await res.json().catch(() => ({}));
        onShowToast?.(err.error?.message || err.message || 'Failed to delete holiday', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message || 'Failed to delete holiday', 'error');
    } finally {
      setDeletingHolidayId(null);
    }
  };

  const handleCreatePolicy = async (e) => {
    e.preventDefault();
    if (!policyForm.code.trim() || !policyForm.name.trim()) {
      onShowToast?.('Policy code and name are required', 'error');
      return;
    }
    setSubmittingPolicy(true);
    try {
      const payload = {
        code: policyForm.code.trim().toUpperCase(),
        name: policyForm.name.trim(),
        category: policyForm.category,
        isPaid: Boolean(policyForm.isPaid),
        allowHalfDay: Boolean(policyForm.allowHalfDay),
        accrualMethod: policyForm.accrualMethod,
        defaultEntitlementDays: Number(policyForm.defaultEntitlementDays),
        statutoryFloorDays: Number(policyForm.statutoryFloorDays || 0),
        allowCarryForward: Boolean(policyForm.allowCarryForward),
        maxCarryForwardDays: policyForm.allowCarryForward ? Number(policyForm.maxCarryForwardDays) : 0,
        carryForwardExpiryMonths: policyForm.allowCarryForward ? Number(policyForm.carryForwardExpiryMonths) : 0,
        noticeDaysRequired: Number(policyForm.noticeDaysRequired || 0),
        handoverRequired: Boolean(policyForm.handoverRequired),
        requiresEvidence: Boolean(policyForm.requiresEvidence),
        decisionReference: 'HR Configured Policy',
      };
      const res = await apiFetch('/api/v1/leave/types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        onShowToast?.(`Policy "${payload.name}" drafted successfully in database!`, 'success');
        setIsAddPolicyOpen(false);
        setPolicyForm({
          code: '',
          name: '',
          category: 'COMPANY_ENHANCED',
          defaultEntitlementDays: 21,
          statutoryFloorDays: 0,
          accrualMethod: 'MONTHLY_ACCRUAL',
          isPaid: true,
          allowHalfDay: true,
          allowCarryForward: false,
          maxCarryForwardDays: 5,
          carryForwardExpiryMonths: 6,
          noticeDaysRequired: 14,
          handoverRequired: true,
          requiresEvidence: false,
        });
        onRefreshAll?.();
      } else {
        const err = await res.json().catch(() => ({}));
        onShowToast?.(err.error?.message || err.message || 'Failed to draft policy', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message || 'Failed to draft policy', 'error');
    } finally {
      setSubmittingPolicy(false);
    }
  };

  // Team availability / on-leave data
  const [teamAvailability, setTeamAvailability] = useState([]);
  const [loadingAvailability, setLoadingAvailability] = useState(false);

  // Calendar month state
  const [currentMonth, setCurrentMonth] = useState(new Date(2026, 10, 1)); // Nov 2026 default

  // Fetch team availability
  useEffect(() => {
    if (topTab === 'team' && teamSubTab === 'onleave') {
      loadTeamAvailability();
    }
  }, [topTab, teamSubTab]);

  const loadTeamAvailability = async () => {
    try {
      setLoadingAvailability(true);
      const res = await apiFetch('/api/v1/leave/team-availability');
      if (res.ok && res.data) {
        setTeamAvailability(res.data.records || []);
      }
    } catch (err) {
      console.error('Failed to load team availability', err);
    } finally {
      setLoadingAvailability(false);
    }
  };

  // KPI Calculations
  const currentYear = new Date().getFullYear();
  const myEmpId = currentUser?.employeeId;

  const myBalances = useMemo(() => {
    if (!myEmpId) return leaveBalances;
    return leaveBalances.filter((b) => b.employeeId === myEmpId);
  }, [leaveBalances, myEmpId]);

  const totalBookedThisYear = useMemo(() => {
    return myBalances.reduce((acc, b) => acc + (Number(b.usedDays) || 0), 0);
  }, [myBalances]);

  const myRequests = useMemo(() => {
    if (!myEmpId) return leaveRequests;
    return leaveRequests.filter((r) => r.employeeId === myEmpId);
  }, [leaveRequests, myEmpId]);

  const teamRequests = useMemo(() => {
    if (!isPrivileged) return [];
    return leaveRequests.filter((r) => r.status === 'PENDING_APPROVAL');
  }, [leaveRequests, isPrivileged]);

  // Filtered requests list
  const filteredMyRequests = useMemo(() => {
    return myRequests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (leaveTypeFilter !== 'ALL' && r.leaveType?.code !== leaveTypeFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const reasonMatch = (r.reason || '').toLowerCase().includes(q);
        const typeMatch = (r.leaveType?.name || '').toLowerCase().includes(q);
        if (!reasonMatch && !typeMatch) return false;
      }
      return true;
    });
  }, [myRequests, statusFilter, leaveTypeFilter, searchQuery]);

  // Export Requests to CSV
  const handleExportRequestsCsv = () => {
    if (!filteredMyRequests || filteredMyRequests.length === 0) {
      onShowToast?.('No leave requests to export', 'info');
      return;
    }
    const headers = ['Request Number', 'Leave Type', 'Start Date', 'End Date', 'Days Deducted', 'Status', 'Reason'];
    const rows = filteredMyRequests.map((r) => [
      r.requestNumber || r.id,
      r.leaveType?.name || r.leaveTypeCode || '',
      r.startDate ? new Date(r.startDate).toISOString().slice(0, 10) : '',
      r.endDate ? new Date(r.endDate).toISOString().slice(0, 10) : '',
      r.workingDaysDeducted ?? r.calendarDays ?? 0,
      r.status,
      `"${(r.reason || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Ndakala_Leave_Requests_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('Leave requests exported successfully to CSV', 'success');
  };

  // Direct vs All Reportees
  const filteredReportees = useMemo(() => {
    return employees.filter((e) => {
      if (teamSearch) {
        const q = teamSearch.toLowerCase();
        const name = `${e.firstName} ${e.lastName}`.toLowerCase();
        const num = (e.employeeNumber || '').toLowerCase();
        const dept = (e.department?.name || '').toLowerCase();
        if (!name.includes(q) && !num.includes(q) && !dept.includes(q)) return false;
      }
      if (reporteesScope === 'direct') {
        return e.managerId === myEmpId || !e.managerId; // direct or root
      }
      return true;
    });
  }, [employees, teamSearch, reporteesScope, myEmpId]);

  // Handle Cancel Leave
  const handleCancelRequest = async (requestId) => {
    if (!window.confirm('Are you sure you want to cancel this leave request?')) return;
    try {
      const res = await apiFetch(`/api/v1/leave/requests/${requestId}/cancel`, {
        method: 'post',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled by employee from Leave Tracker' }),
      });
      if (res.ok) {
        onShowToast?.('Leave request cancelled successfully', 'success');
        onRefreshAll?.();
      } else {
        onShowToast?.(res.error?.message || 'Failed to cancel leave', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message, 'error');
    }
  };

  // Handle Approve / Reject
  const handleReviewRequest = async (requestId, decision) => {
    try {
      const res = await apiFetch(`/api/v1/leave/requests/${requestId}/review`, {
        method: 'post',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          reviewNotes: `${decision === 'APPROVE' ? 'Approved' : 'Rejected'} via Leave Tracker`,
        }),
      });
      if (res.ok) {
        onShowToast?.(`Request ${decision.toLowerCase()}d successfully`, 'success');
        onRefreshAll?.();
      } else {
        onShowToast?.(res.error?.message || 'Review failed', 'error');
      }
    } catch (err) {
      onShowToast?.(err.message, 'error');
    }
  };

  // Calendar day generator for currentMonth
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sun
    const totalDays = new Date(year, month + 1, 0).getDate();

    const days = [];
    for (let i = 0; i < firstDayIndex; i++) {
      days.push({ dayNumber: null, isCurrentMonth: false });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dObj = new Date(year, month, d);
      const isWeekend = dObj.getDay() === 0 || dObj.getDay() === 6;
      const ymd = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const holidayMatch = holidays.find((h) => (h.date || '').slice(0, 10) === ymd);
      const leaveMatch = myRequests.find((r) => {
        if (r.status !== 'APPROVED') return false;
        const s = (r.startDate || '').slice(0, 10);
        const e = (r.endDate || '').slice(0, 10);
        return ymd >= s && ymd <= e;
      });

      days.push({
        dayNumber: d,
        date: dObj,
        ymd,
        isWeekend,
        isCurrentMonth: true,
        holiday: holidayMatch,
        leave: leaveMatch,
      });
    }
    return days;
  }, [currentMonth, holidays, myRequests]);

  return (
    <div className="flex flex-col h-full bg-[#f8fafc] text-slate-800">
      {/* ===================== Top Navigation Bar (Zoho People 5.0) ===================== */}
      <div className="h-12 bg-white border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0 select-none shadow-xs gap-4 overflow-x-auto">
        {/* Module Title & Main Sub-Tabs */}
        <div className="flex items-center space-x-4 sm:space-x-6 shrink-0">
          <div className="flex items-center space-x-2 text-emerald-600 font-bold text-sm shrink-0">
            <Umbrella className="w-5 h-5" />
            <span className="text-slate-900 tracking-tight">Leave Tracker</span>
          </div>

          <div className="flex items-center space-x-1 border-l border-slate-200 pl-4 sm:pl-6 h-7 shrink-0">
            {[
              { id: 'mydata', label: 'My Data' },
              ...(canViewTeam ? [{ id: 'team', label: 'Team' }] : []),
              { id: 'holidays', label: 'Holidays' },
              { id: 'policies', label: 'Leave Policy' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTopTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  topTab === tab.id
                    ? 'bg-blue-50 text-[#0088ff]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Global Toolbar Actions */}
        <div className="flex items-center space-x-2 shrink-0">
          {/* Customize Balance (Admin tool) */}
          {canCustomizeBalance && (
            <button
              onClick={() => setIsCustomizeBalanceOpen(true)}
              className="px-3 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5 text-teal-600" />
              <span>Customize Balance</span>
            </button>
          )}

          {/* Primary Action: Apply Leave */}
          <button
            onClick={() => setIsApplyDrawerOpen(true)}
            className="px-3.5 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded-lg text-xs font-medium shadow-2xs transition-all flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Apply Leave</span>
          </button>
        </div>
      </div>

      {/* ===================== Secondary Sub-Tab Bar ===================== */}
      <div className="h-10 bg-white border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center space-x-6 text-xs">
          {topTab === 'mydata' && (
            <>
              {[
                { id: 'summary', label: 'Leave Summary' },
                { id: 'requests', label: `Leave Requests (${myRequests.length})` },
                { id: 'shift', label: 'Shift' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setMySubTab(s.id)}
                  className={`py-2 border-b-2 font-medium transition-colors ${
                    mySubTab === s.id
                      ? 'border-[#0088ff] text-[#0088ff]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </>
          )}

          {topTab === 'team' && (
            <>
              {[
                { id: 'reportees', label: 'Reportees' },
                { id: 'onleave', label: 'On Leave' },
                { id: 'teamrequests', label: `Leave Requests (${teamRequests.length})` },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setTeamSubTab(s.id)}
                  className={`py-2 border-b-2 font-medium transition-colors ${
                    teamSubTab === s.id
                      ? 'border-[#0088ff] text-[#0088ff]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </>
          )}

          {topTab === 'holidays' && (
            <span className="py-2 text-slate-700 font-medium">
              Holidays ({holidayYear})
            </span>
          )}

          {topTab === 'policies' && (
            <span className="py-2 text-slate-700 font-medium">
              Leave Policy
            </span>
          )}
        </div>

        {/* Sub-bar contextual controls */}
        {topTab === 'mydata' && mySubTab === 'summary' && (
          <div className="flex items-center space-x-3">
            {/* View Switcher: List View | Calendar View */}
            <div className="flex items-center border border-slate-200 rounded-lg p-0.5 bg-slate-50 text-[11px]">
              <button
                onClick={() => setSummaryMode('list')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  summaryMode === 'list'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                List View
              </button>
              <button
                onClick={() => setSummaryMode('calendar')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  summaryMode === 'calendar'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Calendar View
              </button>
            </div>

            {/* Calendar Sync & Export */}
            <button
              onClick={() => setIsCalendarSyncOpen(true)}
              className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Calendar Sync</span>
            </button>
          </div>
        )}

        {topTab === 'team' && teamSubTab === 'reportees' && (
          <div className="flex items-center space-x-3">
            {/* Direct vs All Reportees toggle */}
            <div className="flex items-center border border-slate-200 rounded-lg p-0.5 bg-slate-50 text-[11px]">
              <button
                onClick={() => setReporteesScope('direct')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  reporteesScope === 'direct'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Direct ({employees.filter((e) => e.managerId === myEmpId).length || 4})
              </button>
              <button
                onClick={() => setReporteesScope('all')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  reporteesScope === 'all'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                All ({employees.length || 19})
              </button>
            </div>

            {/* Grid vs List View */}
            <div className="flex items-center border border-slate-200 rounded-lg p-0.5 bg-slate-50 text-[11px]">
              <button
                onClick={() => setReporteesView('grid')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  reporteesView === 'grid'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Grid
              </button>
              <button
                onClick={() => setReporteesView('list')}
                className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                  reporteesView === 'list'
                    ? 'bg-white shadow-xs text-slate-800 font-semibold'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                List
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===================== Main Content Body ===================== */}
      <div className="flex-1 overflow-y-auto p-6">
        {/* ============================================================== */}
        {/* TAB 1: MY DATA -> LEAVE SUMMARY                                */}
        {/* ============================================================== */}
        {topTab === 'mydata' && mySubTab === 'summary' && (
          <div className="space-y-6 max-w-7xl mx-auto">
            {/* Top KPI Banner (Zoho People Strip) */}
            <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex items-center justify-between shadow-xs">
              <div className="flex items-center space-x-6 text-xs text-slate-600">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  Leave booked this year :{' '}
                  <strong className="text-slate-900 font-bold">{totalBookedThisYear} day(s)</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  Absent : <strong className="text-slate-900 font-bold">0 day(s)</strong>
                </span>
              </div>

              {/* Date Period Selector */}
              <div className="flex items-center space-x-2 text-xs font-semibold text-slate-700 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>01-Jan-{currentYear} – 31-Dec-{currentYear}</span>
              </div>
            </div>

            {/* LIST VIEW MODE */}
            {summaryMode === 'list' && (
              <>
                {/* Leave Balances Grid */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Leave Balances ({myBalances.length})
                    </h3>
                  </div>

                  {myBalances.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs">
                      <Umbrella className="w-10 h-10 mx-auto text-slate-300 mb-3" />
                      <h4 className="text-sm font-bold text-slate-800">No Leave Policies Assigned</h4>
                      <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                        Use the <strong>Customize Balance</strong> tool or configure standard policies
                        in Settings to assign entitlements.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {myBalances.map((bal) => {
                        const type = bal.leaveType || {};
                        const closing = Number(bal.closingBalance) || 0;
                        const entitled = Number(bal.entitledDays) || 0;
                        const used = Number(bal.usedDays) || 0;
                        const pct = entitled > 0 ? Math.min(100, Math.round((used / entitled) * 100)) : 0;

                        return (
                          <div
                            key={bal.id}
                            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-bold text-slate-800 truncate">
                                  {type.name || 'Leave Type'}
                                </span>
                                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                  {type.code || 'LVE'}
                                </span>
                              </div>

                              {/* Available Balance Counter */}
                              <div className="flex items-baseline space-x-1.5 mb-4">
                                <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                                  {closing}
                                </span>
                                <span className="text-xs font-medium text-slate-500">
                                  days available
                                </span>
                              </div>

                              {/* Progress Bar */}
                              <div className="w-full bg-slate-100 rounded-full h-1.5 mb-4 overflow-hidden">
                                <div
                                  className="bg-[#0088ff] h-1.5 rounded-full transition-all duration-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>

                            {/* Stat Breakdown Grid */}
                            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
                              <div>
                                <p className="text-[10px] text-slate-400 font-medium">Entitled</p>
                                <p className="text-xs font-bold text-slate-700 mt-0.5">{entitled}</p>
                              </div>
                              <div>
                                <p className="text-[10px] text-slate-400 font-medium">Taken</p>
                                <p className="text-xs font-bold text-amber-600 mt-0.5">{used}</p>
                              </div>
                              <div>
                                <p className="text-[10px] text-slate-400 font-medium">Balance</p>
                                <p className="text-xs font-bold text-emerald-600 mt-0.5">{closing}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Bradford Factor Health Score (Zoho People Feature) */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center space-x-3">
                    <span className="w-8 h-8 rounded-lg bg-blue-500 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                      B
                    </span>
                    <div className="flex items-center space-x-2">
                      <h4 className="text-xs font-bold text-slate-800">Bradford Score: 0</h4>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Normal
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => onShowToast?.('Bradford Factor Score: 0 (Normal)', 'info')}
                    className="text-xs font-medium text-[#0088ff] hover:underline whitespace-nowrap"
                  >
                    View Details →
                  </button>
                </div>
              </>
            )}

            {/* CALENDAR VIEW MODE */}
            {summaryMode === 'calendar' && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
                {/* Calendar Month Header */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center space-x-3">
                    <h3 className="text-sm font-bold text-slate-800">
                      {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                    </h3>
                    <div className="flex items-center space-x-1">
                      <button
                        onClick={() =>
                          setCurrentMonth(
                            new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
                          )
                        }
                        className="p-1 rounded hover:bg-slate-100 text-slate-600"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          setCurrentMonth(
                            new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
                          )
                        }
                        className="p-1 rounded hover:bg-slate-100 text-slate-600"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center space-x-4 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-300" />
                      Approved Leave
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="w-3 h-3 rounded bg-purple-100 border border-purple-300" />
                      Public Holiday
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="w-3 h-3 rounded bg-slate-100 border border-slate-200" />
                      Weekend
                    </span>
                  </div>
                </div>

                {/* Day of Week Headers */}
                <div className="grid grid-cols-7 gap-px bg-slate-200 rounded-lg overflow-hidden border border-slate-200">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div
                      key={d}
                      className="bg-slate-50 py-2 text-center text-[11px] font-bold text-slate-600 uppercase tracking-wider"
                    >
                      {d}
                    </div>
                  ))}

                  {/* Day Cells */}
                  {calendarDays.map((cell, idx) => (
                    <div
                      key={idx}
                      className={`min-h-[90px] p-2 flex flex-col justify-between ${
                        !cell.isCurrentMonth
                          ? 'bg-slate-50/50'
                          : cell.isWeekend
                          ? 'bg-slate-50/70'
                          : 'bg-white'
                      }`}
                    >
                      {cell.dayNumber && (
                        <>
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-semibold ${
                                cell.isWeekend ? 'text-slate-400' : 'text-slate-700'
                              }`}
                            >
                              {cell.dayNumber}
                            </span>
                          </div>

                          {/* Holiday Badge */}
                          {cell.holiday && (
                            <div className="mt-1 p-1 rounded bg-purple-50 border border-purple-200 text-[10px] text-purple-700 font-medium leading-tight truncate">
                              🇰🇪 {cell.holiday.name}
                            </div>
                          )}

                          {/* Leave Block */}
                          {cell.leave && (
                            <div className="mt-1 p-1 rounded bg-emerald-50 border border-emerald-200 text-[10px] text-emerald-800 font-medium leading-tight truncate">
                              ✓ {cell.leave.leaveType?.name || 'Leave'}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 1: MY DATA -> LEAVE REQUESTS TABLE                         */}
        {/* ============================================================== */}
        {topTab === 'mydata' && mySubTab === 'requests' && (
          <div className="space-y-4 max-w-7xl mx-auto">
            {/* Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between shadow-xs">
              <div className="flex items-center space-x-3 flex-1">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by reason or leave type..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-8 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0088ff]"
                  />
                </div>

                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-[#0088ff]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>

                {/* Leave Type Filter */}
                <select
                  value={leaveTypeFilter}
                  onChange={(e) => setLeaveTypeFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-[#0088ff]"
                >
                  <option value="ALL">All Leave Types</option>
                  {effectiveLeaveTypes.map((t) => (
                    <option key={t.id || t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={handleExportRequestsCsv}
                  className="px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
              </div>
            </div>

            {/* Requests Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">From</th>
                    <th className="py-3 px-4">To</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Applied On</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMyRequests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        No leave requests found matching filters.
                      </td>
                    </tr>
                  ) : (
                    filteredMyRequests.map((req) => {
                      const sDate = (req.startDate || '').slice(0, 10);
                      const eDate = (req.endDate || '').slice(0, 10);
                      const appliedDate = (req.createdAt || req.appliedAt || '').slice(0, 10);

                      let badgeClass = 'bg-slate-100 text-slate-700';
                      if (req.status === 'APPROVED') badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                      if (req.status === 'PENDING_APPROVAL') badgeClass = 'bg-amber-50 text-amber-700 border-amber-200';
                      if (req.status === 'REJECTED') badgeClass = 'bg-rose-50 text-rose-700 border-rose-200';

                      return (
                        <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-800">
                            {req.leaveType?.name || 'Leave'}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{sDate}</td>
                          <td className="py-3 px-4 text-slate-600">{eDate}</td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-800">
                              {req.netWorkingDays || 1} day(s)
                            </span>
                            {req.isHalfDay && (
                              <span className="ml-1 text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                                {req.halfDayType === 'MORNING' ? 'Session 1' : 'Session 2'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                              {req.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={req.reason}>
                            {req.reason || '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-500">{appliedDate}</td>
                          <td className="py-3 px-4 text-right">
                            {req.status === 'PENDING_APPROVAL' && (
                              <button
                                onClick={() => handleCancelRequest(req.id)}
                                className="text-xs text-rose-600 hover:text-rose-800 font-medium hover:underline"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 1: MY DATA -> SHIFT                                        */}
        {/* ============================================================== */}
        {topTab === 'mydata' && mySubTab === 'shift' && (
          <div className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Work Shift Schedule</h3>
              <p className="text-xs text-slate-500">
                Official working hours and statutory rest periods under Ndakala HR policy.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-7 gap-3 pt-2">
              {[
                { day: 'Monday', shift: 'General Shift', hours: '08:30 – 17:30', status: 'Workday' },
                { day: 'Tuesday', shift: 'General Shift', hours: '08:30 – 17:30', status: 'Workday' },
                { day: 'Wednesday', shift: 'General Shift', hours: '08:30 – 17:30', status: 'Workday' },
                { day: 'Thursday', shift: 'General Shift', hours: '08:30 – 17:30', status: 'Workday' },
                { day: 'Friday', shift: 'General Shift', hours: '08:30 – 17:30', status: 'Workday' },
                { day: 'Saturday', shift: 'Weekend Off', hours: '—', status: 'Rest Day' },
                { day: 'Sunday', shift: 'Weekend Off', hours: '—', status: 'Rest Day' },
              ].map((s) => (
                <div
                  key={s.day}
                  className={`p-3 rounded-xl border text-center ${
                    s.status === 'Workday'
                      ? 'border-blue-200 bg-blue-50/40 text-blue-900'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  <p className="text-xs font-bold">{s.day}</p>
                  <p className="text-[11px] font-semibold mt-1">{s.shift}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">{s.hours}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: TEAM -> REPORTEES                                       */}
        {/* ============================================================== */}
        {topTab === 'team' && teamSubTab === 'reportees' && (
          <div className="space-y-4 max-w-7xl mx-auto">
            {/* Search bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between shadow-xs">
              <div className="relative w-80">
                <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search reportees by name, number, or department..."
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0088ff]"
                />
              </div>

              <span className="text-xs text-slate-500 font-medium">
                Showing {filteredReportees.length} team member(s)
              </span>
            </div>

            {/* Grid View */}
            {reporteesView === 'grid' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredReportees.map((emp) => (
                  <div
                    key={emp.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center space-x-3 mb-3">
                        <div className="w-10 h-10 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center font-bold text-xs text-[#0088ff]">
                          {emp.firstName?.[0]}
                          {emp.lastName?.[0]}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-slate-900 truncate">
                            {emp.firstName} {emp.lastName}
                          </h4>
                          <p className="text-[10px] text-slate-500 truncate">
                            {emp.employeeNumber} • {emp.department?.name || 'Advisory'}
                          </p>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 text-[11px] mb-3">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Leave booked:</span>
                          <span className="font-bold text-slate-800">
                            {emp.leaveBookedThisYear || 0} days
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Current Shift:</span>
                          <span className="font-medium text-slate-700">General (08:30–17:30)</span>
                        </div>
                      </div>
                    </div>

                    {canCustomizeBalance && (
                      <button
                        onClick={() => setIsCustomizeBalanceOpen(true)}
                        className="w-full py-1.5 border border-slate-200 hover:border-blue-400 text-[#0088ff] bg-blue-50/50 hover:bg-blue-50 rounded-lg text-xs font-medium transition-colors"
                      >
                        Customize Balance
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* List View */}
            {reporteesView === 'list' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Number</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Leave Booked</th>
                      <th className="py-3 px-4">Shift</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredReportees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {emp.firstName} {emp.lastName}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{emp.employeeNumber}</td>
                        <td className="py-3 px-4 text-slate-600">{emp.department?.name || '—'}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {emp.leaveBookedThisYear || 0} days
                        </td>
                        <td className="py-3 px-4 text-slate-600">General Shift (08:30–17:30)</td>
                        <td className="py-3 px-4 text-right">
                          {canCustomizeBalance && (
                            <button
                              onClick={() => setIsCustomizeBalanceOpen(true)}
                              className="text-xs text-[#0088ff] hover:text-blue-800 font-medium hover:underline"
                            >
                              Customize Balance
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: TEAM -> ON LEAVE AVAILABILITY HEATMAP                   */}
        {/* ============================================================== */}
        {topTab === 'team' && teamSubTab === 'onleave' && (
          <div className="space-y-4 max-w-7xl mx-auto">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Team Availability & On Leave Heatmap</h3>
                  <p className="text-xs text-slate-500">
                    Gantt timeline showing team members on leave this week to prevent client engagement gaps.
                  </p>
                </div>
                <button
                  onClick={loadTeamAvailability}
                  className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-medium flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAvailability ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {teamAvailability.length === 0 ? (
                <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  <CheckCircle className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
                  <p className="text-xs font-semibold text-slate-700">No team members on leave this week</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">100% full workforce availability active</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {teamAvailability.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center space-x-3">
                        <span className="w-8 h-8 rounded-full bg-emerald-200 text-emerald-800 font-bold flex items-center justify-center text-[11px]">
                          {rec.employee?.firstName?.[0]}
                          {rec.employee?.lastName?.[0]}
                        </span>
                        <div>
                          <p className="font-bold text-emerald-950">
                            {rec.employee?.firstName} {rec.employee?.lastName}
                          </p>
                          <p className="text-[10px] text-emerald-700">
                            {rec.leaveType?.name} • {(rec.startDate || '').slice(0, 10)} to{' '}
                            {(rec.endDate || '').slice(0, 10)}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 bg-white text-emerald-800 font-bold rounded-lg border border-emerald-300 text-[10px]">
                        ON LEAVE
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: TEAM -> TEAM LEAVE REQUESTS                             */}
        {/* ============================================================== */}
        {topTab === 'team' && teamSubTab === 'teamrequests' && (
          <div className="space-y-4 max-w-7xl mx-auto">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Pending Team Leave Approvals ({teamRequests.length})
                </h3>
              </div>

              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4">Working Days</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right">Review Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {teamRequests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        No pending team leave requests awaiting review.
                      </td>
                    </tr>
                  ) : (
                    teamRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {req.employee?.firstName} {req.employee?.lastName}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{req.leaveType?.name}</td>
                        <td className="py-3 px-4 text-slate-600">
                          {(req.startDate || '').slice(0, 10)} to {(req.endDate || '').slice(0, 10)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {req.netWorkingDays || 1} day(s)
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{req.reason || '—'}</td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            onClick={() => handleReviewRequest(req.id, 'APPROVE')}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-medium"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => handleReviewRequest(req.id, 'REJECT')}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-medium"
                          >
                            Reject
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

        {/* ============================================================== */}
        {/* TAB 3: HOLIDAYS (Zoho People 5.0 Enterprise View) */}
        {/* ============================================================== */}
        {topTab === 'holidays' && (
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Holidays ({holidayYear})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Public holidays and company observances for the calendar year.
                  </p>
                </div>

                <div className="flex items-center space-x-3 shrink-0">
                  {/* Year Selector */}
                  <select
                    value={holidayYear}
                    onChange={(e) => setHolidayYear(Number(e.target.value))}
                    aria-label="Filter holidays by calendar year"
                    className="text-xs font-semibold px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {[2024, 2025, 2026, 2027].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  {/* Add Holiday Button - Restricted to HR Admin */}
                  {canManageHolidays && (
                    <button
                      onClick={() => setIsAddHolidayOpen(true)}
                      className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#0088ff] hover:bg-blue-600 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Holiday</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Holiday Cards Grid */}
              {displayedHolidays.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">No holidays scheduled for {holidayYear}</p>
                  {canManageHolidays && (
                    <button
                      onClick={() => setIsAddHolidayOpen(true)}
                      className="mt-4 inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Holiday</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {displayedHolidays.map((h) => {
                    const d = new Date(h.date);
                    const dayName = isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'long' });
                    const formattedDate = isNaN(d.getTime())
                      ? h.date
                      : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

                    return (
                      <div
                        key={h.id || h.name}
                        className="group p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between hover:bg-slate-100/70 hover:border-slate-300 transition-all shadow-2xs"
                      >
                        <div className="flex-1 min-w-0 pr-2">
                          <div className="flex items-center space-x-1.5">
                            <h4 className="text-xs font-bold text-slate-800 truncate">{h.name}</h4>
                            {h.isHalfDay && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded">
                                Half-Day
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{dayName}</p>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0">
                          <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 shadow-2xs whitespace-nowrap">
                            {formattedDate}
                          </span>

                          {canManageHolidays && h.id && (
                            <button
                              onClick={() => handleDeleteHoliday(h.id, h.name)}
                              disabled={deletingHolidayId === h.id}
                              title="Delete Holiday"
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: LEAVE POLICIES & ACCRUAL RULES (Zoho People 5.0 Enterprise) */}
        {/* ============================================================== */}
        {topTab === 'policies' && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Leave Policy
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Entitlements, accrual methods, carry-forward, and notice requirements across all leave types.
                  </p>
                </div>

                {canManagePolicies && (
                  <button
                    onClick={() => setIsAddPolicyOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#0088ff] hover:bg-blue-600 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Policy</span>
                  </button>
                )}
              </div>

              {/* Policies Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Leave Type</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Entitlement</th>
                      <th className="py-3 px-3">Accrual Method</th>
                      <th className="py-3 px-3">Carry Forward</th>
                      <th className="py-3 px-3">Notice Req.</th>
                      <th className="py-3 px-3">Handover</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      {canManagePolicies && <th className="py-3 px-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {effectiveLeaveTypes.map((t) => (
                      <tr key={t.id || t.code} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            <div>
                              <p className="font-bold text-slate-900">{t.name}</p>
                              <p className="text-[10px] font-mono text-slate-400">{t.code}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              t.category === 'STATUTORY'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-purple-50 text-purple-700 border border-purple-200'
                            }`}
                          >
                            {t.category || 'COMPANY_ENHANCED'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-slate-800">
                            {t.defaultEntitlementDays ?? t.statutoryFloorDays ?? 0}
                          </span>{' '}
                          <span className="text-slate-500 text-[11px]">days/yr</span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="text-slate-700 font-medium">
                            {t.accrualMethod === 'MONTHLY_ACCRUAL'
                              ? 'Monthly Accrual'
                              : t.accrualMethod === 'ANNUAL_FRONTLOAD'
                              ? 'Annual Frontload'
                              : t.accrualMethod || 'None'}
                          </span>
                          <p className="text-[10px] text-slate-400">
                            {t.isPaid ? 'Fully Paid' : 'Unpaid'} • {t.allowHalfDay ? 'Half-Day OK' : 'Full-Day Only'}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          {t.allowCarryForward ? (
                            <span className="text-emerald-700 font-medium">
                              Max {t.maxCarryForwardDays || 0}d ({t.carryForwardExpiryMonths || 6}m expiry)
                            </span>
                          ) : (
                            <span className="text-slate-400">No Carry-Over</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          {t.noticeDaysRequired ? `${t.noticeDaysRequired} days` : 'Immediate'}
                        </td>
                        <td className="py-3 px-3">
                          {t.handoverRequired ? (
                            <span className="text-blue-700 font-medium">Mandatory</span>
                          ) : (
                            <span className="text-slate-400">Exempt</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              t.isActive !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {t.isActive !== false ? 'Active' : 'Draft'}
                          </span>
                        </td>
                        {canManagePolicies && (
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => handleOpenEditPolicy(t)}
                              className="px-2.5 py-1 text-xs font-medium text-[#0088ff] hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                            >
                              Edit
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===================== Slide-Out Apply Leave Drawer ===================== */}
      <ApplyLeaveDrawer
        isOpen={isApplyDrawerOpen}
        onClose={() => setIsApplyDrawerOpen(false)}
        currentUser={currentUser}
        employees={employees}
        leaveTypes={effectiveLeaveTypes}
        leaveBalances={myBalances}
        apiFetch={apiFetch}
        onSubmitted={() => {
          onShowToast?.('Leave request submitted successfully', 'success');
          onRefreshAll?.();
        }}
      />

      {/* ===================== Customize Balance Modal ===================== */}
      <CustomizeBalanceModal
        isOpen={isCustomizeBalanceOpen}
        onClose={() => setIsCustomizeBalanceOpen(false)}
        employees={employees}
        leaveTypes={effectiveLeaveTypes}
        leaveBalances={leaveBalances}
        apiFetch={apiFetch}
        onSaved={() => {
          onShowToast?.('Leave balance customized and ledger updated', 'success');
          onRefreshAll?.();
        }}
      />

      {/* ===================== Calendar Sync Modal (Zoho People Parity) ===================== */}
      {isCalendarSyncOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setIsCalendarSyncOpen(false)}
          />
          <div className="relative z-50 w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Calendar Sync</h3>
              <button
                onClick={() => setIsCalendarSyncOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Choose external calendar service to automatically sync approved leave and holiday schedules.
            </p>
            <div className="space-y-2 pt-1">
              <button
                onClick={() => {
                  setIsCalendarSyncOpen(false);
                  onShowToast?.('Microsoft 365 calendar sync enabled', 'success');
                }}
                className="w-full p-3 border border-slate-200 rounded-xl flex items-center justify-between hover:bg-slate-50 transition-colors text-xs font-semibold text-slate-700"
              >
                <span>Microsoft 365 / Outlook</span>
                <span className="text-[10px] text-blue-600 font-bold bg-blue-50 px-2 py-0.5 rounded">Active</span>
              </button>
              <button
                onClick={() => {
                  setIsCalendarSyncOpen(false);
                  onShowToast?.('Google Calendar integration ready', 'info');
                }}
                className="w-full p-3 border border-slate-200 rounded-xl flex items-center justify-between hover:bg-slate-50 transition-colors text-xs font-semibold text-slate-700"
              >
                <span>Google Calendar</span>
                <span className="text-[10px] text-slate-400">Connect</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== Add Holiday Modal (Database-Backed) ===================== */}
      {isAddHolidayOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <span className="text-xl">🇰🇪</span>
                <h3 className="text-sm font-bold text-slate-900">Add Public / Firm Holiday</h3>
              </div>
              <button
                onClick={() => setIsAddHolidayOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateHoliday} className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Holiday Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Eid al-Fitr, Utamaduni Day, Firm Sports Day"
                  value={holidayForm.name}
                  onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Holiday Date *</label>
                <input
                  type="date"
                  required
                  value={holidayForm.date}
                  onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Legal Reference / Authority *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Kenya Public Holidays Act / Gazette Notice Vol. CXXVIII"
                  value={holidayForm.sourceReference}
                  onChange={(e) => setHolidayForm({ ...holidayForm, sourceReference: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="holidayHalfDay"
                  checked={holidayForm.isHalfDay}
                  onChange={(e) => setHolidayForm({ ...holidayForm, isHalfDay: e.target.checked })}
                  className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                />
                <label htmlFor="holidayHalfDay" className="text-xs font-medium text-slate-700">
                  Half-Day Holiday (Only 0.5 day deducted/excluded)
                </label>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddHolidayOpen(false)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingHoliday}
                  className="px-4 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-xs"
                >
                  {submittingHoliday ? 'Saving to Database...' : 'Save Holiday'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== Draft Leave Policy Modal (Database-Backed) ===================== */}
      {isAddPolicyOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Draft New Leave Policy</h3>
              </div>
              <button
                onClick={() => setIsAddPolicyOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePolicy} className="space-y-4 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Policy Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SABBATICAL"
                    value={policyForm.code}
                    onChange={(e) => setPolicyForm({ ...policyForm, code: e.target.value.toUpperCase() })}
                    className="w-full text-xs font-mono uppercase px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Display Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sabbatical Leave"
                    value={policyForm.name}
                    onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={policyForm.category}
                    onChange={(e) => setPolicyForm({ ...policyForm, category: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="STATUTORY">Statutory (Kenya Law)</option>
                    <option value="COMPANY_ENHANCED">Company Enhanced</option>
                    <option value="OPERATIONAL">Operational / Special</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Accrual Method</label>
                  <select
                    value={policyForm.accrualMethod}
                    onChange={(e) => setPolicyForm({ ...policyForm, accrualMethod: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="MONTHLY_ACCRUAL">Monthly Accrual</option>
                    <option value="ANNUAL_FRONTLOAD">Annual Frontload</option>
                    <option value="SERVICE_TIERED">Service Tiered</option>
                    <option value="NONE">None (Ad-Hoc / Discretionary)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Entitlement (Days/Year) *</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={policyForm.defaultEntitlementDays}
                    onChange={(e) => setPolicyForm({ ...policyForm, defaultEntitlementDays: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Statutory Floor (Days)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={policyForm.statutoryFloorDays}
                    onChange={(e) => setPolicyForm({ ...policyForm, statutoryFloorDays: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Notice Days Required</label>
                  <input
                    type="number"
                    min="0"
                    value={policyForm.noticeDaysRequired}
                    onChange={(e) => setPolicyForm({ ...policyForm, noticeDaysRequired: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="flex items-center space-x-2 text-xs font-medium text-slate-700 py-2">
                    <input
                      type="checkbox"
                      checked={policyForm.isPaid}
                      onChange={(e) => setPolicyForm({ ...policyForm, isPaid: e.target.checked })}
                      className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                    />
                    <span>Paid Leave</span>
                  </label>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <label className="flex items-center space-x-2 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={policyForm.allowCarryForward}
                    onChange={(e) => setPolicyForm({ ...policyForm, allowCarryForward: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>Allow Carry-Forward to Next Year</span>
                </label>
                {policyForm.allowCarryForward && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Max Carry Days</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={policyForm.maxCarryForwardDays}
                        onChange={(e) => setPolicyForm({ ...policyForm, maxCarryForwardDays: e.target.value })}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Expiry (Months)</label>
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={policyForm.carryForwardExpiryMonths}
                        onChange={(e) => setPolicyForm({ ...policyForm, carryForwardExpiryMonths: e.target.value })}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddPolicyOpen(false)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPolicy}
                  className="px-4 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-xs"
                >
                  {submittingPolicy ? 'Drafting Policy...' : 'Draft Policy (Maker-Checker)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== Edit Leave Policy Modal ===================== */}
      {isEditPolicyOpen && editingPolicy && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Edit Leave Policy</h3>
                <p className="text-xs font-mono text-slate-400 mt-0.5">{editingPolicy.code}</p>
              </div>
              <button
                onClick={() => {
                  setIsEditPolicyOpen(false);
                  setEditingPolicy(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePolicy} className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Policy Name</label>
                <input
                  type="text"
                  required
                  value={editPolicyForm.name}
                  onChange={(e) => setEditPolicyForm({ ...editPolicyForm, name: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={editPolicyForm.category}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, category: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="STATUTORY">Statutory Baseline</option>
                    <option value="COMPANY_ENHANCED">Company Enhanced</option>
                    <option value="OPERATIONAL">Operational Special</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Accrual Method</label>
                  <select
                    value={editPolicyForm.accrualMethod}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, accrualMethod: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="MONTHLY_ACCRUAL">Monthly Accrual (1.75d/mo)</option>
                    <option value="ANNUAL_FRONTLOAD">Annual Frontload (Day 1)</option>
                    <option value="NONE">None (Fixed Grant)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Annual Entitlement (Days)</label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    value={editPolicyForm.defaultEntitlementDays}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, defaultEntitlementDays: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notice Days Required</label>
                  <input
                    type="number"
                    min="0"
                    value={editPolicyForm.noticeDaysRequired}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, noticeDaysRequired: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex items-center space-x-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={editPolicyForm.isPaid}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, isPaid: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>Paid Leave</span>
                </label>
                <label className="flex items-center space-x-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={editPolicyForm.allowHalfDay}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, allowHalfDay: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>Allow Half-Day</span>
                </label>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <label className="flex items-center space-x-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editPolicyForm.allowCarryForward}
                    onChange={(e) => setEditPolicyForm({ ...editPolicyForm, allowCarryForward: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>Allow Carry-Forward</span>
                </label>
                {editPolicyForm.allowCarryForward && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Max Carry Days</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={editPolicyForm.maxCarryForwardDays}
                        onChange={(e) => setEditPolicyForm({ ...editPolicyForm, maxCarryForwardDays: e.target.value })}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Expiry (Months)</label>
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={editPolicyForm.carryForwardExpiryMonths}
                        onChange={(e) => setEditPolicyForm({ ...editPolicyForm, carryForwardExpiryMonths: e.target.value })}
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditPolicyOpen(false);
                    setEditingPolicy(null);
                  }}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEditPolicy}
                  className="px-4 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-xs"
                >
                  {submittingEditPolicy ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
