import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { query } from './db.js';

export const SESSION_COOKIE_NAME = 'wa_session';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type AuthUser = {
  id: number;
  email: string;
  role: string;
};

type JwtPayload = AuthUser & {
  exp: number;
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, originalHash] = stored.split(':');
  if (!salt || !originalHash) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(originalHash, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signJwt(user: AuthUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadObj: JwtPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const signature = base64UrlEncode(
    createHmac('sha256', config.jwtSecret).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${signature}`;
}

export function verifyJwt(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return null;

  const expectedSig = base64UrlEncode(
    createHmac('sha256', config.jwtSecret).update(`${header}.${payload}`).digest(),
  );

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payload)) as JwtPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { id: parsed.id, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  // Allow /api/auth/* without existing session
  if (req.path.startsWith('/auth/')) {
    next();
    return;
  }

  // Static service token for internal automation calls (e.g. n8n -> api)
  const authHeader = req.headers.authorization ?? '';
  if (config.adminToken && authHeader === `Bearer ${config.adminToken}`) {
    next();
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  const user = token ? verifyJwt(token) : null;
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  (req as Request & { user?: AuthUser }).user = user;
  next();
}

export async function seedAdminUser(): Promise<void> {
  const existing = await query<{ count: string }>('SELECT COUNT(*) AS count FROM users');
  if (Number(existing.rows[0]?.count ?? 0) > 0) return;

  const passwordHash = hashPassword(config.adminPassword);
  await query(
    `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [config.adminEmail.toLowerCase(), passwordHash],
  );
  console.log(`Seeded initial admin user: ${config.adminEmail.toLowerCase()}`);
}
