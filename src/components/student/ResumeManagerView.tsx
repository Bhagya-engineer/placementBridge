import { CheckCircle2, Download, FileUp, Star } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import type { ResumeRecord, StudentProfile } from '../../types/placement';
import { ErrorBanner, LoadingRows, formatDateTimeShort } from '../shared/StatusText';

export function ResumeManagerView() {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [selectedResume, setSelectedResume] = useState<ResumeRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Paste text fallback / quick test parser
  const [pasteFileName, setPasteFileName] = useState('SDE_Resume_Draft.txt');
  const [pasteText, setPasteText] = useState('');
  const [makePrimary, setMakePrimary] = useState(true);

  async function loadProfile() {
    setLoading(true);
    setError(null);
    try {
      const p = await api.getMyProfile();
      setProfile(p);
      setSelectedResume(p.resumes.find((r) => r.isPrimary) ?? p.resumes[0] ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load resumes');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setFeedback(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const contentBase64 = btoa(binary);
      const uploaded = await api.uploadResume({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        contentBase64,
        makePrimary: true,
      });
      await loadProfile();
      setSelectedResume(uploaded);
      setFeedback(
        `Parsed "${uploaded.fileName}" — detected ${uploaded.extractedSkillNames.length} skills and enriched your profile.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleTextSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setUploading(true);
    setError(null);
    setFeedback(null);
    try {
      const uploaded = await api.uploadResume({
        fileName: pasteFileName.endsWith('.txt') ? pasteFileName : `${pasteFileName}.txt`,
        mimeType: 'text/plain',
        rawText: pasteText,
        makePrimary,
      });
      setPasteText('');
      await loadProfile();
      setSelectedResume(uploaded);
      setFeedback(
        `Parsed "${uploaded.fileName}" — detected ${uploaded.extractedSkillNames.length} skills (${uploaded.extractedSkillNames.join(', ')}).`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to parse resume text');
    } finally {
      setUploading(false);
    }
  }

  async function handleSetPrimary(resumeId: number) {
    setError(null);
    try {
      await api.setPrimaryResume(resumeId);
      await loadProfile();
      setFeedback('Primary resume updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update primary resume');
    }
  }

  if (loading) return <LoadingRows rows={5} />;
  if (error && !profile) return <ErrorBanner message={error} onRetry={loadProfile} />;
  if (!profile) return null;

  return (
    <div className="space-y-6">
      {feedback ? (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-md px-4 py-2.5 text-xs font-medium">
          {feedback}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload & Parse Form */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-900">Upload Resume File</h2>
            <p className="text-xs text-slate-500 mt-1">
              Supports PDF, DOCX, TXT, and MD (max 4 MB). Skills and aliases like JS, TS, K8s, and DSA are automatically extracted into your profile.
            </p>
            <label className="mt-4 border border-dashed border-slate-300 rounded-lg p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-700 hover:bg-slate-50 transition-colors">
              <FileUp className="w-6 h-6 text-blue-800" aria-hidden="true" />
              <span className="mt-2 text-xs font-semibold text-slate-900">
                {uploading ? 'Parsing document...' : 'Choose PDF, DOCX, or TXT file'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Stored securely with version tracking
              </span>
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileSelect}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>

          <form
            onSubmit={handleTextSubmit}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900">Or Paste Resume Content</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Version Label</label>
              <input
                type="text"
                value={pasteFileName}
                onChange={(e) => setPasteFileName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Resume Text (Skills, Projects, CGPA)
              </label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
                placeholder="Paste resume text e.g.: CGPA: 8.85 | Skills: Java, Spring Boot, PostgreSQL, Docker, K8s, ReactJS, DSA..."
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={makePrimary}
                  onChange={(e) => setMakePrimary(e.target.checked)}
                />
                <span>Set as primary</span>
              </label>
              <button
                type="submit"
                disabled={uploading || !pasteText.trim()}
                className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-md disabled:opacity-50"
              >
                Parse & Save Version
              </button>
            </div>
          </form>
        </div>

        {/* Version List & Parse Inspector */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Resume Versions ({profile.resumes.length})
              </h2>
            </div>
            {profile.resumes.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No resumes uploaded yet. Upload or paste your resume to unlock automated skill extraction.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">File</th>
                    <th className="py-2.5 px-3 text-right">Ver</th>
                    <th className="py-2.5 px-3 text-right">Skills</th>
                    <th className="py-2.5 px-3">Uploaded</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {profile.resumes.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedResume(r)}
                      className={`cursor-pointer transition-colors ${
                        selectedResume?.id === r.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{r.fileName}</span>
                          {r.isPrimary ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Primary
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">v{r.version}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {r.extractedSkillNames.length}
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono tabular-nums">
                        {formatDateTimeShort(r.uploadedAt)}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap space-x-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!r.isPrimary ? (
                          <button
                            type="button"
                            onClick={() => handleSetPrimary(r.id)}
                            className="text-blue-800 hover:underline inline-flex items-center gap-1"
                          >
                            <Star className="w-3 h-3" aria-hidden="true" /> Set Primary
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => api.downloadAuthorizedResume(r.id, r.fileName)}
                          className="text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" /> Download
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {selectedResume ? (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Parse Report — {selectedResume.fileName}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    Status: {selectedResume.parseStatus} ·{' '}
                    {selectedResume.detectedCgpa
                      ? `Detected CGPA: ${selectedResume.detectedCgpa}`
                      : 'No CGPA token detected'}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Extracted Skills ({selectedResume.extractedSkillNames.length})
                </div>
                {selectedResume.extractedSkillNames.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No canonical skills matched in this document.
                  </p>
                ) : (
                  <div className="text-xs text-slate-800 leading-relaxed">
                    {selectedResume.extractedSkillNames.join(' · ')}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Extracted Raw Text Preview
                </div>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-52 overflow-y-auto">
                  {selectedResume.extractedText || 'No readable text extracted.'}
                </pre>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
