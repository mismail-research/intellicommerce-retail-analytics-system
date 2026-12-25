import { useEffect, useMemo, useRef, useState } from 'react';
import Avatar from './Avatar';
import Glyph from './Glyph';
import { Odometer, tilt } from './Premium';
import { RULES as PW_RULES } from './PasswordStrength';

/* Futuristic visuals for the Profile and Admin pages. Display only: every value
   shown here comes from props the pages already had; no API or behaviour change. */

const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const short = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '');
const title = s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/* ---------- Text that "decodes" from random glyphs, game style ---------- */
export function DecodeText({ text = '', className = '' }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (calm() || !text) { setOut(text); return undefined; }
    const glyphs = '01<>/#$%&*+=?ABCDEFXYZ';
    let frame = 0; let id;
    const total = 22;
    const step = () => {
      frame += 1;
      const done = Math.floor((frame / total) * text.length);
      setOut(text.split('').map((c, i) => (i < done || c === ' ' ? c : glyphs[Math.floor(Math.random() * glyphs.length)])).join(''));
      if (frame < total) id = setTimeout(step, 38); else setOut(text);
    };
    step();
    return () => clearTimeout(id);
  }, [text]);
  return <span className={`decode ${className}`}>{out}</span>;
}

/* ---------- Holographic avatar: rotating rings, orbit sparks, scan line, sync gauge ---------- */
export function HoloAvatar({ user, busy, completion = 1 }) {
  const pct = Math.round(completion * 100);
  const C = 2 * Math.PI * 86;
  return (
    <div className="hx-avatar" aria-hidden={false}>
      <div className="hx-grid" aria-hidden="true" />
      <svg className="hx-gauge" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="hxg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--hx-a)" /><stop offset="1" stopColor="var(--hx-b)" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r="86" className="hx-gauge-bg" fill="none" />
        <circle cx="100" cy="100" r="86" className="hx-gauge-fg" fill="none" stroke="url(#hxg)"
                strokeDasharray={`${(C * pct) / 100} ${C}`} transform="rotate(-90 100 100)" />
        {Array.from({ length: 48 }).map((_, i) => (
          <line key={i} x1="100" y1="4" x2="100" y2={i % 4 ? 9 : 13} className="hx-tick" transform={`rotate(${i * 7.5} 100 100)`} />
        ))}
      </svg>
      <span className="hx-ring hx-r1" aria-hidden="true" />
      <span className="hx-ring hx-r2" aria-hidden="true" />
      <span className="hx-orbit" aria-hidden="true"><i /><i /><i /></span>
      <div className="hx-core">
        <Avatar user={user} size="xl" className="hx-img" />
        <span className="hx-scan" aria-hidden="true" />
        {busy && <span className="hx-busy">Saving…</span>}
      </div>
      <span className="hx-disc" aria-hidden="true" />
      <span className="hx-sync" title="How much of your profile is filled in">PROFILE SYNC {pct}%</span>
    </div>
  );
}

/* ---------- Password energy shield ---------- */
export function EnergyShield({ password = '', confirm = '' }) {
  const met = PW_RULES.filter(([, t]) => t(password)).length;
  const len = Math.min(password.length, 16) / 16;
  const charge = password ? Math.round(((met / 4) * 0.75 + len * 0.25) * 100) : 0;
  const tone = charge < 40 ? 'low' : charge < 80 ? 'mid' : 'max';
  const match = confirm && password ? (confirm === password ? 'ok' : 'bad') : 'idle';
  const SEG = 24;
  return (
    <div className={`shield shield-${tone}`} aria-hidden="true">
      <div className="shield-icon">
        <svg viewBox="0 0 40 46"><path d="M20 2 L37 8 V22 C37 33 29 41 20 44 C11 41 3 33 3 22 V8 Z" />
          <path className="shield-fill" d="M20 2 L37 8 V22 C37 33 29 41 20 44 C11 41 3 33 3 22 V8 Z" style={{ clipPath: `inset(${100 - charge}% 0 0 0)` }} /></svg>
      </div>
      <div className="shield-body">
        <div className="shield-top"><b>SHIELD ENERGY</b><span>{charge}%</span></div>
        <div className="shield-cells">
          {Array.from({ length: SEG }).map((_, i) => <i key={i} className={i < Math.round((charge / 100) * SEG) ? 'on' : ''} style={{ '--d': `${i * 18}ms` }} />)}
        </div>
        <div className={`shield-link link-${match}`}>
          <span className="node" /><span className="wire" /><span className="node" />
          <em>{match === 'ok' ? 'PASSWORDS LINKED' : match === 'bad' ? 'NOT MATCHING YET' : 'CONFIRM TO LINK'}</em>
        </div>
      </div>
    </div>
  );
}

/* ---------- Sign-in timeline with radar ---------- */
export function SignInTimeline({ prev, last }) {
  return (
    <div className="sx-wrap">
      <div className="sx-radar" aria-hidden="true"><span className="sx-sweep" /><i /><i /><b><Glyph name="shield" size={26} /></b></div>
      <div className="sx-line">
        <div className="sx-node sx-old"><span className="dot" /><dt>Previous sign-in</dt><dd>{prev}</dd></div>
        <div className="sx-track" aria-hidden="true"><span /></div>
        <div className="sx-node sx-now"><span className="dot" /><dt>This sign-in</dt><dd>{last}</dd><em>NOW</em></div>
      </div>
    </div>
  );
}

/* ---------- Admin: holographic command ring with orbiting module pods ---------- */
export function CommandRing({ nodes = [], core }) {
  const refs = useRef([]);
  const hover = useRef(false);
  useEffect(() => {
    let raf; let a0 = 0; let last = performance.now();
    const place = () => {
      nodes.forEach((_, i) => {
        const el = refs.current[i]; if (!el) return;
        const a = a0 + (i / nodes.length) * Math.PI * 2;
        const s = Math.sin(a); const depth = (s + 1) / 2;
        el.style.left = `${50 + 41 * Math.cos(a)}%`;
        el.style.top = `${50 + 30 * s}%`;
        el.style.transform = `translate(-50%,-50%) scale(${0.74 + depth * 0.3})`;
        el.style.zIndex = String(10 + Math.round(depth * 10));
        el.style.opacity = String(0.55 + depth * 0.45);
      });
    };
    const loop = now => {
      const dt = Math.min(now - last, 60); last = now;
      if (!hover.current) a0 += dt * 0.00012;
      place(); raf = requestAnimationFrame(loop);
    };
    place();
    if (!calm()) raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [nodes.length]);

  return (
    <div className="cr" onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}>
      <div className="cr-stars" aria-hidden="true" />
      <div className="cr-floor" aria-hidden="true">
        <span className="cr-disc d1" /><span className="cr-disc d2" /><span className="cr-disc d3" /><span className="cr-disc d4" />
      </div>
      <div className="cr-beam" aria-hidden="true" />
      <div className="cr-core">
        <span className="cr-core-k">{core.kicker}</span>
        <strong>{core.title}</strong>
        <span className="cr-core-s">{core.sub}</span>
      </div>
      {nodes.map((n, i) => (
        <button key={n.key} type="button" ref={el => { refs.current[i] = el; }} className="cr-pod" style={{ '--hue': n.hue }}
                onClick={() => n.target && document.getElementById(n.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <span className="cr-pod-i" aria-hidden="true">{n.icon}</span>
          <span className="cr-pod-t"><b>{n.value}</b><small>{n.label}</small></span>
        </button>
      ))}
      <p className="cr-caption">Control core · click a module to jump to it</p>
    </div>
  );
}

/* ---------- Admin: glass KPI tile with a glowing 3D rising arrow ---------- */
export function NeonKpi({ label, value, sub, icon, hue = 'var(--c-teal)', rise = 0.6, callout }) {
  const h = 30 + Math.max(0.15, Math.min(rise, 1)) * 62;
  return (
    <div className="nk is-tilt" style={{ '--hue': hue }} {...tilt}>
      <span className="nk-edge" aria-hidden="true" />
      <div className="nk-head"><span className="nk-icon" aria-hidden="true">{icon}</span><p className="stat-label">{label}</p></div>
      <p className="nk-value"><Odometer value={value} /></p>
      {sub && <p className="nk-sub">{sub}</p>}
      <svg className="nk-arrow" viewBox="0 0 90 110" aria-hidden="true" style={{ '--h': `${h}px` }}>
        <g className="nk-arrow-g">
          <polygon className="nk-a-side" points={`52,${108 - h + 26} 60,${108 - h + 20} 60,108 52,108`} />
          <polygon className="nk-a-front" points={`30,108 30,${108 - h + 26} 16,${108 - h + 26} 41,${108 - h} 66,${108 - h + 26} 52,${108 - h + 26} 52,108`} />
        </g>
      </svg>
      {callout && <span className="nk-callout">{callout}</span>}
      <span className="nk-glare kpi-glare" aria-hidden="true" />
    </div>
  );
}

/* ---------- Admin: threshold gauge with needle ---------- */
export function ThresholdGauge({ value = 0, max = 1, label, hint, hue = 'var(--c-teal)' }) {
  const f = Math.max(0, Math.min(Number(value) / max || 0, 1));
  const L = Math.PI * 70;
  return (
    <div className="tg" style={{ '--hue': hue }}>
      <svg viewBox="0 0 180 104" aria-hidden="true">
        <path d="M20 94 A70 70 0 0 1 160 94" className="tg-bg" fill="none" />
        <path d="M20 94 A70 70 0 0 1 160 94" className="tg-fg" fill="none" strokeDasharray={`${L * f} ${L}`} />
        {Array.from({ length: 11 }).map((_, i) => (
          <line key={i} x1="90" y1="18" x2="90" y2={i % 5 ? 24 : 28} className="tg-tick" transform={`rotate(${-90 + i * 18} 90 94)`} />
        ))}
        <g className="tg-needle" style={{ transform: `rotate(${-90 + f * 180}deg)` }}>
          <line x1="90" y1="94" x2="90" y2="34" /><circle cx="90" cy="94" r="6" />
        </g>
      </svg>
      <div className="tg-read"><b>{(Number(value) * 100).toFixed(1)}%</b><span>{label}</span></div>
      {hint && <p className="tg-hint">{hint}</p>}
    </div>
  );
}

/* ---------- Admin: neon ranking A-D with flowing light fibres to outcomes ---------- */
const RANK_HUES = ['#22e3ff', '#2df5c4', '#ff4fd8', '#a78bfa'];
export function NeonRanking({ rules = [] }) {
  const [hi, setHi] = useState(null);
  const top = useMemo(() => [...rules].sort((a, b) => (b.lift || 0) - (a.lift || 0)).slice(0, 4), [rules]);
  if (!top.length) return null;
  const maxLift = Math.max(...top.map(r => r.lift || 0), 1);
  const W = 900; const ROW = 88; const H = top.length * ROW + 20;
  const LX = 250; const RX = 600;
  return (
    <div className="nr">
      <svg viewBox={`0 0 ${W} ${H}`} className="nr-svg" role="img" aria-label="Top rules ranked by lift">
        <defs>
          {top.map((_, i) => (
            <linearGradient key={i} id={`nrg${i}`} x1="0" x2="1">
              <stop offset="0" stopColor={RANK_HUES[i]} stopOpacity="0.95" />
              <stop offset="1" stopColor={RANK_HUES[(i + 1) % 4]} stopOpacity="0.8" />
            </linearGradient>
          ))}
          <filter id="nrglow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {top.map((r, i) => {
          const cy = 14 + i * ROW + 35;
          const n = 4 + Math.round(((r.lift || 0) / maxLift) * 6);
          const dim = hi !== null && hi !== i;
          return (
            <g key={`f${i}`} className={`nr-fibres ${dim ? 'is-dim' : ''}`} filter="url(#nrglow)">
              {Array.from({ length: n }).map((_, k) => {
                const y0 = cy - 26 + (52 * k) / Math.max(n - 1, 1);
                const bend = (k - n / 2) * 9;
                const d = `M${LX} ${y0} C ${LX + 150} ${y0 + bend}, ${RX - 170} ${cy - bend}, ${RX} ${cy}`;
                return (
                  <g key={k}>
                    <path d={d} fill="none" className="nr-base" stroke={`url(#nrg${i})`} />
                    <path d={d} fill="none" className="nr-pulse" stroke={RANK_HUES[i]} style={{ animationDuration: `${2.2 + ((k * 37) % 13) / 10}s`, animationDelay: `${-((k * 53) % 20) / 10}s` }} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {top.map((r, i) => {
          const y = 14 + i * ROW;
          const cy = y + 35;
          const ante = (r.antecedents || []).map(title).join(' + ');
          const cons = (r.consequents || []).map(title).join(' + ');
          const conf = Math.round((r.confidence || 0) * 100);
          const C = 2 * Math.PI * 22;
          return (
            <g key={`t${i}`} className={`nr-row ${hi === i ? 'is-hi' : ''}`} style={{ '--rh': RANK_HUES[i], animationDelay: `${i * 120}ms` }}
               onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}>
              <rect x="10" y={y} width={LX - 10} height="70" rx="12" className="nr-tile" fill="#0a1432" />
              <rect x="10" y={y} width="62" height="70" rx="12" className="nr-badge" fill="none" />
              <text x="41" y={y + 47} className="nr-letter">{String.fromCharCode(65 + i)}</text>
              <text x="84" y={y + 26} className="nr-t1">{short(ante, 22)}</text>
              <text x="84" y={y + 46} className="nr-t2">{`→ ${short(cons, 20)}`}</text>
              <text x="84" y={y + 62} className="nr-t3">{`RANK ${i + 1} · LIFT ${(r.lift || 0).toFixed(1)}×`}</text>
              <circle cx={RX + 24} cy={cy} r="22" className="nr-ring-bg" fill="#0a1432" />
              <circle cx={RX + 24} cy={cy} r="22" className="nr-ring" fill="none" strokeDasharray={`${(C * conf) / 100} ${C}`} transform={`rotate(-90 ${RX + 24} ${cy})`} />
              <text x={RX + 24} y={cy + 5} className="nr-pct">{conf}%</text>
              <text x={RX + 58} y={cy - 6} className="nr-o1">{`${conf}% also buy`}</text>
              <text x={RX + 58} y={cy + 13} className="nr-o2">{short(cons, 30)}</text>
            </g>
          );
        })}
      </svg>
      <div className="nr-floor" aria-hidden="true"><span>BASKETS → PATTERNS → RULES → RANKING</span></div>
    </div>
  );
}

/* ---------- Generic neon ranking with light fibres (categories etc.) ---------- */
const FR_HUES = ['#22e3ff', '#2df5c4', '#ff4fd8', '#a78bfa', '#ffb020', '#5b8cff', '#ff6b6b', '#7dffb0'];
export function FibreRank({ items = [], unit = '', caption = 'DATA â†’ SHARE â†’ RANKING' }) {
  const [hi, setHi] = useState(null);
  if (!items.length) return null;
  const n = items.length; const ROW = 66; const H = n * ROW + 10; const W = 560; const LX = 200; const RX = 400;
  const maxV = Math.max(...items.map(i => i.value), 1);
  return (
    <div className="fr">
      <svg viewBox={`0 0 ${W} ${H}`} className="fr-svg" role="img" aria-label="Ranking">
        <defs>
          <filter id="frglow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {items.map((it, i) => {
          const cy = 8 + i * ROW + 28; const hue = FR_HUES[i % FR_HUES.length];
          const strands = 3 + Math.round((it.value / maxV) * 7);
          return (
            <g key={`f${i}`} className={`fr-fibres ${hi !== null && hi !== i ? 'is-dim' : ''}`} filter="url(#frglow)">
              {Array.from({ length: strands }).map((_, k) => {
                const y0 = cy - 20 + (40 * k) / Math.max(strands - 1, 1); const bend = (k - strands / 2) * 7;
                const d = `M${LX} ${y0} C ${LX + 90} ${y0 + bend}, ${RX - 110} ${cy - bend}, ${RX} ${cy}`;
                return (
                  <g key={k}>
                    <path d={d} fill="none" stroke={hue} className="fr-base" />
                    <path d={d} fill="none" stroke={hue} className="fr-pulse" style={{ animationDuration: `${1.8 + ((k * 37) % 13) / 10}s`, animationDelay: `${-((k * 53) % 20) / 10}s` }} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {items.map((it, i) => {
          const y = 8 + i * ROW; const cy = y + 28; const hue = FR_HUES[i % FR_HUES.length];
          const C = 2 * Math.PI * 19; const pct = Math.round(it.pct);
          return (
            <g key={`t${i}`} className={`fr-row ${hi === i ? 'is-hi' : ''}`} style={{ '--rh': hue, animationDelay: `${i * 90}ms` }}
               onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}>
              <rect x="4" y={y} width={LX - 4} height="56" rx="10" className="fr-tile" fill="#0a1432" stroke={hue} />
              <rect x="4" y={y} width="46" height="56" rx="10" className="fr-badge" fill="none" stroke={hue} />
              <text x="27" y={y + 37} className="fr-letter" fill={hue}>{String.fromCharCode(65 + i)}</text>
              <text x="60" y={y + 24} className="fr-t1">{it.label.length > 17 ? `${it.label.slice(0, 16)}â€¦` : it.label}</text>
              <text x="60" y={y + 43} className="fr-t2" fill={hue}>{`RANK ${i + 1}`}</text>
              <circle cx={RX + 22} cy={cy} r="19" className="fr-ring-bg" fill="#0a1432" />
              <circle cx={RX + 22} cy={cy} r="19" fill="none" stroke={hue} className="fr-ring" strokeDasharray={`${(C * pct) / 100} ${C}`} transform={`rotate(-90 ${RX + 22} ${cy})`} />
              <text x={RX + 22} y={cy + 4} className="fr-pct">{pct}%</text>
              <text x={RX + 50} y={cy - 3} className="fr-o1" fill={hue}>{`${pct}% share`}</text>
              <text x={RX + 50} y={cy + 13} className="fr-o2">{`${it.display ?? it.value.toLocaleString()}${unit}`}</text>
            </g>
          );
        })}
      </svg>
      <div className="nr-floor fr-floor" aria-hidden="true"><span>{caption}</span></div>
    </div>
  );
}
