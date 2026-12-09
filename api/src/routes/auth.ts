import { Router, type Request } from 'express';
import {
  parseCookies,
  SESSION_COOKIE_NAME,
  signJwt,
  verifyJwt,
  verifyPassword,
  type AuthUser,
} from '../auth.js';
import { config } from '../config.js';
import { query } from '../db.js';

export const authRouter = Router();

function getUserFromRequest(req: Request): AuthUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  return token ? verifyJwt(token) : null;
}

authRouter.post('/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const result = await query<{ id: number; email: string; password_hash: string; role: string }>(
    'SELECT id, email, password_hash, role FROM users WHERE email = $1',
    [email],
  );
  const user = result.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const authUser: AuthUser = { id: user.id, email: user.email, role: user.role };
  const token = signJwt(authUser);

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });

  res.json({ user: authUser });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  const user = getUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user });
});
