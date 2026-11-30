import { UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import type { AuditLog, Company, User } from '../../types/placement';
import { ErrorBanner, LoadingRows, formatDateTimeShort } from './StatusText';

export function AdminConsoleView() {
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [tab, setTab] = useState<'USERS' | 'AUDIT'>('USERS');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Invite Staff form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'PLACEMENT_OFFICER' | 'RECRUITER'>('RECRUITER');
  const [companyId, setCompanyId] = useState<number>(1);
  const [designation, setDesignation] = useState('Campus Hiring Partner');
  const [password, setPassword] = useState('');

  async function loadAdminData() {
    setLoading(true);
    setError(null);
    try {
      const [userList, logs, compList] = await Promise.all([
        api.getUsers(),
        api.getAuditLogs(),
        api.getCompanies(),
      ]);
      setUsers(userList);
      setAuditLogs(logs);
      setCompanies(compList);
      if (compList.length > 0) setCompanyId(compList[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin console');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleToggleUser(u: User) {
    setError(null);
    try {
      await api.toggleUserStatus(u.id, !u.isActive);
      setFeedback(`${u.email} ${!u.isActive ? 'activated' : 'deactivated'}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user status');
    }
  }

  async function handleInviteStaff(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const created = await api.inviteStaff({
        fullName,
        email,
        role,
        companyId: role === 'RECRUITER' ? companyId : undefined,
        designation,
        password,
      });
      setFullName('');
      setEmail('');
      setPassword('');
      setFeedback(`Provisioned ${created.role} account for ${created.email}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Staff invitation failed');
    }
  }

  if (loading) return <LoadingRows rows={6} />;

  return (
    <div className="space-y-6">
      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={loadAdminData} /> : null}

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
        <button
          type="button"
          onClick={() => setTab('USERS')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded ${
            tab === 'USERS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Users & Staff Invitations ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('AUDIT')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded ${
            tab === 'AUDIT' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Security Audit Logs ({auditLogs.length})
        </button>
      </div>

      {tab === 'USERS' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleInviteStaff}
            className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div className="sm:col-span-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Provision Placement Officer or Recruiter Account
              </h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'PLACEMENT_OFFICER' | 'RECRUITER')}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="RECRUITER">Recruiter</option>
                <option value="PLACEMENT_OFFICER">Placement Officer (TPO)</option>
              </select>
            </div>
            {role === 'RECRUITER' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
                <select
                  value={companyId}
                  onChange={(e) => setCompanyId(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <button
                type="submit"
                className="w-full px-4 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md inline-flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Staff Account</span>
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">User</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Last Login</th>
                  <th className="py-2.5 px-4">Account Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-5">
                      <div className="font-semibold text-sm text-slate-900">{u.fullName}</div>
                      <div className="text-slate-500 font-mono">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{u.role}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                      {u.lastLoginAt ? formatDateTimeShort(u.lastLoginAt) : 'Never'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          u.isActive
                            ? 'text-emerald-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right">
                      {u.role !== 'ADMIN' ? (
                        <button
                          type="button"
                          onClick={() => handleToggleUser(u)}
                          className="text-blue-800 hover:underline font-medium"
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      ) : (
                        <span className="text-slate-400">Protected</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Timestamp</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTimeShort(log.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700">
                    {log.userEmail} · {log.userRole}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                    {log.action}
                  </td>
                  <td className="py-2.5 px-5 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
