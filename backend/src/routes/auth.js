const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const { authMiddleware, createToken, publicUser, revokeSession, setAuthCookie } = require('../db');
const { findUserByEmail, findUserById, createUser, updateUser } = require('../store');
const { MAX_FAILED, LOCK_MINUTES, passwordProblem, isLocked, minutesLeft, audit } = require('../security');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Only failed attempts count, so normal sign-ins never use up the allowance
const attemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts from this device. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Compared against when the email is unknown, so response time doesn't reveal which emails exist
const DUMMY_HASH = bcrypt.hashSync('no-such-user', 10);

function fail(res, e) {
  console.error('[auth]', e);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

router.post('/register', attemptLimiter, async (req, res) => {
  try {
    // Role is never taken from the client: self-registration always creates an owner.
    // Admins promote users via POST /api/admin/user-role.
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || typeof email !== 'string' || !name.trim() || !email.trim()) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const mail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(mail) || mail.length > 120) return res.status(400).json({ error: 'Please enter a valid email address' });
    if (name.trim().length > 60) return res.status(400).json({ error: 'Name is too long' });
    const problem = passwordProblem(password, mail);
    if (problem) return res.status(400).json({ error: problem });
    if (await findUserByEmail(mail)) return res.status(409).json({ error: 'User already exists with this email' });

    const user = {
      id: uuidv4(),
      name: name.trim(),
      email: mail,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'owner',
      createdAt: new Date().toISOString(),
    };
    await createUser(user);
    await audit(req, 'account_created', { user });
    const token = createToken(user);
    setAuthCookie(res, token);
    res.json({ token, user: publicUser(user) });
  } catch (e) { fail(res, e); }
});

router.post('/login', attemptLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Email and password are required' });
    const mail = email.trim().toLowerCase();
    const user = await findUserByEmail(mail);

    if (user && isLocked(user)) {
      await audit(req, 'login_blocked', { user, detail: 'Account is locked', level: 'warning' });
      return res.status(423).json({ error: `Account locked after too many wrong passwords. Try again in ${minutesLeft(user)} minute(s).` });
    }
    const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !ok) {
      if (user) {
        // re-read: another attempt may have been counted while the password was being compared
        const failed = ((await findUserById(user.id)).failedLogins || 0) + 1;
        const lock = failed >= MAX_FAILED;
        await updateUser(user.id, lock
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() }
          : { failedLogins: failed });
        await audit(req, lock ? 'account_locked' : 'login_failed', { user, detail: lock ? `Locked for ${LOCK_MINUTES} minutes` : `Wrong password (${failed} of ${MAX_FAILED})`, level: lock ? 'danger' : 'warning' });
        if (lock) return res.status(423).json({ error: `Account locked after ${MAX_FAILED} wrong passwords. Try again in ${LOCK_MINUTES} minutes.` });
      } else {
        await audit(req, 'login_failed', { email: mail, detail: 'Unknown email', level: 'warning' });
      }
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (user.blocked) {
      await audit(req, 'login_blocked', { user, detail: 'Account is blocked by an administrator', level: 'warning' });
      return res.status(403).json({ error: 'This account was blocked by an administrator.' });
    }
    const fresh = await updateUser(user.id, {
      failedLogins: 0, lockedUntil: null,
      previousLoginAt: user.lastLoginAt || null,
      lastLoginAt: new Date().toISOString(), lastLoginIp: req.ip,
    });
    await audit(req, 'login_success', { user });
    const token = createToken(fresh);
    setAuthCookie(res, token);
    res.json({ token, user: publicUser(fresh) });
  } catch (e) { fail(res, e); }
});

router.post('/logout', authMiddleware, async (req, res) => {
  try {
    await revokeSession(req.user);
    await audit(req, 'logout', { user: req.user, detail: req.body?.reason === 'idle' ? 'Signed out automatically (inactive)' : '' });
    res.clearCookie('token');
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

router.post('/logout-all', authMiddleware, async (req, res) => {
  try {
    const user = await findUserById(req.user.id);
    await updateUser(user.id, { sessionVersion: (user.sessionVersion || 0) + 1, revokedTokens: [] });
    await audit(req, 'logout_all', { user, detail: 'All devices signed out', level: 'warning' });
    res.clearCookie('token');
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

module.exports = router;
