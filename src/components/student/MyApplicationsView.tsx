import { Check, Clock, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Application } from '../../types/placement';
import {
  ApplicationStatusText,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  formatDateShort,
  formatDateTimeShort,
} from '../shared/StatusText';

export function MyApplicationsView({ onBrowseJobs }: { onBrowseJobs: () => void }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [selected, setSelected] = useState<Application | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadApps() {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getMyApplications();
      setApplications(list);
      setSelected((prev) => list.find((a) => a.id === prev?.id) ?? list[0] ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load applications');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadApps();
  }, []);

  async function handleWithdraw(appId: number) {
    setError(null);
    setFeedback(null);
    try {
      await api.withdrawApplication(appId);
      setFeedback('Application withdrawn.');
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to withdraw application');
    }
  }

  async function handleOfferResponse(offerId: number, status: 'ACCEPTED' | 'DECLINED') {
    setError(null);
    setFeedback(null);
    try {
      await api.respondToOffer(offerId, status);
      setFeedback(
        status === 'ACCEPTED'
          ? 'Offer accepted! Your placement status is now Placed.'
          : 'Offer declined.',
      );
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to respond to offer');
    }
  }

  if (loading) return <LoadingRows rows={5} />;
  if (error && applications.length === 0) return <ErrorBanner message={error} onRetry={loadApps} />;

  if (applications.length === 0) {
    return (
      <EmptyState
        title="No applications submitted yet"
        description="Explore eligible campus placement drives, inspect your skill-gap report, and apply with your primary resume."
        action={
          <button
            type="button"
            onClick={onBrowseJobs}
            className="px-4 py-2 text-xs font-semibold bg-blue-800 text-white rounded-md hover:bg-blue-900"
          >
            Browse Open Drives
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Applications List */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Submitted Applications ({applications.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {applications.map((app) => (
              <div
                key={app.id}
                onClick={() => setSelected(app)}
                className={`px-5 py-3.5 cursor-pointer transition-colors flex items-center justify-between gap-4 ${
                  selected?.id === app.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {app.jobTitle}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    {app.companyName} · Applied {formatDateShort(app.appliedAt)} · Match{' '}
                    {app.matchPercentage}%
                  </div>
                </div>
                <ApplicationStatusText status={app.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Status History Timeline & Round Feedback */}
        <div className="lg:col-span-6">
          {selected ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs font-medium text-slate-500">{selected.companyName}</div>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5">{selected.jobTitle}</h3>
                  <div className="text-xs text-slate-500 mt-1 font-mono">
                    Resume: {selected.resumeFileName}
                  </div>
                </div>
                <div className="text-right space-y-2">
                  <ApplicationStatusText status={selected.status} />
                  {['APPLIED', 'SHORTLISTED'].includes(selected.status) ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => handleWithdraw(selected.id)}
                        className="text-xs text-red-700 hover:underline font-medium"
                      >
                        Withdraw Application
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Offer Action Card */}
              {selected.offer ? (
                <div className="border border-emerald-200 bg-emerald-50/60 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-emerald-900">
                      Official Offer — {selected.offer.ctc} LPA
                    </div>
                    <div className="text-xs text-emerald-800 mt-0.5 font-mono">
                      Joining: {formatDateShort(selected.offer.joiningDate)} · Status:{' '}
                      {selected.offer.status}
                    </div>
                  </div>
                  {selected.offer.status === 'OFFERED' ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOfferResponse(selected.offer!.id, 'ACCEPTED')}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOfferResponse(selected.offer!.id, 'DECLINED')}
                        className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" /> Decline
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Status Timeline */}
              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-3">
                  Application Status Timeline
                </h4>
                <ol className="space-y-4">
                  {selected.history.map((entry) => (
                    <li key={entry.id} className="flex gap-3 text-xs">
                      <div className="mt-0.5">
                        <Clock className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {entry.fromStatus
                              ? `${entry.fromStatus} -> ${entry.toStatus}`
                              : entry.toStatus}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {formatDateTimeShort(entry.changedAt)}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">{entry.remarks}</p>
                        <div className="text-slate-400 mt-0.5">Updated by {entry.changedByName}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Round Evaluations */}
              {selected.roundResults.length > 0 ? (
                <div className="pt-4 border-t border-slate-200">
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">
                    Round Evaluation Feedback
                  </h4>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {selected.roundResults.map((rr) => (
                      <div key={rr.id} className="p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            Round {rr.roundNumber}: {rr.roundName}
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              rr.result === 'PASS'
                                ? 'text-emerald-700'
                                : rr.result === 'FAIL'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {rr.result}
                          </span>
                        </div>
                        {rr.feedback ? (
                          <p className="text-slate-600 mt-1">{rr.feedback}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
