import { Download, Search, Upload, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Department, StudentProfile } from '../../types/placement';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PlacementStatusText,
} from '../shared/StatusText';

export function StudentsDirectoryView() {
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentId, setDepartmentId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [minCgpa, setMinCgpa] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedStudent, setSelectedStudent] = useState<StudentProfile | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState(
    'fullName,email,rollNumber,departmentCode,cgpa,backlogs,batchYear\nRiya Nair,riya.nair@campus.edu,2023CSE115,CSE,8.92,0,2027\nAarav Saxena,aarav.saxena@campus.edu,2023IT084,IT,7.85,0,2027',
  );
  const [importResult, setImportResult] = useState<string | null>(null);

  async function loadStudents() {
    setLoading(true);
    setError(null);
    try {
      const [list, depts] = await Promise.all([
        api.getStudents({
          departmentId,
          status: statusFilter,
          ...(minCgpa ? { minCgpa } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        }),
        api.getDepartments(),
      ]);
      setStudents(list);
      setDepartments(depts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load student directory');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, statusFilter, minCgpa]);

  async function handleCsvImport(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setImportResult(null);
    try {
      const res = await api.importStudentsCsv(csvText);
      setImportResult(
        `Imported ${res.importedCount} student records.${
          res.skipped.length > 0 ? ` Skipped: ${res.skipped.join('; ')}` : ''
        }`,
      );
      await loadStudents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'CSV import failed');
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter & Actions Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadStudents();
              }}
              placeholder="Name, roll number, email..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-52"
            />
          </div>
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.code}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="UNPLACED">Seeking (Unplaced)</option>
            <option value="PLACED">Placed</option>
            <option value="OPTED_OUT">Opted Out</option>
          </select>
          <input
            type="number"
            step="0.1"
            min={0}
            max={10}
            value={minCgpa}
            onChange={(e) => setMinCgpa(e.target.value)}
            placeholder="Min CGPA"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-28 font-mono tabular-nums"
          />
          <button
            type="button"
            onClick={loadStudents}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Filter
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="px-3.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => api.exportPlacementsCsv()}
            className="px-3.5 py-1.5 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Placements</span>
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={loadStudents} /> : null}

      {loading ? (
        <LoadingRows rows={6} />
      ) : students.length === 0 ? (
        <EmptyState
          title="No students match your filters"
          description="Adjust CGPA, branch, or status filters to inspect other cohorts."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">Student & Roll</th>
                  <th className="py-2.5 px-3">Dept</th>
                  <th className="py-2.5 px-3 text-right">CGPA</th>
                  <th className="py-2.5 px-3 text-right">Backlogs</th>
                  <th className="py-2.5 px-4">Verified Skills</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {students.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedStudent(s)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-5">
                      <div className="font-semibold text-sm text-slate-900">{s.fullName}</div>
                      <div className="text-slate-500 font-mono">
                        {s.rollNumber} · {s.email}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700">{s.departmentCode}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {s.currentCgpa.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {s.activeBacklogs}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {s.skills.map((sk) => sk.skillName).join(' · ') || 'No skills listed'}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <PlacementStatusText status={s.placementStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Student Profile Drawer */}
      {selectedStudent ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white h-full overflow-y-auto border-l border-slate-200 p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selectedStudent.fullName}</h2>
                <div className="text-xs text-slate-500 font-mono mt-0.5">
                  {selectedStudent.rollNumber} · {selectedStudent.departmentCode} · Batch{' '}
                  {selectedStudent.batchYear}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 border border-slate-200 rounded-md divide-x divide-slate-200 text-center py-3">
              <div>
                <div className="text-base font-bold font-mono tabular-nums">
                  {selectedStudent.currentCgpa.toFixed(2)}
                </div>
                <div className="text-xs text-slate-500">CGPA</div>
              </div>
              <div>
                <div className="text-base font-bold font-mono tabular-nums">
                  {selectedStudent.activeBacklogs}
                </div>
                <div className="text-xs text-slate-500">Backlogs</div>
              </div>
              <div className="flex flex-col items-center justify-center">
                <PlacementStatusText status={selectedStudent.placementStatus} />
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-1.5">Skills Inventory</h3>
              <p className="text-xs text-slate-700 leading-relaxed">
                {selectedStudent.skills
                  .map((s) => `${s.skillName} (${s.proficiency}/5)`)
                  .join(' · ') || 'None recorded'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
                Projects ({selectedStudent.projects.length})
              </h3>
              <div className="space-y-2">
                {selectedStudent.projects.map((p) => (
                  <div key={p.id} className="border border-slate-200 rounded p-3 text-xs">
                    <div className="font-semibold text-slate-900">{p.title}</div>
                    <p className="text-slate-600 mt-0.5">{p.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {selectedStudent.resumes.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold text-slate-700 mb-1.5">Resumes</h3>
                {selectedStudent.resumes.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between border border-slate-200 rounded px-3 py-2 text-xs"
                  >
                    <span className="font-mono">{r.fileName}</span>
                    <button
                      type="button"
                      onClick={() => api.downloadAuthorizedResume(r.id, r.fileName)}
                      className="text-blue-800 hover:underline font-medium"
                    >
                      Download
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Bulk CSV Import Modal */}
      {showImport ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCsvImport}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">Bulk Import Students (CSV)</h3>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Columns: <span className="font-mono">fullName,email,rollNumber,departmentCode,cgpa,backlogs,batchYear</span>
            </p>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
            />
            {importResult ? (
              <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded p-3 text-xs">
                {importResult}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md text-slate-700"
              >
                Close
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-md"
              >
                Run CSV Import
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
