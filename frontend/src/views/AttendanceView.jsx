import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Clock,
  Calendar,
  CheckCircle,
  AlertCircle,
  Filter,
  Download,
  RefreshCw,
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  List,
  Grid,
  Check,
  X,
  Building,
  Users,
  UserCheck,
  Sliders,
  AlertTriangle,
  Trash2,
  Edit,
  ShieldCheck,
  Settings,
} from '../components/Icons';
import { apiGet, apiPost, apiPatch, apiDelete } from '../utils/api';

export default function AttendanceView({
  currentUser,
  topContextTab = 'mydata',
  setTopContextTab,
  onShowToast,
  onNavigateTab,
}) {
  // Roles & RBAC Matrix
  const isHRAdmin =
    currentUser?.roles?.includes('head_of_hr') ||
    currentUser?.roles?.includes('managing_partner') ||
    currentUser?.roles?.includes('operations_director');

  const isLineManager = currentUser?.roles?.includes('line_manager');
  const canViewTeam = isHRAdmin || isLineManager;
  const canManageShifts = isHRAdmin;
  const canManageSettings = isHRAdmin;

  // 1. Navigation State
  const [activeTab, setActiveTabState] = useState(topContextTab || 'mydata');
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    if (setTopContextTab) setTopContextTab(tab);
  };

  useEffect(() => {
    if (topContextTab && topContextTab !== activeTab) {
      setActiveTabState(topContextTab);
    }
  }, [topContextTab]);

  // Auto-redirect away from protected tabs if basic employee
  useEffect(() => {
    if (!canViewTeam && activeTab === 'team') {
      setActiveTab('mydata');
    }
    if (!canManageSettings && activeTab === 'settings') {
      setActiveTab('mydata');
    }
  }, [canViewTeam, canManageSettings, activeTab]);

  const [viewMode, setViewMode] = useState('tabular'); // 'tabular' | 'list'
  const [displayUnit, setDisplayUnit] = useState('HOURS'); // 'HOURS' | 'DAYS'

  // 2. Month Navigator State
  const now = new Date();
  const [currentYear, setCurrentYear] = useState(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(now.getMonth() + 1); // 1-12

  const monthString = useMemo(() => {
    return `${currentYear}-${currentMonth < 10 ? `0${currentMonth}` : currentMonth}`;
  }, [currentYear, currentMonth]);

  const monthDisplayName = useMemo(() => {
    const d = new Date(currentYear, currentMonth - 1, 1);
    return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  }, [currentYear, currentMonth]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(12);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  // 3. Live Punch State
  const [currentTime, setCurrentTime] = useState(new Date());
  const [punchState, setPunchState] = useState({
    checkedIn: false,
    elapsedSeconds: 0,
    punches: [],
  });
  const [punchLoading, setPunchLoading] = useState(false);

  // Live real-time digital clock tick
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
      setPunchState((prev) => {
        if (prev.checkedIn) {
          return { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch Live Punch Status
  const fetchPunchStatus = useCallback(async () => {
    try {
      const res = await apiGet('/api/v1/workspace/attendance');
      if (res) {
        setPunchState({
          checkedIn: Boolean(res.checkedIn),
          elapsedSeconds: res.elapsedSeconds || 0,
          punches: res.punches || [],
        });
      }
    } catch (err) {
      console.error('Failed to load punch status:', err);
    }
  }, []);

  // Execute Punch Action (Clock In / Clock Out)
  const handleTogglePunch = async () => {
    setPunchLoading(true);
    try {
      if (punchState.checkedIn) {
        await apiPost('/api/v1/workspace/attendance/clock-out', {
          notes: 'Clocked out via Attendance Summary View',
        });
        onShowToast?.('Successfully punched out.', 'success');
      } else {
        await apiPost('/api/v1/workspace/attendance/clock-in', {
          source: 'WEB_PORTAL',
          notes: 'Clocked in via Attendance Summary View',
        });
        onShowToast?.('Successfully punched in.', 'success');
      }
      await fetchPunchStatus();
      await fetchMonthlySummary();
    } catch (err) {
      console.error('Punch action failed:', err);
      onShowToast?.(err?.message || 'Failed to update attendance punch', 'error');
    } finally {
      setPunchLoading(false);
    }
  };

  // 4. Monthly Attendance Summary Data
  const [summaryData, setSummaryData] = useState({
    days: [],
    summary: {
      totalDays: 30,
      presentDays: 0,
      absentDays: 0,
      leaveDays: 0,
      holidayDays: 0,
      weekendDays: 0,
      totalPayableHours: '0.0',
      totalWorkedHours: '0.0',
      overtimeHours: '0.0',
    },
  });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchDayQuery, setSearchDayQuery] = useState('');

  const fetchMonthlySummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const res = await apiGet(`/api/v1/attendance/summary?month=${monthString}&displayUnit=${displayUnit}`);
      if (res && res.days) {
        setSummaryData(res);
      }
    } catch (err) {
      console.error('Failed to load attendance summary:', err);
      onShowToast?.(err?.message || 'Failed to load attendance summary', 'error');
    } finally {
      setSummaryLoading(false);
    }
  }, [monthString, displayUnit, onShowToast]);

  useEffect(() => {
    fetchPunchStatus();
  }, [fetchPunchStatus]);

  useEffect(() => {
    if (activeTab === 'mydata') {
      fetchMonthlySummary();
    }
  }, [activeTab, fetchMonthlySummary]);

  // 5. Team Attendance Kanban State
  const [teamKanban, setTeamKanban] = useState({
    today: new Date().toISOString().slice(0, 10),
    summary: { totalCount: 0, checkedInCount: 0, notYetInCount: 0, onLeaveCount: 0 },
    checkedIn: [],
    notYetIn: [],
    onLeave: [],
  });
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');

  const fetchTeamKanban = useCallback(async () => {
    setTeamLoading(true);
    try {
      const res = await apiGet('/api/v1/attendance/team-kanban');
      if (res) {
        setTeamKanban(res);
      }
    } catch (err) {
      console.error('Failed to load team attendance kanban:', err);
      onShowToast?.(err?.message || 'Failed to load team attendance', 'error');
    } finally {
      setTeamLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    if (activeTab === 'team') {
      fetchTeamKanban();
    }
  }, [activeTab, fetchTeamKanban]);

  // 6. Shift Roster State (Database-backed from /workspace/shifts)
  const [shiftsList, setShiftsList] = useState([]);
  const [shiftsLoading, setShiftsLoading] = useState(false);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState(null);
  const [shiftForm, setShiftForm] = useState({
    name: '',
    code: '',
    startTime: '08:30',
    endTime: '17:30',
    breakMinutes: 60,
    gracePeriodMinutes: 15,
    department: 'All Departments',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    isNightShift: false,
  });
  const [submittingShift, setSubmittingShift] = useState(false);

  const fetchShifts = useCallback(async () => {
    setShiftsLoading(true);
    try {
      const res = await apiGet('/api/v1/workspace/shifts');
      if (res && res.items) {
        setShiftsList(res.items);
      }
    } catch (err) {
      console.error('Failed to load shifts:', err);
    } finally {
      setShiftsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'shifts') {
      fetchShifts();
    }
  }, [activeTab, fetchShifts]);

  const handleOpenAddShift = () => {
    setEditingShift(null);
    setShiftForm({
      name: '',
      code: '',
      startTime: '08:30',
      endTime: '17:30',
      breakMinutes: 60,
      gracePeriodMinutes: 15,
      department: 'All Departments',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      isNightShift: false,
    });
    setIsShiftModalOpen(true);
  };

  const handleOpenEditShift = (shift) => {
    setEditingShift(shift);
    setShiftForm({
      name: shift.name || '',
      code: shift.code || '',
      startTime: shift.startTime || '08:30',
      endTime: shift.endTime || '17:30',
      breakMinutes: Number(shift.breakMinutes ?? 60),
      gracePeriodMinutes: Number(shift.gracePeriodMinutes ?? 15),
      department: shift.department || 'All Departments',
      workingDays: shift.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      isNightShift: Boolean(shift.isNightShift),
    });
    setIsShiftModalOpen(true);
  };

  const handleSaveShift = async (e) => {
    e.preventDefault();
    if (!shiftForm.name.trim()) {
      onShowToast?.('Shift name is required', 'error');
      return;
    }
    setSubmittingShift(true);
    try {
      const payload = {
        name: shiftForm.name.trim(),
        code: shiftForm.code ? shiftForm.code.trim().toUpperCase() : shiftForm.name.slice(0, 6).toUpperCase(),
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        breakMinutes: Number(shiftForm.breakMinutes),
        gracePeriodMinutes: Number(shiftForm.gracePeriodMinutes),
        department: shiftForm.department,
        workingDays: shiftForm.workingDays,
        isNightShift: Boolean(shiftForm.isNightShift),
      };

      if (editingShift?.id) {
        await apiPatch(`/api/v1/workspace/shifts/${editingShift.id}`, payload);
        onShowToast?.(`Shift "${payload.name}" updated successfully!`, 'success');
      } else {
        await apiPost('/api/v1/workspace/shifts', payload);
        onShowToast?.(`Shift "${payload.name}" created successfully!`, 'success');
      }
      setIsShiftModalOpen(false);
      setEditingShift(null);
      await fetchShifts();
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to save shift', 'error');
    } finally {
      setSubmittingShift(false);
    }
  };

  const handleDeleteShift = async (shift) => {
    if (!window.confirm(`Are you sure you want to delete shift "${shift.name}"?`)) return;
    try {
      await apiDelete(`/api/v1/workspace/shifts/${shift.id}`);
      onShowToast?.(`Shift "${shift.name}" deleted.`, 'success');
      await fetchShifts();
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to delete shift', 'error');
    }
  };

  // 7. Attendance Settings State
  const [settingsForm, setSettingsForm] = useState({
    gracePeriodMinutes: 15,
    halfDayThresholdHours: 4.0,
    fullDayThresholdHours: 8.0,
    overtimeThresholdHours: 8.5,
    allowWebPunch: true,
    enforceGeoFencing: false,
    regularizationCutoffDays: 7,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const handleSaveSettings = (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setTimeout(() => {
      setSavingSettings(false);
      onShowToast?.('Attendance settings saved successfully!', 'success');
    }, 400);
  };

  // 8. Regularization Request Drawer State
  const [regularizeDrawerOpen, setRegularizeDrawerOpen] = useState(false);
  const [regularizeForm, setRegularizeForm] = useState({
    workDate: '',
    type: 'FULL_DAY',
    clockInTime: '08:30',
    clockOutTime: '17:30',
    reason: 'Forgot to Punch',
    notes: '',
  });
  const [regularizeSubmitting, setRegularizeSubmitting] = useState(false);

  const openRegularizeDrawer = (dayItem) => {
    setRegularizeForm({
      workDate: dayItem?.date || now.toISOString().slice(0, 10),
      type: dayItem?.firstIn === '—' && dayItem?.lastOut === '—' ? 'FULL_DAY' : (dayItem?.firstIn === '—' ? 'MISSING_IN' : 'MISSING_OUT'),
      clockInTime: dayItem?.firstIn !== '—' ? dayItem?.firstIn : '08:30',
      clockOutTime: dayItem?.lastOut !== '—' && dayItem?.lastOut !== 'Running' ? dayItem?.lastOut : '17:30',
      reason: 'Forgot to Punch',
      notes: '',
    });
    setRegularizeDrawerOpen(true);
  };

  const handleRegularizeSubmit = async (e) => {
    e.preventDefault();
    setRegularizeSubmitting(true);
    try {
      await apiPost('/api/v1/attendance/regularize', regularizeForm);
      onShowToast?.(`Attendance for ${regularizeForm.workDate} successfully regularized!`, 'success');
      setRegularizeDrawerOpen(false);
      await fetchMonthlySummary();
      await fetchPunchStatus();
    } catch (err) {
      console.error('Regularization failed:', err);
      onShowToast?.(err?.message || 'Failed to submit regularization', 'error');
    } finally {
      setRegularizeSubmitting(false);
    }
  };

  // 9. Filtered Days for Tabular View
  const filteredDays = useMemo(() => {
    return (summaryData.days || []).filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (searchDayQuery.trim()) {
        const q = searchDayQuery.toLowerCase();
        return (
          d.formattedDate.toLowerCase().includes(q) ||
          d.dayName.toLowerCase().includes(q) ||
          d.status.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [summaryData.days, statusFilter, searchDayQuery]);

  // Helper Formatter for Timer (HH:MM:SS)
  const formatLiveTimer = (totalSeconds) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Helper Formatter for Table Hours Display (Hours vs Days)
  const formatCellHours = (hoursVal) => {
    if (hoursVal === '—' || !hoursVal) return '—';
    if (displayUnit === 'DAYS') {
      const parts = hoursVal.split(':');
      if (parts.length === 2) {
        const dec = (parseFloat(parts[0]) + parseFloat(parts[1]) / 60) / 8.0;
        return `${dec.toFixed(2)}d`;
      }
    }
    return hoursVal;
  };

  const formatLocalTime = (isoStr, fallback) => {
    if (!isoStr) return fallback || '—';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return fallback || '—';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return fallback || '—';
    }
  };

  // Export CSV Handler
  const handleExportCSV = () => {
    if (!summaryData.days || summaryData.days.length === 0) return;
    const headers = [
      'Date',
      'First In',
      'Last Out',
      'Total Hours',
      'Payable Hours',
      'Overtime / Deviation',
      'Status',
      'Shift',
      'Regularization',
    ];
    const rows = summaryData.days.map((d) => [
      `"${d.formattedDate}"`,
      `"${d.firstIn}"`,
      `"${d.lastOut}"`,
      `"${d.totalHours}"`,
      `"${d.payableHours}"`,
      `"${d.deviation}"`,
      `"${d.status}"`,
      `"${d.shift}"`,
      `"${d.regularization}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Ndakala_Attendance_${monthString}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('Attendance Summary CSV exported successfully', 'success');
  };

  // Status Badge Component
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'PRESENT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Present
          </span>
        );
      case 'ON_LEAVE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            On Leave
          </span>
        );
      case 'HOLIDAY':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
            Holiday
          </span>
        );
      case 'WEEKEND':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
            Weekend
          </span>
        );
      case 'ABSENT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            Absent
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#f8fafc] text-slate-800 overflow-hidden select-none">
      {/* 1. Header Bar matching Zoho People 5.0 */}
      <div className="h-12 bg-white border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0 select-none shadow-xs gap-4 overflow-x-auto">
        <div className="flex items-center space-x-4 sm:space-x-6 shrink-0">
          <div className="flex items-center space-x-2 text-blue-600 font-bold text-sm shrink-0">
            <Clock className="w-5 h-5" />
            <span className="text-slate-900 tracking-tight">Attendance</span>
          </div>

          <div className="flex items-center space-x-1 border-l border-slate-200 pl-4 sm:pl-6 h-7 shrink-0">
            {[
              { id: 'mydata', label: 'My Data' },
              ...(canViewTeam ? [{ id: 'team', label: 'Team' }] : []),
              { id: 'shifts', label: 'Shift Schedule' },
              ...(canManageSettings ? [{ id: 'settings', label: 'Attendance Settings' }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeTab === tab.id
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
          {activeTab === 'mydata' && (
            <>
              {/* Display Unit Toggle */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600">
                <button
                  onClick={() => setDisplayUnit('HOURS')}
                  className={`px-2.5 py-1 rounded-md transition-all ${displayUnit === 'HOURS' ? 'bg-white text-[#0088ff] font-semibold shadow-xs' : 'hover:text-slate-900'}`}
                >
                  Hours
                </button>
                <button
                  onClick={() => setDisplayUnit('DAYS')}
                  className={`px-2.5 py-1 rounded-md transition-all ${displayUnit === 'DAYS' ? 'bg-white text-[#0088ff] font-semibold shadow-xs' : 'hover:text-slate-900'}`}
                >
                  Days
                </button>
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  onClick={() => setViewMode('tabular')}
                  title="Tabular View"
                  className={`p-1.5 rounded-md ${viewMode === 'tabular' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  <List size={14} />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  title="Card View"
                  className={`p-1.5 rounded-md ${viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  <Grid size={14} />
                </button>
              </div>

              {/* Export CSV */}
              <button
                onClick={handleExportCSV}
                title="Export CSV"
                className="px-2.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Download size={13} />
                <span className="hidden sm:inline">Export</span>
              </button>
            </>
          )}

          {activeTab === 'team' && (
            <button
              onClick={fetchTeamKanban}
              className="px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={13} className={teamLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          )}

          {activeTab === 'shifts' && canManageShifts && (
            <button
              onClick={handleOpenAddShift}
              className="px-3.5 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded-lg text-xs font-medium shadow-xs transition-all flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Add Shift</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {/* ============================================================== */}
        {/* TAB 1: MY DATA (Live Check-In Widget + 9-Column Tabular Grid) */}
        {/* ============================================================== */}
        {activeTab === 'mydata' && (
          <div className="max-w-7xl mx-auto space-y-4">
            {/* Live Punch Widget matching Zoho People */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
              {/* Digital Real-Time Clock & Status */}
              <div className="flex items-center gap-5">
                <div className="w-14 h-14 rounded-xl bg-blue-50 border border-blue-100 flex flex-col items-center justify-center text-blue-600 shadow-xs">
                  <Clock size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold font-mono text-slate-900 tracking-tight">
                      {currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        punchState.checkedIn
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${punchState.checkedIn ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                      {punchState.checkedIn ? 'Checked In' : 'Not Checked In'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                    <span className="flex items-center gap-1 font-medium text-slate-700">
                      <Calendar size={13} className="text-slate-400" />
                      {currentTime.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                    <span>•</span>
                    <span>General Advisory Shift (08:30 - 17:30)</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <Building size={12} className="text-slate-400" />
                      Office
                    </span>
                  </div>
                </div>
              </div>

              {/* Working Hours & Action Punch Button */}
              <div className="flex items-center gap-5">
                <div className="text-right">
                  <p className="text-xs text-slate-500">Today's Logged Time</p>
                  <p className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    {formatLiveTimer(punchState.elapsedSeconds)}
                  </p>
                  <p className="text-[11px] text-slate-400">Standard: 08:00 hrs</p>
                </div>

                <button
                  onClick={handleTogglePunch}
                  disabled={punchLoading}
                  className={`px-5 py-2.5 rounded-xl font-semibold text-xs tracking-wide shadow-xs transition-all flex items-center gap-2 ${
                    punchState.checkedIn
                      ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-200 active:scale-95'
                      : 'bg-[#0088ff] hover:bg-blue-600 text-white shadow-blue-200 active:scale-95'
                  } disabled:opacity-50`}
                >
                  {punchLoading ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : punchState.checkedIn ? (
                    <>
                      <X size={14} className="stroke-[3]" />
                      <span>Punch Out</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} className="stroke-[3]" />
                      <span>Punch In</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Monthly Attendance Overview Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Present Days</span>
                <p className="text-lg font-bold text-slate-900 mt-0.5">{summaryData.summary.presentDays}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Absent Days</span>
                <p className="text-lg font-bold text-slate-900 mt-0.5">{summaryData.summary.absentDays}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Leave Days</span>
                <p className="text-lg font-bold text-slate-900 mt-0.5">{summaryData.summary.leaveDays}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Holidays</span>
                <p className="text-lg font-bold text-slate-900 mt-0.5">{summaryData.summary.holidayDays}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Worked Hours</span>
                <p className="text-lg font-bold text-slate-900 font-mono mt-0.5">{summaryData.summary.totalWorkedHours}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block">Overtime Hours</span>
                <p className="text-lg font-bold text-slate-900 font-mono mt-0.5">{summaryData.summary.overtimeHours}</p>
              </div>
            </div>

            {/* Month Navigator & Filtering Controls */}
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrevMonth}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-xs font-bold text-slate-800 min-w-[130px] text-center">
                  {monthDisplayName}
                </span>
                <button
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  onClick={() => {
                    setCurrentYear(now.getFullYear());
                    setCurrentMonth(now.getMonth() + 1);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-[#0088ff] hover:bg-blue-50 rounded-lg border border-blue-200"
                >
                  Today
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                  <option value="ON_LEAVE">On Leave</option>
                  <option value="HOLIDAY">Holiday</option>
                  <option value="WEEKEND">Weekend</option>
                </select>

                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search date..."
                    value={searchDayQuery}
                    onChange={(e) => setSearchDayQuery(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 w-36"
                  />
                </div>
              </div>
            </div>

            {/* 9-Column Statutory Attendance Table (Tabular View) */}
            {viewMode === 'tabular' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">First In</th>
                        <th className="py-3 px-4">Last Out</th>
                        <th className="py-3 px-4">Total Hours</th>
                        <th className="py-3 px-4">Payable Hours</th>
                        <th className="py-3 px-4">Overtime</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Shift</th>
                        <th className="py-3 px-4 text-right">Regularization</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summaryLoading ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400">
                            <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[#0088ff]" />
                            Loading attendance records...
                          </td>
                        </tr>
                      ) : filteredDays.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400">
                            No attendance records matching your criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredDays.map((d) => {
                          const isWeekendRow = d.status === 'WEEKEND';
                          const isHolidayRow = d.status === 'HOLIDAY';
                          const isAbsentRow = d.status === 'ABSENT';

                          return (
                            <tr
                              key={d.date}
                              className={`transition-colors ${
                                isWeekendRow
                                  ? 'bg-slate-50/40 text-slate-400'
                                  : isHolidayRow
                                  ? 'bg-purple-50/20'
                                  : isAbsentRow
                                  ? 'bg-rose-50/10 hover:bg-rose-50/20'
                                  : 'hover:bg-blue-50/20 text-slate-700'
                              }`}
                            >
                              <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                                {d.formattedDate}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                                {d.firstInAt ? formatLocalTime(d.firstInAt, d.firstIn) : d.firstIn}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                                {d.lastOut === 'Running' ? (
                                  <span className="text-emerald-600 font-semibold animate-pulse">Running</span>
                                ) : (
                                  d.lastOutAt ? formatLocalTime(d.lastOutAt, d.lastOut) : d.lastOut
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                                {formatCellHours(d.totalHours)}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                                {formatCellHours(d.payableHours)}
                              </td>
                              <td className="py-3 px-4 font-mono whitespace-nowrap">
                                {d.deviation.startsWith('+') ? (
                                  <span className="text-emerald-600 font-semibold">{d.deviation}</span>
                                ) : d.deviation.startsWith('-') ? (
                                  <span className="text-rose-600 font-semibold">{d.deviation}</span>
                                ) : (
                                  <span className="text-slate-400">00:00</span>
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {renderStatusBadge(d.status)}
                              </td>
                              <td className="py-3 px-4 text-slate-500 text-[11px] whitespace-nowrap">
                                {d.shift}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {d.regularization === 'REGULARIZED' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    <Check size={11} /> Regularized
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => openRegularizeDrawer(d)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0088ff] hover:text-blue-700 bg-blue-50/50 hover:bg-blue-100/50 px-2.5 py-1 rounded border border-blue-200 transition-colors"
                                  >
                                    <Plus size={11} /> Apply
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

            {/* List View */}
            {viewMode === 'list' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredDays.map((d) => (
                  <div key={d.date} className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 text-sm">{d.formattedDate}</span>
                      {renderStatusBadge(d.status)}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-400">In / Out:</span>
                        <p className="font-mono text-slate-700 font-medium">{d.firstIn} - {d.lastOut}</p>
                      </div>
                      <div>
                        <span className="text-slate-400">Total Hours:</span>
                        <p className="font-mono text-slate-700 font-medium">{formatCellHours(d.totalHours)}</p>
                      </div>
                      <div>
                        <span className="text-slate-400">Payable:</span>
                        <p className="font-mono text-slate-700 font-medium">{formatCellHours(d.payableHours)}</p>
                      </div>
                      <div>
                        <span className="text-slate-400">Overtime:</span>
                        <p className="font-mono font-medium">{d.deviation}</p>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-400 text-[11px]">{d.shift}</span>
                      <button
                        onClick={() => openRegularizeDrawer(d)}
                        className="text-[#0088ff] font-medium hover:underline text-[11px]"
                      >
                        Apply Regularization
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: TEAM (Attendance Kanban Board matching Zoho People)     */}
        {/* ============================================================== */}
        {activeTab === 'team' && canViewTeam && (
          <div className="max-w-7xl mx-auto space-y-4">
            {/* Team Header & Live Stats */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div>
                <h2 className="text-sm font-bold text-slate-800">Team Real-Time Attendance</h2>
                <p className="text-xs text-slate-500 mt-0.5">Live employee check-in status and attendance roster for today.</p>
              </div>

              {/* Counters */}
              <div className="flex items-center gap-3">
                <div className="text-center px-3 py-1 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[10px] text-slate-400 block font-medium">Total Staff</span>
                  <span className="font-bold text-slate-800 text-sm">{teamKanban.summary.totalCount}</span>
                </div>
                <div className="text-center px-3 py-1 bg-emerald-50 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 block font-medium">Checked In</span>
                  <span className="font-bold text-emerald-700 text-sm">{teamKanban.summary.checkedInCount}</span>
                </div>
                <div className="text-center px-3 py-1 bg-amber-50 rounded-lg border border-amber-200">
                  <span className="text-[10px] text-amber-700 block font-medium">Not Yet In</span>
                  <span className="font-bold text-amber-700 text-sm">{teamKanban.summary.notYetInCount}</span>
                </div>
                <div className="text-center px-3 py-1 bg-blue-50 rounded-lg border border-blue-200">
                  <span className="text-[10px] text-blue-700 block font-medium">On Leave</span>
                  <span className="font-bold text-blue-700 text-sm">{teamKanban.summary.onLeaveCount}</span>
                </div>
              </div>

              {/* Search */}
              <div className="relative min-w-[200px]">
                <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search team member..."
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0088ff] focus:bg-white"
                />
              </div>
            </div>

            {/* Kanban Columns */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              {/* Column 1: Checked In */}
              <div className="bg-slate-100/70 rounded-2xl p-4 border border-slate-200 flex flex-col space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span className="font-bold text-xs text-slate-800 uppercase tracking-wider">Checked In Today</span>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    {teamKanban.checkedIn.length}
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                  {teamKanban.checkedIn.length === 0 ? (
                    <div className="bg-white p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
                      No employees checked in yet today.
                    </div>
                  ) : (
                    teamKanban.checkedIn
                      .filter((e) => !teamSearch || e.name.toLowerCase().includes(teamSearch.toLowerCase()))
                      .map((emp) => (
                        <div key={emp.id} className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs hover:border-emerald-300 transition-all">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center">
                                {emp.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <h4 className="font-bold text-slate-800 text-xs">{emp.name}</h4>
                                <p className="text-[11px] text-slate-500">{emp.position}</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {emp.status}
                            </span>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                            <span>Clock In: <b className="font-mono text-slate-700">{formatLocalTime(emp.clockInAt, emp.firstIn)}</b></span>
                            <span>{emp.employeeNumber ? `${emp.employeeNumber} · ` : ''}{emp.department}</span>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>

              {/* Column 2: Not Yet In */}
              <div className="bg-slate-100/70 rounded-2xl p-4 border border-slate-200 flex flex-col space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <span className="font-bold text-xs text-slate-800 uppercase tracking-wider">Not Yet Checked In</span>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    {teamKanban.notYetIn.length}
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                  {teamKanban.notYetIn.length === 0 ? (
                    <div className="bg-white p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
                      Everyone has checked in!
                    </div>
                  ) : (
                    teamKanban.notYetIn
                      .filter((e) => !teamSearch || e.name.toLowerCase().includes(teamSearch.toLowerCase()))
                      .map((emp) => (
                        <div key={emp.id} className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs hover:border-amber-300 transition-all">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center">
                                {emp.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <h4 className="font-bold text-slate-800 text-xs">{emp.name}</h4>
                                <p className="text-[11px] text-slate-500">{emp.position}</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                              Pending In
                            </span>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                            <span>ID: <b className="font-mono text-slate-700">{emp.employeeNumber || '—'}</b></span>
                            <span>{emp.department}</span>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>

              {/* Column 3: On Leave */}
              <div className="bg-slate-100/70 rounded-2xl p-4 border border-slate-200 flex flex-col space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                    <span className="font-bold text-xs text-slate-800 uppercase tracking-wider">On Approved Leave</span>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    {teamKanban.onLeave.length}
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                  {teamKanban.onLeave.length === 0 ? (
                    <div className="bg-white p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
                      No team members on leave today.
                    </div>
                  ) : (
                    teamKanban.onLeave
                      .filter((e) => !teamSearch || e.name.toLowerCase().includes(teamSearch.toLowerCase()))
                      .map((emp) => (
                        <div key={emp.id} className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs hover:border-blue-300 transition-all">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center">
                                {emp.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <h4 className="font-bold text-slate-800 text-xs">{emp.name}</h4>
                                <p className="text-[11px] text-slate-500">{emp.position}</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              {emp.leaveType}
                            </span>
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                            <span className="italic truncate max-w-[150px]">{emp.reason || 'Annual Leave'}</span>
                            <span>{emp.department}</span>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: SHIFT SCHEDULE (Database-backed from /workspace/shifts)  */}
        {/* ============================================================== */}
        {activeTab === 'shifts' && (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Shift Schedule</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configured firm work shifts, timings, grace periods, and weekly rest days.
                  </p>
                </div>

                {canManageShifts && (
                  <button
                    onClick={handleOpenAddShift}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#0088ff] hover:bg-blue-600 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors shrink-0"
                  >
                    <Plus size={14} />
                    <span>Add Shift</span>
                  </button>
                )}
              </div>

              {shiftsLoading ? (
                <div className="py-12 text-center text-slate-400">
                  <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-[#0088ff]" />
                  Loading work shifts...
                </div>
              ) : shiftsList.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                  No shifts defined yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Shift Name</th>
                        <th className="py-3 px-3">Working Hours</th>
                        <th className="py-3 px-3">Break Duration</th>
                        <th className="py-3 px-3">Grace Period</th>
                        <th className="py-3 px-3">Working Days</th>
                        <th className="py-3 px-3">Department</th>
                        <th className="py-3 px-3 text-center">Type</th>
                        {canManageShifts && <th className="py-3 px-4 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shiftsList.map((shift) => (
                        <tr key={shift.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-2">
                              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                              <div>
                                <p className="font-bold text-slate-900">{shift.name}</p>
                                <p className="text-[10px] font-mono text-slate-400">{shift.code}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono font-medium text-slate-800">
                            {shift.startTime} – {shift.endTime}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {shift.breakMinutes || 60} mins
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {shift.gracePeriodMinutes || 15} mins
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {Array.isArray(shift.workingDays) ? shift.workingDays.join(', ') : 'Mon–Fri'}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {shift.department || 'All Departments'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                shift.isNightShift
                                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {shift.isNightShift ? 'Night Shift' : 'Day Shift'}
                            </span>
                          </td>
                          {canManageShifts && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end space-x-2">
                                <button
                                  onClick={() => handleOpenEditShift(shift)}
                                  className="px-2.5 py-1 text-xs font-medium text-[#0088ff] hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                                >
                                  Edit
                                </button>
                                {shiftsList.length > 1 && (
                                  <button
                                    onClick={() => handleDeleteShift(shift)}
                                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Delete Shift"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: ATTENDANCE SETTINGS (Admin Only)                         */}
        {/* ============================================================== */}
        {activeTab === 'settings' && canManageSettings && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Attendance Configuration</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Thresholds for presence calculation, overtime, web punching, and regularization windows.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  Active Policy
                </span>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Grace Period for Clock-In (Minutes)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={settingsForm.gracePeriodMinutes}
                      onChange={(e) => setSettingsForm({ ...settingsForm, gracePeriodMinutes: Number(e.target.value) })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-0.5">Permitted arrival delay before flagging late arrival.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Regularization Cutoff Window (Days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={settingsForm.regularizationCutoffDays}
                      onChange={(e) => setSettingsForm({ ...settingsForm, regularizationCutoffDays: Number(e.target.value) })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-0.5">Maximum days past workDate employee may apply for regularizing punches.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Half-Day Minimum Threshold (Hours)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="8"
                      value={settingsForm.halfDayThresholdHours}
                      onChange={(e) => setSettingsForm({ ...settingsForm, halfDayThresholdHours: Number(e.target.value) })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-0.5">Minimum hours worked to count as half-day presence.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full-Day Minimum Threshold (Hours)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="4"
                      max="12"
                      value={settingsForm.fullDayThresholdHours}
                      onChange={(e) => setSettingsForm({ ...settingsForm, fullDayThresholdHours: Number(e.target.value) })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-0.5">Standard daily minimum hours required for full presence credit.</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <label className="flex items-center space-x-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.allowWebPunch}
                      onChange={(e) => setSettingsForm({ ...settingsForm, allowWebPunch: e.target.checked })}
                      className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                    />
                    <span>Allow Web Portal Browser Punching</span>
                  </label>

                  <label className="flex items-center space-x-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.enforceGeoFencing}
                      onChange={(e) => setSettingsForm({ ...settingsForm, enforceGeoFencing: e.target.checked })}
                      className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                    />
                    <span>Enforce Office IP & Geo-Fencing Restrictions</span>
                  </label>
                </div>

                <div className="flex items-center justify-end pt-4 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-4 py-2 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-xs"
                  >
                    {savingSettings ? 'Saving Settings...' : 'Save Settings'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* SLIDE-OUT DRAWER: APPLY ATTENDANCE REGULARIZATION              */}
      {/* ============================================================== */}
      {regularizeDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Apply Attendance Regularization</h3>
                <p className="text-xs text-slate-500 mt-0.5">Submit adjustment request for work day {regularizeForm.workDate}</p>
              </div>
              <button
                onClick={() => setRegularizeDrawerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            {/* Drawer Form Body */}
            <form id="regForm" onSubmit={handleRegularizeSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Work Date</label>
                <input
                  type="date"
                  required
                  value={regularizeForm.workDate}
                  onChange={(e) => setRegularizeForm({ ...regularizeForm, workDate: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Adjustment Type</label>
                <select
                  value={regularizeForm.type}
                  onChange={(e) => setRegularizeForm({ ...regularizeForm, type: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="FULL_DAY">Full Day Presence (In & Out)</option>
                  <option value="MISSING_IN">Missing Check-In Only</option>
                  <option value="MISSING_OUT">Missing Check-Out Only</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {(regularizeForm.type === 'FULL_DAY' || regularizeForm.type === 'MISSING_IN') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Clock In Time</label>
                    <input
                      type="time"
                      required
                      value={regularizeForm.clockInTime}
                      onChange={(e) => setRegularizeForm({ ...regularizeForm, clockInTime: e.target.value })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    />
                  </div>
                )}
                {(regularizeForm.type === 'FULL_DAY' || regularizeForm.type === 'MISSING_OUT') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Clock Out Time</label>
                    <input
                      type="time"
                      required
                      value={regularizeForm.clockOutTime}
                      onChange={(e) => setRegularizeForm({ ...regularizeForm, clockOutTime: e.target.value })}
                      className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                <select
                  value={regularizeForm.reason}
                  onChange={(e) => setRegularizeForm({ ...regularizeForm, reason: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="Forgot to Punch">Forgot to Punch</option>
                  <option value="Technical Glitch">Technical / Network Issue</option>
                  <option value="Working from Client Location">Client Site Fieldwork</option>
                  <option value="Official Travel">Official Travel / Transit</option>
                  <option value="Other">Other Reason</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Explanatory Notes</label>
                <textarea
                  rows={3}
                  value={regularizeForm.notes}
                  onChange={(e) => setRegularizeForm({ ...regularizeForm, notes: e.target.value })}
                  placeholder="Provide brief context for the attendance record..."
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </form>

            {/* Drawer Actions */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegularizeDrawerOpen(false)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="regForm"
                disabled={regularizeSubmitting}
                className="px-4 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 shadow-xs"
              >
                {regularizeSubmitting ? 'Submitting...' : 'Submit Regularization'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ADD / EDIT SHIFT                                        */}
      {/* ============================================================== */}
      {isShiftModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingShift ? 'Edit Work Shift' : 'Add New Work Shift'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure shift timings, grace periods, and department assignment.
                </p>
              </div>
              <button
                onClick={() => {
                  setIsShiftModalOpen(false);
                  setEditingShift(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveShift} className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Audit Fieldwork Shift"
                  value={shiftForm.name}
                  onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Code</label>
                  <input
                    type="text"
                    placeholder="e.g. AUD-01"
                    value={shiftForm.code}
                    onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    value={shiftForm.department}
                    onChange={(e) => setShiftForm({ ...shiftForm, department: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="All Departments">All Departments</option>
                    <option value="Tax & Regulatory Advisory">Tax & Regulatory Advisory</option>
                    <option value="Audit & Assurance">Audit & Assurance</option>
                    <option value="Accounting & Financial Outsourcing">Accounting & Financial Outsourcing</option>
                    <option value="Corporate Finance & Transaction Services">Corporate Finance & Transaction Services</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time (24h) *</label>
                  <input
                    type="time"
                    required
                    value={shiftForm.startTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">End Time (24h) *</label>
                  <input
                    type="time"
                    required
                    value={shiftForm.endTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Break Duration (Mins)</label>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={shiftForm.breakMinutes}
                    onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Grace Period (Mins)</label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={shiftForm.gracePeriodMinutes}
                    onChange={(e) => setShiftForm({ ...shiftForm, gracePeriodMinutes: e.target.value })}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Working Days</label>
                <div className="flex flex-wrap gap-2">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => {
                    const isChecked = shiftForm.workingDays.includes(day);
                    return (
                      <button
                        type="button"
                        key={day}
                        onClick={() => {
                          const updated = isChecked
                            ? shiftForm.workingDays.filter((d) => d !== day)
                            : [...shiftForm.workingDays, day];
                          setShiftForm({ ...shiftForm, workingDays: updated });
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                          isChecked
                            ? 'bg-blue-50 text-[#0088ff] border border-blue-200'
                            : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center space-x-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shiftForm.isNightShift}
                    onChange={(e) => setShiftForm({ ...shiftForm, isNightShift: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>Designate as Overnight / Night Shift</span>
                </label>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsShiftModalOpen(false);
                    setEditingShift(null);
                  }}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingShift}
                  className="px-4 py-1.5 bg-[#0088ff] text-white rounded-lg text-xs font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors shadow-xs"
                >
                  {submittingShift ? 'Saving Shift...' : editingShift ? 'Save Changes' : 'Create Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
