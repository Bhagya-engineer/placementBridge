import { CheckCircle2, Search, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Job, ResumeRecord, SkillGapReport } from '../../types/placement';
import {
  ApplicationStatusText,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SkillMatchStatusText,
  formatDateShort,
} from '../shared/StatusText';

interface JobBoardViewProps {
  initialJobId?: number | null;
  onClearInitialJob?: () => void;
}

export function JobBoardView({ initialJobId, onClearInitialJob }: JobBoardViewProps) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [filterMode, setFilterMode] = useState<'ELIGIBLE' | 'ALL' | 'APPLIED'>('ELIGIBLE');
  const [jobTypeFilter, setJobTypeFilter] = useState<'ALL' | 'FULL_TIME' | 'INTERN'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selected job inspector
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [matchReport, setMatchReport] = useState<SkillGapReport | null>(null);
  const [chosenResumeId, setChosenResumeId] = useState<number | undefined>(undefined);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadJobs() {
    setLoading(true);
    setError(null);
    try {
      const [jobList, profile] = await Promise.all([api.getJobs(), api.getMyProfile()]);
      setJobs(jobList);
      setResumes(profile.resumes);
      const primary = profile.resumes.find((r) => r.isPrimary) ?? profile.resumes[0];
      if (primary) setChosenResumeId(primary.id);

      if (initialJobId) {
        const target = jobList.find((j) => j.id === initialJobId);
        if (target) {
          openInspector(target);
        }
        onClearInitialJob?.();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load campus drives');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openInspector(job: Job) {
    setSelectedJob(job);
    setFeedback(null);
    if (job.matchSummary) {
      setMatchReport(job.matchSummary);
    }
    try {
      const res = await api.getJobMatch(job.id);
      setMatchReport(res.report);
    } catch {
      // keep existing match summary
    }
  }

  async function handleApply() {
    if (!selectedJob) return;
    setApplying(true);
    setError(null);
    setFeedback(null);
    try {
      await api.applyToJob(selectedJob.id, chosenResumeId);
      setFeedback(`Application submitted to ${selectedJob.companyName}.`);
      const updated = await api.getJobs();
      setJobs(updated);
      const refreshed = updated.find((j) => j.id === selectedJob.id);
      if (refreshed) setSelectedJob(refreshed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Application failed');
    } finally {
      setApplying(false);
    }
  }

  const filtered = jobs.filter((j) => {
    if (filterMode === 'ELIGIBLE' && !j.eligibilityCheck?.eligible) return false;
    if (filterMode === 'APPLIED' && !j.myApplicationId) return false;
    if (jobTypeFilter !== 'ALL' && j.jobType !== jobTypeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        j.title.toLowerCase().includes(q) ||
        j.companyName.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (loading) return <LoadingRows rows={6} />;

  return (
    <div className="space-y-5">
      {error ? <ErrorBanner message={error} onRetry={loadJobs} /> : null}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['ELIGIBLE', `Eligible (${jobs.filter((j) => j.eligibilityCheck?.eligible).length})`],
              ['ALL', `All Open (${jobs.length})`],
              ['APPLIED', `Applied (${jobs.filter((j) => j.myApplicationId).length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                filterMode === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company or role..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-56"
            />
          </div>
          <select
            value={jobTypeFilter}
            onChange={(e) => setJobTypeFilter(e.target.value as typeof jobTypeFilter)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Types</option>
            <option value="FULL_TIME">Full-Time</option>
            <option value="INTERN">Internship</option>
          </select>
        </div>
      </div>

      {/* Drives Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No placement drives match your filters"
          description="Try switching to All Open Drives or clearing your search query."
          action={
            <button
              type="button"
              onClick={() => {
                setFilterMode('ALL');
                setJobTypeFilter('ALL');
                setSearch('');
              }}
              className="px-4 py-2 text-xs font-semibold bg-blue-800 text-white rounded-md"
            >
              Show All Open Drives
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Company & Role</th>
                  <th className="py-2.5 px-4">Eligibility</th>
                  <th className="py-2.5 px-4 text-right">Package</th>
                  <th className="py-2.5 px-4 text-right">Deadline</th>
                  <th className="py-2.5 px-4 text-right">Skill Match</th>
                  <th className="py-2.5 px-5 text-right">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((job) => {
                  const eligible = job.eligibilityCheck?.eligible ?? false;
                  const matchPct = job.matchSummary?.matchPercentage ?? 0;
                  return (
                    <tr
                      key={job.id}
                      onClick={() => openInspector(job)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900">{job.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {job.companyName} · {job.location} ·{' '}
                          {job.jobType === 'INTERN' ? 'Internship' : 'Full-Time'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {eligible ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Eligible</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="line-clamp-1">
                              {job.eligibilityCheck?.reasons[0] || 'Ineligible'}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {job.ctcMin}–{job.ctcMax} LPA
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateShort(job.applicationDeadline)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            matchPct >= 75
                              ? 'text-emerald-700'
                              : matchPct >= 50
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }
                        >
                          {matchPct}%
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {job.myApplicationStatus ? (
                          <ApplicationStatusText status={job.myApplicationStatus} />
                        ) : (
                          <button
                            type="button"
                            onClick={() => openInspector(job)}
                            className="px-3 py-1.5 text-xs font-semibold text-blue-800 border border-blue-200 bg-blue-50/70 rounded hover:bg-blue-100"
                          >
                            Inspect Gap
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Slide-Over Skill-Gap & Application Inspector */}
      {selectedJob ? (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={selectedJob.title}
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  {selectedJob.companyName} · {selectedJob.companyIndustry}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{selectedJob.title}</h2>
                <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                  {selectedJob.ctcMin}–{selectedJob.ctcMax} LPA · {selectedJob.location} · Drive{' '}
                  {formatDateShort(selectedJob.driveDate)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                aria-label="Close job details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {feedback ? (
                <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
                  {feedback}
                </div>
              ) : null}

              {/* Description & Eligibility Rules */}
              <div>
                <h3 className="text-xs font-semibold text-slate-700 mb-1.5">Role Overview</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{selectedJob.description}</p>
                <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums">
                  <span>Min CGPA: {selectedJob.eligibility.minCgpa.toFixed(2)}</span>
                  <span>Max Backlogs: {selectedJob.eligibility.maxActiveBacklogs}</span>
                  <span>Batch: {selectedJob.eligibility.batchYear}</span>
                </div>
              </div>

              {/* Eligibility Check Result */}
              <div
                className={`border rounded-lg p-4 text-xs ${
                  selectedJob.eligibilityCheck?.eligible
                    ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900'
                    : 'border-red-200 bg-red-50/50 text-red-900'
                }`}
              >
                {selectedJob.eligibilityCheck?.eligible ? (
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>You meet all academic and branch eligibility rules for this drive.</span>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      <XCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                      <span>Eligibility Rules Not Met</span>
                    </div>
                    <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-red-800">
                      {selectedJob.eligibilityCheck?.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Skill-Gap Report */}
              {matchReport ? (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Skill-Gap Report
                      </h3>
                      <p className="text-xs text-slate-500">
                        Weighted: 60% Required · 20% Preferred · 10% CGPA · 10% Projects
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-xl font-bold text-blue-800">
                        {matchReport.matchPercentage}%
                      </div>
                      <div className="text-xs text-slate-500">Overall Match</div>
                    </div>
                  </div>

                  {/* 4-Part Score Breakdown */}
                  <div className="grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200 text-center py-3 bg-white">
                    <div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {matchReport.requiredCoverage}%
                      </div>
                      <div className="text-xs text-slate-500">Required</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {matchReport.preferredCoverage}%
                      </div>
                      <div className="text-xs text-slate-500">Preferred</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {matchReport.cgpaFit}%
                      </div>
                      <div className="text-xs text-slate-500">CGPA Fit</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {matchReport.projectRelevance}%
                      </div>
                      <div className="text-xs text-slate-500">Projects</div>
                    </div>
                  </div>

                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-2 px-4">Skill & Importance</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-4">Suggested Focus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {matchReport.items.map((item) => (
                        <tr key={item.skillId}>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{item.skillName}</div>
                            <div className="text-slate-500">
                              {item.importance === 'REQUIRED' ? 'Required' : 'Preferred'} ·{' '}
                              {item.studentProficiency > 0
                                ? `Proficiency ${item.studentProficiency}/5`
                                : 'Not on profile'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <SkillMatchStatusText status={item.status} />
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {item.status === 'MATCHED' ? 'Verified' : item.learningTopic}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {/* Interview Rounds */}
              {selectedJob.rounds.length > 0 ? (
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">
                    Selection Pipeline ({selectedJob.rounds.length} Rounds)
                  </h3>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                    {selectedJob.rounds.map((r) => (
                      <div
                        key={r.id}
                        className="px-4 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-mono text-slate-500 mr-2">0{r.roundNumber}.</span>
                          <span className="font-medium text-slate-900">{r.name}</span>
                        </div>
                        <span className="text-slate-500 font-mono">
                          {r.type} · {formatDateShort(r.scheduledAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Sticky Apply Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 sticky bottom-0">
              {selectedJob.myApplicationStatus ? (
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs text-slate-600">Current application status:</span>
                  <ApplicationStatusText status={selectedJob.myApplicationStatus} />
                </div>
              ) : (
                <>
                  <div className="flex-1 min-w-[200px]">
                    <select
                      value={chosenResumeId ?? ''}
                      onChange={(e) => setChosenResumeId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      {resumes.length === 0 ? (
                        <option value="">Attach Profile Snapshot (No uploaded resume)</option>
                      ) : (
                        resumes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.fileName} (v{r.version}
                            {r.isPrimary ? ' · Primary' : ''})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedJob.eligibilityCheck?.eligible || applying}
                    onClick={handleApply}
                    className="px-5 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    {applying ? 'Submitting...' : 'Submit Application'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
