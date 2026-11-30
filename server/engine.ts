import { inflateSync, inflateRawSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import type {
  ApplicationStatus,
  EligibilityCheckResult,
  Job,
  Skill,
  SkillAlias,
  SkillGapItem,
  SkillGapReport,
  StudentProfile,
} from '../src/types/placement.ts';

/**
 * Evaluates whether a student meets all eligibility criteria for a job drive.
 */
export function evaluateEligibility(student: StudentProfile, job: Job): EligibilityCheckResult {
  const reasons: string[] = [];
  const rules = job.eligibility;

  if (student.placementStatus === 'OPTED_OUT') {
    reasons.push('Student has opted out of campus placement');
  }

  if (student.currentCgpa < rules.minCgpa) {
    reasons.push(`CGPA ${student.currentCgpa.toFixed(2)} is below minimum ${rules.minCgpa.toFixed(2)}`);
  }

  if (student.activeBacklogs > rules.maxActiveBacklogs) {
    reasons.push(
      `Active backlogs (${student.activeBacklogs}) exceed maximum allowed (${rules.maxActiveBacklogs})`,
    );
  }

  if (
    rules.allowedDepartmentIds.length > 0 &&
    !rules.allowedDepartmentIds.includes(student.departmentId)
  ) {
    reasons.push(`Department ${student.departmentCode} is not in allowed branches`);
  }

  if (rules.batchYear && student.batchYear !== rules.batchYear) {
    reasons.push(`Batch ${student.batchYear} does not match target batch ${rules.batchYear}`);
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

/**
 * Computes the Skill-Gap Report & Match % for a student against a specific job:
 * Score = 0.6 * requiredCoverage + 0.2 * preferredCoverage + 0.1 * cgpaFit + 0.1 * projectRelevance
 */
export function computeSkillGapReport(
  student: StudentProfile,
  job: Job,
  allSkills: Skill[],
): SkillGapReport {
  const skillMap = new Map<number, Skill>(allSkills.map((s) => [s.id, s]));
  const studentSkillMap = new Map(student.skills.map((s) => [s.skillId, s]));

  const requiredSkills = job.skills.filter((s) => s.importance === 'REQUIRED');
  const preferredSkills = job.skills.filter((s) => s.importance === 'PREFERRED');

  const items: SkillGapItem[] = [];
  let requiredScoreSum = 0;
  let preferredScoreSum = 0;
  let matchedCount = 0;

  for (const js of job.skills) {
    const master = skillMap.get(js.skillId);
    const owned = studentSkillMap.get(js.skillId);

    let status: SkillGapItem['status'] = 'MISSING';
    let weightEarned = 0;

    if (owned) {
      if (owned.proficiency >= 3) {
        status = 'MATCHED';
        weightEarned = 1.0;
        matchedCount += 1;
      } else {
        status = 'PARTIAL';
        weightEarned = 0.65;
        matchedCount += 1;
      }
    }

    if (js.importance === 'REQUIRED') {
      requiredScoreSum += weightEarned;
    } else {
      preferredScoreSum += weightEarned;
    }

    items.push({
      skillId: js.skillId,
      skillName: js.skillName,
      category: js.category,
      status,
      importance: js.importance,
      studentProficiency: owned ? owned.proficiency : 0,
      learningTopic:
        master?.learningTopic || `Core ${js.skillName} fundamentals and hands-on projects`,
    });
  }

  // Sort items: missing required first, then partial, then matched
  const orderRank = { MISSING: 0, PARTIAL: 1, MATCHED: 2 };
  items.sort((a, b) => {
    if (a.importance !== b.importance) {
      return a.importance === 'REQUIRED' ? -1 : 1;
    }
    return orderRank[a.status] - orderRank[b.status];
  });

  const requiredCoverage =
    requiredSkills.length > 0 ? (requiredScoreSum / requiredSkills.length) * 100 : 100;
  const preferredCoverage =
    preferredSkills.length > 0 ? (preferredScoreSum / preferredSkills.length) * 100 : 100;

  // CGPA fit: 100% if >= minCgpa + 1.0, scaled smoothly above minCgpa, partial below
  const minCgpa = Math.max(job.eligibility.minCgpa, 5.0);
  let cgpaFit = 100;
  if (student.currentCgpa < minCgpa) {
    cgpaFit = Math.max(0, (student.currentCgpa / minCgpa) * 70);
  } else {
    const bonus = Math.min(1, (student.currentCgpa - minCgpa) / 1.5);
    cgpaFit = 80 + bonus * 20;
  }

  // Project/experience relevance: check overlap between project techStack/descriptions and job skills
  const jobSkillNames = job.skills.map((s) => s.skillName.toLowerCase());
  let projectOverlapCount = 0;
  const projectBlob = student.projects
    .map((p) => `${p.title} ${p.description} ${p.techStack.join(' ')}`.toLowerCase())
    .join(' ');
  const certBlob = student.certifications.map((c) => c.name.toLowerCase()).join(' ');
  const combinedExp = `${projectBlob} ${certBlob}`;

  for (const name of jobSkillNames) {
    if (combinedExp.includes(name)) {
      projectOverlapCount += 1;
    }
  }
  const projectRelevance =
    jobSkillNames.length > 0
      ? Math.min(100, (projectOverlapCount / Math.min(jobSkillNames.length, 4)) * 100)
      : student.projects.length > 0
        ? 85
        : 40;

  const rawScore =
    0.6 * requiredCoverage +
    0.2 * preferredCoverage +
    0.1 * cgpaFit +
    0.1 * projectRelevance;

  return {
    jobId: job.id,
    jobTitle: job.title,
    companyName: job.companyName,
    matchPercentage: Math.round(Math.min(100, Math.max(0, rawScore))),
    requiredCoverage: Math.round(requiredCoverage),
    preferredCoverage: Math.round(preferredCoverage),
    cgpaFit: Math.round(cgpaFit),
    projectRelevance: Math.round(projectRelevance),
    matchedCount,
    totalRequired: requiredSkills.length,
    totalPreferred: preferredSkills.length,
    items,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Extracts readable text from .txt, .md, .docx, or .pdf buffers.
 */
export function extractTextFromBuffer(buffer: Buffer, fileName: string): string {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    return buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
  }

  if (lower.endsWith('.docx')) {
    try {
      const files = unzipSync(new Uint8Array(buffer));
      const docXml = files['word/document.xml'];
      if (docXml) {
        const xmlText = Buffer.from(docXml).toString('utf8');
        const stripped = xmlText
          .replace(/<\/w:p>/g, '\n')
          .replace(/<\/w:tr>/g, '\n')
          .replace(/<w:tab\/>/g, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n\s*\n/g, '\n')
          .trim();
        if (stripped.length > 10) return stripped;
      }
    } catch {
      // Fallback to printable text scan below
    }
  }

  if (lower.endsWith('.pdf')) {
    const rawLatin = buffer.toString('latin1');
    const chunks: string[] = [];

    // 1. Decompress FlateDecode streams and pull PDF text operators
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRegex.exec(rawLatin)) !== null) {
      const streamBytes = Buffer.from(match[1], 'latin1');
      let decoded = '';
      try {
        decoded = inflateSync(streamBytes).toString('latin1');
      } catch {
        try {
          decoded = inflateRawSync(streamBytes).toString('latin1');
        } catch {
          decoded = match[1];
        }
      }

      // Extract parenthesized strings inside Tj / TJ text blocks
      const textOpRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
      let opMatch: RegExpExecArray | null;
      while ((opMatch = textOpRegex.exec(decoded)) !== null) {
        const cleaned = opMatch[1]
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        if (/[a-zA-Z0-9]/.test(cleaned)) {
          chunks.push(cleaned);
        }
      }

      // Extract TJ arrays: [(Hello) -20 (World)] TJ
      const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
      let tjMatch: RegExpExecArray | null;
      while ((tjMatch = tjArrayRegex.exec(decoded)) !== null) {
        const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let innerMatch: RegExpExecArray | null;
        const lineParts: string[] = [];
        while ((innerMatch = innerRegex.exec(tjMatch[1])) !== null) {
          lineParts.push(
            innerMatch[1]
              .replace(/\\\(/g, '(')
              .replace(/\\\)/g, ')')
              .replace(/\\\\/g, '\\'),
          );
        }
        if (lineParts.length > 0) {
          chunks.push(lineParts.join(''));
        }
      }
    }

    const joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
    if (joined.length > 20) {
      return joined;
    }
  }

  // Printable ASCII fallback for text-encoded documents
  const printable = buffer
    .toString('utf8')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  return printable.slice(0, 12000);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches curated skills and skill aliases against extracted resume text.
 */
export function parseSkillsFromText(
  text: string,
  skills: Skill[],
  aliases: SkillAlias[],
): { skillIds: number[]; skillNames: string[]; detectedCgpa: number | null } {
  const normalizedText = text.toLowerCase();
  const matchedSkillIds = new Set<number>();

  const aliasMap = new Map<number, string[]>();
  for (const a of aliases) {
    const existing = aliasMap.get(a.skillId) ?? [];
    existing.push(a.alias);
    aliasMap.set(a.skillId, existing);
  }

  for (const skill of skills) {
    if (!skill.isActive) continue;
    const candidates = [skill.name, ...(aliasMap.get(skill.id) ?? [])];
    for (const term of candidates) {
      const cleanTerm = term.trim().toLowerCase();
      if (!cleanTerm) continue;
      // Boundary matching that handles symbols like C++, C#, Node.js, .NET
      const pattern = new RegExp(`(^|[^a-z0-9_+#.])${escapeRegex(cleanTerm)}($|[^a-z0-9_+#])`, 'i');
      if (pattern.test(normalizedText)) {
        matchedSkillIds.add(skill.id);
        break;
      }
    }
  }

  // Attempt to detect CGPA from resume text (e.g. "CGPA: 8.72", "GPA 8.5/10")
  let detectedCgpa: number | null = null;
  const cgpaMatch = text.match(/(?:cgpa|gpa)\s*[:\-]?\s*(\d(?:\.\d{1,2})?)/i);
  if (cgpaMatch) {
    const val = parseFloat(cgpaMatch[1]);
    if (!Number.isNaN(val) && val >= 4.0 && val <= 10.0) {
      detectedCgpa = val;
    }
  }

  const skillIds = Array.from(matchedSkillIds);
  const skillNameMap = new Map(skills.map((s) => [s.id, s.name]));
  const skillNames = skillIds
    .map((id) => skillNameMap.get(id))
    .filter((name): name is string => Boolean(name));

  return { skillIds, skillNames, detectedCgpa };
}

/**
 * State Machine validating legal application status transitions.
 */
const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  APPLIED: ['SHORTLISTED', 'ROUND_1', 'REJECTED', 'WITHDRAWN'],
  SHORTLISTED: ['ROUND_1', 'ROUND_2', 'HR', 'SELECTED', 'REJECTED', 'WITHDRAWN'],
  ROUND_1: ['ROUND_2', 'HR', 'SELECTED', 'REJECTED'],
  ROUND_2: ['HR', 'SELECTED', 'REJECTED'],
  HR: ['SELECTED', 'REJECTED'],
  SELECTED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export function isValidStatusTransition(
  fromStatus: ApplicationStatus,
  toStatus: ApplicationStatus,
): boolean {
  if (fromStatus === toStatus) return true;
  return ALLOWED_TRANSITIONS[fromStatus]?.includes(toStatus) ?? false;
}
