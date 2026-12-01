import React, { useState, useEffect, useRef } from 'react';
import {
  Pin,
  MessageSquare,
  Users,
  HelpCircle,
  X,
  Search,
  Plus,
  Trash2,
  Globe,
  Check,
  Send,
  ArrowUpRight,
} from './Icons';

const DEFAULT_DEPT_CHANNELS = [
  {
    id: 'general',
    name: 'all-firm-announcements',
    label: '# All Firm',
    dept: 'All Practice Areas',
    topic: 'Firm-wide updates, partner communiqués, and operational announcements',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-g1',
        senderName: 'Managing Partner',
        senderRole: 'Executive',
        time: 'Today at 08:30 AM',
        text: 'Welcome team to Q4 advisory deliverables push. Please ensure all project timesheets are finalized before Friday close of business.',
      },
      {
        id: 'msg-g2',
        senderName: 'HR Lead',
        senderRole: 'People & Ops',
        time: 'Today at 09:15 AM',
        text: 'Reminder: Biannual self-appraisal submissions are active in the Performance module. Please record your review meetings with line managers.',
      },
    ],
  },
  {
    id: 'audit',
    name: 'audit-and-assurance',
    label: '# Audit & Assurance',
    dept: 'Audit & Assurance',
    topic: 'Statutory audit engagements, working paper sign-offs, and ISA standards',
    unreadCount: 2,
    messages: [
      {
        id: 'msg-aud1',
        senderName: 'Audit Senior Manager',
        senderRole: 'Senior Manager',
        time: 'Yesterday at 04:20 PM',
        text: 'Team, please ensure the substantive sampling documentation for the financial institutions portfolio is filed in the client OneDrive folder.',
      },
      {
        id: 'msg-aud2',
        senderName: 'Advisory Associate',
        senderRole: 'Associate',
        time: 'Today at 10:05 AM',
        text: 'Substantive analytics for Q3 bank reconciliations are compiled and submitted for partner review.',
      },
    ],
  },
  {
    id: 'tax',
    name: 'tax-and-regulatory',
    label: '# Tax & Regulatory',
    dept: 'Tax & Regulatory Advisory',
    topic: 'Corporate tax compliance, KRA audits, transfer pricing, and VAT returns',
    unreadCount: 1,
    messages: [
      {
        id: 'msg-tax1',
        senderName: 'Dr. Brian Kiprono',
        senderRole: 'Senior Manager',
        time: 'Today at 09:40 AM',
        text: 'KRA monthly VAT withholding schedules are reconciled. Drafting the advisory opinion on transfer pricing documentation for our multinational retail client.',
      },
    ],
  },
  {
    id: 'advisory',
    name: 'advisory-and-strategy',
    label: '# Advisory & Strategy',
    dept: 'Advisory & Strategy Consulting',
    topic: 'Management consulting, business turnaround, and strategic transformation',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-adv1',
        senderName: 'Amina Ochieng',
        senderRole: 'Partner',
        time: 'Yesterday at 11:30 AM',
        text: 'The financial modeling deliverable for the energy sector feasibility study received client sign-off this morning. Excellent execution team.',
      },
      {
        id: 'msg-adv2',
        senderName: 'Emilio Ogega',
        senderRole: 'Associate',
        time: 'Yesterday at 02:15 PM',
        text: 'Slide deck updated with sensitivity analysis across inflation and foreign exchange scenarios.',
      },
    ],
  },
  {
    id: 'forensics',
    name: 'forensics-and-financial-crime',
    label: '# Forensics & Financial Crime',
    dept: 'Forensic & Financial Crime Investigation',
    topic: 'Fraud investigations, digital forensics, anti-money laundering (AML), and expert witness',
    unreadCount: 1,
    messages: [
      {
        id: 'msg-for1',
        senderName: 'Faith Mutua',
        senderRole: 'Senior Manager',
        time: 'Today at 10:45 AM',
        text: 'Chain of custody verified on digital evidence drives. Beginning ledger reconciliation for forensic transaction audit.',
      },
    ],
  },
  {
    id: 'cyber',
    name: 'tech-and-cybersecurity',
    label: '# Tech & Cyber',
    dept: 'Technology Consulting & Cybersecurity',
    topic: 'IT audit, cybersecurity penetration testing, ISO 27001 ISMS, and cloud governance',
    unreadCount: 1,
    messages: [
      {
        id: 'msg-cyb1',
        senderName: 'Dennis Ombati',
        senderRole: 'Manager',
        time: 'Today at 11:10 AM',
        text: 'Completed external vulnerability scan on client cloud perimeter. Zero critical vulnerabilities detected; full remediation report in progress.',
      },
    ],
  },
  {
    id: 'deal',
    name: 'corporate-finance-deals',
    label: '# Corporate Finance',
    dept: 'Corporate Finance & Deal Advisory',
    topic: 'M&A due diligence, business valuation, capital raising, and financial modeling',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-cf1',
        senderName: 'Collins Rotich',
        senderRole: 'Senior Associate',
        time: 'Today at 08:50 AM',
        text: 'Quality of Earnings (QoE) working model updated with adjusted trailing-twelve-months EBITDA numbers.',
      },
    ],
  },
  {
    id: 'esg',
    name: 'esg-and-sustainability',
    label: '# ESG & Sustainability',
    dept: 'ESG & Sustainability Advisory',
    topic: 'Sustainability reporting, carbon accounting, climate risk disclosures, and GRI/IFRS S1/S2',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-esg1',
        senderName: 'Grace Nyambura',
        senderRole: 'Senior Associate',
        time: 'Yesterday at 03:30 PM',
        text: 'Scope 1 and Scope 2 GHG emissions baseline calculated for manufacturing sector client. Preparing draft climate risk disclosure note.',
      },
    ],
  },
  {
    id: 'legal',
    name: 'legal-and-governance',
    label: '# Legal & Governance',
    dept: 'Legal & Governance Services',
    topic: 'Corporate secretarial, regulatory licensing, contract review, and Board resolutions',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-leg1',
        senderName: 'Sharon Cherop',
        senderRole: 'Associate',
        time: 'Today at 09:00 AM',
        text: 'Annual compliance filings for advisory clients filed with the Business Registration Service (BRS).',
      },
    ],
  },
  {
    id: 'hr-ops',
    name: 'people-and-operations',
    label: '# People & Operations',
    dept: 'People & Operations',
    topic: 'Talent management, employee relations, onboarding, and payroll compliance',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-hr1',
        senderName: 'HR Lead',
        senderRole: 'People & Ops',
        time: 'Today at 10:30 AM',
        text: 'Onboarding pack issued for new associates joining next Monday. M365 accounts provisioned and security credentials staged.',
      },
    ],
  },
  {
    id: 'ict',
    name: 'ict-infrastructure',
    label: '# ICT & Cloud',
    dept: 'ICT',
    topic: 'Hardware provisioning, network access, VPN tunnels, and system uptime',
    unreadCount: 0,
    messages: [
      {
        id: 'msg-ict1',
        senderName: 'ICT Administrator',
        senderRole: 'ICT Admin',
        time: 'Today at 08:00 AM',
        text: 'All core infrastructure services operating normally. DuckDNS SSL certificates refreshed.',
      },
    ],
  },
];

export default function BottomUtilityDock({
  employees = [],
  currentUser,
  onNavigateTab,
}) {
  const corporateDomain =
    currentUser?.email?.split('@')[1] ||
    employees[0]?.workEmail?.split('@')[1] ||
    employees[0]?.email?.split('@')[1] ||
    'domain.com';
  const supportEmail = `support@${corporateDomain}`;
  const [activeDrawer, setActiveDrawer] = useState(null); // 'pins', 'chats', 'contacts', 'support', null
  const [language, setLanguage] = useState('English');
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);

  // My Pins State (persisted in localStorage)
  const [pins, setPins] = useState(() => {
    try {
      const saved = localStorage.getItem('ndakala_my_pins');
      return saved
        ? JSON.parse(saved)
        : [
            { id: '1', title: 'Advisory Project Milestones Q4', tag: 'High Priority', time: 'Pinned Today' },
            { id: '2', title: 'Kenyan SHIF & Housing Levy Guidelines', tag: 'Compliance', time: 'Pinned Yesterday' },
          ];
    } catch {
      return [];
    }
  });
  const [newPinTitle, setNewPinTitle] = useState('');

  // Support Search
  const [supportQuery, setSupportQuery] = useState('');
  const [contactQuery, setContactQuery] = useState('');

  // Departmental Channels State (persisted in localStorage)
  const [deptChannels, setDeptChannels] = useState(() => {
    try {
      const saved = localStorage.getItem('ndakala_department_chats_v1');
      return saved ? JSON.parse(saved) : DEFAULT_DEPT_CHANNELS;
    } catch {
      return DEFAULT_DEPT_CHANNELS;
    }
  });
  const [selectedChannelId, setSelectedChannelId] = useState('general');
  const [chatMessageText, setChatMessageText] = useState('');
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const chatScrollRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem('ndakala_department_chats_v1', JSON.stringify(deptChannels));
    } catch {
      // silent
    }
  }, [deptChannels]);

  const activeChannel = deptChannels.find((c) => c.id === selectedChannelId) || deptChannels[0];

  const handleSendMessage = (e) => {
    if (e) e.preventDefault();
    if (!chatMessageText.trim()) return;

    const senderName =
      currentUser?.fullName ||
      currentUser?.name ||
      employees.find((emp) => emp.id === currentUser?.employeeId || emp.workEmail === currentUser?.email)?.firstName ||
      'Team Member';
    const senderRole = currentUser?.role ? String(currentUser.role).replace(/_/g, ' ') : 'Staff';

    const newMsg = {
      id: `msg-${Date.now()}`,
      senderName,
      senderRole,
      time: 'Just now',
      text: chatMessageText.trim(),
      isSelf: true,
    };

    setDeptChannels((prev) =>
      prev.map((ch) =>
        ch.id === selectedChannelId
          ? { ...ch, messages: [...ch.messages, newMsg] }
          : ch
      )
    );
    setChatMessageText('');
    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);
  };

  useEffect(() => {
    try {
      localStorage.setItem('ndakala_my_pins', JSON.stringify(pins));
    } catch {
      // silent
    }
  }, [pins]);

  const handleAddPin = (e) => {
    e.preventDefault();
    if (!newPinTitle.trim()) return;
    const newEntry = {
      id: String(Date.now()),
      title: newPinTitle.trim(),
      tag: 'Quick Note',
      time: 'Just now',
    };
    setPins([newEntry, ...pins]);
    setNewPinTitle('');
  };

  const handleDeletePin = (id) => {
    setPins(pins.filter((p) => p.id !== id));
  };

  const supportFaqs = [
    {
      q: 'How are Kenyan statutory deductions calculated?',
      a: 'PAYE uses progressive KRA bands, NSSF follows Tier I/II ceiling, SHIF is 2.75% of gross pay, and Affordable Housing Levy is 1.5% with dual employer matching.',
    },
    {
      q: 'How does leave carry-over work?',
      a: 'Statutory annual leave allows up to 5 days carry-over with manager approval, expiring after 180 days per Kenyan Employment Act 2007.',
    },
    {
      q: 'How does Microsoft 365 document sync work?',
      a: 'Employee documents and HR letters are stored securely in the platform and synced to the organization Microsoft 365 library.',
    },
    {
      q: 'Where do I find my digital payslip?',
      a: 'Go to Compensation > Payroll & Payslips or My Space > Overview > Files to preview and download certified PDF payslips.',
    },
  ];

  const filteredFaqs = supportFaqs.filter(
    (f) =>
      f.q.toLowerCase().includes(supportQuery.toLowerCase()) ||
      f.a.toLowerCase().includes(supportQuery.toLowerCase())
  );

  const filteredContacts = employees.filter((emp) => {
    const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
    const email = (emp.workEmail || '').toLowerCase();
    const dept = (emp.department?.name || emp.department || '').toLowerCase();
    const q = contactQuery.toLowerCase();
    return fullName.includes(q) || email.includes(q) || dept.includes(q);
  });

  return (
    <>
      {/* ==================== PINNED BOTTOM UTILITY BAR (28px) ==================== */}
      <footer className="h-7 bg-[#191f3a] text-slate-300 text-[11px] border-t border-[#12172d] px-4 flex items-center justify-between flex-shrink-0 z-40 select-none">
        {/* Left: Language Selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLangDropdownOpen(!langDropdownOpen)}
            className="flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
          >
            <Globe size={13} className="text-[#0088ff]" />
            <span>{language}</span>
          </button>

          {langDropdownOpen && (
            <div className="absolute bottom-8 left-0 w-32 bg-white text-slate-800 rounded shadow-xl border border-slate-200 py-1 z-50 animate-fadeIn">
              {['English', 'Kiswahili'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setLanguage(lang);
                    setLangDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between ${
                    language === lang ? 'bg-blue-50 text-[#0088ff] font-semibold' : 'hover:bg-slate-50'
                  }`}
                >
                  <span>{lang}</span>
                  {language === lang && <Check size={12} />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Utility dock items matching Zoho People */}
        <div className="flex items-center space-x-5">
          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'pins' ? null : 'pins')}
            className={`flex items-center gap-1.5 transition-colors ${
              activeDrawer === 'pins' ? 'text-amber-400 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Pin size={12} className="text-amber-400" />
            <span>My Pins</span>
            {pins.length > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 rounded-full text-[11px]">
                {pins.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'chats' ? null : 'chats')}
            className={`flex items-center gap-1.5 transition-colors ${
              activeDrawer === 'chats' ? 'text-[#0088ff] font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MessageSquare size={12} className="text-[#0088ff]" />
            <span>Chats</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'contacts' ? null : 'contacts')}
            className={`flex items-center gap-1.5 transition-colors ${
              activeDrawer === 'contacts' ? 'text-emerald-400 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users size={12} className="text-emerald-400" />
            <span>Contacts</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'support' ? null : 'support')}
            className={`flex items-center gap-1.5 transition-colors ${
              activeDrawer === 'support' ? 'text-cyan-400 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <HelpCircle size={12} className="text-cyan-400" />
            <span>Support Hub</span>
          </button>
        </div>
      </footer>

      {/* ==================== SLIDE-OVER DRAWERS ==================== */}

      {/* 1. Support Hub Drawer (Zoho People Help Widget) */}
      {activeDrawer === 'support' && (
        <div className="fixed inset-y-0 right-0 w-[420px] bg-white shadow-2xl border-l border-slate-200 z-50 flex flex-col animate-slideLeft">
          <div className="p-4 bg-[#191f3a] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded bg-[#0088ff] flex items-center justify-center font-semibold text-xs">
                NP
              </div>
              <div>
                <h3 className="text-ui-card">HR Help & Support Center</h3>
                <p className="text-[11px] text-slate-300">Ndakala Advisory Knowledge & Support</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              className="text-slate-400 hover:text-white p-1"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-3 bg-slate-50 border-b border-slate-200">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={supportQuery}
                onChange={(e) => setSupportQuery(e.target.value)}
                placeholder="Search FAQs, Kenya statutory policies..."
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded text-xs focus:outline-none focus:border-[#0088ff]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[13px]">
            <div>
              <h4 className="font-semibold text-slate-800 mb-2 uppercase text-[11px] tracking-wider text-slate-400">
                Frequently Asked Questions
              </h4>
              <div className="space-y-2.5">
                {filteredFaqs.map((faq, i) => (
                  <div key={i} className="p-3 border border-slate-200 rounded-lg hover:border-blue-200 transition-colors">
                    <p className="font-semibold text-slate-900 mb-1">{faq.q}</p>
                    <p className="text-slate-600 leading-relaxed text-[11px]">{faq.a}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg">
              <h5 className="font-semibold text-[#0088ff] mb-1">Direct HR Support Desk</h5>
              <p className="text-slate-600 text-[11px] mb-2">
                Need urgent assistance with payroll reconciliation, M365 authentication, or leave disputes?
              </p>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-slate-800">
                  {supportEmail}
                </span>
                <span className="text-[11px] text-slate-500">• 08:30 - 17:30 EAT</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. My Pins Drawer */}
      {activeDrawer === 'pins' && (
        <div className="fixed inset-y-0 right-0 w-[380px] bg-white shadow-2xl border-l border-slate-200 z-50 flex flex-col animate-slideLeft">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Pin size={16} className="text-amber-500" />
              <h3 className="text-ui-card text-slate-800">My Pins & Quick Notes</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              className="text-slate-400 hover:text-slate-700 p-1"
            >
              <X size={16} />
            </button>
          </div>

          <form onSubmit={handleAddPin} className="p-3 bg-white border-b border-slate-100 flex gap-2">
            <input
              type="text"
              value={newPinTitle}
              onChange={(e) => setNewPinTitle(e.target.value)}
              placeholder="Pin a quick note or task..."
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded text-xs focus:outline-none focus:border-[#0088ff]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#0088ff] text-white rounded text-xs font-medium hover:bg-[#0073d9]"
            >
              <Plus size={14} />
            </button>
          </form>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-[13px]">
            {pins.map((pin) => (
              <div
                key={pin.id}
                className="p-3 border border-slate-200 rounded-lg bg-amber-50/30 flex items-start justify-between group hover:border-amber-300 transition-colors"
              >
                <div>
                  <p className="font-medium text-slate-800 mb-1">{pin.title}</p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-semibold">
                      {pin.tag}
                    </span>
                    <span>{pin.time}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeletePin(pin.id)}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 p-1 transition-opacity"
                  title="Remove Pin"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {pins.length === 0 && (
              <div className="py-12 text-center text-slate-400 text-xs">No pinned notes yet.</div>
            )}
          </div>
        </div>
      )}

      {/* 3. Contacts Drawer */}
      {activeDrawer === 'contacts' && (
        <div className="fixed inset-y-0 right-0 w-[400px] bg-white shadow-2xl border-l border-slate-200 z-50 flex flex-col animate-slideLeft">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-emerald-500" />
              <h3 className="text-ui-card text-slate-800">Firm Directory & Contacts</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              className="text-slate-400 hover:text-slate-700 p-1"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder="Search colleagues by name, email, department..."
                className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded text-xs focus:outline-none focus:border-[#0088ff]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-[13px]">
            {filteredContacts.map((emp) => (
              <div key={emp.id} className="p-3 hover:bg-slate-50 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-800">
                    {emp.firstName} {emp.lastName}
                  </p>
                  <p className="text-[11px] text-slate-500">{emp.jobTitle || emp.position?.title || 'Team Member'}</p>
                  <p className="font-mono text-[11px] text-[#0088ff]">{emp.workEmail || '-'}</p>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {emp.department?.name || emp.department || 'Advisory'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Departmental Channels & Cliq Drawer */}
      {activeDrawer === 'chats' && (
        <div className="fixed inset-y-0 right-0 w-[460px] max-w-[95vw] bg-white shadow-2xl border-l border-slate-200 z-50 flex flex-col animate-slideLeft text-xs">
          {/* Drawer Top Header */}
          <div className="p-3.5 bg-slate-900 text-white flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded bg-[#0088ff] flex items-center justify-center text-white flex-shrink-0">
                <MessageSquare size={14} />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-xs truncate">Departmental Channels</h3>
                <p className="text-[10px] text-slate-300 truncate">
                  {activeChannel?.dept || 'All Practice Areas'} • {activeChannel?.name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveDrawer(null);
                  onNavigateTab?.('workspace', 'team');
                }}
                className="text-[10px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors inline-flex items-center gap-1"
                title="Open full Team Space Wall"
              >
                Team Wall <ArrowUpRight size={10} />
              </button>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="text-slate-400 hover:text-white p-1 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Department Channel Tabs Bar (Horizontally scrollable) */}
          <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto flex-shrink-0 scrollbar-thin">
            {deptChannels.map((ch) => {
              const active = ch.id === selectedChannelId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setSelectedChannelId(ch.id);
                    setChatSearchQuery('');
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 flex-shrink-0 ${
                    active
                      ? 'bg-[#0088ff] text-white font-semibold shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span>{ch.label}</span>
                  {ch.unreadCount > 0 && !active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Channel Meta & Search Bar */}
          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-slate-800 truncate">
                #{activeChannel.name}
              </p>
              <p className="text-[10px] text-slate-500 truncate">{activeChannel.topic}</p>
            </div>
            <div className="relative w-36 flex-shrink-0">
              <Search size={11} className="absolute left-2 top-2 text-slate-400" />
              <input
                type="text"
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
                placeholder="Filter messages..."
                className="w-full pl-6 pr-2 py-1 text-[11px] border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0088ff]"
              />
            </div>
          </div>

          {/* Messages Stream */}
          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#f8fafc]"
          >
            {activeChannel.messages
              .filter((m) =>
                chatSearchQuery
                  ? m.text.toLowerCase().includes(chatSearchQuery.toLowerCase()) ||
                    m.senderName.toLowerCase().includes(chatSearchQuery.toLowerCase())
                  : true
              )
              .map((msg) => {
                const initials = (msg.senderName || 'TM')
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 ${
                      msg.isSelf ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold text-[10px] flex-shrink-0 shadow-xs ${
                        msg.isSelf
                          ? 'bg-[#0088ff] text-white'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {initials}
                    </div>
                    <div
                      className={`max-w-[82%] rounded-lg p-2.5 border shadow-2xs ${
                        msg.isSelf
                          ? 'bg-blue-50/70 border-blue-200 text-slate-800'
                          : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-[11px] text-slate-900">
                          {msg.senderName}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 font-medium">
                          {msg.senderRole}
                        </span>
                        <span className="text-[10px] text-slate-400 ml-auto">
                          {msg.time}
                        </span>
                      </div>
                      <p className="text-[12px] leading-relaxed text-slate-700 whitespace-pre-wrap">
                        {msg.text}
                      </p>
                    </div>
                  </div>
                );
              })}

            {activeChannel.messages.length === 0 && (
              <div className="py-12 text-center text-slate-400">
                <MessageSquare size={24} className="mx-auto mb-1.5 opacity-50" />
                <p>No messages in #{activeChannel.name} yet.</p>
                <p className="text-[11px]">Start the conversation below.</p>
              </div>
            )}
          </div>

          {/* Message Composer */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-white border-t border-slate-200 flex-shrink-0"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={chatMessageText}
                onChange={(e) => setChatMessageText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={`Message #${activeChannel.name}... (Enter to send)`}
                className="flex-1 p-2 border border-slate-200 rounded-md text-xs resize-none focus:outline-none focus:border-[#0088ff] focus:ring-1 focus:ring-blue-100"
              />
              <button
                type="submit"
                disabled={!chatMessageText.trim()}
                className="h-14 px-3.5 rounded-md bg-[#0088ff] hover:bg-blue-600 disabled:opacity-40 disabled:hover:bg-[#0088ff] text-white flex items-center justify-center transition-colors shadow-2xs"
                title="Send message"
              >
                <Send size={14} />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-0.5">
              <span>Channel: #{activeChannel.name}</span>
              <span>Press Enter to send, Shift+Enter for new line</span>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
