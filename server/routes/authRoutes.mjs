import crypto from 'node:crypto';
import { db, queryOne, queryAll, execute } from '../db.mjs';
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  createSessionCookie,
  clearSessionCookie,
  rateLimit
} from '../auth.mjs';
import { logAudit } from '../services/auditService.mjs';

export function registerAuthRoutes(router) {
  // POST /api/auth/register
  router.post('/api/auth/register', async (req, res) => {
    const { name, email, password, phone } = req.body || {};
    if (!name || !email || !password) {
      return res.error('Name, email, and password are required', 400);
    }

    if (password.length < 6) {
      return res.error('Password must be at least 6 characters', 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.error('An account with this email already exists', 400);
    }

    const { hash, salt } = hashPassword(password);
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO users (id, email, password_hash, salt, role, name, phone, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'customer', ?, ?, 0, ?, ?)`,
      [userId, cleanEmail, hash, salt, name.trim(), phone || null, now, now]
    );

    const { sessionId } = await createSession(userId);
    res.setHeader('Set-Cookie', createSessionCookie(sessionId));

    return res.success({
      user: {
        id: userId,
        name: name.trim(),
        email: cleanEmail,
        role: 'customer',
        mustChangePassword: false
      }
    });
  });

  // POST /api/auth/login
  router.post('/api/auth/login', async (req, res) => {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    if (!rateLimit(`login:${ip}`, 10, 60)) {
      return res.error('Too many login attempts. Please wait a minute.', 429);
    }

    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.error('Email and password are required', 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await queryOne('SELECT * FROM users WHERE email = ?', [cleanEmail]);

    if (!user || !verifyPassword(password, user.password_hash, user.salt)) {
      return res.error('Invalid email or password', 401);
    }

    const { sessionId } = await createSession(user.id);
    res.setHeader('Set-Cookie', createSessionCookie(sessionId));

    logAudit({
      userId: user.id,
      action: 'LOGIN',
      entityType: 'users',
      entityId: user.id,
      ip
    });

    return res.success({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        mustChangePassword: Boolean(user.must_change_password)
      }
    });
  });

  // POST /api/auth/logout
  router.post('/api/auth/logout', async (req, res) => {
    if (req.user && req.user.sessionId) {
      await deleteSession(req.user.sessionId);
    }
    res.setHeader('Set-Cookie', clearSessionCookie());
    return res.success({ message: 'Signed out successfully' });
  });

  // GET /api/auth/me
  router.get('/api/auth/me', async (req, res) => {
    if (!req.user) {
      return res.success({ user: null });
    }
    return res.success({ user: req.user });
  });

  // POST /api/auth/change-password
  router.post('/api/auth/change-password', async (req, res) => {
    if (!req.user) {
      return res.error('Unauthorized', 401);
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.error('Current password and new password are required', 400);
    }

    if (newPassword.length < 6) {
      return res.error('New password must be at least 6 characters', 400);
    }

    const user = await queryOne('SELECT password_hash, salt FROM users WHERE id = ?', [req.user.id]);
    if (!user || !verifyPassword(currentPassword, user.password_hash, user.salt)) {
      return res.error('Current password is incorrect', 400);
    }

    const { hash, salt } = hashPassword(newPassword);
    const now = new Date().toISOString();

    await execute(
      'UPDATE users SET password_hash = ?, salt = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      [hash, salt, now, req.user.id]
    );

    logAudit({
      userId: req.user.id,
      action: 'CHANGE_PASSWORD',
      entityType: 'users',
      entityId: req.user.id
    });

    return res.success({ message: 'Password updated successfully' });
  });

  // GET /api/account
  router.get('/api/account', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const user = await queryOne('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?', [req.user.id]);
    return res.success({ profile: user });
  });

  // PUT /api/account
  router.put('/api/account', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const { name, phone } = req.body || {};
    if (!name) return res.error('Name is required', 400);

    const now = new Date().toISOString();
    await execute('UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?', [name.trim(), phone || null, now, req.user.id]);
    return res.success({ message: 'Profile updated' });
  });

  // Wishlist: GET /api/wishlist
  router.get('/api/wishlist', async (req, res) => {
    if (!req.user) return res.success({ items: [] });
    const rows = await queryAll('SELECT product_id FROM wishlists WHERE user_id = ?', [req.user.id]);
    return res.success({ items: rows.map(r => r.product_id) });
  });

  // Wishlist: POST /api/wishlist/toggle
  router.post('/api/wishlist/toggle', async (req, res) => {
    if (!req.user) return res.error('Login required to save wishlist', 401);
    const { productId } = req.body || {};
    if (!productId) return res.error('Product ID required', 400);

    const existing = await queryOne('SELECT id FROM wishlists WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
    if (existing) {
      await execute('DELETE FROM wishlists WHERE id = ?', [existing.id]);
      return res.success({ added: false, message: 'Removed from wishlist' });
    } else {
      await execute('INSERT INTO wishlists (id, user_id, product_id, created_at) VALUES (?, ?, ?, ?)', [
        crypto.randomUUID(),
        req.user.id,
        productId,
        new Date().toISOString()
      ]);
      return res.success({ added: true, message: 'Added to wishlist' });
    }
  });
}
