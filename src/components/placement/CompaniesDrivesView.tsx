import { Plus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type SkillWithAliases } from '../../lib/api';
import type {
  Company,
  Department,
  Job,
  Role,
  SkillImportance,
} from '../../types/placement';
import {
  EmptyState,
  ErrorBanner,
  JobStatusText,
  LoadingRows,
  formatDateShort,
} from '../shared/StatusText';

interface CompaniesDrivesViewProps {
  role: Role;
  onOpenPipelineForJob: (jobId: number) => void;
}

export function CompaniesDrivesView({ role, onOpenPipelineForJob }: CompaniesDrivesViewProps) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [masterSkills, setMasterSkills] = useState<SkillWithAliases[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modals
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [showNewJob, setShowNewJob] = useState(false);

  // Company form
  const [compName, setCompName] = useState('');
  const [compIndustry, setCompIndustry] = useState('');
  const [compLocation, setCompLocation] = useState('');
  const [compWebsite, setCompWebsite] = useState('');
  const [compDesc, setCompDesc] = useState('');

  // Job form
  const [jobCompanyId, setJobCompanyId] = useState<number>(1);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDesc, setJobDesc] = useState('');
  const [jobType, setJobType] = useState<'FULL_TIME' | 'INTERN'>('FULL_TIME');
  const [jobLocation, setJobLocation] = useState('Bengaluru');
  const [ctcMin, setCtcMin] = useState('12');
  const [ctcMax, setCtcMax] = useState('16');
  const [driveDate, setDriveDate] = useState('2027-01-18');
  const [deadline, setDeadline] = useState('2027-01-12');
  const [minCgpa, setMinCgpa] = useState('7.5');
  const [maxBacklogs, setMaxBacklogs] = useState('0');
  const [allowedDeptIds, setAllowedDeptIds] = useState<number[]>([1, 2]);
  const [selectedJobSkills, setSelectedJobSkills] = useState<
    Array<{ skillId: number; importance: SkillImportance }>
  >([
    { skillId: 1, importance: 'REQUIRED' },
    { skillId: 12, importance: 'REQUIRED' },
  ]);

  const isTpoOrAdmin = role === 'PLACEMENT_OFFICER' || role === 'ADMIN';

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [compList, jobList, deptList, skillList] = await Promise.all([
        api.getCompanies(),
        api.getJobs(),
        api.getDepartments(),
        api.getSkills(),
      ]);
      setCompanies(compList);
      setJobs(jobList);
      setDepartments(deptList);
      setMasterSkills(skillList);
      if (compList.length > 0) setJobCompanyId(compList[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load companies and drives');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateCompany(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createCompany({
        name: compName,
        industry: compIndustry,
        location: compLocation,
        website: compWebsite,
        description: compDesc,
      });
      setShowNewCompany(false);
      setCompName('');
      setCompIndustry('');
      setCompLocation('');
      setCompWebsite('');
      setCompDesc('');
      setFeedback('Company added to placement registry.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create company');
    }
  }

  async function handleCreateJob(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await api.createJob({
        companyId: jobCompanyId,
        title: jobTitle,
        description: jobDesc,
        jobType,
        location: jobLocation,
        ctcMin: Number(ctcMin),
        ctcMax: Number(ctcMax),
        driveDate,
        applicationDeadline: deadline,
        eligibility: {
          minCgpa: Number(minCgpa),
          maxActiveBacklogs: Number(maxBacklogs),
          allowedDepartmentIds: allowedDeptIds,
          batchYear: 2027,
        },
        skills: selectedJobSkills,
        rounds: [
          { name: 'Online Technical Test', type: 'APTITUDE', scheduledAt: `${driveDate}T10:00:00Z` },
          { name: 'Technical Interview', type: 'TECHNICAL', scheduledAt: `${driveDate}T14:00:00Z` },
        ],
      });
      setShowNewJob(false);
      setJobTitle('');
      setJobDesc('');
      setFeedback(
        created.status === 'PENDING_APPROVAL'
          ? 'Drive submitted for TPO approval.'
          : 'Drive published and eligible students notified.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create drive');
    }
  }

  async function handleStatusChange(jobId: number, status: Job['status']) {
    setError(null);
    try {
      await api.updateJobStatus(jobId, status);
      setFeedback(`Drive status updated to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update status');
    }
  }

  function toggleDept(deptId: number) {
    setAllowedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  }

  function toggleSkill(skillId: number) {
    setSelectedJobSkills((prev) => {
      const exists = prev.find((s) => s.skillId === skillId);
      if (exists) return prev.filter((s) => s.skillId !== skillId);
      return [...prev, { skillId, importance: 'REQUIRED' }];
    });
  }

  function setSkillImportance(skillId: number, importance: SkillImportance) {
    setSelectedJobSkills((prev) =>
      prev.map((s) => (s.skillId === skillId ? { ...s, importance } : s)),
    );
  }

  if (loading) return <LoadingRows rows={6} />;

  return (
    <div className="space-y-6">
      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={loadAll} /> : null}

      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isTpoOrAdmin ? 'Campus Recruitment Drives & Companies' : 'My Company Drives'}
          </h2>
          <p className="text-xs text-slate-500">
            {isTpoOrAdmin
              ? 'Publish drives, verify eligibility criteria, and approve recruiter-submitted roles.'
              : 'Propose new placement drives (subject to TPO approval) and monitor active roles.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {isTpoOrAdmin ? (
            <button
              type="button"
              onClick={() => setShowNewCompany(true)}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-md text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Company</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowNewJob(true)}
            className="px-4 py-2 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isTpoOrAdmin ? 'Create Drive' : 'Propose Job Drive'}</span>
          </button>
        </div>
      </div>

      {/* Drives Table */}
      {jobs.length === 0 ? (
        <EmptyState
          title="No placement drives created yet"
          description="Create a job drive with eligibility thresholds and required skills to start accepting applications."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Drive & Company</th>
                  <th className="py-2.5 px-4">Eligibility Rules</th>
                  <th className="py-2.5 px-3 text-right">Package</th>
                  <th className="py-2.5 px-3 text-right">Applicants</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-sm text-slate-900">{job.title}</div>
                      <div className="text-slate-500 mt-0.5">
                        {job.companyName} · {job.location} · Deadline{' '}
                        {formatDateShort(job.applicationDeadline)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600 tabular-nums">
                      CGPA ≥ {job.eligibility.minCgpa.toFixed(1)} · Backlogs ≤{' '}
                      {job.eligibility.maxActiveBacklogs}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {job.ctcMin}–{job.ctcMax} LPA
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {job.applicantCount ?? 0}
                    </td>
                    <td className="py-3.5 px-4">
                      <JobStatusText status={job.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                      {isTpoOrAdmin && job.status === 'PENDING_APPROVAL' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(job.id, 'OPEN')}
                          className="px-2.5 py-1 text-xs font-semibold bg-blue-800 text-white rounded hover:bg-blue-900"
                        >
                          Approve
                        </button>
                      ) : null}
                      {isTpoOrAdmin && job.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(job.id, 'CLOSED')}
                          className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-100"
                        >
                          Close
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onOpenPipelineForJob(job.id)}
                        className="text-blue-800 hover:underline font-medium"
                      >
                        Pipeline
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registered Companies Strip */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Partner Companies ({companies.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-200">
          {companies.map((c) => (
            <div key={c.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-semibold text-sm text-slate-900">{c.name}</div>
                <div className="text-slate-500 mt-0.5">
                  {c.industry} · {c.location} {c.website ? `· ${c.website}` : ''}
                </div>
              </div>
              <span className="font-mono text-emerald-700 font-medium">{c.status}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Add Company Modal */}
      {showNewCompany ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateCompany}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Register Partner Company</h3>
              <button
                type="button"
                onClick={() => setShowNewCompany(false)}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
                <input
                  type="text"
                  required
                  value={compIndustry}
                  onChange={(e) => setCompIndustry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={compLocation}
                  onChange={(e) => setCompLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Website</label>
                <input
                  type="url"
                  value={compWebsite}
                  onChange={(e) => setCompWebsite(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={compDesc}
                  onChange={(e) => setCompDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewCompany(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-blue-800 text-white rounded-md"
              >
                Save Company
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Create Drive Modal */}
      {showNewJob ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateJob}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {isTpoOrAdmin ? 'Create Campus Drive' : 'Propose New Job Drive'}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewJob(false)}
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
                <select
                  value={jobCompanyId}
                  onChange={(e) => setJobCompanyId(Number(e.target.value))}
                  disabled={role === 'RECRUITER'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role Title</label>
                <input
                  type="text"
                  required
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="e.g. Backend Engineer"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Job Description
                </label>
                <textarea
                  rows={2}
                  required
                  value={jobDesc}
                  onChange={(e) => setJobDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
                <select
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value as 'FULL_TIME' | 'INTERN')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="FULL_TIME">Full-Time</option>
                  <option value="INTERN">Internship</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={jobLocation}
                  onChange={(e) => setJobLocation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Min CTC (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  value={ctcMin}
                  onChange={(e) => setCtcMin(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Max CTC (LPA)</label>
                <input
                  type="number"
                  step="0.5"
                  value={ctcMax}
                  onChange={(e) => setCtcMax(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Application Deadline
                </label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Drive Date</label>
                <input
                  type="date"
                  value={driveDate}
                  onChange={(e) => setDriveDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Min CGPA</label>
                <input
                  type="number"
                  step="0.1"
                  value={minCgpa}
                  onChange={(e) => setMinCgpa(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Max Active Backlogs
                </label>
                <input
                  type="number"
                  min={0}
                  value={maxBacklogs}
                  onChange={(e) => setMaxBacklogs(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Allowed Departments
                </label>
                <div className="flex flex-wrap gap-3">
                  {departments.map((d) => (
                    <label key={d.id} className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={allowedDeptIds.includes(d.id)}
                        onChange={() => toggleDept(d.id)}
                      />
                      <span>{d.code}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Required & Preferred Skills
                </label>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-md p-2.5 space-y-1.5">
                  {masterSkills.slice(0, 18).map((skill) => {
                    const picked = selectedJobSkills.find((s) => s.skillId === skill.id);
                    return (
                      <div key={skill.id} className="flex items-center justify-between text-xs">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(picked)}
                            onChange={() => toggleSkill(skill.id)}
                          />
                          <span>{skill.name}</span>
                        </label>
                        {picked ? (
                          <select
                            value={picked.importance}
                            onChange={(e) =>
                              setSkillImportance(skill.id, e.target.value as SkillImportance)
                            }
                            className="px-2 py-0.5 border border-slate-300 rounded bg-white text-xs"
                          >
                            <option value="REQUIRED">Required</option>
                            <option value="PREFERRED">Preferred</option>
                          </select>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowNewJob(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md"
              >
                {isTpoOrAdmin ? 'Publish Drive' : 'Submit for TPO Approval'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
