/**
 * Signed-in user's own profile: view, edit details/photo, change password.
 * Mounted at /api/profile (see server.js).
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { authMiddleware, createToken, publicUser, setAuthCookie } = require('../db');
const { findUserById, findUserByEmail, updateUser } = require('../store');
const { passwordProblem, audit } = require('../security');

const router = express.Router();
// Photos arrive as a resized data URL (~20-60 KB), so allow a slightly larger body here only
router.use(express.json({ limit: '600kb' }));


const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AVATAR_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_CHARS = 500 * 1024;

// Guess-the-password protection for the change-password endpoint
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many password attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

function respondWithUser(res, user) {
  // Email / role live in the JWT, so issue a fresh token after any change
  const token = createToken(user);
  setAuthCookie(res, token);
  res.json({ token, user: publicUser(user) });
}

router.get('/', authMiddleware, async (req, res) => {
  try {
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: publicUser(user) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/', authMiddleware, async (req, res) => {
  try {
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const body = req.body || {};
    const patch = {};

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Name must be 2-60 characters' });
      patch.name = name;
    }
    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email address' });
      if (email !== user.email) {
        const taken = await findUserByEmail(email);
        if (taken && taken.id !== user.id) return res.status(409).json({ error: 'That email is already used by another account' });
      }
      patch.email = email;
    }
    for (const field of ['phone', 'company']) {
      if (body[field] !== undefined) {
        const v = String(body[field]).trim();
        if (v.length > 60) return res.status(400).json({ error: `${field} is too long` });
        patch[field] = v;
      }
    }
    if (body.avatar !== undefined) {
      if (body.avatar === null || body.avatar === '') {
        patch.avatar = null;
      } else if (typeof body.avatar !== 'string' || !AVATAR_RE.test(body.avatar) || body.avatar.length > MAX_AVATAR_CHARS) {
        return res.status(400).json({ error: 'Photo must be a PNG, JPEG or WebP image under 500 KB' });
      } else {
        patch.avatar = body.avatar;
      }
    }

    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to update' });
    patch.updatedAt = new Date().toISOString();
    if (patch.email && patch.email !== user.email) await audit(req, 'email_changed', { user, detail: `New email: ${patch.email}`, level: 'warning' });
    respondWithUser(res, await updateUser(user.id, patch));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/password', authMiddleware, passwordLimiter, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') return res.status(400).json({ error: 'Current and new password are required' });
    const problem = passwordProblem(newPassword, req.user.email);
    if (problem) return res.status(400).json({ error: problem });
    if (newPassword === currentPassword) return res.status(400).json({ error: 'New password must be different from the current one' });

    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      await audit(req, 'password_failed', { user, detail: 'Wrong current password', level: 'warning' });
      return res.status(400).json({ error: 'Current password is incorrect' });  // not 401: the session itself is fine
    }
    const updated = await updateUser(user.id, {
      passwordHash: await bcrypt.hash(newPassword, 12),
      sessionVersion: (user.sessionVersion || 0) + 1,  // signs out every other device
      revokedTokens: [],
      updatedAt: new Date().toISOString(),
    });
    await audit(req, 'password_changed', { user: updated, detail: 'Other devices were signed out', level: 'warning' });
    respondWithUser(res, updated);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
