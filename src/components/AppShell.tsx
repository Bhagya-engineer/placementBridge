import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardList,
  FileText,
  Kanban,
  Layers,
  LogOut,
  Menu,
  Shield,
  Target,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Role, User } from '../types/placement';

export interface NavItem {
  id: string;
  label: string;
  icon: typeof BarChart3;
}

export function getNavItemsForRole(role: Role): NavItem[] {
  if (role === 'STUDENT') {
    return [
      { id: 'dashboard', label: 'Overview', icon: BarChart3 },
      { id: 'jobs', label: 'Job Board', icon: Briefcase },
      { id: 'applications', label: 'My Applications', icon: ClipboardList },
      { id: 'skill-gap', label: 'Skill-Gap Insights', icon: Target },
      { id: 'resumes', label: 'Resume Manager', icon: FileText },
      { id: 'profile', label: 'My Profile', icon: UserCircle },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  if (role === 'PLACEMENT_OFFICER') {
    return [
      { id: 'dashboard', label: 'TPO Analytics', icon: BarChart3 },
      { id: 'drives', label: 'Companies & Drives', icon: Building2 },
      { id: 'pipeline', label: 'Applicant Pipeline', icon: Kanban },
      { id: 'students', label: 'Students Directory', icon: Users },
      { id: 'skills', label: 'Skills Master', icon: Layers },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  if (role === 'RECRUITER') {
    return [
      { id: 'dashboard', label: 'Recruiter Overview', icon: BarChart3 },
      { id: 'drives', label: 'Company & Jobs', icon: Building2 },
      { id: 'pipeline', label: 'Applicants & Rounds', icon: Kanban },
      { id: 'notifications', label: 'Notifications', icon: Bell },
    ];
  }
  // ADMIN
  return [
    { id: 'dashboard', label: 'Campus Analytics', icon: BarChart3 },
    { id: 'admin', label: 'Users & Audit Logs', icon: Shield },
    { id: 'drives', label: 'Companies & Drives', icon: Building2 },
    { id: 'pipeline', label: 'Applicant Pipeline', icon: Kanban },
    { id: 'students', label: 'Students Directory', icon: Users },
    { id: 'skills', label: 'Skills Master', icon: Layers },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ];
}

const ROLE_LABELS: Record<Role, string> = {
  STUDENT: 'Student Portal',
  PLACEMENT_OFFICER: 'Placement Cell (TPO)',
  RECRUITER: 'Recruiter Portal',
  ADMIN: 'System Admin',
};

interface AppShellProps {
  user: User;
  activeTab: string;
  unreadCount: number;
  onSelectTab: (tab: string) => void;
  onLogout: () => void;
  topAction?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  user,
  activeTab,
  unreadCount,
  onSelectTab,
  onLogout,
  topAction,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navItems = getNavItemsForRole(user.role);
  const activeItem = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          PlaceBridge
        </span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100">
        <div className="text-xs font-semibold text-slate-900 truncate">{user.fullName}</div>
        <div className="text-xs text-slate-500 truncate mt-0.5">
          {ROLE_LABELS[user.role]}
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-900 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-800' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadCount > 0 ? (
                <span className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                  {unreadCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50/60 rounded-md transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10">{sidebarContent}</div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-5 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate">
              <span className="hidden sm:inline">{ROLE_LABELS[user.role]}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="text-sm font-semibold text-slate-900 truncate">
                {activeItem?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {topAction}
            <button
              type="button"
              onClick={() => onSelectTab('notifications')}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span className="font-mono tabular-nums">{unreadCount}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
