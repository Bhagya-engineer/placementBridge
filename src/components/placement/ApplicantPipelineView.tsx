import { Award, CheckSquare, Download, MessageSquarePlus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Application, ApplicationStatus, Job, Role } from '../../types/placement';
import {
  ApplicationStatusText,
  EmptyState,
  ErrorBanner,
  LoadingRows,
} from '../shared/StatusText';

interface ApplicantPipelineViewProps {
  role: Role;
  initialJobId?: number | null;
}

const PIPELINE_STAGES: Array<{ status: ApplicationStatus; label: string }> = [
  { status: 'APPLIED', label: 'Applied' },
  { status: 'SHORTLISTED', label: 'Shortlisted' },
  { status: 'ROUND_1', label: 'Round 1' },
  { status: 'ROUND_2', label: 'Round 2' },
  { status: 'HR', label: 'HR' },
  { status: 'SELECTED', label: 'Selected' },
  { status: 'REJECTED', label: 'Rejected' },
];

export function ApplicantPipelineView({ role, initialJobId }: ApplicantPipelineViewProps) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>(
    initialJobId ? String(initialJobId) : 'ALL',
  );
  const [applications, setApplications] = useState<Application[]>([]);
  const [viewMode, setViewMode] = useState<'KANBAN' | 'TABLE'>('KANBAN');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkTargetStatus, setBulkTargetStatus] = useState<ApplicationStatus>('SHORTLISTED');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Offer Modal
  const [offerTarget, setOfferTarget] = useState<Application | null>(null);
  const [offerCtc, setOfferCtc] = useState('18');
  const [offerDate, setOfferDate] = useState('2027-07-01');

  // Round Feedback Modal
  const [roundTarget, setRoundTarget] = useState<Application | null>(null);
  const [roundId, setRoundId] = useState<number>(0);
  const [roundResult, setRoundResult] = useState<'PASS' | 'FAIL' | 'PENDING'>('PASS');
  const [roundNotes, setRoundNotes] = useState('');

  const isTpoOrAdmin = role === 'PLACEMENT_OFFICER' || role === 'ADMIN';

  async function loadPipeline() {
    setLoading(true);
    setError(null);
    try {
      const [jobList, appList] = await Promise.all([
        api.getJobs(),
        api.getAllApplications(selectedJobId !== 'ALL' ? { jobId: selectedJobId } : undefined),
      ]);
      setJobs(jobList);
      setApplications(
        appList
          .filter((a) => a.status !== 'WITHDRAWN')
          .sort((a, b) => b.matchPercentage - a.matchPercentage),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load applicant pipeline');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPipeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobId]);

  async function handleMoveStage(appId: number, status: ApplicationStatus) {
    setError(null);
    setFeedback(null);
    try {
      await api.updateApplicationStatus(appId, status, `Moved to ${status}`);
      setFeedback(`Updated candidate stage to ${status}.`);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Stage update rejected');
    }
  }

  async function handleBulkMove() {
    if (selectedIds.length === 0) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await api.bulkUpdateApplicationStatus(
        selectedIds,
        bulkTargetStatus,
        `Bulk move to ${bulkTargetStatus}`,
      );
      setSelectedIds([]);
      setFeedback(`Updated ${res.updatedCount} applications to ${bulkTargetStatus}.`);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bulk update failed');
    }
  }

  async function handleRecordOffer(e: FormEvent) {
    e.preventDefault();
    if (!offerTarget) return;
    setError(null);
    try {
      await api.recordOffer(offerTarget.id, Number(offerCtc), offerDate);
      setOfferTarget(null);
      setFeedback(`Offer recorded for ${offerTarget.studentName} and status set to Placed.`);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record offer');
    }
  }

  function openRoundModal(app: Application) {
    const job = jobs.find((j) => j.id === app.jobId);
    setRoundTarget(app);
    setRoundId(job?.rounds[0]?.id ?? 0);
    setRoundResult('PASS');
    setRoundNotes('');
  }

  async function handleSaveRoundResult(e: FormEvent) {
    e.preventDefault();
    if (!roundTarget || !roundId) return;
    setError(null);
    try {
      await api.recordRoundResult(roundTarget.id, roundId, roundResult, roundNotes);
      setRoundTarget(null);
      setFeedback(`Recorded round evaluation for ${roundTarget.studentName}.`);
      await loadPipeline();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save round result');
    }
  }

  function toggleSelected(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const activeRoundJob = roundTarget ? jobs.find((j) => j.id === roundTarget.jobId) : null;

  return (
    <div className="space-y-5">
      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={loadPipeline} /> : null}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-xs"
          >
            <option value="ALL">All Drives ({applications.length} applicants)</option>
            {jobs.map((j) => (
              <option key={j.id} value={String(j.id)}>
                {j.companyName} — {j.title}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('KANBAN')}
              className={`px-3 py-1 text-xs font-medium rounded ${
                viewMode === 'KANBAN' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Kanban Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`px-3 py-1 text-xs font-medium rounded ${
                viewMode === 'TABLE' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Ranked Table
            </button>
          </div>
        </div>

        {isTpoOrAdmin && selectedIds.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-600">
              {selectedIds.length} selected
            </span>
            <select
              value={bulkTargetStatus}
              onChange={(e) => setBulkTargetStatus(e.target.value as ApplicationStatus)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              {PIPELINE_STAGES.map((s) => (
                <option key={s.status} value={s.status}>
                  Move to {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkMove}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-800 text-white rounded-md hover:bg-blue-900 inline-flex items-center gap-1"
            >
              <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Apply Bulk</span>
            </button>
          </div>
        ) : null}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : applications.length === 0 ? (
        <EmptyState
          title="No applications in this pipeline yet"
          description="Once eligible students apply to drives, their ranked skill matches and interview stages appear here."
        />
      ) : viewMode === 'KANBAN' ? (
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-flow-col auto-cols-[260px] gap-4">
            {PIPELINE_STAGES.map((stage) => {
              const stageApps = applications.filter((a) => a.status === stage.status);
              return (
                <div
                  key={stage.status}
                  className="bg-slate-100/80 border border-slate-200 rounded-lg flex flex-col max-h-[650px]"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between bg-white rounded-t-lg">
                    <span className="text-xs font-semibold text-slate-900">{stage.label}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {stageApps.length}
                    </span>
                  </div>
                  <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                    {stageApps.length === 0 ? (
                      <div className="text-xs text-slate-400 text-center py-6">Empty stage</div>
                    ) : (
                      stageApps.map((app) => (
                        <div
                          key={app.id}
                          className="bg-white border border-slate-200 rounded-md p-3 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-900">{app.studentName}</div>
                              <div className="text-slate-500 font-mono">
                                {app.studentRollNumber} · {app.departmentCode} ·{' '}
                                {app.studentCgpa.toFixed(2)}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-blue-800 tabular-nums">
                              {app.matchPercentage}%
                            </span>
                          </div>
                          <div className="text-slate-600 truncate">
                            {app.companyName} · {app.jobTitle}
                          </div>
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <select
                              value={app.status}
                              onChange={(e) =>
                                handleMoveStage(app.id, e.target.value as ApplicationStatus)
                              }
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white flex-1"
                              aria-label={`Change stage for ${app.studentName}`}
                            >
                              {PIPELINE_STAGES.map((opt) => (
                                <option key={opt.status} value={opt.status}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => openRoundModal(app)}
                              className="p-1 text-slate-500 hover:text-blue-800"
                              title="Evaluate Round"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                            </button>
                            {isTpoOrAdmin && !app.offer && app.status !== 'REJECTED' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setOfferTarget(app);
                                  setOfferCtc('18');
                                }}
                                className="p-1 text-slate-500 hover:text-emerald-700"
                                title="Record Offer"
                              >
                                <Award className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  {isTpoOrAdmin ? <th className="py-2.5 px-4 w-10">Sel</th> : null}
                  <th className="py-2.5 px-4">Candidate</th>
                  <th className="py-2.5 px-4">Drive</th>
                  <th className="py-2.5 px-3 text-right">CGPA</th>
                  <th className="py-2.5 px-3 text-right">Skill Match</th>
                  <th className="py-2.5 px-4">Stage</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70">
                    {isTpoOrAdmin ? (
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(app.id)}
                          onChange={() => toggleSelected(app.id)}
                        />
                      </td>
                    ) : null}
                    <td className="py-3 px-4">
                      <div className="font-semibold text-sm text-slate-900">{app.studentName}</div>
                      <div className="text-slate-500 font-mono">
                        {app.studentRollNumber} · {app.departmentCode}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{app.jobTitle}</div>
                      <div className="text-slate-500">{app.companyName}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {app.studentCgpa.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-blue-800 tabular-nums">
                      {app.matchPercentage}%
                    </td>
                    <td className="py-3 px-4">
                      <ApplicationStatusText status={app.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                      {app.resumeId > 0 ? (
                        <button
                          type="button"
                          onClick={() => api.downloadAuthorizedResume(app.resumeId, app.resumeFileName)}
                          className="text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" /> CV
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openRoundModal(app)}
                        className="text-blue-800 hover:underline font-medium"
                      >
                        Evaluate
                      </button>
                      {isTpoOrAdmin && !app.offer && app.status !== 'REJECTED' ? (
                        <button
                          type="button"
                          onClick={() => setOfferTarget(app)}
                          className="text-emerald-700 hover:underline font-semibold"
                        >
                          Record Offer
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Round Evaluation Modal */}
      {roundTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveRoundResult}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Evaluate Round — {roundTarget.studentName}
              </h3>
              <button type="button" onClick={() => setRoundTarget(null)} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeRoundJob && activeRoundJob.rounds.length > 0 ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Interview Round
                  </label>
                  <select
                    value={roundId}
                    onChange={(e) => setRoundId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {activeRoundJob.rounds.map((r) => (
                      <option key={r.id} value={r.id}>
                        Round {r.roundNumber}: {r.name} ({r.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Result</label>
                  <select
                    value={roundResult}
                    onChange={(e) => setRoundResult(e.target.value as 'PASS' | 'FAIL' | 'PENDING')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="PASS">PASS</option>
                    <option value="FAIL">FAIL</option>
                    <option value="PENDING">PENDING</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Interviewer Feedback
                  </label>
                  <textarea
                    rows={3}
                    value={roundNotes}
                    onChange={(e) => setRoundNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="Technical strengths, problem solving, communication..."
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRoundTarget(null)}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold bg-blue-800 text-white rounded-md"
                  >
                    Save Evaluation
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-600">
                No interview rounds are configured on this drive yet.
              </p>
            )}
          </form>
        </div>
      ) : null}

      {/* Record Offer Modal */}
      {offerTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleRecordOffer}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Record Offer — {offerTarget.studentName}
              </h3>
              <button type="button" onClick={() => setOfferTarget(null)} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Recording an offer for <span className="font-semibold">{offerTarget.companyName}</span>{' '}
              automatically transitions the application to Selected and marks the student as Placed.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Offered CTC (LPA)
              </label>
              <input
                type="number"
                step="0.5"
                required
                value={offerCtc}
                onChange={(e) => setOfferCtc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date</label>
              <input
                type="date"
                required
                value={offerDate}
                onChange={(e) => setOfferDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOfferTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md"
              >
                Confirm Offer & Mark Placed
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
