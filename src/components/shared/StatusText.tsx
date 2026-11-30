import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type {
  ApplicationStatus,
  JobStatus,
  PlacementStatus,
  SkillGapItemStatus,
} from '../../types/placement';

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeShort(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ApplicationStatusText({ status }: { status: ApplicationStatus }) {
  const map: Record<
    ApplicationStatus,
    { label: string; color: string; Icon: typeof CheckCircle2 }
  > = {
    APPLIED: { label: 'Applied', color: 'text-slate-700', Icon: Clock },
    SHORTLISTED: { label: 'Shortlisted', color: 'text-blue-700', Icon: CheckCircle2 },
    ROUND_1: { label: 'Round 1', color: 'text-blue-700', Icon: Clock },
    ROUND_2: { label: 'Round 2', color: 'text-indigo-700', Icon: Clock },
    HR: { label: 'HR Round', color: 'text-amber-700', Icon: Clock },
    SELECTED: { label: 'Selected', color: 'text-emerald-700', Icon: CheckCircle2 },
    REJECTED: { label: 'Rejected', color: 'text-red-700', Icon: XCircle },
    WITHDRAWN: { label: 'Withdrawn', color: 'text-slate-500', Icon: MinusCircle },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function JobStatusText({ status }: { status: JobStatus }) {
  const map: Record<JobStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
    OPEN: { label: 'Open', color: 'text-emerald-700', Icon: CheckCircle2 },
    PENDING_APPROVAL: { label: 'Pending Approval', color: 'text-amber-700', Icon: Clock },
    DRAFT: { label: 'Draft', color: 'text-slate-600', Icon: MinusCircle },
    CLOSED: { label: 'Closed', color: 'text-slate-500', Icon: XCircle },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function PlacementStatusText({ status }: { status: PlacementStatus }) {
  const map: Record<PlacementStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
    PLACED: { label: 'Placed', color: 'text-emerald-700', Icon: CheckCircle2 },
    UNPLACED: { label: 'Seeking', color: 'text-blue-700', Icon: Clock },
    OPTED_OUT: { label: 'Opted Out', color: 'text-slate-500', Icon: MinusCircle },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function SkillMatchStatusText({ status }: { status: SkillGapItemStatus }) {
  const map: Record<SkillGapItemStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
    MATCHED: { label: 'Matched', color: 'text-emerald-700', Icon: CheckCircle2 },
    PARTIAL: { label: 'Needs Depth', color: 'text-amber-700', Icon: AlertCircle },
    MISSING: { label: 'Missing', color: 'text-red-700', Icon: XCircle },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-4 py-3 flex items-center justify-between gap-4 animate-pulse">
          <div className="space-y-2 flex-1">
            <div className="h-3.5 bg-slate-200 rounded w-1/3" />
            <div className="h-3 bg-slate-100 rounded w-1/2" />
          </div>
          <div className="h-4 bg-slate-200 rounded w-20" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-slate-200 bg-white rounded-lg px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="border border-red-200 bg-red-50 rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-sm text-red-800">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
