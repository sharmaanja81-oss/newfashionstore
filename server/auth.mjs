import crypto from 'node:crypto';
import { db, queryOne, execute } from './db.mjs';
import { config } from './config.mjs';

/**
 * Hash password with scrypt and random 16-byte salt
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password, salt, 64);
  return { hash: key.toString('hex'), salt };
}

/**
 * Timing-safe password verification
 */
export function verifyPassword(password, hash, salt) {
  try {
    const key = crypto.scryptSync(password, salt, 64);
    const hashBuf = Buffer.from(hash, 'hex');
    if (hashBuf.length !== key.length) return false;
    return crypto.timingSafeEqual(hashBuf, key);
  } catch (e) {
    return false;
  }
}

/**
 * Parse cookies from request headers
 */
export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [name, ...val] = part.trim().split('=');
    if (name) {
      cookies[name] = decodeURIComponent(val.join('='));
    }
  }
  return cookies;
}

/**
 * Format Set-Cookie header string
 */
export function createSessionCookie(sessionId, maxAgeSeconds = 30 * 24 * 3600) {
  const parts = [
    `acc_session=${sessionId}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (!config.isDev) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie() {
  return 'acc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

/**
 * Create a new user session
 */
export async function createSession(userId) {
  const sessionId = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  const createdAt = new Date().toISOString();

  await execute(
    'INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [sessionId, userId, expiresAt, createdAt]
  );

  return { sessionId, expiresAt };
}

/**
 * Invalidate a session
 */
export async function deleteSession(sessionId) {
  await execute('DELETE FROM sessions WHERE id = ?', [sessionId]);
}

/**
 * Resolve user and session from request
 */
export async function getSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies.acc_session;
  if (!sessionId) return null;

  const row = await queryOne(
    `SELECT u.id, u.email, u.name, u.role, u.phone, u.must_change_password, s.expires_at, s.id as session_id
     FROM sessions s
     JOIN users u ON s.user_id = u.id
     WHERE s.id = ?`,
    [sessionId]
  );

  if (!row) return null;

  if (new Date(row.expires_at) < new Date()) {
    await deleteSession(sessionId);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    phone: row.phone,
    mustChangePassword: Boolean(row.must_change_password),
    sessionId: row.session_id
  };
}

/**
 * CSRF check for state-changing HTTP methods
 */
export function verifyCsrf(req) {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;

  const origin = req.headers.origin;
  if (!origin) {
    // If no Origin, verify Referer or allow internal/same-process requests
    const referer = req.headers.referer;
    if (!referer) return true;
    try {
      const refUrl = new URL(referer);
      const storeUrl = new URL(config.storeUrl);
      return refUrl.host === storeUrl.host || refUrl.host === req.headers.host;
    } catch (e) {
      return false;
    }
  }

  try {
    const originUrl = new URL(origin);
    const storeUrl = new URL(config.storeUrl);
    return originUrl.host === storeUrl.host || originUrl.host === req.headers.host;
  } catch (e) {
    return false;
  }
}

/**
 * Simple in-memory rate limiter
 */
const rateLimits = new Map();

export function rateLimit(key, maxRequests = 15, windowSeconds = 60) {
  const now = Date.now();
  const record = rateLimits.get(key) || { count: 0, resetAt: now + windowSeconds * 1000 };

  if (now > record.resetAt) {
    record.count = 1;
    record.resetAt = now + windowSeconds * 1000;
    rateLimits.set(key, record);
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count += 1;
  rateLimits.set(key, record);
  return true;
}

// Clean up stale rate limits every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimits.entries()) {
    if (now > record.resetAt) rateLimits.delete(key);
  }
}, 5 * 60 * 1000).unref();
