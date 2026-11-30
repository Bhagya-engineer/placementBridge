import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Role } from '../src/types/placement.ts';
import { createInitialDatabase, type PlacementDatabase } from './seed.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'placement-db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

// Session signing secret: uses env var if provided, otherwise ephemeral random key in memory
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface TokenPayload {
  sub: number; // userId
  email: string;
  role: Role;
  exp: number;
}

const activeRefreshTokens = new Map<string, { userId: number; expiresAt: number }>();

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(plain, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function issueAccessToken(user: { id: number; email: string; role: Role }): string {
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 30, // 30 minutes
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAccessToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.role || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function issueRefreshToken(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeRefreshTokens.set(token, {
    userId,
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });
  return token;
}

export function rotateRefreshToken(oldToken: string): { userId: number; newToken: string } | null {
  const entry = activeRefreshTokens.get(oldToken);
  if (!entry || Date.now() > entry.expiresAt) {
    activeRefreshTokens.delete(oldToken);
    return null;
  }
  activeRefreshTokens.delete(oldToken);
  const newToken = issueRefreshToken(entry.userId);
  return { userId: entry.userId, newToken };
}

export function revokeRefreshToken(token: string): void {
  activeRefreshTokens.delete(token);
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

let cachedDb: PlacementDatabase | null = null;

export function getDb(): PlacementDatabase {
  if (cachedDb) return cachedDb;
  ensureDirectories();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedDb = JSON.parse(raw) as PlacementDatabase;
      return cachedDb;
    } catch {
      // Fall back to fresh seed if corrupted
    }
  }
  cachedDb = createInitialDatabase(hashPassword);
  saveDb();
  return cachedDb;
}

export function saveDb(): void {
  if (!cachedDb) return;
  ensureDirectories();
  const tmpPath = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(cachedDb, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_FILE);
}

/**
 * Confines stored resume files strictly inside UPLOADS_DIR.
 */
export function resolveUploadPath(storageFileName: string): string {
  ensureDirectories();
  const safeName = path.basename(storageFileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path');
  }
  return resolved;
}
