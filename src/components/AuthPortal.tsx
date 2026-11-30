import { ArrowRight, Building2, GraduationCap, ShieldCheck, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import type { AuthSession } from '../types/placement';

interface AuthPortalProps {
  onAuthenticated: (session: AuthSession) => void;
}

type AuthMode = 'LOGIN' | 'REGISTER' | 'ADMIN_CLAIM';

export function AuthPortal({ onAuthenticated }: AuthPortalProps) {
  const [mode, setMode] = useState<AuthMode>('LOGIN');
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [imageFailed, setImageFailed] = useState(false);

  // Login fields
  const [email, setEmail] = useState('arjun.mehta@campus.edu');
  const [password, setPassword] = useState('CampusStudent#2026');

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRoll, setRegRoll] = useState('');
  const [regDeptId, setRegDeptId] = useState(1);
  const [regBatch, setRegBatch] = useState(2027);
  const [regCgpa, setRegCgpa] = useState('8.20');
  const [regBacklogs, setRegBacklogs] = useState('0');

  // Admin claim field
  const [claimPassword, setClaimPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAdminStatus()
      .then((res) => setAdminClaimed(res.adminClaimed))
      .catch(() => setAdminClaimed(true));
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await api.login(email, password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoRole(role: 'STUDENT' | 'PLACEMENT_OFFICER' | 'RECRUITER') {
    setError(null);
    setLoading(true);
    try {
      const session = await api.demoLogin(role);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in to demo role');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await api.registerStudent({
        fullName: regName,
        email: regEmail,
        password: regPassword,
        rollNumber: regRoll,
        departmentId: regDeptId,
        batchYear: regBatch,
        currentCgpa: Number(regCgpa),
        activeBacklogs: Number(regBacklogs),
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaimAdmin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await api.claimAdmin(claimPassword);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to claim administrator access');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar (3-zone contract) */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          PlaceBridge
        </a>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => handleDemoRole('STUDENT')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Student Portal
          </button>
          <button
            type="button"
            onClick={() => handleDemoRole('PLACEMENT_OFFICER')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Placement Cell
          </button>
          <button
            type="button"
            onClick={() => handleDemoRole('RECRUITER')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Recruiter Desk
          </button>
          <button
            type="button"
            onClick={() => setMode('REGISTER')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Student Sign Up
          </button>
        </nav>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => handleDemoRole('STUDENT')}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-md hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
          >
            Enter Demo Workspace
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-10 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left Auth & Role Sandbox Column */}
        <section className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-lg p-6 lg:p-8">
          <div>
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
                  Campus Placement & Skill-Gap Operations
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Automated eligibility matching, resume skill parsing, and multi-round hiring pipelines.
                </p>
              </div>
            </div>

            {/* Segmented Mode Switcher */}
            <div className="mt-5 inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setMode('LOGIN');
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'LOGIN'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('REGISTER');
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'REGISTER'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register Student
              </button>
              {!adminClaimed ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('ADMIN_CLAIM');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'ADMIN_CLAIM'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Claim Admin Access
                </button>
              ) : null}
            </div>

            {error ? (
              <div className="mt-4 border border-red-200 bg-red-50 rounded-md px-3.5 py-2.5 text-xs text-red-800">
                {error}
              </div>
            ) : null}

            {mode === 'LOGIN' ? (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="login-email">
                    Institutional Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    placeholder="name@campus.edu"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="login-pass">
                    Password
                  </label>
                  <input
                    id="login-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            ) : null}

            {mode === 'REGISTER' ? (
              <form onSubmit={handleRegister} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="e.g. Ishaan Kapoor"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Campus Email</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="ishaan@campus.edu"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={regRoll}
                    onChange={(e) => setRegRoll(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                    placeholder="2023CSE104"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={regDeptId}
                    onChange={(e) => setRegDeptId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value={1}>CSE — Computer Science</option>
                    <option value={2}>IT — Information Tech</option>
                    <option value={3}>ECE — Electronics</option>
                    <option value={4}>ME — Mechanical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Batch Year</label>
                  <input
                    type="number"
                    min={2024}
                    max={2030}
                    value={regBatch}
                    onChange={(e) => setRegBatch(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Current CGPA</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={10}
                    value={regCgpa}
                    onChange={(e) => setRegCgpa(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Active Backlogs</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={regBacklogs}
                    onChange={(e) => setRegBacklogs(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="Minimum 6 characters"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-md transition-colors"
                  >
                    {loading ? 'Creating Profile...' : 'Create Student Account'}
                  </button>
                </div>
              </form>
            ) : null}

            {mode === 'ADMIN_CLAIM' ? (
              <form onSubmit={handleClaimAdmin} className="mt-5 space-y-4">
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                  First-run setup: configure the initial password for <span className="font-mono text-slate-900">admin@campus.edu</span>. This setup locks immediately after completion.
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Administrator Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="Choose a strong password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>{loading ? 'Claiming...' : 'Set Admin Password & Sign In'}</span>
                </button>
              </form>
            ) : null}
          </div>

          {/* Instant Sandbox Role Switcher */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs font-semibold text-slate-700 mb-3">
              Instant Role Preview (Seeded Institutional Data)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoRole('STUDENT')}
                className="text-left p-3 border border-slate-200 rounded-md hover:border-blue-700 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <GraduationCap className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                  <span>Student</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 truncate">Arjun Mehta · CSE 8.64</p>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoRole('PLACEMENT_OFFICER')}
                className="text-left p-3 border border-slate-200 rounded-md hover:border-blue-700 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <UserCheck className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                  <span>Placement Cell</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 truncate">Dr. Kavita Nair · TPO</p>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemoRole('RECRUITER')}
                className="text-left p-3 border border-slate-200 rounded-md hover:border-blue-700 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Building2 className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                  <span>Recruiter</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 truncate">Razorpay Technologies</p>
              </button>
            </div>
          </div>
        </section>

        {/* Right Architectural Visual & Platform Capabilities */}
        <section className="lg:col-span-6 flex flex-col justify-between gap-6">
          <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-900 flex-1 min-h-[320px]">
            {!imageFailed ? (
              <img
                src="/src/assets/images/campus_placement_hub_1796045765744.jpg"
                alt="University career services center with students preparing for placement interviews"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover min-h-[320px] lg:h-full"
              />
            ) : (
              <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-slate-900 via-blue-950 to-slate-800 flex items-center justify-center p-8">
                <div className="text-center text-white">
                  <GraduationCap className="w-10 h-10 mx-auto text-blue-300" aria-hidden="true" />
                  <p className="mt-3 text-base font-semibold">Campus Career Operations Hub</p>
                </div>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent flex flex-col justify-end p-6">
              <p className="text-xs font-medium text-blue-200">
                Single Source of Truth · Batch 2027 Placement Season
              </p>
              <h2 className="mt-1 text-xl font-semibold text-white text-balance">
                Replace spreadsheets and ad-hoc chat groups with verifiable eligibility and skill-gap diagnostics.
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 bg-white border border-slate-200 rounded-lg p-5">
            <div>
              <div className="text-xl font-bold text-slate-900 tabular-nums font-mono">0.6 / 0.2</div>
              <div className="mt-1 text-xs text-slate-600">
                Required & preferred skill weights in transparent match scoring
              </div>
            </div>
            <div className="border-l border-slate-200 pl-4">
              <div className="text-xl font-bold text-slate-900 tabular-nums font-mono">4 Roles</div>
              <div className="mt-1 text-xs text-slate-600">
                Endpoint and data-scoped portals for Student, TPO, Recruiter, Admin
              </div>
            </div>
            <div className="border-l border-slate-200 pl-4">
              <div className="text-xl font-bold text-slate-900 tabular-nums font-mono">CSV / PDF</div>
              <div className="mt-1 text-xs text-slate-600">
                Automated resume skill extraction, bulk student import, and reports
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
