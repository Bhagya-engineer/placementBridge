import type {
  AnalyticsOverview,
  Application,
  ApplicationStatus,
  AuditLog,
  AuthSession,
  CertificationItem,
  Company,
  Department,
  Job,
  JobStatus,
  NotificationItem,
  Offer,
  ProjectItem,
  ResumeRecord,
  Role,
  Skill,
  SkillAlias,
  SkillCategory,
  SkillGapReport,
  SkillImportance,
  StudentProfile,
  StudentSkill,
  User,
} from '../types/placement';

let currentSession: AuthSession | null = null;
let onSessionChangeCallback: ((session: AuthSession | null) => void) | null = null;

export function setSessionListener(cb: (session: AuthSession | null) => void) {
  onSessionChangeCallback = cb;
}

export function getInMemorySession(): AuthSession | null {
  return currentSession;
}

export function setInMemorySession(session: AuthSession | null) {
  currentSession = session;
  onSessionChangeCallback?.(session);
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (currentSession?.accessToken) {
    headers.set('Authorization', `Bearer ${currentSession.accessToken}`);
  }

  const res = await fetch(`/api/v1${path}`, { ...options, headers });

  if (res.status === 401 && retryOn401 && currentSession?.refreshToken) {
    const refreshRes = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: currentSession.refreshToken }),
    });
    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as {
        accessToken: string;
        refreshToken: string;
        user: User;
      };
      setInMemorySession({
        ...currentSession,
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        user: refreshed.user,
      });
      return request<T>(path, options, false);
    }
    setInMemorySession(null);
  }

  if (!res.ok) {
    let errBody: { code?: string; message?: string } = {};
    try {
      errBody = (await res.json()) as { code?: string; message?: string };
    } catch {
      // ignore non-json error
    }
    throw new ApiError(
      res.status,
      errBody.code || 'REQUEST_FAILED',
      errBody.message || `Request failed (${res.status})`,
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export interface SkillWithAliases extends Skill {
  aliases: SkillAlias[];
}

export interface SkillGapSummaryResponse {
  averageMatchPercentage: number;
  eligibleDriveCount: number;
  totalOpenDrives: number;
  prioritizedGaps: Array<{
    skillId: number;
    skillName: string;
    category: SkillCategory;
    learningTopic: string;
    missingInDrives: number;
    requiredInDrives: number;
    driveTitles: string[];
  }>;
  driveReports: Array<{
    jobId: number;
    companyName: string;
    jobTitle: string;
    eligible: boolean;
    matchPercentage: number;
    missingRequired: string[];
  }>;
}

export const api = {
  // Auth
  getAdminStatus: () => request<{ adminClaimed: boolean; envConfigured: boolean }>('/auth/admin-status'),
  claimAdmin: (password: string) =>
    request<AuthSession>('/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  login: (email: string, password: string) =>
    request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  demoLogin: (role: 'STUDENT' | 'PLACEMENT_OFFICER' | 'RECRUITER') =>
    request<AuthSession>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),
  registerStudent: (payload: {
    fullName: string;
    email: string;
    password: string;
    rollNumber: string;
    departmentId: number;
    batchYear: number;
    currentCgpa: number;
    activeBacklogs: number;
  }) =>
    request<AuthSession>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: async () => {
    if (currentSession?.refreshToken) {
      await request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: currentSession.refreshToken }),
      }).catch(() => undefined);
    }
    setInMemorySession(null);
  },

  // Master Data
  getDepartments: () => request<Department[]>('/departments'),
  getSkills: () => request<SkillWithAliases[]>('/skills'),
  createSkill: (payload: { name: string; category: SkillCategory; learningTopic: string }) =>
    request<SkillWithAliases>('/skills', { method: 'POST', body: JSON.stringify(payload) }),
  addSkillAlias: (skillId: number, alias: string) =>
    request<SkillAlias>(`/skills/${skillId}/aliases`, {
      method: 'POST',
      body: JSON.stringify({ alias }),
    }),

  // Student Profile & Resumes
  getMyProfile: () => request<StudentProfile>('/students/me'),
  updateMyProfile: (payload: Partial<StudentProfile>) =>
    request<StudentProfile>('/students/me', { method: 'PUT', body: JSON.stringify(payload) }),
  updateMySkills: (skills: Array<{ skillId: number; proficiency: number; source?: 'MANUAL' | 'RESUME_PARSED' }>) =>
    request<StudentSkill[]>('/students/me/skills', {
      method: 'PUT',
      body: JSON.stringify({ skills }),
    }),
  addProject: (payload: { title: string; description: string; techStack: string[]; url: string }) =>
    request<ProjectItem>('/students/me/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: number) =>
    request<{ ok: boolean }>(`/students/me/projects/${id}`, { method: 'DELETE' }),
  addCertification: (payload: { name: string; issuer: string; issuedOn: string }) =>
    request<CertificationItem>('/students/me/certifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCertification: (id: number) =>
    request<{ ok: boolean }>(`/students/me/certifications/${id}`, { method: 'DELETE' }),
  uploadResume: (payload: {
    fileName: string;
    mimeType: string;
    contentBase64?: string;
    rawText?: string;
    makePrimary: boolean;
  }) =>
    request<ResumeRecord>('/students/me/resumes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setPrimaryResume: (resumeId: number) =>
    request<ResumeRecord>(`/students/me/resumes/${resumeId}/primary`, { method: 'PATCH' }),
  getMySkillGapSummary: () => request<SkillGapSummaryResponse>('/students/me/skill-gap-summary'),

  // TPO Student Directory
  getStudents: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<StudentProfile[]>(`/students${qs}`);
  },
  getStudentById: (id: number) => request<StudentProfile>(`/students/${id}`),
  importStudentsCsv: (csvText: string) =>
    request<{ importedCount: number; skipped: string[] }>('/students/import', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),

  // Companies & Jobs
  getCompanies: () => request<Company[]>('/companies'),
  createCompany: (payload: {
    name: string;
    website: string;
    industry: string;
    description: string;
    location: string;
  }) => request<Company>('/companies', { method: 'POST', body: JSON.stringify(payload) }),
  updateCompany: (id: number, payload: Partial<Company>) =>
    request<Company>(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  getJobs: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<Job[]>(`/jobs${qs}`);
  },
  getJob: (id: number) => request<Job>(`/jobs/${id}`),
  createJob: (payload: {
    companyId?: number;
    title: string;
    description: string;
    jobType: Job['jobType'];
    location: string;
    ctcMin: number;
    ctcMax: number;
    driveDate: string;
    applicationDeadline: string;
    eligibility: Job['eligibility'];
    skills: Array<{ skillId: number; importance: SkillImportance }>;
    rounds: Array<{ name: string; type: Job['rounds'][number]['type']; scheduledAt: string }>;
  }) => request<Job>('/jobs', { method: 'POST', body: JSON.stringify(payload) }),
  updateJobStatus: (id: number, status: JobStatus) =>
    request<Job>(`/jobs/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getJobMatch: (id: number) =>
    request<{ eligibility: { eligible: boolean; reasons: string[] }; report: SkillGapReport }>(
      `/jobs/${id}/match`,
    ),
  getRankedCandidates: (jobId: number) => request<Application[]>(`/jobs/${jobId}/ranked-candidates`),

  // Applications & Pipeline
  applyToJob: (jobId: number, resumeId?: number) =>
    request<Application>(`/jobs/${jobId}/apply`, {
      method: 'POST',
      body: JSON.stringify({ resumeId }),
    }),
  getMyApplications: () => request<Application[]>('/applications/me'),
  withdrawApplication: (appId: number) =>
    request<Application>(`/applications/${appId}`, { method: 'DELETE' }),
  getAllApplications: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<Application[]>(`/applications${qs}`);
  },
  updateApplicationStatus: (appId: number, status: ApplicationStatus, remarks: string) =>
    request<Application>(`/applications/${appId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, remarks }),
    }),
  bulkUpdateApplicationStatus: (
    applicationIds: number[],
    status: ApplicationStatus,
    remarks: string,
  ) =>
    request<{ updatedCount: number }>('/applications/bulk-status', {
      method: 'PATCH',
      body: JSON.stringify({ applicationIds, status, remarks }),
    }),
  recordRoundResult: (
    appId: number,
    roundId: number,
    result: 'PASS' | 'FAIL' | 'PENDING',
    feedback: string,
  ) =>
    request<Application>(`/applications/${appId}/rounds/${roundId}/result`, {
      method: 'POST',
      body: JSON.stringify({ result, feedback }),
    }),
  recordOffer: (appId: number, ctc: number, joiningDate: string) =>
    request<Application>(`/applications/${appId}/offer`, {
      method: 'POST',
      body: JSON.stringify({ ctc, joiningDate }),
    }),
  respondToOffer: (offerId: number, status: 'ACCEPTED' | 'DECLINED') =>
    request<Offer>(`/offers/${offerId}/respond`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Notifications
  getNotifications: () => request<NotificationItem[]>('/notifications'),
  markNotificationRead: (id: number) =>
    request<NotificationItem>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/read-all', { method: 'PATCH' }),

  // Analytics & Admin
  getAnalyticsOverview: () => request<AnalyticsOverview>('/analytics/overview'),
  exportPlacementsCsv: async () => {
    const csv = await request<string>('/reports/placements/export');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campus_placement_report.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
  downloadAuthorizedResume: async (resumeId: number, fileName: string) => {
    const res = await fetch(`/api/v1/resumes/${resumeId}/download`, {
      headers: currentSession?.accessToken
        ? { Authorization: `Bearer ${currentSession.accessToken}` }
        : {},
    });
    if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Unable to download resume');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
  getUsers: () => request<User[]>('/admin/users'),
  toggleUserStatus: (userId: number, isActive: boolean) =>
    request<User>(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  inviteStaff: (payload: {
    fullName: string;
    email: string;
    role: 'PLACEMENT_OFFICER' | 'RECRUITER';
    companyId?: number;
    designation?: string;
    password: string;
  }) =>
    request<User>('/admin/invitations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAuditLogs: () => request<AuditLog[]>('/admin/audit-logs'),
};
