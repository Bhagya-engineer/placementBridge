import { ArrowUpRight, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { AnalyticsOverview, Job, Role } from '../../types/placement';
import { ErrorBanner, JobStatusText, LoadingRows } from '../shared/StatusText';

interface TpoDashboardProps {
  role: Role;
  onNavigate: (tab: string) => void;
}

export function TpoDashboard({ role, onNavigate }: TpoDashboardProps) {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const [ov, jobList] = await Promise.all([api.getAnalyticsOverview(), api.getJobs()]);
      setAnalytics(ov);
      setJobs(jobList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleQuickApprove(jobId: number) {
    try {
      await api.updateJobStatus(jobId, 'OPEN');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Approval failed');
    }
  }

  if (loading) return <LoadingRows rows={6} />;
  if (error || !analytics) {
    return <ErrorBanner message={error || 'Analytics unavailable'} onRetry={loadDashboard} />;
  }

  const pendingJobs = jobs.filter((j) => j.status === 'PENDING_APPROVAL');
  const isRecruiter = role === 'RECRUITER';

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {isRecruiter ? (
          <>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Active Company Drives</div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {analytics.activeDrives}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Pending TPO Approval</div>
              <div className="mt-1.5 text-2xl font-bold text-amber-700 font-mono tabular-nums">
                {analytics.pendingApprovals}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Total Applicants</div>
              <div className="mt-1.5 text-2xl font-bold text-blue-800 font-mono tabular-nums">
                {analytics.totalApplications}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Offers Extended</div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {analytics.totalOffers}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Placement Rate</div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {analytics.placementRate}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {analytics.placedStudents} placed / {analytics.totalStudents - analytics.optedOutStudents} eligible
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Active Drives</div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {analytics.activeDrives}
              </div>
              <div className="text-xs text-amber-700 mt-0.5 font-mono tabular-nums">
                {analytics.pendingApprovals} pending approval
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Average Package</div>
              <div className="mt-1.5 text-2xl font-bold text-blue-800 font-mono tabular-nums">
                {analytics.averageCtc} LPA
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                Across {analytics.totalOffers} accepted/offered
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Highest Package</div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {analytics.highestCtc} LPA
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {analytics.totalApplications} total applications
              </div>
            </div>
          </>
        )}
      </div>

      {/* Pending Approvals Alert Table (TPO / Admin) */}
      {!isRecruiter && pendingJobs.length > 0 ? (
        <div className="bg-white border border-amber-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                Recruiter Drives Awaiting Approval ({pendingJobs.length})
              </h2>
              <p className="text-xs text-amber-800">
                Verify eligibility thresholds before publishing to eligible students.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('drives')}
              className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap"
            >
              Manage Drives
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {pendingJobs.map((job) => (
              <div
                key={job.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-sm"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {job.title}{' '}
                    <span className="font-normal text-slate-500">· {job.companyName}</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                    {job.ctcMin}–{job.ctcMax} LPA · Min CGPA {job.eligibility.minCgpa} · Max Backlogs{' '}
                    {job.eligibility.maxActiveBacklogs}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <JobStatusText status={job.status} />
                  <button
                    type="button"
                    onClick={() => handleQuickApprove(job.id)}
                    className="px-3 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md whitespace-nowrap"
                  >
                    Approve & Publish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Branch Placement Breakdown (for TPO/Admin) or Company Drives (for Recruiter) */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {isRecruiter ? 'Your Company Drives' : 'Department Placement Rate'}
            </h2>
            {!isRecruiter ? (
              <button
                type="button"
                onClick={() => api.exportPlacementsCsv()}
                className="text-xs font-semibold text-blue-800 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            ) : null}
          </div>

          {isRecruiter ? (
            <div className="divide-y divide-slate-200">
              {jobs.map((job) => (
                <div key={job.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{job.title}</div>
                    <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                      {job.applicantCount ?? 0} applicants · {job.ctcMin}–{job.ctcMax} LPA
                    </div>
                  </div>
                  <JobStatusText status={job.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {analytics.byDepartment.map((dept) => (
                <div key={dept.departmentId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      {dept.code} — {dept.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {dept.placed}/{dept.total} ({dept.rate}%) · Avg {dept.avgCtc} LPA
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-800"
                      style={{ width: `${Math.min(100, dept.rate)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Skill Demand vs Campus Supply */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Market Skill Demand vs. Campus Supply
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('pipeline')}
              className="text-xs font-semibold text-blue-800 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Pipeline</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2 px-5">Skill</th>
                <th className="py-2 px-3 text-right">Open Drives</th>
                <th className="py-2 px-5 text-right">Verified Students</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {analytics.skillDemand.slice(0, 7).map((item) => (
                <tr key={item.skillId}>
                  <td className="py-2.5 px-5 font-medium text-slate-900">{item.skillName}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {item.jobsRequiring}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-700">
                    {item.studentsWithSkill} / {analytics.totalStudents}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Company Hiring Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Company Recruitment Summary</h2>
          <button
            type="button"
            onClick={() => onNavigate('drives')}
            className="text-xs font-semibold text-blue-800 hover:underline"
          >
            View All Drives
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Company</th>
                <th className="py-2.5 px-4">Industry</th>
                <th className="py-2.5 px-3 text-right">Open Drives</th>
                <th className="py-2.5 px-3 text-right">Applicants</th>
                <th className="py-2.5 px-3 text-right">Offers</th>
                <th className="py-2.5 px-5 text-right">Avg CTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {analytics.byCompany.map((c) => (
                <tr key={c.companyId}>
                  <td className="py-3 px-5 font-semibold text-slate-900 text-sm">
                    {c.companyName}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{c.industry}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{c.activeJobs}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{c.applicants}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                    {c.offers}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">
                    {c.avgCtc > 0 ? `${c.avgCtc} LPA` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
