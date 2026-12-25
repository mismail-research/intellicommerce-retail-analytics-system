/** Security helpers: password policy, account lockout, request origin check, headers, audit log. */
const { saveAudit } = require('./store');

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

const COMMON = ['password', 'qwerty', '12345678', 'letmein', 'welcome', 'iloveyou', 'admin123', 'demo123'];

/** Returns an error message, or null when the password is acceptable. */
function passwordProblem(password, email = '') {
  if (typeof password !== 'string') return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password) > 72) return 'Password is too long (72 characters at most)';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) return 'Password needs both small and capital letters';
  if (!/\d/.test(password)) return 'Password needs at least one number';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password needs at least one symbol, such as ! or @';
  const low = password.toLowerCase();
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'Password must not contain your email name';
  if (COMMON.some(c => low.includes(c))) return 'That password is too common. Please choose another';
  return null;
}

const isLocked = user => Boolean(user.lockedUntil && new Date(user.lockedUntil) > new Date());
const minutesLeft = user => Math.max(1, Math.ceil((new Date(user.lockedUntil) - Date.now()) / 60000));

function deviceOf(req) {
  const ua = String(req.headers['user-agent'] || '');
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}

/** Record a security event. Never throws: logging must not break the request itself. */
async function audit(req, type, { user, email, detail = '', level = 'info' } = {}) {
  try {
    await saveAudit({
      type, level, detail: String(detail).slice(0, 200),
      userId: user?.id || null,
      email: String(user?.email || email || 'unknown').slice(0, 120),
      ip: req.ip, device: deviceOf(req),
    });
  } catch (e) { console.warn('[audit]', e.message); }
}

function securityHeaders(_, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cross-Origin-Resource-Policy': 'same-site',
    'Cache-Control': 'no-store',
  });
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
}

/** Only this machine / private network, or the configured frontend, may call the API from a browser. */
const PRIVATE = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;
const originAllowed = origin => !origin || origin === process.env.FRONTEND_URL || PRIVATE.test(origin);

/** CSRF protection: a write request coming from a foreign website is refused. */
function originGuard(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !originAllowed(req.headers.origin)) {
    return res.status(403).json({ error: 'Request blocked: untrusted origin' });
  }
  next();
}

module.exports = { MAX_FAILED, LOCK_MINUTES, passwordProblem, isLocked, minutesLeft, audit, securityHeaders, originAllowed, originGuard };
