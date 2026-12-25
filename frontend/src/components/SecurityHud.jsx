import { useEffect, useMemo, useRef, useState } from 'react';
import Glyph from './Glyph';
import { play } from '../sfx';
import CircuitBoard from './CircuitBoard';

/* "Cyber ops" header for the Security log: matrix rain, live terminal feed, threat radar
   and threat meter. Display only - built from the events the page already loaded. */

const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const cleanIp = ip => String(ip || '').replace('::ffff:', '').replace(/^::1$/, 'localhost');
const hhmmss = ts => new Date(ts).toLocaleTimeString([], { hour12: false });

export const EVENT_GLYPH = {
  login_success: 'unlock', login_failed: 'alert', login_blocked: 'ban', account_locked: 'lock', account_unlocked: 'key',
  account_created: 'user', logout: 'door', logout_all: 'door', password_changed: 'key', password_failed: 'alert',
  email_changed: 'mail', role_changed: 'shield', settings_changed: 'gear', access_denied: 'ban', upload_rejected: 'file',
  user_blocked: 'ban', user_unblocked: 'check', user_signed_out: 'door',
  log_entry_deleted: 'trash', log_cleared: 'trash', history_deleted: 'trash', history_cleared: 'trash',
};

function MatrixRain() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    const glyphs = '01ABCDEF<>/{}[]#$%&*+=';
    let cols = []; let raf; let last = 0;
    const fit = () => { cv.width = cv.offsetWidth; cv.height = cv.offsetHeight; cols = Array.from({ length: Math.ceil(cv.width / 14) }, () => Math.random() * -40); };
    fit();
    const light = () => document.documentElement.dataset.theme === 'light';
    const draw = t => {
      raf = requestAnimationFrame(draw);
      if (t - last < 55) return; last = t;
      ctx.fillStyle = light() ? 'rgba(245,243,255,0.22)' : 'rgba(3,8,20,0.2)';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.font = '12px ui-monospace, monospace';
      cols.forEach((y, i) => {
        ctx.fillStyle = light() ? (i % 7 ? 'rgba(124,58,237,0.55)' : 'rgba(8,145,178,0.8)') : (i % 7 ? 'rgba(34,255,170,0.55)' : 'rgba(34,227,255,0.9)');
        ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], i * 14, y * 14);
        cols[i] = y * 14 > cv.height && Math.random() > 0.97 ? 0 : y + 1;
      });
    };
    if (!calm()) raf = requestAnimationFrame(draw);
    window.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); };
  }, []);
  return <canvas ref={ref} className="sh-rain" aria-hidden="true" />;
}

function Terminal({ lines }) {
  const [shown, setShown] = useState(calm() ? lines.length : 0);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (calm() || shown >= lines.length) return undefined;
    const full = lines[shown].text; let k = 0;
    const id = setInterval(() => {
      k += 3; setTyped(full.slice(0, k));
      if (k >= full.length) { clearInterval(id); setTimeout(() => { setShown(s => s + 1); setTyped(''); }, 120); }
    }, 16);
    return () => clearInterval(id);
  }, [shown, lines]);
  return (
    <div className="sh-term">
      <div className="sh-term-bar"><i /><i /><i /><span>auth-stream@intellicommerce:~</span></div>
      <div className="sh-term-body">
        <p className="sh-cmd">$ tail -f security.log --users=all</p>
        {lines.slice(0, shown).map((l, i) => <p key={i} className={`sh-ln lv-${l.level}`}>{l.text}</p>)}
        {shown < lines.length && <p className={`sh-ln lv-${lines[shown].level}`}>{typed}<b className="sh-caret" /></p>}
        {shown >= lines.length && <p className="sh-cmd">$ <b className="sh-caret" /></p>}
      </div>
    </div>
  );
}

function Radar({ events }) {
  const blips = useMemo(() => events.slice(0, 18).map((e, i) => {
    let h = 0; for (const c of `${e.email}${e.id}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const a = (h % 360) * (Math.PI / 180); const r = 18 + (h % 60);
    return { x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a), lv: e.level || 'info', d: (i * 0.37) % 3 };
  }), [events]);
  return (
    <div className="sh-radar">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {[30, 55, 80].map(r => <circle key={r} cx="100" cy="100" r={r} className="sh-ring" fill="none" />)}
        <line x1="20" y1="100" x2="180" y2="100" className="sh-ring" /><line x1="100" y1="20" x2="100" y2="180" className="sh-ring" />
        <g className="sh-sweep"><path d="M100 100 L100 20 A80 80 0 0 1 169 60 Z" className="sh-cone" /></g>
        {blips.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={b.lv === 'info' ? 2.6 : 4} className={`sh-blip lv-${b.lv}`} style={{ animationDelay: `${b.d}s` }} />)}
      </svg>
      <span className="sh-radar-l">THREAT SCAN</span>
    </div>
  );
}


function GlassLock({ alert = false }) {
  return (
    <div className={`gl ${alert ? 'is-alert' : ''}`}>
      <svg viewBox="0 0 220 270" className="gl-svg" aria-hidden="true">
        <defs>
          <linearGradient id="glShackle" x1="0" x2="1"><stop offset="0" stopColor="#0b1f5c" /><stop offset="0.45" stopColor="#9fd4ff" /><stop offset="0.55" stopColor="#ffffff" /><stop offset="1" stopColor="#0b1f5c" /></linearGradient>
          <linearGradient id="glBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6fd3ff" stopOpacity="0.55" /><stop offset="0.5" stopColor="#2f6bff" stopOpacity="0.28" /><stop offset="1" stopColor="#0a1a60" stopOpacity="0.55" /></linearGradient>
          <radialGradient id="glKey"><stop offset="0" stopColor="#ffffff" /><stop offset="0.4" stopColor="#7fdcff" /><stop offset="1" stopColor="#2f7bff" stopOpacity="0" /></radialGradient>
          <filter id="glGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <ellipse cx="110" cy="252" rx="88" ry="12" className="gl-floor" />
        <path d="M58 122 V82 a52 52 0 0 1 104 0 V122" fill="none" stroke="url(#glShackle)" strokeWidth="20" strokeLinecap="round" className="gl-shackle" />
        <path d="M66 120 V84 a44 44 0 0 1 30 -42" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
        <rect x="28" y="112" width="164" height="132" rx="20" fill="url(#glBody)" stroke="#8fe3ff" strokeWidth="2.2" filter="url(#glGlow)" className="gl-body" />
        <polygon points="40,124 120,124 70,232 40,232" fill="#ffffff" fillOpacity="0.1" />
        <polygon points="140,124 176,124 176,160" fill="#ffffff" fillOpacity="0.14" />
        <g className="gl-cracks" fill="none" strokeLinecap="round">
          <path d="M110 170 L72 140 L48 150 M110 170 L64 196 L40 214 M110 170 L150 132 L182 126 M110 170 L160 204 L186 228 M110 170 L116 238 M110 170 L88 236 M72 140 L60 120 M150 132 L156 116 M64 196 L52 178 M160 204 L178 188" />
        </g>
        <circle cx="110" cy="170" r="30" fill="url(#glKey)" className="gl-key-glow" />
        <path d="M110 154 a11 11 0 0 1 6 20 l4 22 h-20 l4 -22 a11 11 0 0 1 6 -20z" fill="#050b24" stroke="#bff0ff" strokeWidth="1.5" />
        <rect x="28" y="112" width="164" height="18" rx="9" className="gl-scan" fill="#bff0ff" />
      </svg>
      <span className="gl-status">{alert ? 'INTRUSION ATTEMPTS DETECTED' : 'VAULT SEALED'}</span>
    </div>
  );
}

export default function SecurityHud({ events = [] }) {
  const bad = events.filter(e => e.level === 'danger').length;
  const warn = events.filter(e => e.level === 'warning').length;
  const score = events.length ? Math.min(100, Math.round(((bad * 3 + warn) / Math.max(events.length, 1)) * 100)) : 0;
  const level = score < 15 ? ['LOW', 'ok'] : score < 40 ? ['ELEVATED', 'mid'] : ['HIGH', 'hot'];
  useEffect(() => { play(bad > 0 ? 'alarm' : 'scan'); }, []);
  const lines = useMemo(() => events.slice(0, 7).reverse().map(e => ({
    level: e.level || 'info',
    text: `[${hhmmss(e.timestamp)}] ${String(e.type).toUpperCase().padEnd(16, ' ')} ${e.email || '-'} @${cleanIp(e.ip)} ${e.level === 'danger' ? 'DENIED' : e.level === 'warning' ? 'FLAGGED' : 'OK'}`,
  })), [events]);
  return (
    <section className="sh">
      <CircuitBoard variant="stage" className="sh-rain" />
      <div className="sh-grid">
        <GlassLock alert={bad > 0} />
        <Terminal lines={lines} />
        <div className="sh-side">
          <Radar events={events} />
          <div className={`sh-threat t-${level[1]}`}>
            <div className="sh-threat-top"><Glyph name="shield" size={16} /> THREAT LEVEL <b>{level[0]}</b></div>
            <div className="sh-bars">{Array.from({ length: 20 }).map((_, i) => <i key={i} className={i < Math.max(1, Math.round(score / 5)) ? 'on' : ''} />)}</div>
            <div className="sh-threat-foot"><span>{bad} blocked</span><span>{warn} flagged</span><span>{events.length} total</span></div>
          </div>
        </div>
      </div>
      <span className="sh-scanline" aria-hidden="true" />
    </section>
  );
}
