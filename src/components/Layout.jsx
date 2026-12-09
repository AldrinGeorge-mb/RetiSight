import React, { useState } from 'react';
import {
  Eye,
  Users,
  Camera,
  ClipboardCheck,
  History,
  Settings,
  BookOpen,
  LogOut,
  Menu,
  X,
  ShieldAlert,
  Clock,
  AlertOctagon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../services/mockBackend';

const NAV_ITEMS = [
  {
    id: 'patients',
    label: 'Patients & Consent',
    icon: Users,
    roles: [ROLES.WORKER, ROLES.ADMIN],
  },
  {
    id: 'screening',
    label: 'New Screening',
    icon: Camera,
    roles: [ROLES.WORKER],
  },
  {
    id: 'queue',
    label: 'Review Queue',
    icon: ClipboardCheck,
    roles: [ROLES.OPHTHALMOLOGIST, ROLES.ADMIN],
  },
  {
    id: 'history',
    label: 'Screening History',
    icon: History,
    roles: [ROLES.WORKER, ROLES.OPHTHALMOLOGIST, ROLES.ADMIN],
  },
  {
    id: 'admin',
    label: 'Admin Console',
    icon: Settings,
    roles: [ROLES.ADMIN],
  },
];

export function ForbiddenScreen({ currentRoute, userRole, onNavigateDefault }) {
  return (
    <div className="max-w-xl mx-auto my-12 bg-white rounded-2xl border border-rose-200 shadow-sm p-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-800 text-xs font-bold border border-rose-200">
        HTTP 403 • FORBIDDEN_ROLE
      </div>
      <h1 className="mt-3 text-2xl font-bold text-slate-900">Access Denied</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your current role (<strong>{userRole}</strong>) does not have permission to access the{' '}
        <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">{currentRoute}</code> module under RetiSight
        RBAC policy.
      </p>
      <button
        type="button"
        onClick={onNavigateDefault}
        className="mt-6 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition cursor-pointer"
      >
        Return to Authorized Workspace
      </button>
    </div>
  );
}

export default function Layout({ activePage, onNavigate, onOpenGuide, children }) {
  const { user, settings, logout, triggerTimeoutPreview } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role));

  const roleBadgeColor =
    user?.role === ROLES.WORKER
      ? 'bg-teal-50 text-teal-800 border-teal-200'
      : user?.role === ROLES.OPHTHALMOLOGIST
      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
      : 'bg-slate-100 text-slate-800 border-slate-300';

  const handleNavClick = (id) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800 no-print">
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-teal-300 shrink-0">
            <Eye className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-lg tracking-tight text-white">RetiSight</div>
            <div className="text-[11px] text-teal-300/90 truncate">20D Fundus AI Triage</div>
          </div>
        </div>

        <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto" aria-label="Main Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'queue' && user?.role === ROLES.ADMIN && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-200">Oversight</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {settings?.modelFaultSimulated && (
            <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-700/60 text-rose-200 text-xs flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />
              <span>AI Model Offline (Fault Active)</span>
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/70">
            <div className="text-xs font-bold text-white truncate">{user?.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user?.facility}</div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-900/70 text-teal-200 border border-teal-700/60">
                {user?.role}
              </span>
              <button
                type="button"
                onClick={triggerTimeoutPreview}
                title="Preview inactivity timeout modal"
                className="text-[11px] text-slate-400 hover:text-teal-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Clock className="w-3 h-3" />
                {settings?.sessionTimeoutMinutes}m
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white text-sm font-semibold transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-72 bg-slate-900 text-slate-100 p-4 flex flex-col justify-between shadow-2xl">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <Eye className="w-5 h-5 text-teal-400" />
                  <span className="font-bold text-white">RetiSight</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 space-y-1.5">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                        isActive ? 'bg-teal-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="text-xs">
                <div className="font-bold text-white">{user?.name}</div>
                <div className="text-slate-400">{user?.role}</div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-700 text-slate-200 text-sm font-semibold"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0">
        {/* Top Bar (Permanent Help/User Guide Trigger across all pages) */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-900 text-sm sm:text-base truncate">
                  {NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Screening Result'}
                </span>
                <span className={`hidden sm:inline-flex text-xs font-semibold px-2.5 py-0.5 rounded-full border ${roleBadgeColor}`}>
                  {user?.role}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-teal-700" />
              <span className="hidden sm:inline">User Guide &amp; 20D Alignment</span>
              <span className="sm:hidden">Guide</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
