/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthPortal } from './components/AuthPortal';
import { ApplicantPipelineView } from './components/placement/ApplicantPipelineView';
import { CompaniesDrivesView } from './components/placement/CompaniesDrivesView';
import { SkillsMasterView } from './components/placement/SkillsMasterView';
import { StudentsDirectoryView } from './components/placement/StudentsDirectoryView';
import { TpoDashboard } from './components/placement/TpoDashboard';
import { AdminConsoleView } from './components/shared/AdminConsoleView';
import { NotificationsView } from './components/shared/NotificationsView';
import { JobBoardView } from './components/student/JobBoardView';
import { MyApplicationsView } from './components/student/MyApplicationsView';
import { ResumeManagerView } from './components/student/ResumeManagerView';
import { SkillGapInsightsView } from './components/student/SkillGapInsightsView';
import { StudentDashboard } from './components/student/StudentDashboard';
import { StudentProfileView } from './components/student/StudentProfileView';
import { api, setInMemorySession, setSessionListener } from './lib/api';
import type { AuthSession } from './types/placement';

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [inspectJobId, setInspectJobId] = useState<number | null>(null);
  const [pipelineJobId, setPipelineJobId] = useState<number | null>(null);

  useEffect(() => {
    setSessionListener((next) => {
      setSession(next);
    });
  }, []);

  useEffect(() => {
    if (!session) {
      setUnreadCount(0);
      return;
    }
    api
      .getNotifications()
      .then((list) => setUnreadCount(list.filter((n) => !n.isRead).length))
      .catch(() => undefined);
  }, [session, activeTab]);

  function handleAuthenticated(nextSession: AuthSession) {
    setInMemorySession(nextSession);
    setSession(nextSession);
    setActiveTab('dashboard');
    setInspectJobId(null);
    setPipelineJobId(null);
  }

  async function handleLogout() {
    await api.logout();
    setSession(null);
    setActiveTab('dashboard');
  }

  if (!session) {
    return <AuthPortal onAuthenticated={handleAuthenticated} />;
  }

  const role = session.user.role;

  const topAction =
    role === 'PLACEMENT_OFFICER' || role === 'ADMIN' ? (
      <button
        type="button"
        onClick={() => api.exportPlacementsCsv()}
        className="px-3.5 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Export Report</span>
      </button>
    ) : role === 'STUDENT' ? (
      <button
        type="button"
        onClick={() => setActiveTab('jobs')}
        className="px-3.5 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md whitespace-nowrap shrink-0"
      >
        Eligible Drives
      </button>
    ) : undefined;

  return (
    <AppShell
      user={session.user}
      activeTab={activeTab}
      unreadCount={unreadCount}
      onSelectTab={setActiveTab}
      onLogout={handleLogout}
      topAction={topAction}
    >
      {/* STUDENT PORTAL */}
      {role === 'STUDENT' && activeTab === 'dashboard' ? (
        <StudentDashboard
          onNavigate={setActiveTab}
          onInspectJob={(jobId) => {
            setInspectJobId(jobId);
            setActiveTab('jobs');
          }}
        />
      ) : null}

      {role === 'STUDENT' && activeTab === 'jobs' ? (
        <JobBoardView
          initialJobId={inspectJobId}
          onClearInitialJob={() => setInspectJobId(null)}
        />
      ) : null}

      {role === 'STUDENT' && activeTab === 'applications' ? (
        <MyApplicationsView onBrowseJobs={() => setActiveTab('jobs')} />
      ) : null}

      {role === 'STUDENT' && activeTab === 'skill-gap' ? (
        <SkillGapInsightsView
          onInspectJob={(jobId) => {
            setInspectJobId(jobId);
            setActiveTab('jobs');
          }}
        />
      ) : null}

      {role === 'STUDENT' && activeTab === 'resumes' ? <ResumeManagerView /> : null}
      {role === 'STUDENT' && activeTab === 'profile' ? <StudentProfileView /> : null}

      {/* TPO / RECRUITER / ADMIN PORTALS */}
      {role !== 'STUDENT' && activeTab === 'dashboard' ? (
        <TpoDashboard role={role} onNavigate={setActiveTab} />
      ) : null}

      {role !== 'STUDENT' && activeTab === 'drives' ? (
        <CompaniesDrivesView
          role={role}
          onOpenPipelineForJob={(jobId) => {
            setPipelineJobId(jobId);
            setActiveTab('pipeline');
          }}
        />
      ) : null}

      {role !== 'STUDENT' && activeTab === 'pipeline' ? (
        <ApplicantPipelineView role={role} initialJobId={pipelineJobId} />
      ) : null}

      {(role === 'PLACEMENT_OFFICER' || role === 'ADMIN') && activeTab === 'students' ? (
        <StudentsDirectoryView />
      ) : null}

      {(role === 'PLACEMENT_OFFICER' || role === 'ADMIN') && activeTab === 'skills' ? (
        <SkillsMasterView />
      ) : null}

      {role === 'ADMIN' && activeTab === 'admin' ? <AdminConsoleView /> : null}

      {/* SHARED NOTIFICATIONS */}
      {activeTab === 'notifications' ? (
        <NotificationsView onUnreadCountChange={setUnreadCount} />
      ) : null}
    </AppShell>
  );
}
