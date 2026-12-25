import { useEffect, useState } from 'react';
import { CardFx, rarityOf, tilt } from './Premium';
import { categoryOf } from './RecommendationVisuals';

const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/* The five signals the HRE blends (keys match the backend's "signals" object) */
export const SIGNALS = [
  { key: 'item_cf', label: 'Item-CF', icon: '🔗', color: 'var(--c-teal)', desc: 'Products often bought in the same basket' },
  { key: 'arm', label: 'ARM rules', icon: '📜', color: 'var(--c-sky)', desc: 'Association rules whose IF side is in the cart' },
  { key: 'svd_mf', label: 'SVD taste', icon: '🧬', color: 'var(--c-violet)', desc: 'Hidden "taste" factors from customer histories' },
  { key: 'popularity', label: 'Popularity', icon: '🔥', color: 'var(--c-amber)', desc: 'Overall best sellers' },
  { key: 'ranker', label: 'Tree ranker', icon: '🌲', color: 'var(--c-pink)', desc: 'Gradient-boosted model that re-ranks candidates' },
];

const STEPS = ['Encode the cart', 'Item-CF neighbours', 'Fire ARM rules', 'SVD taste match', 'Popularity prior', 'Tree re-ranking', 'Fuse & rank'];

/* ───────────────────────── weights strip ───────────────────────── */

export function WeightsStrip({ hre }) {
  if (!hre?.weights) return null;
  const w = hre.weights;
  const vals = { item_cf: w.item_cf, arm: w.arm, svd_mf: w.svd_mf, popularity: w.popularity, ranker: w.ranker };
  const max = Math.max(...Object.values(vals), 0.0001);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {SIGNALS.map(s => (
        <div key={s.key} className="fuse-weight" style={{ '--c': s.color }} title={s.desc}>
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-slate-300">{s.icon} {s.key === 'ranker' && hre.ranker ? hre.ranker : s.label}</span>
            <span className="font-mono font-bold text-white">{(vals[s.key] ?? 0).toFixed(2)}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="rec-meter-fill h-full rounded-full" style={{ width: `${((vals[s.key] ?? 0) / max) * 100}%`, background: s.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* Holographic fusion reactor: five signal nodes (gauge = learned weight) stream energy into the HRE core */
const SIG_HEX = { item_cf: '#3fe0cb', arm: '#6ccbff', svd_mf: '#c8b6ff', popularity: '#ffc14d', ranker: '#ff5fa8' };
const SIG_CODE = { item_cf: 'CF', arm: 'ARM', svd_mf: 'SVD', popularity: 'POP', ranker: 'XGB' };
const RX = { cx: 500, cy: 160 };
const NODE_AT = { item_cf: [150, 92], arm: [150, 236], svd_mf: [500, 318], popularity: [850, 236], ranker: [850, 92] };
const GAUGE_R = 31, GAUGE_C = 2 * Math.PI * GAUGE_R;
const hexPts = (cx, cy, r) => Array.from({ length: 6 }, (_, k) => {
  const a = (Math.PI / 3) * k - Math.PI / 6;
  return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

export function WeightsReactor({ hre }) {
  if (!hre?.weights) return null;
  const w = hre.weights;
  const vals = { item_cf: w.item_cf, arm: w.arm, svd_mf: w.svd_mf, popularity: w.popularity, ranker: w.ranker };
  const max = Math.max(...Object.values(vals).map(v => v || 0), 0.0001);
  const total = Object.values(vals).reduce((a, v) => a + (v || 0), 0);
  const live = SIGNALS.filter(s => (vals[s.key] || 0) > 0).length;
  const lead = SIGNALS.reduce((b, s) => ((vals[s.key] || 0) > (vals[b.key] || 0) ? s : b), SIGNALS[0]);
  const beam = key => {
    const [x, y] = NODE_AT[key];
    const mx = (x + RX.cx) / 2, my = (y + RX.cy) / 2 + (key === 'svd_mf' ? 0 : (y < RX.cy ? -28 : 28));
    return `M${x},${y} Q${mx},${my} ${RX.cx},${RX.cy}`;
  };

  return (
    <div className="hxr" role="img" aria-label={`HRE weights: ${SIGNALS.map(s => `${s.label} ${(vals[s.key] ?? 0).toFixed(2)}`).join(', ')}`}>
      <span className="hxr-corner tl" /><span className="hxr-corner tr" /><span className="hxr-corner bl" /><span className="hxr-corner br" />
      <svg className="hxr-svg" viewBox="0 0 1000 380" preserveAspectRatio="xMidYMid meet">
        <defs>
          <filter id="hxrGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="hxrSoft" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="14" /></filter>
          <radialGradient id="hxrCore" cx="40%" cy="38%" r="65%"><stop offset="0" stopColor="#ffffff" /><stop offset=".28" stopColor="#8ff7ff" /><stop offset=".62" stopColor="#3b6dff" /><stop offset="1" stopColor="#2a0f6e" /></radialGradient>
          <radialGradient id="hxrFloor" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#3fe0cb" stopOpacity=".35" /><stop offset="1" stopColor="#3fe0cb" stopOpacity="0" /></radialGradient>
          <pattern id="hxrHex" width="28" height="48.5" patternUnits="userSpaceOnUse" patternTransform="scale(1)">
            <path d="M14 0 L28 8.1 L28 24.2 L14 32.3 L0 24.2 L0 8.1 Z M14 32.3 L14 48.5" fill="none" stroke="rgba(108,203,255,.09)" strokeWidth="1" />
          </pattern>
          <linearGradient id="hxrSweep" x1="0" x2="1"><stop offset="0" stopColor="#3fe0cb" stopOpacity="0" /><stop offset=".7" stopColor="#3fe0cb" stopOpacity=".12" /><stop offset=".9" stopColor="#bff8ff" stopOpacity=".22" /><stop offset="1" stopColor="#3fe0cb" stopOpacity="0" /></linearGradient>
        </defs>

        {/* backdrop: hex mesh, sweep, HUD columns */}
        <rect width="1000" height="380" fill="url(#hxrHex)" />
        <rect className="hxr-sweep" x="-160" y="0" width="160" height="380" fill="url(#hxrSweep)" />
        <g className="hxr-hud">
          <text x="22" y="24">HRE.FUSION // WEIGHT MATRIX</text>
          <text x="978" y="24" textAnchor="end">{`SIGNALS ONLINE ${live}/5`}</text>
          <text x="22" y="368">{`Σw ${total.toFixed(2)} · LEAD ${SIG_CODE[lead.key]}`}</text>
          <text x="978" y="368" textAnchor="end">VALIDATION-TUNED · LIVE MODEL</text>
        </g>

        {/* floor ellipse under the core */}
        <ellipse cx={RX.cx} cy={RX.cy + 92} rx="190" ry="34" fill="url(#hxrFloor)" />
        <ellipse className="hxr-floor-ring" cx={RX.cx} cy={RX.cy + 92} rx="150" ry="26" fill="none" stroke="#3fe0cb" strokeOpacity=".5" strokeDasharray="4 7" />

        {/* energy beams */}
        {SIGNALS.map((s, i) => {
          const v = vals[s.key] || 0, pct = v / max, c = SIG_HEX[s.key], d = beam(s.key);
          const off = v <= 0;
          return (
            <g key={`b-${s.key}`} className={off ? 'hxr-beam is-off' : 'hxr-beam'}>
              <path d={d} fill="none" stroke={c} strokeOpacity={off ? 0.25 : 0.22} strokeWidth={off ? 1 : 6 + pct * 10} filter={off ? undefined : 'url(#hxrSoft)'} />
              <path id={`hxrP-${s.key}`} d={d} fill="none" stroke={c} strokeWidth={off ? 1.2 : 1.5 + pct * 3.5} strokeDasharray={off ? '3 7' : '10 8'} strokeLinecap="round" opacity={off ? 0.45 : 0.95} filter={off ? undefined : 'url(#hxrGlow)'}>
                {!off && <animate attributeName="stroke-dashoffset" from="0" to="-36" dur={`${1.4 - pct * 0.6}s`} repeatCount="indefinite" />}
              </path>
              {!off && Array.from({ length: 1 + Math.round(pct * 3) }, (_, k) => (
                <circle key={k} r={2.4 + pct * 2.4} fill="#fff" filter="url(#hxrGlow)">
                  <animateMotion dur={`${2.4 - pct * 0.9}s`} begin={`${(k / (1 + Math.round(pct * 3))) * (2.4 - pct * 0.9) + i * 0.15}s`} repeatCount="indefinite" path={d} />
                </circle>
              ))}
            </g>
          );
        })}

        {/* fusion core */}
        <g className="hxr-core">
          <circle cx={RX.cx} cy={RX.cy} r="96" fill="#3b6dff" opacity=".18" filter="url(#hxrSoft)" />
          <circle cx={RX.cx} cy={RX.cy} r="86" fill="none" stroke="#6ccbff" strokeOpacity=".55" strokeWidth="1.2" strokeDasharray="2 6">
            <animateTransform attributeName="transform" type="rotate" from={`0 ${RX.cx} ${RX.cy}`} to={`360 ${RX.cx} ${RX.cy}`} dur="40s" repeatCount="indefinite" />
          </circle>
          <circle cx={RX.cx} cy={RX.cy} r="74" fill="none" stroke="#3fe0cb" strokeWidth="2.5" strokeDasharray="70 22 18 22" filter="url(#hxrGlow)">
            <animateTransform attributeName="transform" type="rotate" from={`360 ${RX.cx} ${RX.cy}`} to={`0 ${RX.cx} ${RX.cy}`} dur="16s" repeatCount="indefinite" />
          </circle>
          <circle cx={RX.cx} cy={RX.cy} r="63" fill="none" stroke="#c8b6ff" strokeOpacity=".7" strokeWidth="6" strokeDasharray="1.5 5">
            <animateTransform attributeName="transform" type="rotate" from={`0 ${RX.cx} ${RX.cy}`} to={`360 ${RX.cx} ${RX.cy}`} dur="24s" repeatCount="indefinite" />
          </circle>
          {/* tilted electron orbits */}
          {[[-28, '#3fe0cb', 3.2], [32, '#ff5fa8', 4.1], [88, '#ffc14d', 5.3]].map(([rot, c, dur], k) => {
            const p = `M${RX.cx - 58},${RX.cy} a58,18 0 1,0 116,0 a58,18 0 1,0 -116,0`;
            return (
              <g key={k} transform={`rotate(${rot} ${RX.cx} ${RX.cy})`}>
                <path d={p} fill="none" stroke={c} strokeOpacity=".45" strokeWidth="1" />
                <circle r="3.6" fill={c} filter="url(#hxrGlow)"><animateMotion dur={`${dur}s`} repeatCount="indefinite" path={p} /></circle>
              </g>
            );
          })}
          <circle cx={RX.cx} cy={RX.cy} r="40" fill="url(#hxrCore)" filter="url(#hxrGlow)">
            <animate attributeName="r" values="38;43;38" dur="2.4s" repeatCount="indefinite" />
          </circle>
          <circle cx={RX.cx} cy={RX.cy} r="40" fill="none" stroke="#fff" strokeOpacity=".7">
            <animate attributeName="r" values="40;92" dur="2.4s" repeatCount="indefinite" />
            <animate attributeName="stroke-opacity" values=".7;0" dur="2.4s" repeatCount="indefinite" />
          </circle>
          <text className="hxr-core-t" x={RX.cx} y={RX.cy - 2} textAnchor="middle">HRE</text>
          <text className="hxr-core-s" x={RX.cx} y={RX.cy + 14} textAnchor="middle">{`Σ ${total.toFixed(2)}`}</text>
        </g>

        {/* signal nodes */}
        {SIGNALS.map((s, i) => {
          const v = vals[s.key] || 0, pct = v / max, c = SIG_HEX[s.key], [x, y] = NODE_AT[s.key];
          const off = v <= 0, share = Math.round((v / (total || 1)) * 100);
          const left = x < RX.cx, bottom = s.key === 'svd_mf';
          const lx = bottom ? x + 52 : left ? x - 50 : x + 50, anchor = bottom || !left ? 'start' : 'end';
          const ly = bottom ? y - 6 : y - 8;
          return (
            <g key={`n-${s.key}`} className={`hxr-node ${off ? 'is-off' : ''}`} data-sfx="data" style={{ '--c': c, '--i': i }}>
              <title>{`${s.label}: weight ${v.toFixed(2)}. ${s.desc}`}</title>
              <circle cx={x} cy={y} r="44" fill={c} opacity={off ? 0.05 : 0.14 + pct * 0.14} filter="url(#hxrSoft)" />
              <circle cx={x} cy={y} r="40" fill="none" stroke={c} strokeOpacity=".5" strokeDasharray="1 4" strokeWidth="2">
                <animateTransform attributeName="transform" type="rotate" from={`0 ${x} ${y}`} to={`${i % 2 ? -360 : 360} ${x} ${y}`} dur={`${14 + i * 3}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={x} cy={y} r={GAUGE_R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="4" />
              <circle className="hxr-gauge" cx={x} cy={y} r={GAUGE_R} fill="none" stroke={c} strokeWidth="4" strokeLinecap="round"
                      strokeDasharray={`${(GAUGE_C * Math.max(pct, off ? 0 : 0.04)).toFixed(1)} ${GAUGE_C.toFixed(1)}`}
                      transform={`rotate(-90 ${x} ${y})`} filter="url(#hxrGlow)" style={{ '--len': GAUGE_C.toFixed(1) }} />
              <polygon points={hexPts(x, y, 23)} fill="rgba(4,10,32,.88)" stroke={c} strokeWidth="1.4" strokeOpacity={off ? 0.5 : 1} />
              <text className="hxr-code" x={x} y={y + 4} textAnchor="middle" fill={c}>{SIG_CODE[s.key]}</text>
              {/* HUD label */}
              <line x1={left && !bottom ? x - 34 : x + 34} y1={y} x2={left && !bottom ? lx + 4 : lx - 4} y2={y} stroke={c} strokeOpacity=".6" strokeWidth="1" />
              <text className="hxr-name" x={lx} y={ly} textAnchor={anchor}>{s.key === 'ranker' && hre.ranker ? hre.ranker : s.label}</text>
              <text className="hxr-val" x={lx} y={ly + 22} textAnchor={anchor} fill={off ? '#9fb0d6' : c}>{v.toFixed(2)}</text>
              <text className="hxr-share" x={lx} y={ly + 36} textAnchor={anchor} fill={off ? '#9fb0d6' : '#cfe0ff'}>{off ? 'STANDBY' :`${share}% OF MIX`}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ───────────────────────── fusion animation ───────────────────────── */

export function FusionAnimation({ product, hre }) {
  const [step, setStep] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 520);
    const t2 = setTimeout(() => setSlow(true), 7000);
    return () => { clearInterval(t); clearTimeout(t2); };
  }, []);

  const w = hre?.weights || {};
  const active = i => step >= i + 1;  // signal i lights up at step i+1
  const ys = [40, 90, 140, 190, 240];
  const core = { x: 420, y: 140 };
  const path = y => `M150,${y} C280,${y} 300,${core.y} ${core.x - 46},${core.y}`;

  return (
    <div className="rec-stage !min-h-[26rem]" role="status" aria-live="polite">
      <svg viewBox="0 0 640 280" className="w-full max-w-3xl" aria-hidden="true">
        <defs>
          <radialGradient id="coreGlow">
            <stop offset="0" stopColor="var(--c-teal)" stopOpacity="0.9" />
            <stop offset="0.55" stopColor="var(--c-teal)" stopOpacity="0.35" />
            <stop offset="1" stopColor="var(--c-teal)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {SIGNALS.map((s, i) => {
          const unused = hre?.weights && (w[s.key] ?? 0) === 0;  // weight 0 → contributes nothing
          return (
          <g key={s.key} className={`fuse-source ${active(i) && !unused ? 'is-on' : ''} ${unused ? 'is-unused' : ''}`} style={{ '--c': s.color }}>
            <path d={path(ys[i])} className="fuse-path" />
            {active(i) && !unused && [0, 1, 2].map(k => (
              <circle key={k} r={3.2 + Math.min(3, (w[s.key] ?? 0.5) * 1.2)} className="fuse-particle">
                <animateMotion dur={`${1.5 - i * 0.07}s`} begin={`${k * 0.5}s`} repeatCount="indefinite" path={path(ys[i])} />
              </circle>
            ))}
            <rect x="12" y={ys[i] - 19} width="138" height="38" rx="11" className="fuse-chip" />
            <text x="26" y={ys[i] + 5} className="fuse-icon">{s.icon}</text>
            <text x="50" y={ys[i] - 1} className="fuse-label">{s.label}</text>
            <text x="50" y={ys[i] + 12} className="fuse-sub">{unused ? 'weight 0 · not used' : `weight ${(w[s.key] ?? 0).toFixed(2)}`}</text>
          </g>
          );
        })}

        {/* fusion core */}
        <circle cx={core.x} cy={core.y} r="78" fill="url(#coreGlow)" className="fuse-glow" />
        <circle cx={core.x} cy={core.y} r="46" className="fuse-core" />
        <circle cx={core.x} cy={core.y} r="58" className="fuse-orbit" />
        <text x={core.x} y={core.y - 4} className="fuse-core-text">HRE</text>
        <text x={core.x} y={core.y + 13} className="fuse-core-sub">fusion</text>

        {/* output */}
        <path d={`M${core.x + 50},${core.y} L600,${core.y}`} className={`fuse-out ${step >= STEPS.length - 1 ? 'is-on' : ''}`} />
        <text x="600" y={core.y - 12} className="fuse-sub" textAnchor="end">top picks</text>
      </svg>

      <p className="mt-1 text-sm font-medium text-white">
        Fusing 5 signals for <span className="text-teal-300">{titleCase(product)}</span><span className="rec-dots"><i>.</i><i>.</i><i>.</i></span>
      </p>
      <ol className="mt-4 flex flex-wrap justify-center gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={`rec-step ${i < step ? 'is-done' : ''} ${i === step ? 'is-active' : ''}`}>
            <span className="rec-step-dot">{i < step ? '✓' : i + 1}</span>{s}
          </li>
        ))}
      </ol>
      {slow && (
        <p className="fade-in mt-4 max-w-md text-center text-xs text-amber-300">
          First run after a restart: the engine is loading the dataset and building its model. This happens once and can take a minute or two.
        </p>
      )}
    </div>
  );
}

/* ───────────────────────── result card with signal breakdown ───────────────────────── */

export function FusionCard({ rec, rank, maxScore, delay }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  const cat = categoryOf(rec.product);
  const sig = rec.signals || {};
  const total = SIGNALS.reduce((a, s) => a + Math.max(0, sig[s.key] || 0), 0) || 1;
  const fromRule = rec.reason?.toLowerCase().includes('association rule');
  const top = SIGNALS.filter(s => (sig[s.key] || 0) > 0).sort((a, b) => sig[b.key] - sig[a.key])[0];

  return (
    <article className={`rec-card gcard r-${rarityOf(rank)[0]}`} style={{ animationDelay: `${delay}ms`, '--accent': 'var(--c-teal)' }} {...tilt}>
      <CardFx rank={rank} />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`rec-rank ${rank === 1 ? 'is-top' : ''}`}>#{rank}</span>
          <span className="rec-cat" aria-hidden="true">{cat.icon}</span>
        </div>
        <div className="text-right">
          <p className="font-mono text-lg font-bold text-white">{(rec.score || 0).toFixed(3)}</p>
          <p className="text-[11.5px] uppercase tracking-wider text-slate-500">fusion score</p>
        </div>
      </div>

      <h4 className="mt-3 line-clamp-2 min-h-[2.75rem] text-[15px] font-semibold leading-snug text-white" title={rec.product}>{titleCase(rec.product)}</h4>

      {/* score relative to the best pick */}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="rec-meter-fill h-full rounded-full bg-gradient-to-r from-teal-600 to-teal-300"
             style={{ width: on ? `${Math.min(100, ((rec.score || 0) / maxScore) * 100)}%` : 0 }} />
      </div>

      {/* stacked contribution bar */}
      <p className="mt-4 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">Why: signal contributions</p>
      <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-white/[0.04]">
        {SIGNALS.map(s => {
          const v = Math.max(0, sig[s.key] || 0);
          return v > 0 ? (
            <div key={s.key} className="fuse-seg" title={`${s.label}: ${v.toFixed(3)}`}
                 style={{ width: on ? `${(v / total) * 100}%` : 0, background: s.color }} />
          ) : null;
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {SIGNALS.filter(s => (sig[s.key] || 0) > 0).map(s => (
          <span key={s.key} className="flex items-center gap-1 text-[12px] text-slate-400">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label} {Math.round(((sig[s.key] || 0) / total) * 100)}%
          </span>
        ))}
      </div>

      <p className="mt-4 flex items-start gap-2 border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-400">
        <span aria-hidden="true">{fromRule ? '📜' : top?.icon || '✨'}</span>
        <span>{fromRule ? rec.reason : top ? `Mostly driven by ${top.label.toLowerCase()}: ${top.desc.toLowerCase()}.` : rec.reason}</span>
      </p>
    </article>
  );
}
