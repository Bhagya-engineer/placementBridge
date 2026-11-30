import { CheckCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { NotificationItem } from '../../types/placement';
import { EmptyState, ErrorBanner, LoadingRows, formatDateTimeShort } from './StatusText';

export function NotificationsView({ onUnreadCountChange }: { onUnreadCountChange?: (count: number) => void }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadNotifications() {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getNotifications();
      setItems(list);
      onUnreadCountChange?.(list.filter((n) => !n.isRead).length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleMarkRead(id: number) {
    await api.markNotificationRead(id);
    await loadNotifications();
  }

  async function handleMarkAllRead() {
    await api.markAllNotificationsRead();
    await loadNotifications();
  }

  if (loading) return <LoadingRows rows={5} />;
  if (error) return <ErrorBanner message={error} onRetry={loadNotifications} />;

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Notifications Inbox</h2>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {unread} unread · {items.length} total alerts
          </p>
        </div>
        {unread > 0 ? (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-md text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mark All Read</span>
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Eligibility alerts, application stage transitions, and offer updates will appear here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                  <span className="text-xs text-slate-400 font-mono">· {n.type}</span>
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
                <div className="text-xs text-slate-400 font-mono tabular-nums">
                  {formatDateTimeShort(n.createdAt)}
                </div>
              </div>
              {!n.isRead ? (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n.id)}
                  className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0"
                >
                  Mark read
                </button>
              ) : (
                <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">Read</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
