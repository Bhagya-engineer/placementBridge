import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type SkillWithAliases } from '../../lib/api';
import type { SkillCategory } from '../../types/placement';
import { ErrorBanner, LoadingRows } from '../shared/StatusText';

export function SkillsMasterView() {
  const [skills, setSkills] = useState<SkillWithAliases[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New skill
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SkillCategory>('FRAMEWORK');
  const [learningTopic, setLearningTopic] = useState('');

  // Alias add
  const [aliasSkillId, setAliasSkillId] = useState<number>(1);
  const [aliasText, setAliasText] = useState('');

  async function loadSkills() {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getSkills();
      setSkills(list);
      if (list.length > 0 && !list.some((s) => s.id === aliasSkillId)) {
        setAliasSkillId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load skills catalog');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSkills();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateSkill(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const created = await api.createSkill({ name, category, learningTopic });
      setName('');
      setLearningTopic('');
      setFeedback(`Added "${created.name}" to skills master dictionary.`);
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create skill');
    }
  }

  async function handleAddAlias(e: FormEvent) {
    e.preventDefault();
    if (!aliasText.trim()) return;
    setError(null);
    setFeedback(null);
    try {
      await api.addSkillAlias(aliasSkillId, aliasText);
      setAliasText('');
      setFeedback('Skill alias added for resume parser normalization.');
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add alias');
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
      {error ? <ErrorBanner message={error} onRetry={loadSkills} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateSkill}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">Add Canonical Skill</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Skill Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                placeholder="e.g. Terraform"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SkillCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="LANGUAGE">Language</option>
                <option value="FRAMEWORK">Framework</option>
                <option value="TOOL">Tool</option>
                <option value="CONCEPT">Concept</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Recommended Learning Topic (shown in Skill-Gap Reports)
            </label>
            <input
              type="text"
              value={learningTopic}
              onChange={(e) => setLearningTopic(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              placeholder="e.g. Infrastructure as Code modules, state locking & AWS provisioning"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Skill</span>
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAddAlias}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Map Resume Synonym / Alias
          </h2>
          <p className="text-xs text-slate-500">
            Normalize resume variants (e.g. &quot;ReactJS&quot; to React, &quot;K8s&quot; to Kubernetes) during automated resume parsing.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Canonical Skill
              </label>
              <select
                value={aliasSkillId}
                onChange={(e) => setAliasSkillId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alias / Synonym
              </label>
              <input
                type="text"
                required
                value={aliasText}
                onChange={(e) => setAliasText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                placeholder="e.g. TF, HCL"
              />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md"
            >
              Add Alias
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-2.5 px-5">Canonical Skill</th>
              <th className="py-2.5 px-4">Category</th>
              <th className="py-2.5 px-4">Parser Aliases</th>
              <th className="py-2.5 px-5">Skill-Gap Study Guidance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {skills.map((s) => (
              <tr key={s.id}>
                <td className="py-3 px-5 font-semibold text-sm text-slate-900">{s.name}</td>
                <td className="py-3 px-4 text-slate-600">{s.category}</td>
                <td className="py-3 px-4 font-mono text-slate-700">
                  {s.aliases.length > 0 ? s.aliases.map((a) => a.alias).join(' · ') : '—'}
                </td>
                <td className="py-3 px-5 text-slate-600">{s.learningTopic}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
