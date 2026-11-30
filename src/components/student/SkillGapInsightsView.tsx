import { useEffect, useState } from 'react';
import { api, ApiError, type SkillGapSummaryResponse } from '../../lib/api';
import { EmptyState, ErrorBanner, LoadingRows } from '../shared/StatusText';

export function SkillGapInsightsView({ onInspectJob }: { onInspectJob: (jobId: number) => void }) {
  const [summary, setSummary] = useState<SkillGapSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadSummary() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMySkillGapSummary();
      setSummary(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to compute skill-gap insights');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, []);

  if (loading) return <LoadingRows rows={5} />;
  if (error || !summary) {
    return <ErrorBanner message={error || 'Skill-gap summary unavailable'} onRetry={loadSummary} />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Average Open-Drive Match</div>
          <div className="mt-1.5 text-2xl font-bold text-blue-800 font-mono tabular-nums">
            {summary.averageMatchPercentage}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Eligible Drives</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary.eligibleDriveCount}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {summary.totalOpenDrives} open
            </span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">High-ROI Gaps Identified</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary.prioritizedGaps.length}
          </div>
        </div>
      </div>

      {/* Prioritized Missing Skills */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Highest-Impact Skills to Learn Next
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ranked by how many open campus drives require or prefer each skill you have not verified yet.
          </p>
        </div>

        {summary.prioritizedGaps.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Zero critical skill gaps across open drives"
              description="Your current profile skills cover all required technologies across active campus placements."
            />
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Skill</th>
                <th className="py-2.5 px-4 text-right">Required In</th>
                <th className="py-2.5 px-4 text-right">Total Drives</th>
                <th className="py-2.5 px-5">Recommended Study Focus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {summary.prioritizedGaps.map((gap) => (
                <tr key={gap.skillId}>
                  <td className="py-3 px-5">
                    <div className="font-semibold text-slate-900 text-sm">{gap.skillName}</div>
                    <div className="text-slate-500">{gap.category}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-red-700 tabular-nums">
                    {gap.requiredInDrives} drives
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                    {gap.missingInDrives}
                  </td>
                  <td className="py-3 px-5 text-slate-700">{gap.learningTopic}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Per-Drive Readiness Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Readiness Matrix by Drive</h2>
        </div>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-2.5 px-5">Drive</th>
              <th className="py-2.5 px-4">Eligibility</th>
              <th className="py-2.5 px-4 text-right">Match %</th>
              <th className="py-2.5 px-5">Missing Required Skills</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {summary.driveReports.map((dr) => (
              <tr
                key={dr.jobId}
                onClick={() => onInspectJob(dr.jobId)}
                className="hover:bg-slate-50 cursor-pointer"
              >
                <td className="py-3 px-5">
                  <div className="font-medium text-slate-900 text-sm">{dr.jobTitle}</div>
                  <div className="text-slate-500">{dr.companyName}</div>
                </td>
                <td className="py-3 px-4">
                  <span className={dr.eligible ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {dr.eligible ? 'Eligible' : 'Ineligible'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                  {dr.matchPercentage}%
                </td>
                <td className="py-3 px-5 text-slate-600">
                  {dr.missingRequired.length > 0 ? dr.missingRequired.join(' · ') : 'All required matched'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
