import { Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type SkillWithAliases } from '../../lib/api';
import type { Department, StudentProfile } from '../../types/placement';
import { ErrorBanner, LoadingRows, PlacementStatusText } from '../shared/StatusText';

type ProfileTab = 'PERSONAL' | 'SKILLS' | 'PROJECTS' | 'CERTIFICATIONS';

export function StudentProfileView() {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [masterSkills, setMasterSkills] = useState<SkillWithAliases[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileTab>('PERSONAL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Personal form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [departmentId, setDepartmentId] = useState(1);
  const [batchYear, setBatchYear] = useState(2027);
  const [currentCgpa, setCurrentCgpa] = useState('0');
  const [activeBacklogs, setActiveBacklogs] = useState('0');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');

  // Add skill
  const [selectedSkillId, setSelectedSkillId] = useState<number>(1);
  const [selectedProficiency, setSelectedProficiency] = useState<number>(4);

  // Add project
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projUrl, setProjUrl] = useState('');

  // Add cert
  const [certName, setCertName] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certDate, setCertDate] = useState('2026-08-01');

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [p, depts, skills] = await Promise.all([
        api.getMyProfile(),
        api.getDepartments(),
        api.getSkills(),
      ]);
      setProfile(p);
      setDepartments(depts);
      setMasterSkills(skills);
      setFullName(p.fullName);
      setPhone(p.phone);
      setDepartmentId(p.departmentId);
      setBatchYear(p.batchYear);
      setCurrentCgpa(String(p.currentCgpa));
      setActiveBacklogs(String(p.activeBacklogs));
      setGithubUrl(p.githubUrl);
      setLinkedinUrl(p.linkedinUrl);
      if (skills.length > 0) setSelectedSkillId(skills[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load profile');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleSavePersonal(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const updated = await api.updateMyProfile({
        fullName,
        phone,
        departmentId,
        batchYear,
        currentCgpa: Number(currentCgpa),
        activeBacklogs: Number(activeBacklogs),
        githubUrl,
        linkedinUrl,
      });
      setProfile(updated);
      setFeedback('Academic & personal profile saved. Eligibility engine recalculated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSkill(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    const nextSkills = [
      ...profile.skills.filter((s) => s.skillId !== selectedSkillId).map((s) => ({
        skillId: s.skillId,
        proficiency: s.proficiency,
        source: s.source,
      })),
      { skillId: selectedSkillId, proficiency: selectedProficiency, source: 'MANUAL' as const },
    ];
    try {
      const saved = await api.updateMySkills(nextSkills);
      setProfile({ ...profile, skills: saved });
      setFeedback('Skill inventory updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update skills');
    }
  }

  async function handleUpdateSkillProficiency(skillId: number, proficiency: number) {
    if (!profile) return;
    const nextSkills = profile.skills.map((s) => ({
      skillId: s.skillId,
      proficiency: s.skillId === skillId ? proficiency : s.proficiency,
      source: s.source,
    }));
    const saved = await api.updateMySkills(nextSkills);
    setProfile({ ...profile, skills: saved });
  }

  async function handleRemoveSkill(skillId: number) {
    if (!profile) return;
    const nextSkills = profile.skills
      .filter((s) => s.skillId !== skillId)
      .map((s) => ({ skillId: s.skillId, proficiency: s.proficiency, source: s.source }));
    const saved = await api.updateMySkills(nextSkills);
    setProfile({ ...profile, skills: saved });
  }

  async function handleAddProject(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    try {
      const created = await api.addProject({
        title: projTitle,
        description: projDesc,
        techStack: projStack.split(',').map((t) => t.trim()).filter(Boolean),
        url: projUrl,
      });
      setProfile({ ...profile, projects: [...profile.projects, created] });
      setProjTitle('');
      setProjDesc('');
      setProjStack('');
      setProjUrl('');
      setFeedback('Project added to portfolio.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add project');
    }
  }

  async function handleDeleteProject(id: number) {
    if (!profile) return;
    await api.deleteProject(id);
    setProfile({ ...profile, projects: profile.projects.filter((p) => p.id !== id) });
  }

  async function handleAddCert(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    try {
      const created = await api.addCertification({
        name: certName,
        issuer: certIssuer,
        issuedOn: certDate,
      });
      setProfile({ ...profile, certifications: [...profile.certifications, created] });
      setCertName('');
      setCertIssuer('');
      setFeedback('Certification added.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add certification');
    }
  }

  async function handleDeleteCert(id: number) {
    if (!profile) return;
    await api.deleteCertification(id);
    setProfile({
      ...profile,
      certifications: profile.certifications.filter((c) => c.id !== id),
    });
  }

  if (loading) return <LoadingRows rows={6} />;
  if (error && !profile) return <ErrorBanner message={error} onRetry={loadData} />;
  if (!profile) return null;

  return (
    <div className="space-y-6">
      {/* Identity Summary Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-900">{profile.fullName}</h2>
            <span className="text-xs font-mono text-slate-500">{profile.rollNumber}</span>
          </div>
          <div className="mt-1 text-xs text-slate-600 flex flex-wrap items-center gap-2">
            <span>{profile.departmentName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Batch {profile.batchYear}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">CGPA {profile.currentCgpa.toFixed(2)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{profile.activeBacklogs} Backlogs</span>
          </div>
        </div>
        <PlacementStatusText status={profile.placementStatus} />
      </div>

      {/* Tab Navigation */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
        {(
          [
            ['PERSONAL', 'Personal & Academics'],
            ['SKILLS', `Skills (${profile.skills.length})`],
            ['PROJECTS', `Projects (${profile.projects.length})`],
            ['CERTIFICATIONS', `Certifications (${profile.certifications.length})`],
          ] as Array<[ProfileTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setActiveTab(key);
              setFeedback(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              activeTab === key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}

      {activeTab === 'PERSONAL' ? (
        <form
          onSubmit={handleSavePersonal}
          className="bg-white border border-slate-200 rounded-lg p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Batch Year</label>
            <input
              type="number"
              value={batchYear}
              onChange={(e) => setBatchYear(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current UG CGPA</label>
            <input
              type="number"
              step="0.01"
              min={0}
              max={10}
              value={currentCgpa}
              onChange={(e) => setCurrentCgpa(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Active Backlogs</label>
            <input
              type="number"
              min={0}
              max={20}
              value={activeBacklogs}
              onChange={(e) => setActiveBacklogs(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GitHub URL</label>
            <input
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              placeholder="https://github.com/username"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">LinkedIn URL</label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              placeholder="https://linkedin.com/in/username"
            />
          </div>
          <div className="md:col-span-2 pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md flex items-center gap-2"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save Academic Profile'}</span>
            </button>
          </div>
        </form>
      ) : null}

      {activeTab === 'SKILLS' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleAddSkill}
            className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Select Skill from Master Catalog
              </label>
              <select
                value={selectedSkillId}
                onChange={(e) => setSelectedSkillId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {masterSkills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.category})
                  </option>
                ))}
              </select>
            </div>
            <div className="w-44">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Proficiency (1–5)
              </label>
              <select
                value={selectedProficiency}
                onChange={(e) => setSelectedProficiency(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value={1}>1 — Beginner</option>
                <option value={2}>2 — Basic</option>
                <option value={3}>3 — Intermediate</option>
                <option value={4}>4 — Proficient</option>
                <option value={5}>5 — Expert</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add / Update Skill</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Skill</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Source</th>
                  <th className="py-2.5 px-4">Proficiency</th>
                  <th className="py-2.5 px-5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {profile.skills.map((skill) => (
                  <tr key={skill.skillId}>
                    <td className="py-3 px-5 font-medium text-slate-900">{skill.skillName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{skill.category}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {skill.source === 'RESUME_PARSED' ? 'Resume Parsed' : 'Manual'}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={skill.proficiency}
                        onChange={(e) =>
                          handleUpdateSkillProficiency(skill.skillId, Number(e.target.value))
                        }
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white font-mono tabular-nums"
                      >
                        {[1, 2, 3, 4, 5].map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl} / 5
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill.skillId)}
                        className="text-slate-400 hover:text-red-700 p-1"
                        aria-label={`Remove ${skill.skillName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeTab === 'PROJECTS' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleAddProject}
            className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Title</label>
              <input
                type="text"
                required
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="e.g. Distributed Task Queue"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tech Stack (comma separated)
              </label>
              <input
                type="text"
                value={projStack}
                onChange={(e) => setProjStack(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="Java, Spring Boot, PostgreSQL, Redis"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                required
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="Impact, architecture, and measurable performance"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Repository / Live URL</label>
              <input
                type="url"
                value={projUrl}
                onChange={(e) => setProjUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="https://github.com/..."
              />
            </div>
            <div className="flex items-end justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Project</span>
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            {profile.projects.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No projects added yet.</div>
            ) : (
              profile.projects.map((p) => (
                <div key={p.id} className="p-5 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{p.title}</div>
                    <p className="text-xs text-slate-600 mt-1">{p.description}</p>
                    <div className="mt-2 text-xs text-slate-500">
                      {p.techStack.join(' · ')}
                      {p.url ? ` · ${p.url}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(p.id)}
                    className="text-slate-400 hover:text-red-700 p-1"
                    aria-label={`Delete ${p.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {activeTab === 'CERTIFICATIONS' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCert}
            className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Certification Name
              </label>
              <input
                type="text"
                required
                value={certName}
                onChange={(e) => setCertName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="e.g. AWS Solutions Architect Associate"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Issuer</label>
              <input
                type="text"
                required
                value={certIssuer}
                onChange={(e) => setCertIssuer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                placeholder="Amazon Web Services"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Issued On</label>
                <input
                  type="date"
                  value={certDate}
                  onChange={(e) => setCertDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md font-mono"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md whitespace-nowrap"
              >
                Add
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            {profile.certifications.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No certifications added yet.</div>
            ) : (
              profile.certifications.map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono">
                      {c.issuer} · Issued {c.issuedOn}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCert(c.id)}
                    className="text-slate-400 hover:text-red-700 p-1"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
