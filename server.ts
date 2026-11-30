import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  computeSkillGapReport,
  evaluateEligibility,
  extractTextFromBuffer,
  isValidStatusTransition,
  parseSkillsFromText,
} from './server/engine.ts';
import {
  getDb,
  hashPassword,
  issueAccessToken,
  issueRefreshToken,
  resolveUploadPath,
  revokeRefreshToken,
  rotateRefreshToken,
  saveDb,
  verifyAccessToken,
  verifyPassword,
  type TokenPayload,
} from './server/store.ts';
import type {
  AnalyticsOverview,
  Application,
  ApplicationStatus,
  Job,
  JobStatus,
  NotificationItem,
  Offer,
  Role,
  SkillCategory,
  SkillImportance,
  StudentProfile,
  User,
} from './src/types/placement.ts';

interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: string,
) {
  return res.status(status).json({
    timestamp: new Date().toISOString(),
    status,
    code,
    message,
    details,
  });
}

function sanitizeUser(u: User & { passwordHash?: string }): User {
  const { passwordHash: _ignored, ...clean } = u;
  return clean;
}

function addAudit(
  user: { id: number; email: string; role: Role },
  action: string,
  entityType: string,
  entityId: number | string,
  details: string,
) {
  const db = getDb();
  db.auditLogs.unshift({
    id: db.nextIds.audit++,
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    action,
    entityType,
    entityId,
    details,
    timestamp: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

function pushNotification(
  userId: number,
  type: NotificationItem['type'],
  title: string,
  message: string,
) {
  const db = getDb();
  db.notifications.unshift({
    id: db.nextIds.notification++,
    userId,
    type,
    title,
    message,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

// In-memory sliding-window rate limiter for auth routes
const loginAttempts = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests = 25, windowMs = 60_000): boolean {
  const now = Date.now();
  const list = (loginAttempts.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxRequests) {
    loginAttempts.set(key, list);
    return false;
  }
  list.push(now);
  loginAttempts.set(key, list);
  return true;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authentication token required');
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    return sendError(res, 401, 'TOKEN_INVALID', 'Invalid or expired access token');
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.isActive) {
    return sendError(res, 401, 'ACCOUNT_INACTIVE', 'User account is inactive or missing');
  }
  req.auth = payload;
  return next();
}

function requireRole(...roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (!roles.includes(req.auth.role)) {
      return sendError(res, 403, 'FORBIDDEN', 'Insufficient permissions for this action');
    }
    return next();
  };
}

function getStudentForUser(userId: number): StudentProfile | undefined {
  const db = getDb();
  return db.students.find((s) => s.userId === userId);
}

function getRecruiterCompanyId(userId: number): number | undefined {
  const db = getDb();
  return db.recruiterProfiles.find((r) => r.userId === userId)?.companyId;
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${escaped.replace(/"/g, '""')}"`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  const api = express.Router();

  // ---------------- AUTH ROUTES ----------------
  api.get('/auth/admin-status', (_req, res) => {
    const db = getDb();
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    return res.json({
      adminClaimed: db.adminClaimed || envConfigured,
      envConfigured,
    });
  });

  api.post('/auth/admin-claim', (req, res) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(`claim:${clientIp}`, 10, 60_000)) {
      return sendError(res, 429, 'RATE_LIMITED', 'Too many requests, please wait a minute');
    }
    const db = getDb();
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass || db.adminClaimed) {
      return sendError(
        res,
        409,
        'ADMIN_ALREADY_CLAIMED',
        'Administrator access has already been configured',
      );
    }

    const { password } = req.body as { password?: string };
    if (!password || typeof password !== 'string' || password.trim().length < 8) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Administrator password must be at least 8 characters',
      );
    }

    const adminUser = db.users.find((u) => u.role === 'ADMIN');
    if (!adminUser) {
      return sendError(res, 500, 'ADMIN_MISSING', 'Administrator account missing');
    }

    adminUser.passwordHash = hashPassword(password.trim());
    adminUser.lastLoginAt = new Date().toISOString();
    db.adminClaimed = true;
    addAudit(adminUser, 'ADMIN_CLAIMED', 'USER', adminUser.id, 'Initial administrator password set');
    saveDb();

    const accessToken = issueAccessToken(adminUser);
    const refreshToken = issueRefreshToken(adminUser.id);
    return res.status(201).json({
      accessToken,
      refreshToken,
      user: sanitizeUser(adminUser),
    });
  });

  api.post('/auth/login', (req, res) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(`login:${clientIp}`, 25, 60_000)) {
      return sendError(res, 429, 'RATE_LIMITED', 'Too many login attempts, please wait');
    }

    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Email and password are required');
    }

    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || !user.isActive) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    let valid = false;
    if (user.role === 'ADMIN') {
      const envPass = process.env.ADMIN_PASSCODE?.trim();
      if (envPass) {
        valid = password === envPass;
      } else if (db.adminClaimed && user.passwordHash) {
        valid = verifyPassword(password, user.passwordHash);
      } else {
        return sendError(
          res,
          403,
          'ADMIN_UNCLAIMED',
          'Administrator password has not been claimed yet. Use Claim Admin Access first.',
        );
      }
    } else {
      valid = verifyPassword(password, user.passwordHash);
    }

    if (!valid) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    user.lastLoginAt = new Date().toISOString();
    addAudit(user, 'LOGIN', 'USER', user.id, `Signed in as ${user.role}`);
    saveDb();

    const accessToken = issueAccessToken(user);
    const refreshToken = issueRefreshToken(user.id);
    const studentProfile = user.role === 'STUDENT' ? getStudentForUser(user.id) : undefined;
    const recruiterCompanyId =
      user.role === 'RECRUITER' ? getRecruiterCompanyId(user.id) : undefined;

    return res.json({
      accessToken,
      refreshToken,
      user: sanitizeUser(user),
      studentProfileId: studentProfile?.id,
      recruiterCompanyId,
    });
  });

  api.post('/auth/demo-login', (req, res) => {
    const { role } = req.body as { role?: Role };
    const allowedDemoEmails: Record<string, string> = {
      STUDENT: 'arjun.mehta@campus.edu',
      PLACEMENT_OFFICER: 'tpo@campus.edu',
      RECRUITER: 'recruiter@razorpay.demo',
    };
    if (!role || !allowedDemoEmails[role]) {
      return sendError(
        res,
        400,
        'INVALID_DEMO_ROLE',
        'Demo sign-in is available for STUDENT, PLACEMENT_OFFICER, or RECRUITER',
      );
    }

    const db = getDb();
    const user = db.users.find((u) => u.email === allowedDemoEmails[role]);
    if (!user || !user.isActive) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'Demo account unavailable');
    }

    user.lastLoginAt = new Date().toISOString();
    saveDb();

    return res.json({
      accessToken: issueAccessToken(user),
      refreshToken: issueRefreshToken(user.id),
      user: sanitizeUser(user),
      studentProfileId: user.role === 'STUDENT' ? getStudentForUser(user.id)?.id : undefined,
      recruiterCompanyId: user.role === 'RECRUITER' ? getRecruiterCompanyId(user.id) : undefined,
    });
  });

  api.post('/auth/register', (req, res) => {
    const {
      fullName,
      email,
      password,
      rollNumber,
      departmentId,
      batchYear,
      currentCgpa,
      activeBacklogs,
    } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      rollNumber?: string;
      departmentId?: number;
      batchYear?: number;
      currentCgpa?: number;
      activeBacklogs?: number;
    };

    if (!fullName || !email || !password || !rollNumber || !departmentId) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Full name, email, password, roll number, and department are required',
      );
    }
    if (password.length < 6) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Password must be at least 6 characters');
    }

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedRoll = rollNumber.trim().toUpperCase();

    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return sendError(res, 409, 'DUPLICATE_EMAIL', 'An account with this email already exists');
    }
    if (db.students.some((s) => s.rollNumber.toUpperCase() === normalizedRoll)) {
      return sendError(res, 409, 'DUPLICATE_ROLL', 'Roll number is already registered');
    }

    const dept = db.departments.find((d) => d.id === Number(departmentId));
    if (!dept) {
      return sendError(res, 400, 'INVALID_DEPARTMENT', 'Selected department does not exist');
    }

    const now = new Date().toISOString();
    const userId = db.nextIds.user++;
    const newUser = {
      id: userId,
      email: normalizedEmail,
      fullName: fullName.trim(),
      role: 'STUDENT' as Role,
      isActive: true,
      emailVerified: true,
      lastLoginAt: now,
      createdAt: now,
      passwordHash: hashPassword(password),
    };
    db.users.push(newUser);

    const cgpa = Math.min(10, Math.max(0, Number(currentCgpa ?? 7.5)));
    const backlogs = Math.max(0, Math.floor(Number(activeBacklogs ?? 0)));
    const batch = Number(batchYear ?? 2027);

    const studentId = db.nextIds.student++;
    const newStudent: StudentProfile = {
      id: studentId,
      userId,
      fullName: newUser.fullName,
      email: newUser.email,
      rollNumber: normalizedRoll,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      batchYear: batch,
      phone: '',
      dob: '',
      currentCgpa: cgpa,
      activeBacklogs: backlogs,
      placementStatus: 'UNPLACED',
      githubUrl: '',
      linkedinUrl: '',
      academics: [
        {
          id: db.nextIds.academic++,
          studentId,
          level: 'UG',
          institution: 'Institute of Engineering & Technology',
          percentageOrCgpa: cgpa,
          year: batch,
        },
      ],
      skills: [],
      projects: [],
      certifications: [],
      resumes: [],
    };
    db.students.push(newStudent);

    // Auto-notify for open drives the student is eligible for
    for (const job of db.jobs.filter((j) => j.status === 'OPEN')) {
      const check = evaluateEligibility(newStudent, job);
      if (check.eligible) {
        pushNotification(
          userId,
          'DRIVE_ELIGIBLE',
          `Eligible for ${job.companyName} — ${job.title}`,
          `Your profile meets eligibility criteria (${job.eligibility.minCgpa}+ CGPA). Upload a resume to view your full match score.`,
        );
      }
    }

    addAudit(newUser, 'STUDENT_REGISTERED', 'STUDENT', studentId, `Registered ${normalizedRoll}`);
    saveDb();

    return res.status(201).json({
      accessToken: issueAccessToken(newUser),
      refreshToken: issueRefreshToken(userId),
      user: sanitizeUser(newUser),
      studentProfileId: studentId,
    });
  });

  api.post('/auth/refresh', (req, res) => {
    const { refreshToken } = req.body as { refreshToken?: string };
    if (!refreshToken) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Refresh token is required');
    }
    const rotated = rotateRefreshToken(refreshToken);
    if (!rotated) {
      return sendError(res, 401, 'INVALID_REFRESH_TOKEN', 'Refresh token expired or revoked');
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === rotated.userId);
    if (!user || !user.isActive) {
      return sendError(res, 401, 'ACCOUNT_INACTIVE', 'Account unavailable');
    }
    return res.json({
      accessToken: issueAccessToken(user),
      refreshToken: rotated.newToken,
      user: sanitizeUser(user),
    });
  });

  api.post('/auth/logout', (req, res) => {
    const { refreshToken } = req.body as { refreshToken?: string };
    if (refreshToken) {
      revokeRefreshToken(refreshToken);
    }
    return res.json({ ok: true });
  });

  api.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.auth!.sub);
    if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');
    return res.json({
      user: sanitizeUser(user),
      studentProfileId: user.role === 'STUDENT' ? getStudentForUser(user.id)?.id : undefined,
      recruiterCompanyId: user.role === 'RECRUITER' ? getRecruiterCompanyId(user.id) : undefined,
    });
  });

  // ---------------- DEPARTMENTS & SKILLS MASTER ----------------
  api.get('/departments', requireAuth, (_req, res) => {
    return res.json(getDb().departments);
  });

  api.get('/skills', requireAuth, (_req, res) => {
    const db = getDb();
    const skills = db.skills.map((skill) => ({
      ...skill,
      aliases: db.skillAliases.filter((a) => a.skillId === skill.id),
    }));
    return res.json(skills);
  });

  api.post(
    '/skills',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const { name, category, learningTopic } = req.body as {
        name?: string;
        category?: SkillCategory;
        learningTopic?: string;
      };
      if (!name || !category) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Skill name and category are required');
      }
      const db = getDb();
      if (db.skills.some((s) => s.name.toLowerCase() === name.trim().toLowerCase())) {
        return sendError(res, 409, 'DUPLICATE_SKILL', 'Skill already exists in master catalog');
      }
      const created = {
        id: db.nextIds.skill++,
        name: name.trim(),
        category,
        isActive: true,
        learningTopic:
          learningTopic?.trim() || `Core ${name.trim()} concepts and applied implementation`,
      };
      db.skills.push(created);
      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'SKILL_CREATED', 'SKILL', created.id, `Added skill ${created.name}`);
      saveDb();
      return res.status(201).json({ ...created, aliases: [] });
    },
  );

  api.post(
    '/skills/:id/aliases',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const skillId = Number(req.params.id);
      const { alias } = req.body as { alias?: string };
      if (!alias || !alias.trim()) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Alias string is required');
      }
      const db = getDb();
      const skill = db.skills.find((s) => s.id === skillId);
      if (!skill) {
        return sendError(res, 404, 'NOT_FOUND', 'Skill not found');
      }
      const cleanAlias = alias.trim();
      if (
        db.skillAliases.some(
          (a) => a.skillId === skillId && a.alias.toLowerCase() === cleanAlias.toLowerCase(),
        )
      ) {
        return sendError(res, 409, 'DUPLICATE_ALIAS', 'Alias already exists for this skill');
      }
      const created = {
        id: db.nextIds.alias++,
        skillId,
        alias: cleanAlias,
      };
      db.skillAliases.push(created);
      saveDb();
      return res.status(201).json(created);
    },
  );

  // ---------------- STUDENT PROFILE & RESUMES ----------------
  api.get('/students/me', requireAuth, requireRole('STUDENT'), (req: AuthenticatedRequest, res) => {
    const student = getStudentForUser(req.auth!.sub);
    if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
    return res.json(student);
  });

  api.put('/students/me', requireAuth, requireRole('STUDENT'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const student = getStudentForUser(req.auth!.sub);
    if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

    const {
      fullName,
      phone,
      dob,
      currentCgpa,
      activeBacklogs,
      departmentId,
      batchYear,
      githubUrl,
      linkedinUrl,
      placementStatus,
    } = req.body as Partial<StudentProfile>;

    if (fullName !== undefined && fullName.trim()) {
      student.fullName = fullName.trim();
      const user = db.users.find((u) => u.id === student.userId);
      if (user) user.fullName = student.fullName;
    }
    if (phone !== undefined) student.phone = phone.trim();
    if (dob !== undefined) student.dob = dob;
    if (currentCgpa !== undefined) {
      const parsed = Number(currentCgpa);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 10) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'CGPA must be between 0 and 10');
      }
      student.currentCgpa = Number(parsed.toFixed(2));
    }
    if (activeBacklogs !== undefined) {
      const parsed = Math.floor(Number(activeBacklogs));
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 20) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Active backlogs must be 0 or greater');
      }
      student.activeBacklogs = parsed;
    }
    if (departmentId !== undefined) {
      const dept = db.departments.find((d) => d.id === Number(departmentId));
      if (dept) {
        student.departmentId = dept.id;
        student.departmentCode = dept.code;
        student.departmentName = dept.name;
      }
    }
    if (batchYear !== undefined) {
      student.batchYear = Number(batchYear);
    }
    if (githubUrl !== undefined) student.githubUrl = githubUrl.trim();
    if (linkedinUrl !== undefined) student.linkedinUrl = linkedinUrl.trim();
    if (placementStatus === 'OPTED_OUT' || placementStatus === 'UNPLACED') {
      if (student.placementStatus !== 'PLACED') {
        student.placementStatus = placementStatus;
      }
    }

    saveDb();
    return res.json(student);
  });

  api.put(
    '/students/me/skills',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      const { skills } = req.body as {
        skills?: Array<{ skillId: number; proficiency: number; source?: 'MANUAL' | 'RESUME_PARSED' }>;
      };
      if (!Array.isArray(skills)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Skills array is required');
      }

      const skillMap = new Map(db.skills.map((s) => [s.id, s]));
      const deduped = new Map<number, StudentProfile['skills'][number]>();
      for (const item of skills) {
        const master = skillMap.get(Number(item.skillId));
        if (!master) continue;
        deduped.set(master.id, {
          studentId: student.id,
          skillId: master.id,
          skillName: master.name,
          category: master.category,
          proficiency: Math.min(5, Math.max(1, Math.round(Number(item.proficiency || 3)))),
          source: item.source === 'RESUME_PARSED' ? 'RESUME_PARSED' : 'MANUAL',
        });
      }

      student.skills = Array.from(deduped.values());
      saveDb();
      return res.json(student.skills);
    },
  );

  api.post(
    '/students/me/projects',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      const { title, description, techStack, url } = req.body as {
        title?: string;
        description?: string;
        techStack?: string[];
        url?: string;
      };
      if (!title || !description) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Project title and description are required');
      }

      const project = {
        id: db.nextIds.project++,
        studentId: student.id,
        title: title.trim(),
        description: description.trim(),
        techStack: Array.isArray(techStack) ? techStack.map((t) => t.trim()).filter(Boolean) : [],
        url: url?.trim() ?? '',
      };
      student.projects.push(project);
      saveDb();
      return res.status(201).json(project);
    },
  );

  api.delete(
    '/students/me/projects/:projectId',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
      const projectId = Number(req.params.projectId);
      student.projects = student.projects.filter((p) => p.id !== projectId);
      saveDb();
      return res.json({ ok: true });
    },
  );

  api.post(
    '/students/me/certifications',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      const { name, issuer, issuedOn } = req.body as {
        name?: string;
        issuer?: string;
        issuedOn?: string;
      };
      if (!name || !issuer) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Certification name and issuer are required',
        );
      }

      const cert = {
        id: db.nextIds.certification++,
        studentId: student.id,
        name: name.trim(),
        issuer: issuer.trim(),
        issuedOn: issuedOn || new Date().toISOString().slice(0, 10),
      };
      student.certifications.push(cert);
      saveDb();
      return res.status(201).json(cert);
    },
  );

  api.delete(
    '/students/me/certifications/:certId',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
      const certId = Number(req.params.certId);
      student.certifications = student.certifications.filter((c) => c.id !== certId);
      saveDb();
      return res.json({ ok: true });
    },
  );

  // Resume Upload & Parsing
  api.post(
    '/students/me/resumes',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      const { fileName, mimeType, contentBase64, rawText, makePrimary } = req.body as {
        fileName?: string;
        mimeType?: string;
        contentBase64?: string;
        rawText?: string;
        makePrimary?: boolean;
      };

      const safeFileName = (fileName || 'Resume.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
      const allowedExt = ['.pdf', '.docx', '.txt', '.md'];
      if (!allowedExt.some((ext) => safeFileName.toLowerCase().endsWith(ext))) {
        return sendError(
          res,
          400,
          'INVALID_FILE_TYPE',
          'Supported resume formats are PDF, DOCX, TXT, and MD',
        );
      }

      let buffer: Buffer;
      if (contentBase64) {
        buffer = Buffer.from(contentBase64, 'base64');
      } else if (rawText) {
        buffer = Buffer.from(rawText, 'utf8');
      } else {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Resume file content or text is required');
      }

      if (buffer.length > 4 * 1024 * 1024) {
        return sendError(res, 400, 'FILE_TOO_LARGE', 'Resume file exceeds 4 MB limit');
      }

      const resumeId = db.nextIds.resume++;
      const version = student.resumes.length + 1;
      const storageName = `student_${student.id}_v${version}_${safeFileName}`;
      const diskPath = resolveUploadPath(storageName);
      fs.writeFileSync(diskPath, buffer);

      const extractedText = rawText?.trim()
        ? rawText.trim()
        : extractTextFromBuffer(buffer, safeFileName);
      const parsed = parseSkillsFromText(extractedText, db.skills, db.skillAliases);

      if (makePrimary || student.resumes.length === 0) {
        for (const r of student.resumes) r.isPrimary = false;
      }

      const newResume = {
        id: resumeId,
        studentId: student.id,
        fileName: safeFileName,
        fileSize: buffer.length,
        mimeType: mimeType || 'text/plain',
        version,
        isPrimary: Boolean(makePrimary || student.resumes.length === 0),
        parseStatus: extractedText.length > 0 ? ('PARSED' as const) : ('FAILED' as const),
        extractedText,
        extractedSkillIds: parsed.skillIds,
        extractedSkillNames: parsed.skillNames,
        detectedCgpa: parsed.detectedCgpa,
        uploadedAt: new Date().toISOString(),
      };
      student.resumes.unshift(newResume);

      // Enrich student profile with newly detected skills without overwriting existing manual proficiencies
      const existingSkillIds = new Set(student.skills.map((s) => s.skillId));
      const skillMap = new Map(db.skills.map((s) => [s.id, s]));
      for (const sid of parsed.skillIds) {
        if (!existingSkillIds.has(sid)) {
          const master = skillMap.get(sid);
          if (master) {
            student.skills.push({
              studentId: student.id,
              skillId: master.id,
              skillName: master.name,
              category: master.category,
              proficiency: 3,
              source: 'RESUME_PARSED',
            });
          }
        }
      }

      saveDb();
      return res.status(201).json(newResume);
    },
  );

  api.patch(
    '/students/me/resumes/:id/primary',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
      const resumeId = Number(req.params.id);
      const target = student.resumes.find((r) => r.id === resumeId);
      if (!target) return sendError(res, 404, 'NOT_FOUND', 'Resume not found');
      for (const r of student.resumes) r.isPrimary = r.id === resumeId;
      saveDb();
      return res.json(target);
    },
  );

  api.get('/resumes/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const resumeId = Number(req.params.id);
    let ownerStudent: StudentProfile | undefined;
    let targetResume: StudentProfile['resumes'][number] | undefined;

    for (const s of db.students) {
      const found = s.resumes.find((r) => r.id === resumeId);
      if (found) {
        ownerStudent = s;
        targetResume = found;
        break;
      }
    }
    if (!ownerStudent || !targetResume) {
      return sendError(res, 404, 'NOT_FOUND', 'Resume not found');
    }

    const role = req.auth!.role;
    if (role === 'STUDENT' && ownerStudent.userId !== req.auth!.sub) {
      return sendError(res, 403, 'FORBIDDEN', 'Cannot access another student resume');
    }
    if (role === 'RECRUITER') {
      const companyId = getRecruiterCompanyId(req.auth!.sub);
      const appliedToOwnCompany = db.applications.some(
        (a) => a.studentId === ownerStudent!.id && a.companyId === companyId,
      );
      if (!appliedToOwnCompany) {
        return sendError(res, 403, 'FORBIDDEN', 'Recruiters can only access applicant resumes');
      }
    }

    const storageName = `student_${ownerStudent.id}_v${targetResume.version}_${targetResume.fileName}`;
    const diskPath = resolveUploadPath(storageName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${targetResume.fileName}"`);

    if (fs.existsSync(diskPath)) {
      return res.sendFile(diskPath);
    }
    return res.type('text/plain').send(targetResume.extractedText || 'Resume summary unavailable');
  });

  // Aggregate Student Skill-Gap Insights across Open Drives
  api.get(
    '/students/me/skill-gap-summary',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      const openJobs = db.jobs.filter((j) => j.status === 'OPEN');
      const reports = openJobs.map((job) => ({
        job,
        eligibility: evaluateEligibility(student, job),
        report: computeSkillGapReport(student, job, db.skills),
      }));

      // Aggregate missing skills by frequency across eligible/all open drives
      const missingAgg = new Map<
        number,
        {
          skillId: number;
          skillName: string;
          category: SkillCategory;
          learningTopic: string;
          missingInDrives: number;
          requiredInDrives: number;
          driveTitles: string[];
        }
      >();

      for (const entry of reports) {
        for (const item of entry.report.items) {
          if (item.status === 'MISSING' || item.status === 'PARTIAL') {
            const existing = missingAgg.get(item.skillId) ?? {
              skillId: item.skillId,
              skillName: item.skillName,
              category: item.category,
              learningTopic: item.learningTopic,
              missingInDrives: 0,
              requiredInDrives: 0,
              driveTitles: [],
            };
            existing.missingInDrives += 1;
            if (item.importance === 'REQUIRED') existing.requiredInDrives += 1;
            existing.driveTitles.push(`${entry.job.companyName} (${entry.job.title})`);
            missingAgg.set(item.skillId, existing);
          }
        }
      }

      const prioritizedGaps = Array.from(missingAgg.values()).sort(
        (a, b) => b.requiredInDrives - a.requiredInDrives || b.missingInDrives - a.missingInDrives,
      );

      const avgMatch =
        reports.length > 0
          ? Math.round(
              reports.reduce((acc, r) => acc + r.report.matchPercentage, 0) / reports.length,
            )
          : 0;

      return res.json({
        averageMatchPercentage: avgMatch,
        eligibleDriveCount: reports.filter((r) => r.eligibility.eligible).length,
        totalOpenDrives: openJobs.length,
        prioritizedGaps,
        driveReports: reports.map((r) => ({
          jobId: r.job.id,
          companyName: r.job.companyName,
          jobTitle: r.job.title,
          eligible: r.eligibility.eligible,
          matchPercentage: r.report.matchPercentage,
          missingRequired: r.report.items
            .filter((i) => i.importance === 'REQUIRED' && i.status === 'MISSING')
            .map((i) => i.skillName),
        })),
      });
    },
  );

  // TPO / Admin Student Directory & Bulk CSV Import
  api.get(
    '/students',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req, res) => {
      const db = getDb();
      const { departmentId, minCgpa, maxBacklogs, status, search } = req.query as Record<
        string,
        string | undefined
      >;

      let list = [...db.students];
      if (departmentId && departmentId !== 'ALL') {
        list = list.filter((s) => s.departmentId === Number(departmentId));
      }
      if (minCgpa) {
        list = list.filter((s) => s.currentCgpa >= Number(minCgpa));
      }
      if (maxBacklogs !== undefined && maxBacklogs !== '') {
        list = list.filter((s) => s.activeBacklogs <= Number(maxBacklogs));
      }
      if (status && status !== 'ALL') {
        list = list.filter((s) => s.placementStatus === status);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (s) =>
            s.fullName.toLowerCase().includes(q) ||
            s.rollNumber.toLowerCase().includes(q) ||
            s.email.toLowerCase().includes(q),
        );
      }

      return res.json(list);
    },
  );

  api.get('/students/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const id = Number(req.params.id);
    const student = db.students.find((s) => s.id === id);
    if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student not found');

    const role = req.auth!.role;
    if (role === 'STUDENT' && student.userId !== req.auth!.sub) {
      return sendError(res, 403, 'FORBIDDEN', 'Cannot view another student profile');
    }
    if (role === 'RECRUITER') {
      const companyId = getRecruiterCompanyId(req.auth!.sub);
      const isApplicant = db.applications.some(
        (a) => a.studentId === student.id && a.companyId === companyId,
      );
      if (!isApplicant) {
        return sendError(res, 403, 'FORBIDDEN', 'Recruiters can only view profiles of applicants');
      }
    }

    return res.json(student);
  });

  api.post(
    '/students/import',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const { csvText } = req.body as { csvText?: string };
      if (!csvText || !csvText.trim()) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'CSV content is required');
      }

      const db = getDb();
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'CSV must include a header row and at least one student row',
        );
      }

      const defaultHash = hashPassword('CampusStudent#2026');
      let importedCount = 0;
      const skipped: string[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const [fullName, email, rollNumber, deptCode, cgpaStr, backlogsStr, batchStr] = cols;
        if (!fullName || !email || !rollNumber) {
          skipped.push(`Row ${i + 1}: missing required fields`);
          continue;
        }
        const normEmail = email.toLowerCase();
        const normRoll = rollNumber.toUpperCase();
        if (
          db.users.some((u) => u.email.toLowerCase() === normEmail) ||
          db.students.some((s) => s.rollNumber.toUpperCase() === normRoll)
        ) {
          skipped.push(`${normRoll}: duplicate email or roll number`);
          continue;
        }

        const dept =
          db.departments.find((d) => d.code.toLowerCase() === (deptCode || 'CSE').toLowerCase()) ??
          db.departments[0];
        const now = new Date().toISOString();
        const userId = db.nextIds.user++;
        db.users.push({
          id: userId,
          email: normEmail,
          fullName,
          role: 'STUDENT',
          isActive: true,
          emailVerified: true,
          lastLoginAt: null,
          createdAt: now,
          passwordHash: defaultHash,
        });

        const studentId = db.nextIds.student++;
        db.students.push({
          id: studentId,
          userId,
          fullName,
          email: normEmail,
          rollNumber: normRoll,
          departmentId: dept.id,
          departmentCode: dept.code,
          departmentName: dept.name,
          batchYear: Number(batchStr) || 2027,
          phone: '',
          dob: '',
          currentCgpa: Math.min(10, Math.max(0, Number(cgpaStr) || 7.5)),
          activeBacklogs: Math.max(0, Math.floor(Number(backlogsStr) || 0)),
          placementStatus: 'UNPLACED',
          githubUrl: '',
          linkedinUrl: '',
          academics: [],
          skills: [],
          projects: [],
          certifications: [],
          resumes: [],
        });
        importedCount += 1;
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'STUDENTS_BULK_IMPORTED', 'STUDENT', importedCount, `Imported ${importedCount} students via CSV`);
      saveDb();

      return res.status(201).json({ importedCount, skipped });
    },
  );

  // ---------------- COMPANIES & JOBS ----------------
  api.get('/companies', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    if (req.auth!.role === 'RECRUITER') {
      const companyId = getRecruiterCompanyId(req.auth!.sub);
      return res.json(db.companies.filter((c) => c.id === companyId));
    }
    return res.json(db.companies);
  });

  api.post(
    '/companies',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const { name, website, industry, description, location } = req.body as {
        name?: string;
        website?: string;
        industry?: string;
        description?: string;
        location?: string;
      };
      if (!name || !industry) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Company name and industry are required');
      }
      const db = getDb();
      const company = {
        id: db.nextIds.company++,
        name: name.trim(),
        website: website?.trim() || '',
        industry: industry.trim(),
        description: description?.trim() || '',
        location: location?.trim() || 'Bengaluru',
        status: 'ACTIVE' as const,
        createdAt: new Date().toISOString(),
      };
      db.companies.push(company);
      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'COMPANY_CREATED', 'COMPANY', company.id, `Added ${company.name}`);
      saveDb();
      return res.status(201).json(company);
    },
  );

  api.put(
    '/companies/:id',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN', 'RECRUITER'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const companyId = Number(req.params.id);
      if (req.auth!.role === 'RECRUITER' && getRecruiterCompanyId(req.auth!.sub) !== companyId) {
        return sendError(res, 403, 'FORBIDDEN', 'Recruiters can only update their own company');
      }
      const company = db.companies.find((c) => c.id === companyId);
      if (!company) return sendError(res, 404, 'NOT_FOUND', 'Company not found');

      const { name, website, industry, description, location, status } = req.body as Partial<
        typeof company
      >;
      if (name) company.name = name.trim();
      if (website !== undefined) company.website = website.trim();
      if (industry) company.industry = industry.trim();
      if (description !== undefined) company.description = description.trim();
      if (location !== undefined) company.location = location.trim();
      if (status && (req.auth!.role === 'PLACEMENT_OFFICER' || req.auth!.role === 'ADMIN')) {
        company.status = status;
      }
      saveDb();
      return res.json(company);
    },
  );

  api.get('/jobs', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { status, jobType, eligible } = req.query as Record<string, string | undefined>;
    const role = req.auth!.role;
    const student = role === 'STUDENT' ? getStudentForUser(req.auth!.sub) : undefined;
    const recruiterCompanyId =
      role === 'RECRUITER' ? getRecruiterCompanyId(req.auth!.sub) : undefined;

    let list = db.jobs.filter((job) => {
      if (role === 'STUDENT' && job.status !== 'OPEN') return false;
      if (role === 'RECRUITER' && job.companyId !== recruiterCompanyId) return false;
      return true;
    });

    if (status && status !== 'ALL') {
      list = list.filter((j) => j.status === status);
    }
    if (jobType && jobType !== 'ALL') {
      list = list.filter((j) => j.jobType === jobType);
    }

    const enriched = list.map((job) => {
      const applicantCount = db.applications.filter(
        (a) => a.jobId === job.id && a.status !== 'WITHDRAWN',
      ).length;

      if (student) {
        const eligibilityCheck = evaluateEligibility(student, job);
        const matchSummary = computeSkillGapReport(student, job, db.skills);
        const myApp = db.applications.find(
          (a) => a.jobId === job.id && a.studentId === student.id,
        );
        return {
          ...job,
          applicantCount,
          eligibilityCheck,
          matchSummary,
          myApplicationId: myApp?.id ?? null,
          myApplicationStatus: myApp?.status ?? null,
        };
      }
      return { ...job, applicantCount };
    });

    const filtered =
      eligible === 'true' && student
        ? enriched.filter((j) => j.eligibilityCheck?.eligible)
        : enriched;

    return res.json(filtered);
  });

  api.get('/jobs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const job = db.jobs.find((j) => j.id === Number(req.params.id));
    if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job drive not found');

    if (req.auth!.role === 'RECRUITER') {
      const companyId = getRecruiterCompanyId(req.auth!.sub);
      if (job.companyId !== companyId) {
        return sendError(res, 403, 'FORBIDDEN', 'Cannot view another company job');
      }
    }

    const applicantCount = db.applications.filter(
      (a) => a.jobId === job.id && a.status !== 'WITHDRAWN',
    ).length;

    if (req.auth!.role === 'STUDENT') {
      const student = getStudentForUser(req.auth!.sub);
      if (student) {
        const myApp = db.applications.find(
          (a) => a.jobId === job.id && a.studentId === student.id,
        );
        return res.json({
          ...job,
          applicantCount,
          eligibilityCheck: evaluateEligibility(student, job),
          matchSummary: computeSkillGapReport(student, job, db.skills),
          myApplicationId: myApp?.id ?? null,
          myApplicationStatus: myApp?.status ?? null,
        });
      }
    }

    return res.json({ ...job, applicantCount });
  });

  api.post(
    '/jobs',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const role = req.auth!.role;
      const body = req.body as {
        companyId?: number;
        title?: string;
        description?: string;
        jobType?: Job['jobType'];
        location?: string;
        ctcMin?: number;
        ctcMax?: number;
        driveDate?: string;
        applicationDeadline?: string;
        eligibility?: Job['eligibility'];
        skills?: Array<{ skillId: number; importance: SkillImportance }>;
        rounds?: Array<{ name: string; type: Job['rounds'][number]['type']; scheduledAt: string }>;
      };

      const targetCompanyId =
        role === 'RECRUITER' ? getRecruiterCompanyId(req.auth!.sub) : Number(body.companyId);
      const company = db.companies.find((c) => c.id === targetCompanyId);
      if (!company) {
        return sendError(res, 400, 'INVALID_COMPANY', 'Valid company is required');
      }
      if (!body.title || !body.description) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Job title and description are required');
      }

      const jobId = db.nextIds.job++;
      const skillMap = new Map(db.skills.map((s) => [s.id, s]));
      const jobSkills = (body.skills ?? [])
        .map((item) => {
          const master = skillMap.get(Number(item.skillId));
          if (!master) return null;
          return {
            skillId: master.id,
            skillName: master.name,
            category: master.category,
            importance: item.importance || 'REQUIRED',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const rounds = (body.rounds ?? []).map((r, idx) => ({
        id: db.nextIds.round++,
        jobId,
        roundNumber: idx + 1,
        name: r.name.trim() || `Round ${idx + 1}`,
        type: r.type || 'TECHNICAL',
        scheduledAt: r.scheduledAt || new Date().toISOString(),
      }));

      // Recruiter submissions require TPO approval; TPO/Admin drives open directly
      const initialStatus: JobStatus = role === 'RECRUITER' ? 'PENDING_APPROVAL' : 'OPEN';

      const newJob: Job = {
        id: jobId,
        companyId: company.id,
        companyName: company.name,
        companyIndustry: company.industry,
        title: body.title.trim(),
        description: body.description.trim(),
        jobType: body.jobType || 'FULL_TIME',
        location: body.location?.trim() || company.location,
        ctcMin: Number(body.ctcMin ?? 10),
        ctcMax: Number(body.ctcMax ?? body.ctcMin ?? 12),
        driveDate: body.driveDate || '2027-01-15',
        applicationDeadline: body.applicationDeadline || '2027-01-10',
        status: initialStatus,
        createdByUserId: req.auth!.sub,
        createdAt: new Date().toISOString(),
        skills: jobSkills,
        eligibility: {
          minCgpa: Number(body.eligibility?.minCgpa ?? 7.0),
          maxActiveBacklogs: Number(body.eligibility?.maxActiveBacklogs ?? 0),
          allowedDepartmentIds: body.eligibility?.allowedDepartmentIds?.length
            ? body.eligibility.allowedDepartmentIds
            : [1, 2],
          batchYear: Number(body.eligibility?.batchYear ?? 2027),
        },
        rounds,
      };
      db.jobs.unshift(newJob);

      // Auto-notify eligible students when published OPEN, or TPO when PENDING_APPROVAL
      if (initialStatus === 'OPEN') {
        for (const student of db.students) {
          if (evaluateEligibility(student, newJob).eligible) {
            pushNotification(
              student.userId,
              'DRIVE_ELIGIBLE',
              `New Eligible Drive — ${company.name}`,
              `You qualify for "${newJob.title}" (${newJob.ctcMin}–${newJob.ctcMax} LPA). Deadline: ${newJob.applicationDeadline}.`,
            );
          }
        }
      } else {
        for (const tpo of db.users.filter((u) => u.role === 'PLACEMENT_OFFICER')) {
          pushNotification(
            tpo.id,
            'APPROVAL',
            `Drive Approval Requested — ${company.name}`,
            `Recruiter submitted "${newJob.title}" for eligibility verification and approval.`,
          );
        }
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(
        actor,
        initialStatus === 'OPEN' ? 'DRIVE_CREATED_OPEN' : 'DRIVE_SUBMITTED_FOR_APPROVAL',
        'JOB',
        jobId,
        `${company.name} — ${newJob.title}`,
      );
      saveDb();
      return res.status(201).json(newJob);
    },
  );

  api.patch(
    '/jobs/:id/status',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const job = db.jobs.find((j) => j.id === Number(req.params.id));
      if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job drive not found');
      const { status } = req.body as { status?: JobStatus };
      if (!status || !['DRAFT', 'PENDING_APPROVAL', 'OPEN', 'CLOSED'].includes(status)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid job status');
      }

      const prevStatus = job.status;
      job.status = status;

      if (prevStatus !== 'OPEN' && status === 'OPEN') {
        for (const student of db.students) {
          if (evaluateEligibility(student, job).eligible) {
            pushNotification(
              student.userId,
              'DRIVE_ELIGIBLE',
              `New Eligible Drive — ${job.companyName}`,
              `TPO approved "${job.title}". You meet all eligibility rules — check your skill-gap match and apply.`,
            );
          }
        }
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'JOB_STATUS_UPDATED', 'JOB', job.id, `${job.title}: ${prevStatus} -> ${status}`);
      saveDb();
      return res.json(job);
    },
  );

  api.get('/jobs/:id/match', requireAuth, requireRole('STUDENT'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const job = db.jobs.find((j) => j.id === Number(req.params.id));
    if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job drive not found');
    const student = getStudentForUser(req.auth!.sub);
    if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

    return res.json({
      eligibility: evaluateEligibility(student, job),
      report: computeSkillGapReport(student, job, db.skills),
    });
  });

  api.get(
    '/jobs/:id/ranked-candidates',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const job = db.jobs.find((j) => j.id === Number(req.params.id));
      if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job drive not found');
      if (req.auth!.role === 'RECRUITER' && job.companyId !== getRecruiterCompanyId(req.auth!.sub)) {
        return sendError(res, 403, 'FORBIDDEN', 'Cannot view applicants for another company');
      }

      const apps = db.applications
        .filter((a) => a.jobId === job.id && a.status !== 'WITHDRAWN')
        .sort((a, b) => b.matchPercentage - a.matchPercentage || b.studentCgpa - a.studentCgpa);

      return res.json(apps);
    },
  );

  // ---------------- APPLICATIONS & PIPELINE ----------------
  api.post(
    '/jobs/:id/apply',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const job = db.jobs.find((j) => j.id === Number(req.params.id));
      if (!job || job.status !== 'OPEN') {
        return sendError(res, 400, 'DRIVE_NOT_OPEN', 'This placement drive is not open for applications');
      }

      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');

      // Server-side eligibility verification
      const eligibility = evaluateEligibility(student, job);
      if (!eligibility.eligible) {
        return sendError(
          res,
          403,
          'INELIGIBLE',
          `Not eligible: ${eligibility.reasons.join('; ')}`,
        );
      }

      // Duplicate application prevention (unique student_id + job_id)
      const existing = db.applications.find(
        (a) => a.jobId === job.id && a.studentId === student.id && a.status !== 'WITHDRAWN',
      );
      if (existing) {
        return sendError(res, 409, 'DUPLICATE_APPLICATION', 'You have already applied to this drive');
      }

      const { resumeId } = req.body as { resumeId?: number };
      const chosenResume =
        student.resumes.find((r) => r.id === Number(resumeId)) ??
        student.resumes.find((r) => r.isPrimary) ??
        student.resumes[0];

      const report = computeSkillGapReport(student, job, db.skills);
      const now = new Date().toISOString();
      const appId = db.nextIds.application++;

      const application: Application = {
        id: appId,
        studentId: student.id,
        studentName: student.fullName,
        studentRollNumber: student.rollNumber,
        studentEmail: student.email,
        studentCgpa: student.currentCgpa,
        studentBacklogs: student.activeBacklogs,
        departmentCode: student.departmentCode,
        jobId: job.id,
        jobTitle: job.title,
        companyId: job.companyId,
        companyName: job.companyName,
        resumeId: chosenResume?.id ?? 0,
        resumeFileName: chosenResume?.fileName ?? 'Profile_Snapshot.txt',
        status: 'APPLIED',
        matchPercentage: report.matchPercentage,
        appliedAt: now,
        history: [
          {
            id: db.nextIds.history++,
            applicationId: appId,
            fromStatus: null,
            toStatus: 'APPLIED',
            changedByUserId: req.auth!.sub,
            changedByName: student.fullName,
            remarks: `Applied with ${chosenResume?.fileName ?? 'profile data'} (${report.matchPercentage}% skill match)`,
            changedAt: now,
          },
        ],
        roundResults: [],
        offer: null,
      };

      db.applications.unshift(application);

      // Notify recruiter & TPO
      for (const rec of db.recruiterProfiles.filter((r) => r.companyId === job.companyId)) {
        pushNotification(
          rec.userId,
          'APPLICATION_UPDATE',
          `New Applicant — ${job.title}`,
          `${student.fullName} (${student.departmentCode} · ${student.currentCgpa} CGPA) applied with ${report.matchPercentage}% skill match.`,
        );
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'APPLICATION_SUBMITTED', 'APPLICATION', appId, `${student.rollNumber} -> ${job.title}`);
      saveDb();
      return res.status(201).json(application);
    },
  );

  api.get('/applications/me', requireAuth, requireRole('STUDENT'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const student = getStudentForUser(req.auth!.sub);
    if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
    const apps = db.applications.filter((a) => a.studentId === student.id);
    return res.json(apps);
  });

  api.delete(
    '/applications/:id',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
      const appItem = db.applications.find((a) => a.id === Number(req.params.id));
      if (!appItem || appItem.studentId !== student.id) {
        return sendError(res, 404, 'NOT_FOUND', 'Application not found');
      }
      if (!['APPLIED', 'SHORTLISTED'].includes(appItem.status)) {
        return sendError(
          res,
          400,
          'WITHDRAW_LOCKED',
          'Cannot withdraw after evaluation rounds have started',
        );
      }
      const prev = appItem.status;
      appItem.status = 'WITHDRAWN';
      appItem.history.push({
        id: db.nextIds.history++,
        applicationId: appItem.id,
        fromStatus: prev,
        toStatus: 'WITHDRAWN',
        changedByUserId: req.auth!.sub,
        changedByName: student.fullName,
        remarks: 'Withdrawn by student',
        changedAt: new Date().toISOString(),
      });
      saveDb();
      return res.json(appItem);
    },
  );

  api.get(
    '/jobs/:id/applications',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const job = db.jobs.find((j) => j.id === Number(req.params.id));
      if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job not found');
      if (req.auth!.role === 'RECRUITER' && job.companyId !== getRecruiterCompanyId(req.auth!.sub)) {
        return sendError(res, 403, 'FORBIDDEN', 'Cannot view applicants for another company');
      }
      const apps = db.applications.filter((a) => a.jobId === job.id);
      return res.json(apps);
    },
  );

  api.get(
    '/applications',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      let apps = [...db.applications];
      if (req.auth!.role === 'RECRUITER') {
        const companyId = getRecruiterCompanyId(req.auth!.sub);
        apps = apps.filter((a) => a.companyId === companyId);
      }
      const { jobId, status } = req.query as Record<string, string | undefined>;
      if (jobId && jobId !== 'ALL') {
        apps = apps.filter((a) => a.jobId === Number(jobId));
      }
      if (status && status !== 'ALL') {
        apps = apps.filter((a) => a.status === status);
      }
      return res.json(apps);
    },
  );

  api.patch(
    '/applications/:id/status',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const appItem = db.applications.find((a) => a.id === Number(req.params.id));
      if (!appItem) return sendError(res, 404, 'NOT_FOUND', 'Application not found');

      if (
        req.auth!.role === 'RECRUITER' &&
        appItem.companyId !== getRecruiterCompanyId(req.auth!.sub)
      ) {
        return sendError(res, 403, 'FORBIDDEN', 'Cannot modify applications for another company');
      }

      const { status, remarks } = req.body as { status?: ApplicationStatus; remarks?: string };
      if (!status) return sendError(res, 400, 'VALIDATION_ERROR', 'Target status is required');

      if (!isValidStatusTransition(appItem.status, status)) {
        return sendError(
          res,
          400,
          'INVALID_TRANSITION',
          `Illegal pipeline transition from ${appItem.status} to ${status}`,
        );
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      const prev = appItem.status;
      appItem.status = status;
      appItem.history.push({
        id: db.nextIds.history++,
        applicationId: appItem.id,
        fromStatus: prev,
        toStatus: status,
        changedByUserId: actor.id,
        changedByName: actor.fullName,
        remarks: remarks?.trim() || `Moved from ${prev} to ${status}`,
        changedAt: new Date().toISOString(),
      });

      const student = db.students.find((s) => s.id === appItem.studentId);
      if (student) {
        pushNotification(
          student.userId,
          'APPLICATION_UPDATE',
          `${appItem.companyName} — Status Updated to ${status}`,
          remarks?.trim() || `Your application for ${appItem.jobTitle} moved to ${status}.`,
        );
      }

      addAudit(
        actor,
        'APPLICATION_STAGE_CHANGED',
        'APPLICATION',
        appItem.id,
        `${appItem.studentName}: ${prev} -> ${status}`,
      );
      saveDb();
      return res.json(appItem);
    },
  );

  api.patch(
    '/applications/bulk-status',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const { applicationIds, status, remarks } = req.body as {
        applicationIds?: number[];
        status?: ApplicationStatus;
        remarks?: string;
      };
      if (!Array.isArray(applicationIds) || !status) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'applicationIds and status are required');
      }

      const db = getDb();
      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      let updated = 0;

      for (const id of applicationIds) {
        const appItem = db.applications.find((a) => a.id === Number(id));
        if (!appItem || !isValidStatusTransition(appItem.status, status)) continue;
        const prev = appItem.status;
        appItem.status = status;
        appItem.history.push({
          id: db.nextIds.history++,
          applicationId: appItem.id,
          fromStatus: prev,
          toStatus: status,
          changedByUserId: actor.id,
          changedByName: actor.fullName,
          remarks: remarks?.trim() || `Bulk stage update: ${prev} -> ${status}`,
          changedAt: new Date().toISOString(),
        });
        const student = db.students.find((s) => s.id === appItem.studentId);
        if (student) {
          pushNotification(
            student.userId,
            'APPLICATION_UPDATE',
            `${appItem.companyName} — ${status}`,
            `Your application for ${appItem.jobTitle} was updated to ${status}.`,
          );
        }
        updated += 1;
      }

      saveDb();
      return res.json({ updatedCount: updated });
    },
  );

  api.post(
    '/applications/:id/rounds/:roundId/result',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'RECRUITER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const appItem = db.applications.find((a) => a.id === Number(req.params.id));
      if (!appItem) return sendError(res, 404, 'NOT_FOUND', 'Application not found');

      if (
        req.auth!.role === 'RECRUITER' &&
        appItem.companyId !== getRecruiterCompanyId(req.auth!.sub)
      ) {
        return sendError(res, 403, 'FORBIDDEN', 'Cannot evaluate another company applicant');
      }

      const job = db.jobs.find((j) => j.id === appItem.jobId);
      const round = job?.rounds.find((r) => r.id === Number(req.params.roundId));
      if (!round) return sendError(res, 404, 'NOT_FOUND', 'Job round not found');

      const { result, feedback } = req.body as {
        result?: 'PASS' | 'FAIL' | 'PENDING';
        feedback?: string;
      };
      if (!result) return sendError(res, 400, 'VALIDATION_ERROR', 'Result is required');

      const existing = appItem.roundResults.find((rr) => rr.roundId === round.id);
      if (existing) {
        existing.result = result;
        existing.feedback = feedback?.trim() || '';
        existing.evaluatedAt = new Date().toISOString();
      } else {
        appItem.roundResults.push({
          id: db.nextIds.roundResult++,
          applicationId: appItem.id,
          roundId: round.id,
          roundName: round.name,
          roundNumber: round.roundNumber,
          result,
          feedback: feedback?.trim() || '',
          evaluatedAt: new Date().toISOString(),
        });
      }

      const student = db.students.find((s) => s.id === appItem.studentId);
      if (student) {
        pushNotification(
          student.userId,
          'ROUND_RESULT',
          `${round.name} Result — ${appItem.companyName}`,
          `Marked as ${result}. ${feedback?.trim() || ''}`.trim(),
        );
      }

      saveDb();
      return res.json(appItem);
    },
  );

  api.post(
    '/applications/:id/offer',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const appItem = db.applications.find((a) => a.id === Number(req.params.id));
      if (!appItem) return sendError(res, 404, 'NOT_FOUND', 'Application not found');

      const { ctc, joiningDate } = req.body as { ctc?: number; joiningDate?: string };
      if (!ctc || Number(ctc) <= 0) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Valid CTC package (LPA) is required');
      }

      const now = new Date().toISOString();
      const actor = db.users.find((u) => u.id === req.auth!.sub)!;

      const offer: Offer = {
        id: db.nextIds.offer++,
        applicationId: appItem.id,
        studentId: appItem.studentId,
        jobId: appItem.jobId,
        companyName: appItem.companyName,
        jobTitle: appItem.jobTitle,
        ctc: Number(ctc),
        joiningDate: joiningDate || '2027-07-01',
        status: 'OFFERED',
        createdAt: now,
      };
      db.offers.push(offer);
      appItem.offer = offer;

      const prev = appItem.status;
      appItem.status = 'SELECTED';
      appItem.history.push({
        id: db.nextIds.history++,
        applicationId: appItem.id,
        fromStatus: prev,
        toStatus: 'SELECTED',
        changedByUserId: actor.id,
        changedByName: actor.fullName,
        remarks: `Official offer recorded (${offer.ctc} LPA)`,
        changedAt: now,
      });

      const student = db.students.find((s) => s.id === appItem.studentId);
      if (student) {
        student.placementStatus = 'PLACED';
        pushNotification(
          student.userId,
          'OFFER',
          `Congratulations! Offer from ${appItem.companyName}`,
          `You have received an offer of ${offer.ctc} LPA for ${appItem.jobTitle}. Open My Applications to respond.`,
        );
      }

      addAudit(
        actor,
        'OFFER_RECORDED',
        'OFFER',
        offer.id,
        `Recorded ${offer.ctc} LPA offer for ${appItem.studentName} at ${appItem.companyName}`,
      );
      saveDb();
      return res.status(201).json(appItem);
    },
  );

  api.patch(
    '/offers/:id/respond',
    requireAuth,
    requireRole('STUDENT'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const student = getStudentForUser(req.auth!.sub);
      if (!student) return sendError(res, 404, 'NOT_FOUND', 'Student profile not found');
      const offer = db.offers.find((o) => o.id === Number(req.params.id));
      if (!offer || offer.studentId !== student.id) {
        return sendError(res, 404, 'NOT_FOUND', 'Offer not found');
      }

      const { status } = req.body as { status?: 'ACCEPTED' | 'DECLINED' };
      if (status !== 'ACCEPTED' && status !== 'DECLINED') {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Status must be ACCEPTED or DECLINED');
      }

      offer.status = status;
      const appItem = db.applications.find((a) => a.id === offer.applicationId);
      if (appItem && appItem.offer) {
        appItem.offer.status = status;
      }
      if (status === 'ACCEPTED') {
        student.placementStatus = 'PLACED';
      }

      saveDb();
      return res.json(offer);
    },
  );

  // ---------------- NOTIFICATIONS ----------------
  api.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const list = db.notifications.filter((n) => n.userId === req.auth!.sub);
    return res.json(list);
  });

  api.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const item = db.notifications.find(
      (n) => n.id === Number(req.params.id) && n.userId === req.auth!.sub,
    );
    if (!item) return sendError(res, 404, 'NOT_FOUND', 'Notification not found');
    item.isRead = true;
    saveDb();
    return res.json(item);
  });

  api.patch('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    for (const n of db.notifications) {
      if (n.userId === req.auth!.sub) n.isRead = true;
    }
    saveDb();
    return res.json({ ok: true });
  });

  // ---------------- ANALYTICS & REPORTS ----------------
  api.get(
    '/analytics/overview',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN', 'RECRUITER'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const totalStudents = db.students.length;
      const placedStudents = db.students.filter((s) => s.placementStatus === 'PLACED').length;
      const unplacedStudents = db.students.filter((s) => s.placementStatus === 'UNPLACED').length;
      const optedOutStudents = db.students.filter((s) => s.placementStatus === 'OPTED_OUT').length;
      const eligiblePool = Math.max(1, totalStudents - optedOutStudents);
      const placementRate = Math.round((placedStudents / eligiblePool) * 100);

      const isRecruiter = req.auth!.role === 'RECRUITER';
      const recCompanyId = isRecruiter ? getRecruiterCompanyId(req.auth!.sub) : undefined;

      const scopedJobs = isRecruiter
        ? db.jobs.filter((j) => j.companyId === recCompanyId)
        : db.jobs;
      const scopedApps = isRecruiter
        ? db.applications.filter((a) => a.companyId === recCompanyId)
        : db.applications;
      const scopedOffers = isRecruiter
        ? db.offers.filter((o) => {
            const j = db.jobs.find((job) => job.id === o.jobId);
            return j?.companyId === recCompanyId;
          })
        : db.offers;

      const activeDrives = scopedJobs.filter((j) => j.status === 'OPEN').length;
      const pendingApprovals = scopedJobs.filter((j) => j.status === 'PENDING_APPROVAL').length;

      const validOffers = scopedOffers.filter((o) => o.status !== 'DECLINED');
      const averageCtc =
        validOffers.length > 0
          ? Number(
              (validOffers.reduce((acc, o) => acc + o.ctc, 0) / validOffers.length).toFixed(2),
            )
          : 0;
      const highestCtc =
        validOffers.length > 0 ? Math.max(...validOffers.map((o) => o.ctc)) : 0;

      const byDepartment = db.departments.map((dept) => {
        const deptStudents = db.students.filter((s) => s.departmentId === dept.id);
        const deptPlaced = deptStudents.filter((s) => s.placementStatus === 'PLACED').length;
        const deptEligible = Math.max(
          1,
          deptStudents.filter((s) => s.placementStatus !== 'OPTED_OUT').length,
        );
        const deptStudentIds = new Set(deptStudents.map((s) => s.id));
        const deptOffers = validOffers.filter((o) => deptStudentIds.has(o.studentId));
        const avgDeptCtc =
          deptOffers.length > 0
            ? Number(
                (deptOffers.reduce((a, o) => a + o.ctc, 0) / deptOffers.length).toFixed(2),
              )
            : 0;

        return {
          departmentId: dept.id,
          code: dept.code,
          name: dept.name,
          total: deptStudents.length,
          placed: deptPlaced,
          rate: deptStudents.length > 0 ? Math.round((deptPlaced / deptEligible) * 100) : 0,
          avgCtc: avgDeptCtc,
        };
      });

      const byCompany = db.companies
        .filter((c) => !isRecruiter || c.id === recCompanyId)
        .map((company) => {
          const compJobs = db.jobs.filter((j) => j.companyId === company.id);
          const compApps = db.applications.filter(
            (a) => a.companyId === company.id && a.status !== 'WITHDRAWN',
          );
          const compJobIds = new Set(compJobs.map((j) => j.id));
          const compOffers = validOffers.filter((o) => compJobIds.has(o.jobId));
          const avgCompCtc =
            compOffers.length > 0
              ? Number(
                  (compOffers.reduce((a, o) => a + o.ctc, 0) / compOffers.length).toFixed(2),
                )
              : 0;

          return {
            companyId: company.id,
            companyName: company.name,
            industry: company.industry,
            activeJobs: compJobs.filter((j) => j.status === 'OPEN').length,
            applicants: compApps.length,
            offers: compOffers.length,
            avgCtc: avgCompCtc,
          };
        });

      const skillDemand = db.skills
        .map((skill) => {
          const jobsRequiring = db.jobs.filter(
            (j) => j.status === 'OPEN' && j.skills.some((js) => js.skillId === skill.id),
          ).length;
          const studentsWithSkill = db.students.filter((s) =>
            s.skills.some((ss) => ss.skillId === skill.id),
          ).length;
          return {
            skillId: skill.id,
            skillName: skill.name,
            category: skill.category,
            jobsRequiring,
            studentsWithSkill,
            gapCount: Math.max(0, jobsRequiring * db.students.length - studentsWithSkill),
          };
        })
        .filter((s) => s.jobsRequiring > 0)
        .sort((a, b) => b.jobsRequiring - a.jobsRequiring || a.studentsWithSkill - b.studentsWithSkill)
        .slice(0, 12);

      const overview: AnalyticsOverview = {
        totalStudents,
        placedStudents,
        unplacedStudents,
        optedOutStudents,
        placementRate,
        activeDrives,
        pendingApprovals,
        totalApplications: scopedApps.filter((a) => a.status !== 'WITHDRAWN').length,
        totalOffers: validOffers.length,
        averageCtc,
        highestCtc,
        byDepartment,
        byCompany,
        skillDemand,
      };

      return res.json(overview);
    },
  );

  api.get(
    '/reports/placements/export',
    requireAuth,
    requireRole('PLACEMENT_OFFICER', 'ADMIN'),
    (_req, res) => {
      const db = getDb();
      const header = [
        'Roll Number',
        'Student Name',
        'Department',
        'Batch',
        'CGPA',
        'Active Backlogs',
        'Placement Status',
        'Offer Company',
        'Offer Role',
        'CTC (LPA)',
      ].join(',');

      const rows = db.students.map((s) => {
        const acceptedOffer = db.offers.find(
          (o) => o.studentId === s.id && o.status !== 'DECLINED',
        );
        return [
          csvSafeCell(s.rollNumber),
          csvSafeCell(s.fullName),
          csvSafeCell(s.departmentCode),
          csvSafeCell(s.batchYear),
          csvSafeCell(s.currentCgpa.toFixed(2)),
          csvSafeCell(s.activeBacklogs),
          csvSafeCell(s.placementStatus),
          csvSafeCell(acceptedOffer?.companyName ?? '—'),
          csvSafeCell(acceptedOffer?.jobTitle ?? '—'),
          csvSafeCell(acceptedOffer ? acceptedOffer.ctc : '—'),
        ].join(',');
      });

      const csv = [header, ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="campus_placement_report.csv"');
      return res.send(csv);
    },
  );

  // ---------------- ADMIN CONSOLE ----------------
  api.get('/admin/users', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    return res.json(db.users.map(sanitizeUser));
  });

  api.patch(
    '/admin/users/:id/status',
    requireAuth,
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const userId = Number(req.params.id);
      const user = db.users.find((u) => u.id === userId);
      if (!user) return sendError(res, 404, 'NOT_FOUND', 'User not found');
      if (user.id === req.auth!.sub) {
        return sendError(res, 400, 'SELF_LOCKOUT', 'Cannot deactivate your own administrator session');
      }

      const { isActive } = req.body as { isActive?: boolean };
      user.isActive = Boolean(isActive);
      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(
        actor,
        user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        'USER',
        user.id,
        `${user.email} (${user.role})`,
      );
      saveDb();
      return res.json(sanitizeUser(user));
    },
  );

  api.post(
    '/admin/invitations',
    requireAuth,
    requireRole('ADMIN', 'PLACEMENT_OFFICER'),
    (req: AuthenticatedRequest, res) => {
      const { fullName, email, role, companyId, designation, password } = req.body as {
        fullName?: string;
        email?: string;
        role?: 'PLACEMENT_OFFICER' | 'RECRUITER';
        companyId?: number;
        designation?: string;
        password?: string;
      };

      if (!fullName || !email || !role || !password) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          'Full name, email, role, and initial password are required',
        );
      }
      if (!['PLACEMENT_OFFICER', 'RECRUITER'].includes(role)) {
        return sendError(res, 400, 'INVALID_ROLE', 'Invitations support PLACEMENT_OFFICER or RECRUITER');
      }
      if (password.length < 8) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Password must be at least 8 characters');
      }

      const db = getDb();
      const normEmail = email.trim().toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === normEmail)) {
        return sendError(res, 409, 'DUPLICATE_EMAIL', 'User email already exists');
      }

      const now = new Date().toISOString();
      const userId = db.nextIds.user++;
      const newUser = {
        id: userId,
        email: normEmail,
        fullName: fullName.trim(),
        role,
        isActive: true,
        emailVerified: true,
        lastLoginAt: null,
        createdAt: now,
        passwordHash: hashPassword(password),
      };
      db.users.push(newUser);

      if (role === 'RECRUITER') {
        const targetCompany = db.companies.find((c) => c.id === Number(companyId)) ?? db.companies[0];
        db.recruiterProfiles.push({
          id: db.nextIds.recruiter++,
          userId,
          companyId: targetCompany.id,
          designation: designation?.trim() || 'Technical Recruiter',
        });
      }

      const actor = db.users.find((u) => u.id === req.auth!.sub)!;
      addAudit(actor, 'STAFF_INVITED', 'USER', userId, `Provisioned ${role}: ${normEmail}`);
      saveDb();
      return res.status(201).json(sanitizeUser(newUser));
    },
  );

  api.get('/admin/audit-logs', requireAuth, requireRole('ADMIN'), (_req, res) => {
    return res.json(getDb().auditLogs);
  });

  app.use('/api/v1', api);

  // Vite middleware in dev, static serving in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PlaceBridge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
