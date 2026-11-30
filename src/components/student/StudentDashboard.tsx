import { ArrowUpRight, CheckCircle2, FileText, Target, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Application, Job, NotificationItem, StudentProfile } from '../../types/placement';
import {
  ApplicationStatusText,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PlacementStatusText,
  formatDateShort,
} from '../shared/StatusText';

interface StudentDashboardProps {
  onNavigate: (tab: string) => void;
  onInspectJob: (jobId: number) => void;
}

export function StudentDashboard({ onNavigate, onInspectJob }: StudentDashboardProps) {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [p, j, a, n] = await Promise.all([
        api.getMyProfile(),
        api.getJobs(),
        api.getMyApplications(),
        api.getNotifications(),
      ]);
      setProfile(p);
      setJobs(j);
      setApplications(a);
      setNotifications(n);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load student dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingRows rows={4} />
        <LoadingRows rows={4} />
      </div>
    );
  }

  if (error || !profile) {
    return <ErrorBanner message={error || 'Profile unavailable'} onRetry={loadAll} />;
  }

  const eligibleJobs = jobs.filter((j) => j.eligibilityCheck?.eligible);
  const avgMatch =
    eligibleJobs.length > 0
      ? Math.round(
          eligibleJobs.reduce((acc, j) => acc + (j.matchSummary?.matchPercentage ?? 0), 0) /
            eligibleJobs.length,
        )
      : 0;

  const completenessChecks = [
    { label: 'UG CGPA & Academics recorded', done: profile.currentCgpa > 0 },
    { label: 'At least 3 verified skills', done: profile.skills.length >= 3 },
    { label: 'Primary resume uploaded & parsed', done: profile.resumes.some((r) => r.isPrimary) },
    { label: 'At least 1 project added', done: profile.projects.length >= 1 },
    { label: 'GitHub or LinkedIn URL linked', done: Boolean(profile.githubUrl || profile.linkedinUrl) },
  ];
  const completenessPct = Math.round(
    (completenessChecks.filter((c) => c.done).length / completenessChecks.length) * 100,
  );

  const unreadAlerts = notifications.filter((n) => !n.isRead).slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Placement Status</div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <PlacementStatusText status={profile.placementStatus} />
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {profile.departmentCode} · {profile.currentCgpa.toFixed(2)}
            </span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Eligible Open Drives</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {eligibleJobs.length}{' '}
            <span className="text-xs font-normal text-slate-500">/ {jobs.length} open</span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Avg Skill Match</div>
          <div className="mt-1.5 text-2xl font-bold text-blue-800 tabular-nums font-mono">
            {avgMatch}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Active Applications</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {applications.filter((a) => a.status !== 'WITHDRAWN').length}
          </div>
        </div>
      </div>

      {/* Main 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Eligible Drives Table */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Drives Matching Your Eligibility
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-filtered by CGPA ({profile.currentCgpa.toFixed(2)}), backlogs ({profile.activeBacklogs}), and branch ({profile.departmentCode})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="text-xs font-semibold text-blue-800 hover:text-blue-900 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>All Drives</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {eligibleJobs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No eligible open drives right now"
                description="Update your skills and resume or inspect all campus drives to see exact eligibility rules."
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('jobs')}
                    className="px-4 py-2 text-xs font-semibold bg-blue-800 text-white rounded-md hover:bg-blue-900"
                  >
                    Browse All Drives
                  </button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Company & Role</th>
                    <th className="py-2.5 px-4 text-right">Package</th>
                    <th className="py-2.5 px-4 text-right">Deadline</th>
                    <th className="py-2.5 px-4 text-right">Match</th>
                    <th className="py-2.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {eligibleJobs.slice(0, 6).map((job) => {
                    const pct = job.matchSummary?.matchPercentage ?? 0;
                    return (
                      <tr key={job.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900">{job.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {job.companyName} · {job.location} ·{' '}
                            {job.jobType === 'INTERN' ? 'Internship' : 'Full-Time'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {job.ctcMin}–{job.ctcMax} LPA
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateShort(job.applicationDeadline)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              pct >= 75
                                ? 'text-emerald-700'
                                : pct >= 50
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }
                          >
                            {pct}%
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {job.myApplicationStatus ? (
                            <button
                              type="button"
                              onClick={() => onNavigate('applications')}
                              className="text-xs font-medium text-slate-700 hover:text-blue-800 underline underline-offset-2"
                            >
                              {job.myApplicationStatus}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onInspectJob(job.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-blue-800 border border-blue-200 bg-blue-50/60 rounded hover:bg-blue-100 whitespace-nowrap"
                            >
                              Skill Gap & Apply
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Profile Readiness + Alerts */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Profile Readiness</h2>
              <span className="font-mono text-sm font-bold text-blue-800 tabular-nums">
                {completenessPct}%
              </span>
            </div>
            <div className="mt-2.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-800 transition-all"
                style={{ width: `${completenessPct}%` }}
              />
            </div>
            <ul className="mt-4 space-y-2.5 text-xs">
              {completenessChecks.map((item) => (
                <li key={item.label} className="flex items-center gap-2 text-slate-700">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.done ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                    aria-hidden="true"
                  />
                  <span className={item.done ? 'text-slate-800' : 'text-slate-500'}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 pt-4 border-t border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="flex-1 py-2 px-3 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resumes')}
                className="flex-1 py-2 px-3 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Resumes</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900">Recent Placement Alerts</h2>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-blue-800 hover:underline"
              >
                View Inbox
              </button>
            </div>
            {unreadAlerts.length === 0 ? (
              <p className="text-xs text-slate-500">All notifications have been reviewed.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {unreadAlerts.map((n) => (
                  <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Application Pipeline Summary */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-blue-800" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">My Active Application Funnel</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('skill-gap')}
            className="text-xs font-semibold text-blue-800 hover:underline"
          >
            View Skill-Gap Insights
          </button>
        </div>
        {applications.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            You have not applied to any drives yet. Open the Job Board to view your match percentages.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {applications.slice(0, 4).map((app) => (
              <div
                key={app.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">
                    {app.jobTitle}{' '}
                    <span className="text-slate-500 font-normal">· {app.companyName}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    Applied {formatDateShort(app.appliedAt)} · Skill Match {app.matchPercentage}%
                  </div>
                </div>
                <ApplicationStatusText status={app.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
