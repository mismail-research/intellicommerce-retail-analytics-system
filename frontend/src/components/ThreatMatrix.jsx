import { useEffect, useMemo, useState } from 'react';
import api from '../api';
import Glyph from './Glyph';

/* Threat Defence Matrix (Admin, read-only).
   Every threat lists how IntelliCommerce detects it (the audit-log events it writes)
   and the measures that already exist in the code. Live counts come from /security/events. */
export const THREATS = [
  {
    key: 'brute', icon: 'key', sev: 'HIGH', status: 'protected', name: 'Brute-force password guessing',
    what: 'An attacker tries thousands of passwords against one account.',
    events: ['login_failed', 'login_blocked'],
    detect: 'Every wrong password writes a login_failed event; the 5th in a row writes login_blocked.',
    measures: ['Account locks for 15 minutes after 5 wrong passwords', 'Login and register are rate-limited per IP', 'Passwords hashed with bcrypt (cost 12)', 'Same response time for unknown e-mails (dummy hash) so accounts cannot be guessed'],
    next: 'Admin can review and unlock the account from the Users table.',
  },
  {
    key: 'weak', icon: 'lock', sev: 'HIGH', status: 'partial', name: 'Weak / reused passwords',
    what: 'Easy passwords or passwords leaked from other sites (credential stuffing).',
    events: ['password_failed', 'password_changed'],
    detect: 'Password changes and failed current-password checks are logged.',
    measures: ['Policy: 8+ characters, small + capital letters, a number and a symbol', 'Blocks common passwords and passwords containing the e-mail name'],
    next: 'Demo accounts (demo123 / admin123) are for the viva only. Change or remove them before going live.',
  },
  {
    key: 'session', icon: 'id', sev: 'HIGH', status: 'partial', name: 'Session / token theft',
    what: 'A stolen login token lets someone act as the user without the password.',
    events: ['logout_all', 'user_signed_out'],
    detect: 'Sign-ins show browser + system; users see Previous vs This sign-in on their Profile.',
    measures: ['Signed JWT (HS256) that expires after 12 hours', 'Session version: "Sign out of all devices" kills every old token at once', 'Admin can force-sign-out any user'],
    next: 'The token is also kept in browser storage; moving it to an httpOnly cookie only would harden this further.',
  },
  {
    key: 'priv', icon: 'shield', sev: 'HIGH', status: 'protected', name: 'Privilege escalation',
    what: 'A normal user tries to open admin pages or call admin APIs.',
    events: ['access_denied', 'role_changed'],
    detect: 'Every refused admin request writes access_denied; every role change is logged with who did it.',
    measures: ['Server checks the role on every admin API (not only the menu)', 'Admins cannot demote or block themselves', 'Role changes are audited'],
    next: 'Review access_denied events; repeated ones from one user are suspicious.',
  },
  {
    key: 'upload', icon: 'upload', sev: 'MED', status: 'protected', name: 'Malicious file upload',
    what: 'A virus, script or huge file disguised as a CSV dataset.',
    events: ['upload_rejected'],
    detect: 'Rejected uploads are logged with the reason.',
    measures: ['Only .csv accepted, and the content is checked (no binary / null bytes)', 'Size limit 100 MB', 'File name cleaned so it cannot escape the upload folder (path traversal)', 'Uploads require a signed-in user'],
    next: 'Nothing urgent. A virus scanner could be added for public deployments.',
  },
  {
    key: 'csrf', icon: 'ban', sev: 'MED', status: 'protected', name: 'Cross-site request forgery (CSRF)',
    what: 'A foreign website silently sends requests using the admin’s open session.',
    events: [],
    detect: 'Write requests from an untrusted origin are refused with HTTP 403.',
    measures: ['Origin guard on every POST / PUT / DELETE', 'CORS allow-list: only this machine, private network or the configured frontend'],
    next: 'Set FRONTEND_URL when the app is hosted on a real domain.',
  },
  {
    key: 'xss', icon: 'terminal', sev: 'MED', status: 'protected', name: 'XSS, clickjacking & sniffing',
    what: 'Injected scripts, or the app hidden inside another site’s frame.',
    events: [],
    detect: 'Browser blocks it using the security headers the API sends.',
    measures: ['React escapes all product names / text automatically', 'X-Frame-Options DENY + frame-ancestors none', 'nosniff, no-referrer, strict Content-Security-Policy on the API', 'Stack traces never sent to the browser'],
    next: 'Add a Content-Security-Policy to the hosted frontend as well.',
  },
  {
    key: 'dos', icon: 'bolt', sev: 'MED', status: 'partial', name: 'Flooding / denial of service',
    what: 'Thousands of requests or huge payloads to slow the system down.',
    events: [],
    detect: 'Clients over the limit receive HTTP 429 "Too many requests".',
    measures: ['300 API requests per minute per IP', 'JSON body limit 100 KB', 'Upload size limit 100 MB'],
    next: 'Mining a very large CSV is heavy; a job queue would protect the ML service under load.',
  },
  {
    key: 'csvinj', icon: 'file', sev: 'MED', status: 'advised', name: 'CSV formula injection (exports)',
    what: 'A product name starting with = + - @ runs as a formula when an exported CSV is opened in Excel.',
    events: [],
    detect: 'Not detected automatically yet.',
    measures: ['Values are quoted and quotes are escaped in every export'],
    next: 'Prefix cells that start with = + - @ with an apostrophe in exportUtils.js.',
  },
  {
    key: 'ml', icon: 'chip', sev: 'LOW', status: 'protected', name: 'Direct access to the ML service',
    what: 'Someone on the network calls the Python ML API directly, skipping the login.',
    events: [],
    detect: 'The ML service is not reachable from other machines.',
    measures: ['Flask bound to 127.0.0.1 only (local machine)', 'Debug mode off by default (no remote code console)', 'Only the authenticated Node API talks to it'],
    next: 'Keep ML_HOST at 127.0.0.1 in production.',
  },
  {
    key: 'secret', icon: 'key', sev: 'HIGH', status: 'protected', name: 'Secret / config leakage',
    what: 'If the token-signing secret leaks, anyone can forge an admin token.',
    events: [],
    detect: 'Server refuses to start in production without a real JWT_SECRET.',
    measures: ['Random 96-character JWT secret in backend/.env', '.env is git-ignored (not uploaded to GitHub)', 'x-powered-by header removed'],
    next: 'Use a different secret on the live server and never share the .env file.',
  },
  {
    key: 'insider', icon: 'users', sev: 'MED', status: 'protected', name: 'Insider misuse / tampering',
    what: 'A signed-in user (or admin) changes settings, roles or e-mails they should not.',
    events: ['settings_changed', 'role_changed', 'email_changed', 'account_unlocked'],
    detect: 'Every sensitive change is written to the Security log with user, IP and device.',
    measures: ['Full audit trail (last 1000 events)', 'Admin can block or sign out any account instantly', 'Mining defaults changes are logged'],
    next: 'Review the Security log weekly.',
  },
];

const STATUS = {
  protected: { label: 'PROTECTED', c: '#39ff88' },
  partial: { label: 'PARTIAL', c: '#ffc14d' },
  advised: { label: 'FIX ADVISED', c: '#ff5f7a' },
};
const SEV_C = { HIGH: '#ff5f7a', MED: '#ffc14d', LOW: '#6ccbff' };
const DAY30 = 30 * 24 * 3600 * 1000;

export default function ThreatMatrix() {
  const [events, setEvents] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    api.get('/security/events').then(r => setEvents(r.data.events || [])).catch(() => setEvents([]));
  }, []);

  const counts = useMemo(() => {
    const now = Date.now(), m = {};
    for (const e of events || []) {
      if (now - new Date(e.timestamp).getTime() > DAY30) continue;
      m[e.type] = (m[e.type] || 0) + 1;
    }
    return m;
  }, [events]);

  const prot = THREATS.filter(t => t.status === 'protected').length;
  const part = THREATS.filter(t => t.status === 'partial').length;
  const adv = THREATS.filter(t => t.status === 'advised').length;
  const score = Math.round(((prot + part * 0.5) / THREATS.length) * 100);
  const hits = THREATS.reduce((a, t) => a + t.events.reduce((s, k) => s + (counts[k] || 0), 0), 0);
  const R = 46, C = 2 * Math.PI * R;

  return (
    <section id="adm-threats" className="tm mb-6">
      <span className="tm-scan" aria-hidden="true" />
      <div className="tm-head">
        <div className="tm-gauge" aria-label={`Security posture ${score} percent`}>
          <svg viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="56" fill="none" stroke="rgba(57,255,136,.25)" strokeDasharray="2 5">
              <animateTransform attributeName="transform" type="rotate" from="0 60 60" to="360 60 60" dur="30s" repeatCount="indefinite" />
            </circle>
            <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="8" />
            <circle className="tm-arc" cx="60" cy="60" r={R} fill="none" stroke="url(#tmArc)" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={`${(C * score) / 100} ${C}`} transform="rotate(-90 60 60)" style={{ '--len': C }} />
            <defs><linearGradient id="tmArc" x1="0" x2="1"><stop offset="0" stopColor="#39ff88" /><stop offset="1" stopColor="#3fe0cb" /></linearGradient></defs>
            <text x="60" y="62" textAnchor="middle" className="tm-score">{score}%</text>
            <text x="60" y="78" textAnchor="middle" className="tm-score-k">POSTURE</text>
          </svg>
        </div>
        <div className="tm-title">
          <p className="tm-kicker"><span className="tm-live" /> THREAT DEFENCE MATRIX</p>
          <h3>What can attack IntelliCommerce, how it is detected, and how it is stopped</h3>
          <div className="tm-stats">
            <span style={{ '--c': '#39ff88' }}><b>{prot}</b> protected</span>
            <span style={{ '--c': '#ffc14d' }}><b>{part}</b> partial</span>
            <span style={{ '--c': '#ff5f7a' }}><b>{adv}</b> fix advised</span>
            <span style={{ '--c': '#6ccbff' }}><b>{events === null ? '…' : hits}</b> {'detections · 30 days'}</span>
          </div>
        </div>
      </div>

      <div className="tm-grid">
        {THREATS.map((t, i) => {
          const st = STATUS[t.status];
          const n = t.events.reduce((s, k) => s + (counts[k] || 0), 0);
          const isOpen = open === t.key;
          return (
            <button key={t.key} type="button" className={`tm-card ${isOpen ? 'is-open' : ''}`} data-sfx="scan"
                    style={{ '--c': st.c, '--sev': SEV_C[t.sev], '--i': i }} aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : t.key)}>
              <span className="tm-card-top">
                <span className="tm-ico"><Glyph name={t.icon} size={18} /></span>
                <span className="tm-name">{t.name}</span>
                <span className="tm-sev">{t.sev}</span>
              </span>
              <span className="tm-what">{t.what}</span>
              <span className="tm-row">
                <span className="tm-status"><i />{st.label}</span>
                <span className="tm-count" title="Matching events in the Security log, last 30 days">
                  {t.events.length ? <><b>{events === null ? '…' : n}</b> detected</> : <em>guarded by server</em>}
                </span>
              </span>
              {isOpen && (
                <span className="tm-detail">
                  <span className="tm-h">HOW IT IS DETECTED</span>
                  <span className="tm-p">{t.detect}{t.events.length > 0 && <> <code>{t.events.join(' · ')}</code></>}</span>
                  <span className="tm-h">MEASURES IN PLACE</span>
                  <span className="tm-list">{t.measures.map(m => <span key={m} className="tm-li"><Glyph name="check" size={13} /> {m}</span>)}</span>
                  <span className="tm-h">NEXT STEP</span>
                  <span className="tm-p tm-next">{t.next}</span>
                </span>
              )}
              <span className="tm-more">{isOpen ? 'Hide details' : 'Details ▾'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
