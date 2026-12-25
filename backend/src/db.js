
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { findUserById, updateUser } = require('./store');
const { audit } = require('./security');

const SESSION_HOURS = 12;

// JWT_SECRET must be configured in backend/.env.
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error(
    '[auth] JWT_SECRET is not configured. Set it in backend/.env before starting the backend.'
  );
}

function createToken(user) {
  // sv = session version: raising it on the user record ends every older session at once.
  // jti = this session's id, so a single session can be revoked on logout.
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      sv: user.sessionVersion || 0
    },
    JWT_SECRET,
    {
      expiresIn: `${SESSION_HOURS}h`,
      jwtid: uuidv4(),
      algorithm: 'HS256'
    }
  );
}

/** The user fields that are safe to send to the browser (never the password hash). */
function publicUser(user) {
  return {
    id: user.id,
    name: user.name || user.email.split('@')[0],
    email: user.email,
    role: user.role,
    avatar: user.avatar || null,
    phone: user.phone || '',
    company: user.company || '',
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null,
    lastLoginIp: user.lastLoginIp || null,
    previousLoginAt: user.previousLoginAt || null,
  };
}

function setAuthCookie(res, token) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: SESSION_HOURS * 60 * 60 * 1000,
  });
}

async function authMiddleware(req, res, next) {
  const token =
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : null) || req.cookies?.token;

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let claims;

  try {
    claims = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256']
    });
  } catch {
    return res.status(401).json({
      error: 'Your session has expired. Please sign in again.'
    });
  }

  try {
    const user = await findUserById(claims.id);

    const revoked = (user?.revokedTokens || []).some(
      t => t.jti === claims.jti
    );

    if (
      !user ||
      user.blocked ||
      revoked ||
      (claims.sv || 0) !== (user.sessionVersion || 0)
    ) {
      return res.status(401).json({
        error: 'This session has ended. Please sign in again.'
      });
    }

    // Role and email come from the database, so a role change applies immediately.
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      jti: claims.jti,
      exp: claims.exp
    };

    next();
  } catch (e) {
    console.error('[auth]', e);
    return res.status(500).json({
      error: 'Could not check your session'
    });
  }
}

/** Make one session's token unusable (logout). Expired entries are dropped. */
async function revokeSession({ id, jti, exp }) {
  const user = await findUserById(id);

  if (!user || !jti) return;

  const now = Date.now() / 1000;

  await updateUser(id, {
    revokedTokens: [
      ...(user.revokedTokens || []).filter(t => t.exp > now),
      { jti, exp }
    ]
  });
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    audit(req, 'access_denied', {
      user: req.user,
      detail: `${req.method} ${req.originalUrl}`,
      level: 'warning'
    });

    return res.status(403).json({
      error: 'Admin access required'
    });
  }

  next();
}

// Legacy sync helpers kept for any leftover callers.
const fs = require('fs');
const path = require('path');

const LEGACY = path.join(__dirname, '../data/users.json');

function loadUsers() {
  if (!fs.existsSync(LEGACY)) return [];

  return JSON.parse(fs.readFileSync(LEGACY, 'utf8'));
}

function saveUsers(users) {
  fs.mkdirSync(path.dirname(LEGACY), {
    recursive: true
  });

  fs.writeFileSync(
    LEGACY,
    JSON.stringify(users, null, 2)
  );
}

module.exports = {
  createToken,
  publicUser,
  setAuthCookie,
  authMiddleware,
  requireAdmin,
  revokeSession,
  JWT_SECRET,
  loadUsers,
  saveUsers,
};
