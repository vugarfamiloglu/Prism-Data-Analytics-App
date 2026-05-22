import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { db, uuid } from './db';
import type { User, UserRole } from './types';

const COOKIE = 'prism_session';

function secret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET must be at least 16 chars (see .env.example)');
  return new TextEncoder().encode(s);
}

// ──────────────────────────────────────────────────────── password hashing

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}
export async function comparePassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

// ──────────────────────────────────────────────────────── session JWTs

export async function signSession(user: { id: string; email: string; role: UserRole }): Promise<string> {
  return new SignJWT({ sub: user.id, email: user.email, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(await secret());
}

interface Claims { sub: string; email: string; role: UserRole; }

export async function verifySession(token: string): Promise<Claims | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return {
      sub:   String(payload.sub),
      email: String((payload as any).email),
      role:  (payload as any).role as UserRole,
    };
  } catch { return null; }
}

// ──────────────────────────────────────────────────────── cookie helpers

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure:   process.env.NODE_ENV === 'production',
    path:     '/',
    maxAge:   60 * 60 * 24 * 7,
  });
}
export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}
export async function readSessionCookie(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(COOKIE)?.value ?? null;
}

// ──────────────────────────────────────────────────────── user fetchers

/** Current user — null if not logged in or token invalid. */
export async function currentUser(): Promise<User | null> {
  const token = await readSessionCookie();
  if (!token) return null;
  const claims = await verifySession(token);
  if (!claims) return null;
  return db().prepare<[string], User>(
    `SELECT id, email, name, role, created_at FROM users WHERE id = ?`,
  ).get(claims.sub) ?? null;
}

/** Server-side guard: throws (caller catches via handle()) if not authenticated. */
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) {
    const err: any = new Error('unauthorized');
    err.__http = 401;
    throw err;
  }
  return u;
}

export async function requireRole(roles: UserRole[]): Promise<User> {
  const u = await requireUser();
  if (!roles.includes(u.role)) {
    const err: any = new Error(`forbidden — needs ${roles.join('|')}`);
    err.__http = 403;
    throw err;
  }
  return u;
}

// ──────────────────────────────────────────────────────── register

export async function createUser(args: {
  email: string; password: string; name: string; role?: UserRole;
}): Promise<User> {
  const email = args.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))   throw badInput('invalid email');
  if (args.password.length < 8)                     throw badInput('password must be at least 8 chars');
  if (args.name.trim().length === 0)                throw badInput('name required');

  const existing = db().prepare<[string], { id: string }>(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) throw conflict('email already registered');

  const id = uuid();
  const hash = await hashPassword(args.password);
  db().prepare(`
    INSERT INTO users(id, email, password_hash, name, role)
    VALUES(?, ?, ?, ?, ?)
  `).run(id, email, hash, args.name.trim(), args.role ?? 'analyst');

  return db().prepare<[string], User>(
    `SELECT id, email, name, role, created_at FROM users WHERE id = ?`,
  ).get(id)!;
}

function badInput(msg: string)  { const e: any = new Error(msg); e.__http = 400; return e; }
function conflict(msg: string)  { const e: any = new Error(msg); e.__http = 409; return e; }
