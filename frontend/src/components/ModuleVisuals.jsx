import { useState } from 'react';
import Glyph from './Glyph';
import CircuitBoard from './CircuitBoard';

/*
 * Animated "explainer" visuals for the Upload, Recommendations, Hybrid and Evaluation pages.
 * Each one only displays data the page already has; none of them changes how a module works.
 * Colours come from CSS variables (.mv-*) so every visual has a dark and a light version.
 */

const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const short = (s, n) => { const t = titleCase(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/* Isometric box: front, side, top faces. Height grows from the floor (animated in CSS). */
function Box({ x, y, w, h, d = w * 0.5, hue, on, delay, children, ...rest }) {
  const dy = d * 0.55;
  return (
    <g className={`mv-box ${on ? 'is-on' : ''}`} style={{ '--d': `${delay}ms`, '--hue': hue }} {...rest}>
      <polygon className="mv-side" points={`${x + w},${y - h} ${x + w + d},${y - h - dy} ${x + w + d},${y - dy} ${x + w},${y}`} />
      <rect className="mv-front" x={x} y={y - h} width={w} height={h} />
      <polygon className="mv-top" points={`${x},${y - h} ${x + d},${y - h - dy} ${x + w + d},${y - h - dy} ${x + w},${y - h}`} />
      {children}
    </g>
  );
}

/* ---------- Upload: glass nodes standing on a live 3D circuit board ---------- */
const STATIONS = [
  ['file', 'Your CSV', 'Sales records'],
  ['upload', 'Upload', 'Sent securely'],
  ['database', 'Save', 'Checked & stored'],
  ['filter', 'Clean', 'Bad rows removed'],
  ['basket', 'Baskets', 'One per invoice'],
  ['chip', 'Mine rules', 'Next: Analyze'],
];

export function DataRoad({ step = -1, hasFile = false, done = false }) {
  const lit = done ? 6 : step >= 0 ? Math.min(5, step + 2) : hasFile ? 1 : 0;
  const pct = lit <= 1 ? 0 : ((lit - 1) / (STATIONS.length - 1)) * 100;
  return (
    <div className="dp3">
      <div className="dp3-floor" aria-hidden="true"><CircuitBoard variant="stage" /></div>
      <div className="dp3-fog" aria-hidden="true" />
      <div className="dp3-head">
        <span className="dp-led" /> DATA PIPELINE
        <span className="dp-state">{done ? 'READY TO MINE' : step >= 0 ? 'PROCESSING' : hasFile ? 'FILE LOADED' : 'AWAITING FILE'}</span>
      </div>
      <div className="dp3-row">
        <div className="dp3-bus" aria-hidden="true"><span className="dp3-bus-fill" style={{ width: `${pct}%` }} /><i /><i /><i /></div>
        {STATIONS.map(([icon, label, sub], i) => {
          const on = i < lit; const next = i === lit && !done;
          return (
            <div key={label} className={`dp3-node ${on ? 'is-on' : ''} ${next ? 'is-next' : ''}`} style={{ '--d': `${i * 0.35}s` }}>
              <div className="dp3-cube">
                <span className="dp3-face f-front"><Glyph name={icon} size={26} /></span>
                <span className="dp3-face f-top" /><span className="dp3-face f-side" />
              </div>
              <span className="dp3-beam" aria-hidden="true" />
              <span className="dp3-pad" aria-hidden="true" />
              <b className="dp3-label">{label}</b>
              <small className="dp3-sub">{sub}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── Recommendations: holographic platform with glass energy capsules ───────────── */
const RR_COLORS = ['#ff4f8b', '#ff7ad9', '#c084fc', '#8b7bff', '#5aa8ff', '#3fe0cb', '#7af59b', '#ffc14d', '#ff9a5a'];
export function RecRadar({ product, items = [], title = 'Recommendation radar' }) {
  const [hover, setHover] = useState(null);
  const cx = 450, cy = 310, rx = 370, ry = 92;
  const n = items.length;
  const blocks = items.map((it, i) => {
    const a = ((n === 1 ? 270 : 205 + (i * 360) / n) % 360) * (Math.PI / 180);
    const k = 0.74;
    const v = Math.max(0, Math.min(1, it.value || 0));
    return { ...it, i, v, c: RR_COLORS[i % RR_COLORS.length], x: cx + rx * k * Math.cos(a), y: cy + ry * k * Math.sin(a), h: 46 + v * 120 };
  }).sort((a, b) => a.y - b.y);  // draw back to front
  const curI = hover ?? 0;
  const cur = items[curI];
  const curC = RR_COLORS[curI % RR_COLORS.length];
  const arc = b => `M${cx},${cy} Q${(cx + b.x) / 2},${Math.min(cy, b.y) - 70} ${b.x},${b.y}`;
  return (
    <div className="mv-panel rr-panel">
      <div className="mv-head"><span className="mv-dot" /> {title} <span className="mv-tag">{n} found</span></div>
      {cur && (
        <div className="rr-read" style={{ '--c': curC }} aria-live="polite">
          <span className="rr-read-k">{`MATCH #${curI + 1}`}</span>
          <span className="rr-read-n">{short(cur.name, 48)}</span>
          <span className="rr-read-v">{cur.label}</span>
          <span className="rr-read-bar"><i style={{ width: `${Math.max(4, Math.min(100, (cur.value || 0) * 100))}%` }} /></span>
        </div>
      )}
      <svg viewBox="0 0 900 462" className="rr-svg w-full" role="img" aria-label={`Products recommended with ${titleCase(product)}`}>
        <defs>
          <filter id="rrGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="rrBlur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="10" /></filter>
          <radialGradient id="rrDial" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#3b6dff" stopOpacity=".42" /><stop offset=".6" stopColor="#1b2a7a" stopOpacity=".28" /><stop offset="1" stopColor="#0a0f2e" stopOpacity="0" /></radialGradient>
          <linearGradient id="rrPillar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#8ff7ff" stopOpacity=".75" /><stop offset="1" stopColor="#8ff7ff" stopOpacity="0" /></linearGradient>
          <radialGradient id="rrOrb" cx="38%" cy="35%" r="65%"><stop offset="0" stopColor="#fff" /><stop offset=".35" stopColor="#8ff7ff" /><stop offset=".75" stopColor="#3b6dff" /><stop offset="1" stopColor="#24106a" /></radialGradient>
          <pattern id="rrHex" width="26" height="45" patternUnits="userSpaceOnUse">
            <path d="M13 0 L26 7.5 L26 22.5 L13 30 L0 22.5 L0 7.5 Z M13 30 L13 45" fill="none" stroke="rgba(108,203,255,.08)" />
          </pattern>
          {blocks.map(b => (
            <linearGradient key={b.i} id={`rrG${b.i}`} x1="0" x2="1">
              <stop offset="0" stopColor={b.c} stopOpacity=".55" /><stop offset=".3" stopColor={b.c} stopOpacity=".12" />
              <stop offset=".55" stopColor="#ffffff" stopOpacity=".16" /><stop offset="1" stopColor={b.c} stopOpacity=".5" />
            </linearGradient>
          ))}
        </defs>

        <rect width="900" height="462" fill="url(#rrHex)" />
        <g className="rr-hud">
          <text x="880" y="22" textAnchor="end">{`HOLO-SCAN · ${n} MATCHES LOCKED`}</text>
          <text x="880" y="455" textAnchor="end">{'RANK = SIGNAL STRENGTH · TALLER = STRONGER'}</text>
        </g>

        {/* platform */}
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#rrDial)" />
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="#5aa8ff" strokeWidth="2.5" strokeOpacity=".75" filter="url(#rrGlow)" />
        <ellipse cx={cx} cy={cy} rx={rx * 0.93} ry={ry * 0.93} fill="none" stroke="#8ff7ff" strokeWidth="5" strokeOpacity=".55" strokeDasharray="26 10 4 10">
          <animate attributeName="stroke-dashoffset" from="0" to="-400" dur="14s" repeatCount="indefinite" />
        </ellipse>
        {[0.74, 0.52, 0.3].map((k, j) => (
          <ellipse key={k} cx={cx} cy={cy} rx={rx * k} ry={ry * k} fill="none" stroke="#6ccbff" strokeOpacity={0.35 - j * 0.06} strokeDasharray={j === 1 ? '3 6' : undefined}>
            {j === 1 && <animate attributeName="stroke-dashoffset" from="0" to="90" dur="6s" repeatCount="indefinite" />}
          </ellipse>
        ))}
        {Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * 2 * Math.PI, L = i % 6 === 0 ? 0.955 : 0.975; return <line key={i} x1={cx + rx * Math.cos(a)} y1={cy + ry * Math.sin(a)} x2={cx + rx * L * Math.cos(a)} y2={cy + ry * L * Math.sin(a)} stroke="#8ff7ff" strokeOpacity={i % 6 === 0 ? 0.9 : 0.4} strokeWidth={i % 6 === 0 ? 2 : 1} />; })}
        <g transform={`translate(${cx} ${cy}) scale(1 ${ry / rx})`}>
          <g><path d={`M0,0 L${rx * 0.92},0 A${rx * 0.92},${rx * 0.92} 0 0 1 ${rx * 0.92 * Math.cos(0.55)},${rx * 0.92 * Math.sin(0.55)} Z`} fill="#3fe0cb" opacity=".14" />
            <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="7s" repeatCount="indefinite" /></g>
        </g>

        {/* energy arcs from the selected product out to each match */}
        {blocks.map(b => (
          <g key={`a${b.i}`} opacity={hover === null || hover === b.i ? 1 : 0.35}>
            <path d={arc(b)} fill="none" stroke={b.c} strokeWidth={1.5 + b.v * 2.5} strokeOpacity=".9" strokeDasharray="8 7" filter="url(#rrGlow)">
              <animate attributeName="stroke-dashoffset" from="30" to="0" dur="1.1s" repeatCount="indefinite" />
            </path>
            <circle r="3.4" fill="#fff" filter="url(#rrGlow)"><animateMotion dur={`${2.6 - b.v}s`} begin={`${b.i * 0.25}s`} repeatCount="indefinite" path={arc(b)} /></circle>
          </g>
        ))}

        {/* centre hologram: the selected product */}
        <g className="rr-core">
          <ellipse cx={cx} cy={cy} rx="62" ry="17" fill="#3fe0cb" opacity=".35" filter="url(#rrBlur)" />
          <ellipse cx={cx} cy={cy} rx="46" ry="12" fill="none" stroke="#8ff7ff" strokeWidth="2" filter="url(#rrGlow)" />
          <ellipse cx={cx} cy={cy} rx="30" ry="8" fill="none" stroke="#fff" strokeOpacity=".8">
            <animate attributeName="rx" values="30;60;30" dur="2.6s" repeatCount="indefinite" /><animate attributeName="ry" values="8;16;8" dur="2.6s" repeatCount="indefinite" />
            <animate attributeName="stroke-opacity" values=".9;0;.9" dur="2.6s" repeatCount="indefinite" />
          </ellipse>
          <rect x={cx - 16} y={cy - 150} width="32" height="150" fill="url(#rrPillar)" opacity=".7" />
          <rect x={cx - 3} y={cy - 150} width="6" height="150" fill="url(#rrPillar)" />
          <g>
            <animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="3.2s" repeatCount="indefinite" />
            <circle cx={cx} cy={cy - 140} r="40" fill="#3b6dff" opacity=".35" filter="url(#rrBlur)" />
            <ellipse cx={cx} cy={cy - 140} rx="36" ry="11" fill="none" stroke="#3fe0cb" strokeWidth="2" strokeDasharray="30 12" filter="url(#rrGlow)">
              <animate attributeName="stroke-dashoffset" from="0" to="-84" dur="2.2s" repeatCount="indefinite" />
            </ellipse>
            <circle cx={cx} cy={cy - 140} r="20" fill="url(#rrOrb)" filter="url(#rrGlow)"><animate attributeName="r" values="19;22;19" dur="2s" repeatCount="indefinite" /></circle>
          </g>
        </g>

        {/* glass energy capsules */}
        {blocks.map(b => {
          const top = b.y - b.h, on = hover === b.i, w = 17;
          return (
            <g key={b.i} className={`rr-cap ${on ? 'is-on' : ''}`} data-sfx="select" style={{ '--d': `${200 + b.i * 140}ms` }}
               onMouseEnter={() => setHover(b.i)} onMouseLeave={() => setHover(null)}>
              <title>{`#${b.i + 1} ${b.name}: ${b.label}`}</title>
              <ellipse cx={b.x} cy={b.y} rx="38" ry="11" fill={b.c} opacity={on ? 0.55 : 0.32} filter="url(#rrBlur)" />
              <ellipse cx={b.x} cy={b.y} rx="24" ry="7" fill="none" stroke={b.c} strokeWidth="1.5">
                <animate attributeName="rx" values="20;40" dur="2s" begin={`${b.i * 0.3}s`} repeatCount="indefinite" />
                <animate attributeName="ry" values="6;12" dur="2s" begin={`${b.i * 0.3}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="1;0" dur="2s" begin={`${b.i * 0.3}s`} repeatCount="indefinite" />
              </ellipse>
              <g className="rr-body">
                <rect x={b.x - w} y={top} width={w * 2} height={b.h} fill={`url(#rrG${b.i})`} stroke={b.c} strokeOpacity=".85" />
                <rect x={b.x - 3} y={top + 6} width="6" height={b.h - 6} fill={b.c} opacity=".75" filter="url(#rrGlow)">
                  <animate attributeName="opacity" values=".45;.95;.45" dur="1.8s" repeatCount="indefinite" />
                </rect>
                {[0, 1, 2].map(k => (
                  <ellipse key={k} cx={b.x} rx={w - 2} ry="4.5" fill="none" stroke="#fff" strokeOpacity=".7">
                    <animate attributeName="cy" from={b.y} to={top} dur="2.4s" begin={`${k * 0.8}s`} repeatCount="indefinite" />
                    <animate attributeName="stroke-opacity" values="0;.8;0" dur="2.4s" begin={`${k * 0.8}s`} repeatCount="indefinite" />
                  </ellipse>
                ))}
                <ellipse cx={b.x} cy={b.y} rx={w} ry="5" fill="none" stroke={b.c} strokeOpacity=".9" />
                <ellipse cx={b.x} cy={top} rx={w} ry="5" fill={b.c} stroke="#fff" strokeOpacity=".8" filter="url(#rrGlow)" />
                <rect x={b.x - 1} y={top - 34} width="2" height="30" fill={b.c} opacity=".8" filter="url(#rrGlow)">
                  <animate attributeName="opacity" values=".3;1;.3" dur="1.6s" repeatCount="indefinite" />
                </rect>
              </g>
              <g className="rr-badge">
                <animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur={`${2.4 + b.i * 0.2}s`} repeatCount="indefinite" />
                <polygon points={[0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 3 * k - Math.PI / 2; return `${(b.x + 15 * Math.cos(a)).toFixed(1)},${(top - 52 + 15 * Math.sin(a)).toFixed(1)}`; }).join(' ')}
                         fill="rgba(4,10,32,.9)" stroke={b.c} strokeWidth="1.6" filter="url(#rrGlow)" />
                <text x={b.x} y={top - 48} textAnchor="middle" className="rr-rank" fill="#fff">{`#${b.i + 1}`}</text>
              </g>
            </g>
          );
        })}

        {/* product tag under the platform */}
        <g className="rr-tag">
          <rect x={cx - 170} y={cy + ry + 12} width="340" height="32" rx="6" fill="rgba(4,10,32,.85)" stroke="#3fe0cb" strokeOpacity=".8" />
          <path d={`M${cx - 170},${cy + ry + 22} v-10 h10 M${cx + 170},${cy + ry + 34} v10 h-10`} fill="none" stroke="#8ff7ff" strokeWidth="2" />
          <text x={cx} y={cy + ry + 33} textAnchor="middle" className="rr-tag-t">{short(product, 36)}</text>
        </g>

      </svg>
      <p className="mv-foot">Taller capsule = stronger match. The selected product is the hologram in the centre; hover a capsule to read it.</p>
    </div>
  );
}

/* ───────────── Evaluation: glass cube + holographic model towers ───────────── */
export function EvalHolo({ models = [], metric = 'ndcg@10', label = 'NDCG@10' }) {
  const [hover, setHover] = useState(null);
  const rows = [...models].sort((a, b) => (b[metric] || 0) - (a[metric] || 0));
  const hre = models.find(m => m.is_proposed);
  const max = Math.max(0.0001, ...rows.map(m => m[metric] || 0));
  const W = 620, BASE = 300, X0 = 40, slot = (W - 80) / Math.max(1, rows.length), bw = slot * 0.5;
  const pts = rows.map((m, i) => [X0 + i * slot + bw / 2 + bw * 0.25, BASE - ((m[metric] || 0) / max) * 200 - bw * 0.3]);
  const cur = rows[hover ?? rows.findIndex(m => m.is_proposed)] || rows[0];
  return (
    <div className="mv-panel">
      <div className="mv-head"><span className="mv-dot" /> Model arena · {label} <span className="mv-tag">{rows.length} models · same test carts</span></div>
      <div className="mv-eval">
        <div className="mv-cube-stage" aria-hidden="true">
          <div className="mv-cube">
            {['f', 'b', 'l', 'r', 't', 'd'].map(f => <span key={f} className={`mv-face is-${f}`} />)}
            <i className="mv-orb" />
          </div>
          <div className="mv-pad"><i /><i /></div>
          {hre && (
            <div className="mv-cube-card">
              <p>IntelliCommerce HRE</p>
              <b>{(hre[metric] || 0).toFixed(4)}</b>
              <small>{label} · rank #{rows.indexOf(hre) + 1} of {rows.length}</small>
            </div>
          )}
        </div>
        <svg viewBox={`0 0 ${W} 360`} className="w-full" role="img" aria-label={`${label} of every model`}>
          <polygon points={`${X0 - 20},${BASE} ${W - 30},${BASE} ${W - 4},${BASE + 30} ${X0 + 4},${BASE + 30}`} className="mv-floor" />
          {[0.25, 0.5, 0.75, 1].map(k => <line key={k} x1={X0} x2={W - 30} y1={BASE - 200 * k} y2={BASE - 200 * k} className="mv-gridline" />)}
          {rows.map((m, i) => {
            const v = m[metric] || 0, h = Math.max(3, (v / max) * 200), x = X0 + i * slot;
            const hue = m.is_proposed ? 172 : 230 - i * 14;
            return (
              <Box key={m.name} x={x} y={BASE} w={bw} h={h} hue={hue} on={m.is_proposed || hover === i} delay={i * 110}
                   onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <text x={x + bw / 2 + 6} y={BASE + 22} className="mv-xl">{m.name.replace(/\s*\(.*\)/, '').replace('IntelliCommerce ', '').slice(0, 10)}</text>
              </Box>
            );
          })}
          <polyline points={pts.map(p => p.join(',')).join(' ')} className="mv-trend" />
          {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4.5" className="mv-pt" style={{ '--d': `${900 + i * 90}ms` }} />)}
          {cur && (
            <g>
              <rect x={W - 250} y="8" width="230" height="54" rx="12" className="mv-bubble" />
              <text x={W - 236} y="30" className="mv-bubble-k">{cur.name}</text>
              <text x={W - 236} y="51" className="mv-bubble-v">{label} {(cur[metric] || 0).toFixed(4)} · hit@10 {((cur['hit@10'] || 0) * 100).toFixed(1)}%</text>
            </g>
          )}
        </svg>
      </div>
      <p className="mv-foot">Taller tower = better at putting the right products in the top 10. Teal tower = this project's hybrid engine. Hover a tower for its numbers.</p>
    </div>
  );
}
