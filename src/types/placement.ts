export type Role = 'STUDENT' | 'PLACEMENT_OFFICER' | 'RECRUITER' | 'ADMIN';

export type PlacementStatus = 'UNPLACED' | 'PLACED' | 'OPTED_OUT';

export type SkillCategory = 'LANGUAGE' | 'FRAMEWORK' | 'TOOL' | 'CONCEPT';

export type SkillSource = 'MANUAL' | 'RESUME_PARSED';

export type JobType = 'FULL_TIME' | 'INTERN';

export type JobStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'OPEN' | 'CLOSED';

export type SkillImportance = 'REQUIRED' | 'PREFERRED';

export type RoundType = 'APTITUDE' | 'TECHNICAL' | 'HR' | 'GD';

export type ApplicationStatus =
  | 'APPLIED'
  | 'SHORTLISTED'
  | 'ROUND_1'
  | 'ROUND_2'
  | 'HR'
  | 'SELECTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type RoundResultStatus = 'PASS' | 'FAIL' | 'PENDING';

export type OfferStatus = 'OFFERED' | 'ACCEPTED' | 'DECLINED';

export type SkillGapItemStatus = 'MATCHED' | 'MISSING' | 'PARTIAL';

export interface Department {
  id: number;
  name: string;
  code: string;
}

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AcademicRecord {
  id: number;
  studentId: number;
  level: '10TH' | '12TH' | 'UG' | 'PG';
  institution: string;
  percentageOrCgpa: number;
  year: number;
}

export interface ProjectItem {
  id: number;
  studentId: number;
  title: string;
  description: string;
  techStack: string[];
  url: string;
}

export interface CertificationItem {
  id: number;
  studentId: number;
  name: string;
  issuer: string;
  issuedOn: string;
}

export interface Skill {
  id: number;
  name: string;
  category: SkillCategory;
  isActive: boolean;
  learningTopic: string;
}

export interface SkillAlias {
  id: number;
  skillId: number;
  alias: string;
}

export interface StudentSkill {
  studentId: number;
  skillId: number;
  skillName: string;
  category: SkillCategory;
  proficiency: number; // 1-5
  source: SkillSource;
}

export interface ResumeRecord {
  id: number;
  studentId: number;
  fileName: string;
  fileSize: number;
  mimeType: string;
  version: number;
  isPrimary: boolean;
  parseStatus: 'PENDING' | 'PARSED' | 'FAILED';
  extractedText: string;
  extractedSkillIds: number[];
  extractedSkillNames: string[];
  detectedCgpa: number | null;
  uploadedAt: string;
}

export interface StudentProfile {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  rollNumber: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  batchYear: number;
  phone: string;
  dob: string;
  currentCgpa: number;
  activeBacklogs: number;
  placementStatus: PlacementStatus;
  githubUrl: string;
  linkedinUrl: string;
  academics: AcademicRecord[];
  skills: StudentSkill[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
  resumes: ResumeRecord[];
}

export interface Company {
  id: number;
  name: string;
  website: string;
  industry: string;
  description: string;
  location: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface RecruiterProfile {
  id: number;
  userId: number;
  companyId: number;
  designation: string;
}

export interface JobSkill {
  skillId: number;
  skillName: string;
  category: SkillCategory;
  importance: SkillImportance;
}

export interface EligibilityRule {
  minCgpa: number;
  maxActiveBacklogs: number;
  allowedDepartmentIds: number[];
  batchYear: number;
}

export interface JobRound {
  id: number;
  jobId: number;
  roundNumber: number;
  name: string;
  type: RoundType;
  scheduledAt: string;
}

export interface EligibilityCheckResult {
  eligible: boolean;
  reasons: string[];
}

export interface SkillGapItem {
  skillId: number;
  skillName: string;
  category: SkillCategory;
  status: SkillGapItemStatus;
  importance: SkillImportance;
  studentProficiency: number;
  learningTopic: string;
}

export interface SkillGapReport {
  jobId: number;
  jobTitle: string;
  companyName: string;
  matchPercentage: number;
  requiredCoverage: number;
  preferredCoverage: number;
  cgpaFit: number;
  projectRelevance: number;
  matchedCount: number;
  totalRequired: number;
  totalPreferred: number;
  items: SkillGapItem[];
  generatedAt: string;
}

export interface Job {
  id: number;
  companyId: number;
  companyName: string;
  companyIndustry: string;
  title: string;
  description: string;
  jobType: JobType;
  location: string;
  ctcMin: number; // LPA or monthly stipend normalized in display
  ctcMax: number;
  driveDate: string;
  applicationDeadline: string;
  status: JobStatus;
  createdByUserId: number;
  createdAt: string;
  skills: JobSkill[];
  eligibility: EligibilityRule;
  rounds: JobRound[];
  applicantCount?: number;
  eligibilityCheck?: EligibilityCheckResult;
  matchSummary?: SkillGapReport;
  myApplicationId?: number | null;
  myApplicationStatus?: ApplicationStatus | null;
}

export interface ApplicationStatusHistory {
  id: number;
  applicationId: number;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  changedByUserId: number;
  changedByName: string;
  remarks: string;
  changedAt: string;
}

export interface RoundResult {
  id: number;
  applicationId: number;
  roundId: number;
  roundName: string;
  roundNumber: number;
  result: RoundResultStatus;
  feedback: string;
  evaluatedAt: string;
}

export interface Offer {
  id: number;
  applicationId: number;
  studentId: number;
  jobId: number;
  companyName: string;
  jobTitle: string;
  ctc: number;
  joiningDate: string;
  status: OfferStatus;
  createdAt: string;
}

export interface Application {
  id: number;
  studentId: number;
  studentName: string;
  studentRollNumber: string;
  studentEmail: string;
  studentCgpa: number;
  studentBacklogs: number;
  departmentCode: string;
  jobId: number;
  jobTitle: string;
  companyId: number;
  companyName: string;
  resumeId: number;
  resumeFileName: string;
  status: ApplicationStatus;
  matchPercentage: number;
  appliedAt: string;
  history: ApplicationStatusHistory[];
  roundResults: RoundResult[];
  offer: Offer | null;
}

export interface NotificationItem {
  id: number;
  userId: number;
  type: 'DRIVE_ELIGIBLE' | 'APPLICATION_UPDATE' | 'ROUND_RESULT' | 'OFFER' | 'APPROVAL';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  userId: number;
  userEmail: string;
  userRole: Role;
  action: string;
  entityType: string;
  entityId: number | string;
  details: string;
  timestamp: string;
}

export interface AnalyticsOverview {
  totalStudents: number;
  placedStudents: number;
  unplacedStudents: number;
  optedOutStudents: number;
  placementRate: number;
  activeDrives: number;
  pendingApprovals: number;
  totalApplications: number;
  totalOffers: number;
  averageCtc: number;
  highestCtc: number;
  byDepartment: Array<{
    departmentId: number;
    code: string;
    name: string;
    total: number;
    placed: number;
    rate: number;
    avgCtc: number;
  }>;
  byCompany: Array<{
    companyId: number;
    companyName: string;
    industry: string;
    activeJobs: number;
    applicants: number;
    offers: number;
    avgCtc: number;
  }>;
  skillDemand: Array<{
    skillId: number;
    skillName: string;
    category: SkillCategory;
    jobsRequiring: number;
    studentsWithSkill: number;
    gapCount: number;
  }>;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: User;
  studentProfileId?: number;
  recruiterCompanyId?: number;
}
