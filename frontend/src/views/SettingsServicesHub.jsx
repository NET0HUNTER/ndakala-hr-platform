import React, { useState, useEffect, useCallback } from 'react';
import { apiGet, apiPost, apiPatch, apiPut, apiDelete, unwrapList } from '../utils/api';
import OrgAdminEnterprisePanels from '../components/OrgAdminEnterprisePanels';
import {
  Search,
  Settings,
  UserPlus,
  Users,
  Umbrella,
  Calendar,
  Clock,
  Trophy,
  Folder,
  Star,
  Briefcase,
  CheckCircle,
  Target,
  Database,
  DollarSign,
  Shield,
  Sliders,
  Plus,
  X,
  Globe,
  Bell,
  Trash2,
} from '../components/Icons';

const ZOHO_SETTINGS_SERVICES = [
  { id: 'manage_accounts', name: 'Manage Accounts', icon: Shield, color: 'text-indigo-600 bg-indigo-50 border-indigo-200', nav: { type: 'settingsTab', tab: 'orgsettings' } },
  { id: 'onboarding', name: 'Onboarding', icon: UserPlus, color: 'text-blue-600 bg-blue-50 border-blue-200', nav: { type: 'module', tab: 'directory', top: 'onboarding' } },
  { id: 'employee_info', name: 'Employee Information', icon: Users, color: 'text-sky-600 bg-sky-50 border-sky-200', nav: { type: 'module', tab: 'directory', top: 'employees' } },
  { id: 'leave_tracker', name: 'Leave Tracker', icon: Umbrella, color: 'text-teal-600 bg-teal-50 border-teal-200', nav: { type: 'module', tab: 'inbox', top: 'policies' } },
  { id: 'attendance', name: 'Attendance', icon: Calendar, color: 'text-orange-600 bg-orange-50 border-orange-200', nav: { type: 'module', tab: 'attendance', top: 'settings' } },
  { id: 'shifts', name: 'Shifts', icon: Clock, color: 'text-purple-600 bg-purple-50 border-purple-200', nav: { type: 'module', tab: 'attendance', top: 'shifts' } },
  { id: 'time_tracker', name: 'Time Tracker', icon: Clock, color: 'text-cyan-600 bg-cyan-50 border-cyan-200', nav: { type: 'module', tab: 'timetracker', top: 'mydata' } },
  { id: 'performance', name: 'Performance', icon: Trophy, color: 'text-emerald-600 bg-emerald-50 border-emerald-200', nav: { type: 'module', tab: 'performance', top: 'settings' } },
  { id: 'files', name: 'Files', icon: Folder, color: 'text-blue-600 bg-blue-50 border-blue-200', nav: { type: 'module', tab: 'admin', top: 'files' } },
  { id: 'engagement', name: 'Employee Engagement', icon: Users, color: 'text-violet-600 bg-violet-50 border-violet-200', nav: { type: 'module', tab: 'engagement', top: 'engagement' } },
  { id: 'hr_letters', name: 'HR Letters', icon: Star, color: 'text-amber-600 bg-amber-50 border-amber-200', nav: { type: 'module', tab: 'hrletters', top: 'addressproof' } },
  { id: 'travel', name: 'Travel', icon: Briefcase, color: 'text-orange-600 bg-orange-50 border-orange-200', nav: { type: 'module', tab: 'travel', top: 'travel' } },
  { id: 'tasks', name: 'Tasks', icon: CheckCircle, color: 'text-emerald-600 bg-emerald-50 border-emerald-200', nav: { type: 'module', tab: 'tasks', top: 'mytasks' } },
  { id: 'compensation', name: 'Compensation', icon: DollarSign, color: 'text-emerald-700 bg-emerald-50 border-emerald-200', nav: { type: 'module', tab: 'payroll', top: 'settings' } },
  { id: 'offboarding', name: 'Offboarding', icon: Users, color: 'text-rose-600 bg-rose-50 border-rose-200', nav: { type: 'module', tab: 'directory', top: 'offboarding' } },
  { id: 'okr', name: 'OKR', icon: Target, color: 'text-blue-600 bg-blue-50 border-blue-200', nav: { type: 'module', tab: 'okr', top: 'settings' } },
  { id: 'announcements', name: 'Announcements', icon: Bell, color: 'text-amber-600 bg-amber-50 border-amber-200', nav: { type: 'module', tab: 'workspace', top: 'organization' } },
  { id: 'hr_help_desk', name: 'HR Help Desk', icon: Shield, color: 'text-rose-600 bg-rose-50 border-rose-200', nav: { type: 'module', tab: 'engagement', top: 'ercases' } },
  { id: 'benefits', name: 'Benefits', icon: DollarSign, color: 'text-teal-600 bg-teal-50 border-teal-200', nav: { type: 'module', tab: 'payroll', top: 'compensation' } },
  { id: 'marketplace', name: 'Marketplace', icon: Globe, color: 'text-sky-600 bg-sky-50 border-sky-200', nav: { type: 'settingsTab', tab: 'integrations' } },
  { id: 'developer_space', name: 'Developer Space', icon: Database, color: 'text-slate-700 bg-slate-100 border-slate-200', nav: { type: 'settingsTab', tab: 'dataadmin' } },
];

const MANAGEABLE_SERVICES_18 = [
  { id: 'onboarding', name: 'Onboarding', subItems: 'Candidates, Checklists, Conversion' },
  { id: 'employee_info', name: 'Employee Information', subItems: 'Directory, Org Chart, 360 Profiles' },
  { id: 'leave_tracker', name: 'Leave Tracker', subItems: 'Policies, Balances, Holidays, Requests' },
  { id: 'attendance', name: 'Attendance', subItems: 'Check-in, Regularization, Summary' },
  { id: 'time_tracker', name: 'Time Tracker', subItems: 'Time Logs, Timesheets, Projects & Jobs' },
  { id: 'performance', name: 'Performance', subItems: 'Appraisals, Goals, KRA, 360 Feedback' },
  { id: 'files', name: 'Files', subItems: 'Organization Files, Employee Files, Templates' },
  { id: 'engagement', name: 'Employee Engagement', subItems: 'Surveys, eNPS, Employee Relations' },
  { id: 'announcements', name: 'Announcements', subItems: 'Organization Broadcasts & Feeds' },
  { id: 'hr_letters', name: 'HR Letters', subItems: 'Address Proof, Bonafide, Experience' },
  { id: 'travel', name: 'Travel', subItems: 'Travel Requests, Per Diem & Expenses' },
  { id: 'tasks', name: 'Tasks', subItems: 'My Tasks, Track Tasks, Checklists' },
  { id: 'compensation', name: 'Compensation', subItems: 'Pay Groups, Payroll Runs, Payslips' },
  { id: 'offboarding', name: 'Offboarding', subItems: 'Clearance, Exit Interview, Settlement' },
  { id: 'okr', name: 'OKR', subItems: 'Objectives, Key Results, Alignment' },
  { id: 'shifts', name: 'Shifts', subItems: 'Shift Schedules, Rosters, Grace Period' },
  { id: 'hr_help_desk', name: 'HR Help Desk', subItems: 'Cases, Grievances, Whistleblower' },
  { id: 'benefits', name: 'Benefits', subItems: 'Statutory & Firm Allowances' },
];

const FUNCTION_PERMISSION_ROWS = [
  { key: 'search_employee', label: 'Search Employee' },
  { key: 'delegation', label: 'Delegation' },
  { key: 'quick_links', label: 'Quick Links' },
  { key: 'announcements_manage', label: 'Announcements (Add / Edit / Delete)' },
  { key: 'department_tree', label: 'Department Tree' },
  { key: 'employee_tree', label: 'Employee Tree' },
  { key: 'organization_tree', label: 'Organization Tree' },
  { key: 'reportee_tree', label: 'Reportee Tree' },
  { key: 'birthday_buddy', label: 'Birthday Buddy' },
  { key: 'new_joinee_list', label: 'New Joinee List' },
  { key: 'work_anniversary', label: 'Work Anniversary' },
  { key: 'show_location_details', label: 'Show Location Details in Organization Tab' },
];

const DEFAULT_FUNCTION_PERMS = {
  employee: {
    search_employee: true,
    delegation: false,
    quick_links: true,
    announcements_manage: false,
    department_tree: true,
    employee_tree: true,
    organization_tree: true,
    reportee_tree: false,
    birthday_buddy: true,
    new_joinee_list: true,
    work_anniversary: true,
    show_location_details: true,
  },
  line_manager: {
    search_employee: true,
    delegation: true,
    quick_links: true,
    announcements_manage: false,
    department_tree: true,
    employee_tree: true,
    organization_tree: true,
    reportee_tree: true,
    birthday_buddy: true,
    new_joinee_list: true,
    work_anniversary: true,
    show_location_details: true,
  },
  managing_partner: Object.fromEntries(FUNCTION_PERMISSION_ROWS.map((r) => [r.key, true])),
};

const RECORD_SCOPE_OPTIONS = [
  'No Data',
  'My Data',
  "Reportees' Data",
  'Reportees + My Data',
  'All Data',
];

const DEFAULT_RECORD_PERMS = {
  Employee: {
    managing_partner: { view: 'All Data', edit: 'All Data', add: true, del: true },
    head_of_hr: { view: 'All Data', edit: 'All Data', add: true, del: true },
    line_manager: { view: 'Reportees + My Data', edit: 'My Data', add: false, del: false },
    employee: { view: 'All Data', edit: 'My Data', add: false, del: false },
  },
  Leave: {
    managing_partner: { view: 'All Data', edit: 'All Data', add: true, del: true },
    head_of_hr: { view: 'All Data', edit: 'All Data', add: true, del: true },
    line_manager: { view: 'Reportees + My Data', edit: 'Reportees + My Data', add: true, del: false },
    employee: { view: 'My Data', edit: 'My Data', add: true, del: false },
  },
  Attendance: {
    managing_partner: { view: 'All Data', edit: 'All Data', add: true, del: true },
    head_of_hr: { view: 'All Data', edit: 'All Data', add: true, del: true },
    line_manager: { view: 'Reportees + My Data', edit: 'Reportees + My Data', add: true, del: false },
    employee: { view: 'My Data', edit: 'My Data', add: true, del: false },
  },
  Offboarding: {
    managing_partner: { view: 'All Data', edit: 'All Data', add: true, del: true },
    head_of_hr: { view: 'All Data', edit: 'All Data', add: true, del: true },
    line_manager: { view: 'Reportees + My Data', edit: 'No Data', add: false, del: false },
    employee: { view: 'My Data', edit: 'My Data', add: true, del: false },
  },
};

const BLUEPRINTS = [
  {
    id: 'bp-1',
    name: 'Leave Application Approval Blueprint',
    module: 'Leave Tracker',
    stages: ['Submitted', 'Handover Confirmed', 'Line Manager Approval', 'Approved & Calendar Synced'],
    status: 'Active',
  },
  {
    id: 'bp-2',
    name: 'Monthly Payroll Approval Blueprint',
    module: 'Compensation',
    stages: ['Draft Calculation', 'HR Verification', 'Managing Partner Approval', 'Payslips Published'],
    status: 'Active',
  },
  {
    id: 'bp-3',
    name: 'Probation Confirmation Blueprint',
    module: 'Employee Information',
    stages: ['Objectives Set', '6-Values Assessment', 'Final Decision', 'Confirmed Active'],
    status: 'Active',
  },
];

// =========================================================================
// 1. SETTINGS SERVICES HUB (Zoho People #settings/service)
// =========================================================================
export function SettingsServicesGrid({
  orgDetails,
  currentUser,
  employees = [],
  departments = [],
  onNavigateModule,
  onSwitchSettingsTab,
}) {
  const [search, setSearch] = useState('');
  const [enabledMap, setEnabledMap] = useState({});

  useEffect(() => {
    apiGet('/api/v1/workspace/ui-config?key=OPERATIONS_MODULES')
      .then((res) => {
        const val = res?.configs?.OPERATIONS_MODULES || res?.value;
        if (val && typeof val === 'object') setEnabledMap(val);
      })
      .catch(() => {});
  }, []);

  const filtered = ZOHO_SETTINGS_SERVICES.filter((s) => {
    const q = search.trim().toLowerCase();
    return !q || s.name.toLowerCase().includes(q);
  });

  const handleOpenService = (svc) => {
    if (svc.nav.type === 'settingsTab') {
      onSwitchSettingsTab?.(svc.nav.tab);
    } else if (svc.nav.type === 'module') {
      onNavigateModule?.(svc.nav.tab, svc.nav.top, svc.nav.sub || null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#edf1f7] p-5 space-y-4 text-[13px]">
      {/* Top Organization Summary Card (Zoho People Settings Hub Header) */}
      <div className="bg-white rounded-md border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-lg bg-[#191f3a] text-white flex items-center justify-center font-semibold text-base">
            {(orgDetails?.name || 'ND').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {orgDetails?.name || 'Ndakala Advisory LLP'}
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
              <span>{currentUser?.fullName || currentUser?.name || 'Administrator'}</span>
              <span>•</span>
              <span className="capitalize">{(currentUser?.roles?.[0] || 'Admin').replace(/_/g, ' ')}</span>
              <span>•</span>
              <span>Active Staff: <strong className="text-slate-700">{employees.length}</strong></span>
              <span>•</span>
              <span>Departments: <strong className="text-slate-700">{departments.length}</strong></span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Services"
              className="pl-8 pr-3 py-1.5 border border-slate-300 rounded text-xs w-56 bg-white focus:outline-none focus:border-[#0088ff]"
            />
          </div>
          <button
            type="button"
            onClick={() => onSwitchSettingsTab?.('manageservice')}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:border-[#0088ff] text-slate-700 rounded text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Sliders size={13} />
            <span>Manage Service</span>
          </button>
        </div>
      </div>

      {/* Services Grid */}
      <div className="bg-white rounded-md border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-semibold text-slate-800">Services</h4>
          <span className="text-xs text-slate-400">{filtered.length} services</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {filtered.map((svc) => {
            const IconComp = svc.icon;
            const isPaused = enabledMap[svc.id] === false;
            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => handleOpenService(svc)}
                className={`h-[120px] rounded-lg border p-3.5 flex flex-col items-center justify-center gap-2.5 transition-all text-center group ${
                  isPaused
                    ? 'bg-slate-50 border-slate-200 opacity-60 hover:opacity-100'
                    : 'bg-white border-slate-200 hover:border-[#0088ff] hover:shadow-sm'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg border flex items-center justify-center group-hover:scale-105 transition-transform ${svc.color}`}>
                  <IconComp size={19} />
                </div>
                <span className="text-xs font-medium text-slate-800 leading-tight">{svc.name}</span>
                {isPaused && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 font-medium">
                    Disabled
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. MANAGE SERVICE (Zoho People #settings/service/accountsetup/servicesettings)
// =========================================================================
export function ManageServicesPanel({ onShowToast }) {
  const [enabledMap, setEnabledMap] = useState(() =>
    Object.fromEntries(MANAGEABLE_SERVICES_18.map((s) => [s.id, true]))
  );
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    apiGet('/api/v1/workspace/ui-config?key=OPERATIONS_MODULES')
      .then((res) => {
        const val = res?.configs?.OPERATIONS_MODULES || res?.value;
        if (val && typeof val === 'object') {
          setEnabledMap((prev) => ({ ...prev, ...val }));
        }
      })
      .catch(() => {});
  }, []);

  const handleToggle = async (svc) => {
    const nextVal = enabledMap[svc.id] === false ? true : false;
    const nextMap = { ...enabledMap, [svc.id]: nextVal };
    setEnabledMap(nextMap);
    setSavingId(svc.id);
    try {
      await apiPut('/api/v1/workspace/ui-config', {
        key: 'OPERATIONS_MODULES',
        scope: 'ORG',
        value: nextMap,
      });
      onShowToast?.(`${svc.name} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setEnabledMap(enabledMap);
      onShowToast?.(err?.message || 'Failed to update service status', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#edf1f7] p-5 text-[13px]">
      <div className="bg-white rounded-md border border-slate-200 overflow-hidden max-w-5xl mx-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">Manage Service</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enable or disable HR services across your organization. Changes are saved to the database.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {Object.values(enabledMap).filter((v) => v !== false).length} / {MANAGEABLE_SERVICES_18.length} Enabled
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          {MANAGEABLE_SERVICES_18.map((svc, idx) => {
            const isEnabled = enabledMap[svc.id] !== false;
            return (
              <div
                key={svc.id}
                className="flex items-center justify-between p-3.5 border border-slate-200 rounded-md hover:border-slate-300 bg-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-6 h-6 rounded bg-slate-100 text-slate-500 text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 text-xs">{svc.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{svc.subItems}</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingId === svc.id}
                  onClick={() => handleToggle(svc)}
                  aria-label={`Toggle ${svc.name}`}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    isEnabled ? 'bg-[#0088ff]' : 'bg-slate-300'
                  } ${savingId === svc.id ? 'opacity-50' : ''}`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                      isEnabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. USER ACCESS CONTROL (Zoho People #settings/service/accountsetup/roles)
// =========================================================================
export function UserAccessControlPanel({ employees = [], onRefreshAll, onShowToast }) {
  const [uacTab, setUacTab] = useState('users'); // users | roles | functionperms | recordperms
  const [roles, setRoles] = useState([]);
  const [selectedFuncRole, setSelectedFuncRole] = useState('employee');
  const [funcPerms, setFuncPerms] = useState(DEFAULT_FUNCTION_PERMS);
  const [selectedRecordForm, setSelectedRecordForm] = useState('Employee');
  const [recordPerms, setRecordPerms] = useState(DEFAULT_RECORD_PERMS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiGet('/api/v1/roles')
      .then((res) => setRoles(unwrapList(res)))
      .catch(() => {});
    apiGet('/api/v1/workspace/ui-config?key=FUNCTION_PERMISSIONS')
      .then((res) => {
        const val = res?.configs?.FUNCTION_PERMISSIONS || res?.value;
        if (val && typeof val === 'object') setFuncPerms((prev) => ({ ...prev, ...val }));
      })
      .catch(() => {});
    apiGet('/api/v1/workspace/ui-config?key=RECORD_PERMISSIONS')
      .then((res) => {
        const val = res?.configs?.RECORD_PERMISSIONS || res?.value;
        if (val && typeof val === 'object') setRecordPerms((prev) => ({ ...prev, ...val }));
      })
      .catch(() => {});
  }, []);

  const handleToggleFuncPerm = async (permKey) => {
    const curRoleMap = funcPerms[selectedFuncRole] || {};
    const nextVal = !curRoleMap[permKey];
    const nextAll = {
      ...funcPerms,
      [selectedFuncRole]: { ...curRoleMap, [permKey]: nextVal },
    };
    setFuncPerms(nextAll);
    setSaving(true);
    try {
      await apiPut('/api/v1/workspace/ui-config', {
        key: 'FUNCTION_PERMISSIONS',
        scope: 'ORG',
        value: nextAll,
      });
      onShowToast?.('Function permission updated.');
    } catch (err) {
      setFuncPerms(funcPerms);
      onShowToast?.(err?.message || 'Failed to save permission', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeRecordPerm = async (roleKey, field, value) => {
    const formMap = recordPerms[selectedRecordForm] || {};
    const roleRow = formMap[roleKey] || { view: 'My Data', edit: 'My Data', add: false, del: false };
    const nextAll = {
      ...recordPerms,
      [selectedRecordForm]: {
        ...formMap,
        [roleKey]: { ...roleRow, [field]: value },
      },
    };
    setRecordPerms(nextAll);
    setSaving(true);
    try {
      await apiPut('/api/v1/workspace/ui-config', {
        key: 'RECORD_PERMISSIONS',
        scope: 'ORG',
        value: nextAll,
      });
      onShowToast?.('Record permission updated.');
    } catch (err) {
      setRecordPerms(recordPerms);
      onShowToast?.(err?.message || 'Failed to save record permission', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 bg-[#edf1f7] p-4 flex gap-4 overflow-hidden text-[13px]">
      {/* Left UAC Sidebar */}
      <aside className="w-56 bg-white rounded-md border border-slate-200 py-3 flex-shrink-0 overflow-y-auto">
        <div className="px-4 pb-2 mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          User Access Control
        </div>
        {[
          { id: 'users', label: 'Users & Accounts' },
          { id: 'roles', label: 'General Roles' },
          { id: 'functionperms', label: 'Function Based Permissions' },
          { id: 'recordperms', label: 'Record Permissions' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setUacTab(item.id)}
            className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors ${
              uacTab === item.id
                ? 'bg-blue-50 text-[#0088ff] border-r-2 border-[#0088ff] font-semibold'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </aside>

      {/* Main UAC Panel */}
      <div className="flex-1 bg-white rounded-md border border-slate-200 overflow-y-auto">
        {uacTab === 'users' && (
          <OrgAdminEnterprisePanels
            orgTab="users"
            employees={employees}
            onRefreshAll={onRefreshAll}
            onShowToast={onShowToast}
          />
        )}

        {uacTab === 'roles' && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">General Roles</h3>
                <p className="text-xs text-slate-500">System roles governing access across Ndakala People.</p>
              </div>
              <span className="text-xs text-slate-500">Total Roles: {roles.length}</span>
            </div>
            <table className="w-full text-left border-collapse border border-slate-200 text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Role Key</th>
                  <th className="py-2.5 px-4 font-semibold">Role Name</th>
                  <th className="py-2.5 px-4 font-semibold">Description</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Permissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roles.map((r) => (
                  <tr key={r.id || r.key} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{r.key}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{r.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.description || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-[#0088ff]">
                      {r._count?.permissions ?? r.permissions?.length ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {uacTab === 'functionperms' && (
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Function Based Permissions</h3>
                <p className="text-xs text-slate-500">Control directory, org tree, delegation, and workspace features by role.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600 font-medium">Role:</span>
                <select
                  value={selectedFuncRole}
                  onChange={(e) => setSelectedFuncRole(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white font-medium"
                >
                  <option value="employee">Team Member (Employee)</option>
                  <option value="line_manager">Manager (Line Manager)</option>
                  <option value="managing_partner">Admin (Managing Partner)</option>
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse border border-slate-200 text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Function</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FUNCTION_PERMISSION_ROWS.map((row) => {
                  const enabled = Boolean(funcPerms[selectedFuncRole]?.[row.key]);
                  return (
                    <tr key={row.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-800">{row.label}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleFuncPerm(row.key)}
                          className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${
                            enabled ? 'bg-[#0088ff]' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                              enabled ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {uacTab === 'recordperms' && (
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Record Permissions (General Role)</h3>
                <p className="text-xs text-slate-500">Define data visibility and edit scopes per role and module.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600 font-medium">Form:</span>
                <select
                  value={selectedRecordForm}
                  onChange={(e) => setSelectedRecordForm(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white font-medium"
                >
                  {Object.keys(DEFAULT_RECORD_PERMS).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse border border-slate-200 text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Role Name</th>
                  <th className="py-2.5 px-3 font-semibold">View</th>
                  <th className="py-2.5 px-3 font-semibold">Edit</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Add</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  { key: 'managing_partner', label: 'Admin (Managing Partner)' },
                  { key: 'head_of_hr', label: 'HR Director (Head of HR)' },
                  { key: 'line_manager', label: 'Manager (Line Manager)' },
                  { key: 'employee', label: 'Team Member (Employee)' },
                ].map((r) => {
                  const row = recordPerms[selectedRecordForm]?.[r.key] || {
                    view: 'My Data',
                    edit: 'No Data',
                    add: false,
                    del: false,
                  };
                  return (
                    <tr key={r.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-800">{r.label}</td>
                      <td className="py-2.5 px-3">
                        <select
                          value={row.view}
                          disabled={saving}
                          onChange={(e) => handleChangeRecordPerm(r.key, 'view', e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                        >
                          {RECORD_SCOPE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={row.edit}
                          disabled={saving}
                          onChange={(e) => handleChangeRecordPerm(r.key, 'edit', e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                        >
                          {RECORD_SCOPE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(row.add)}
                          disabled={saving}
                          onChange={(e) => handleChangeRecordPerm(r.key, 'add', e.target.checked)}
                          className="rounded border-slate-300 text-[#0088ff]"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(row.del)}
                          disabled={saving}
                          onChange={(e) => handleChangeRecordPerm(r.key, 'del', e.target.checked)}
                          className="rounded border-slate-300 text-[#0088ff]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// =========================================================================
// 4. AUTOMATION & APPROVALS (Zoho People #settings/service/accountsetup/workflow)
// =========================================================================
export function AutomationBuilderPanel({ onShowToast }) {
  const [subTab, setSubTab] = useState('workflows'); // workflows | approvals | blueprints | alerts
  const [workflows, setWorkflows] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wfForm, setWfForm] = useState({
    name: '',
    module: 'Leave Tracker',
    trigger: 'On Create',
    action: 'Send Portal Notification',
  });

  const loadAutomationData = useCallback(async () => {
    setLoading(true);
    try {
      const [wfRes, appRes] = await Promise.all([
        apiGet('/api/v1/settings/workflows').catch(() => ({ items: [] })),
        apiGet('/api/v1/workflows/definitions').catch(() => []),
      ]);
      setWorkflows(unwrapList(wfRes));
      setApprovals(unwrapList(appRes));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAutomationData();
  }, [loadAutomationData]);

  const handleCreateWorkflow = async (e) => {
    e.preventDefault();
    if (!wfForm.name.trim()) return;
    setSaving(true);
    try {
      const created = await apiPost('/api/v1/settings/workflows', {
        name: wfForm.name.trim(),
        module: wfForm.module,
        trigger: wfForm.trigger,
        action: wfForm.action.trim(),
        enabled: true,
      });
      setWorkflows((prev) => [created, ...prev]);
      setWfForm({ name: '', module: 'Leave Tracker', trigger: 'On Create', action: 'Send Portal Notification' });
      setModalOpen(false);
      onShowToast?.('Workflow rule created and saved.');
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to create workflow', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleWorkflow = async (wf) => {
    try {
      const updated = await apiPatch(`/api/v1/settings/workflows/${wf.id}`, {
        enabled: !wf.enabled,
      });
      setWorkflows((prev) => prev.map((x) => (x.id === wf.id ? updated : x)));
      onShowToast?.(`Workflow "${wf.name}" ${updated.enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to update workflow', 'error');
    }
  };

  const handleDeleteWorkflow = async (wf) => {
    try {
      await apiDelete(`/api/v1/settings/workflows/${wf.id}`);
      setWorkflows((prev) => prev.filter((x) => x.id !== wf.id));
      onShowToast?.(`Workflow "${wf.name}" deleted.`);
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to delete workflow', 'error');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#edf1f7] p-5 space-y-4 text-[13px]">
      <div className="bg-white rounded-md border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Automation</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Workflows, multi-stage approval definitions, blueprints, and email alert triggers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'workflows', label: `Workflows (${workflows.length})` },
            { id: 'approvals', label: `Approvals (${approvals.length})` },
            { id: 'blueprints', label: `Blueprints (${BLUEPRINTS.length})` },
            { id: 'alerts', label: 'Email Alerts' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded font-medium text-xs ${
                subTab === t.id ? 'bg-[#0088ff] text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-3.5 py-1.5 bg-[#0088ff] hover:bg-[#0073d9] text-white rounded text-xs font-semibold flex items-center gap-1"
          >
            <Plus size={13} />
            <span>Add Workflow</span>
          </button>
        </div>
      </div>

      {subTab === 'workflows' && (
        <div className="bg-white rounded-md border border-slate-200 overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading workflows...</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Workflow Name</th>
                  <th className="py-2.5 px-3 font-semibold">Form / Module</th>
                  <th className="py-2.5 px-3 font-semibold">Executed On</th>
                  <th className="py-2.5 px-3 font-semibold">Actions</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workflows.map((wf) => (
                  <tr key={wf.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-semibold text-slate-800">{wf.name}</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-medium">
                        {wf.module}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{wf.trigger}</td>
                    <td className="py-3 px-3 text-slate-600">{wf.action}</td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleWorkflow(wf)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          wf.enabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {wf.enabled ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteWorkflow(wf)}
                        title="Delete workflow"
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === 'approvals' && (
        <div className="bg-white rounded-md border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Approval Code</th>
                <th className="py-2.5 px-3 font-semibold">Name</th>
                <th className="py-2.5 px-3 font-semibold">Stages</th>
                <th className="py-2.5 px-3 font-semibold">Maker-Checker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {approvals.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                    No approval definitions configured.
                  </td>
                </tr>
              ) : (
                approvals.map((a) => (
                  <tr key={a.id || a.code} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{a.code}</td>
                    <td className="py-3 px-3 font-semibold text-slate-800">{a.name}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {(a.stages || []).map((s) => s.title || s.stageType).join(' → ') || 'Standard'}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                        {a.preventSelfApproval ? 'Self-Approval Blocked' : 'Standard'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'blueprints' && (
        <div className="space-y-3">
          {BLUEPRINTS.map((bp) => (
            <div key={bp.id} className="bg-white rounded-md border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-slate-800 text-xs">{bp.name}</h4>
                  <span className="text-[11px] text-slate-500">Module: {bp.module}</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                  {bp.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {bp.stages.map((st, idx) => (
                  <React.Fragment key={st}>
                    <div className="px-3 py-1.5 bg-blue-50 border border-blue-200 rounded text-[#0088ff] font-semibold text-[11px]">
                      {idx + 1}. {st}
                    </div>
                    {idx < bp.stages.length - 1 && <span className="text-slate-400 font-semibold">→</span>}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'alerts' && (
        <div className="bg-white rounded-md border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Bell size={15} className="text-[#0088ff]" />
            <h4 className="font-semibold text-slate-800">Email Alert Templates</h4>
          </div>
          <p className="text-xs text-slate-500">
            Transactional notifications for leave approvals, payslip publication, onboarding tasks, and separation clearances dispatch authenticated portal links via your configured From Address.
          </p>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-[#191f3a] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold">Add Workflow</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateWorkflow} className="p-5 space-y-3 text-[13px]">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Workflow Name *</label>
                <input
                  required
                  value={wfForm.name}
                  onChange={(e) => setWfForm({ ...wfForm, name: e.target.value })}
                  placeholder="e.g. Overtime Threshold Alert"
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Form / Module</label>
                  <select
                    value={wfForm.module}
                    onChange={(e) => setWfForm({ ...wfForm, module: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option>Leave Tracker</option>
                    <option>Employee Information</option>
                    <option>Onboarding</option>
                    <option>Attendance</option>
                    <option>Time Tracker</option>
                    <option>Performance</option>
                    <option>Compensation</option>
                    <option>Offboarding</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Executed On</label>
                  <select
                    value={wfForm.trigger}
                    onChange={(e) => setWfForm({ ...wfForm, trigger: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option>On Create</option>
                    <option>On Edit</option>
                    <option>On Approval</option>
                    <option>Date-Based</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Automated Action</label>
                <input
                  required
                  value={wfForm.action}
                  onChange={(e) => setWfForm({ ...wfForm, action: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 rounded text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-[#0088ff] text-white font-semibold rounded hover:bg-[#0073d9] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Workflow'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
