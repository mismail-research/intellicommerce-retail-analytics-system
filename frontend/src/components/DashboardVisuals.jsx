import { useEffect, useMemo, useState } from 'react';
import Glyph from './Glyph';

/*
 * "Live AI view" for the Dashboard: four animated, holographic panels driven only by real data
 * (monthly sales, the mined association rules and the last mining run). Additive: nothing here
 * changes how the existing modules work.
 */

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const short = (s, n = 22) => { const t = titleCase(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const money = v => `£${Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v)}`;
const single = r => r.antecedents?.length === 1 && r.consequents?.length === 1;

/* ───────────── 1. Holographic 3D sales city ───────────── */
export function HoloSales({ trend = [] }) {
  const [hover, setHover] = useState(null);
  const W = 760, H = 330, X0 = 168, X1 = 690, BASE = 288, MAXH = 210;
  const n = trend.length || 1, slot = (X1 - X0) / n, bw = Math.max(6, slot * 0.56), dx = bw * 0.5, dy = bw * 0.32;
  const max = Math.max(1, ...trend.map(t => t.sales));
  const best = trend.reduce((b, t, i) => (t.sales > (trend[b]?.sales ?? -1) ? i : b), 0);
  const shown = hover ?? best;
  const cur = trend[shown], prev = trend[shown - 1];
  const change = cur && prev?.sales ? ((cur.sales - prev.sales) / prev.sales) * 100 : null;
  const feed = trend.slice().reverse();

  return (
    <div className="holo-panel">
      <div className="holo-head"><span className="holo-dot" /> Holographic sales · monthly revenue <span className="holo-tag">{trend.length} months</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="3D bar chart of monthly sales">
        <defs>
          <linearGradient id="holoFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5dfc" stopOpacity=".45" /><stop offset="1" stopColor="#6d5dfc" stopOpacity="0" /></linearGradient>
          <filter id="holoGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {/* readout column, scrolls like a terminal */}
        <rect x="6" y="18" width="146" height="262" rx="10" className="holo-glass" />
        <clipPath id="holoClip"><rect x="6" y="40" width="146" height="236" /></clipPath>
        <text x="18" y="34" className="holo-mono holo-dim">MONTH      REVENUE</text>
        <g clipPath="url(#holoClip)"><g className="holo-scroll" style={{ '--rows': feed.length }}>
          {[...feed, ...feed].map((t, i) => (
            <text key={i} x="18" y={56 + i * 19} className="holo-mono"><tspan className="hz-date">{t.date}</tspan><tspan x="92" className="hz-val">{money(t.sales)}</tspan></text>
          ))}
        </g></g>
        {/* floor grid */}
        <polygon points={`${X0 - 10},${BASE} ${X1 + dx},${BASE} ${X1 + dx + 18},${BASE + 26} ${X0 + 8},${BASE + 26}`} fill="url(#holoFloor)" />
        {Array.from({ length: 12 }, (_, i) => <line key={i} x1={X0 + (i * (X1 - X0)) / 11} y1={BASE} x2={X0 + 18 + (i * (X1 - X0)) / 11} y2={BASE + 26} className="holo-grid" />)}
        {[0.25, 0.5, 0.75, 1].map(k => (
          <g key={k}><line x1={X0} x2={X1 + dx} y1={BASE - MAXH * k} y2={BASE - MAXH * k} className="holo-grid" strokeDasharray="3 6" />
            <text x={X1 + dx + 4} y={BASE - MAXH * k + 4} className="holo-mono holo-dim" fontSize="10">{money(max * k)}</text></g>
        ))}
        {trend.map((t, i) => {
          const r = t.sales / max, h = Math.max(2, r * MAXH), x = X0 + i * slot + (slot - bw) / 2, y = BASE - h;
          const hue = (265 + r * 120) % 360, on = i === shown;
          return (
            <g key={t.date} className="holo-bar" style={{ '--d': `${i * 45}ms` }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x} y={BASE + 2} width={bw} height={h * 0.28} fill={`hsl(${hue} 90% 60%)`} opacity=".13" />
              <polygon points={`${x + bw},${y} ${x + bw + dx},${y - dy} ${x + bw + dx},${BASE - dy} ${x + bw},${BASE}`} fill={`hsl(${hue} 80% ${on ? 52 : 38}%)`} />
              <rect x={x} y={y} width={bw} height={h} fill={`hsl(${hue} 92% ${on ? 68 : 58}%)`} filter={on ? 'url(#holoGlow)' : undefined} />
              <polygon points={`${x},${y} ${x + dx},${y - dy} ${x + bw + dx},${y - dy} ${x + bw},${y}`} fill={`hsl(${hue} 100% ${on ? 85 : 74}%)`} />
              <rect x={x - 2} y={BASE - MAXH - 10} width={bw + dx + 4} height={MAXH + 20} fill="transparent" />
            </g>
          );
        })}
        {cur && (
          <g className="holo-readout">
            <rect x={X0} y="6" width="300" height="46" rx="9" className="holo-bubble" />
            <text x={X0 + 12} y="25" className="holo-mono holo-dim">{hover === null ? 'BEST MONTH' : 'MONTH'} · {cur.date}</text>
            <text x={X0 + 12} y="44" className="holo-big">{money(cur.sales)}
              {change !== null && <tspan dx="10" fontSize="13" className={change >= 0 ? 'hz-up' : 'hz-down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}% vs previous</tspan>}
            </text>
          </g>
        )}
      </svg>
      <p className="holo-foot">Hover a tower to read that month · colour runs from violet (low) to orange (high)</p>
    </div>
  );
}

/* ───────────── 2. Rule engine core (HUD) ───────────── */
function Arc({ r, value, color, delay }) {
  const c = 2 * Math.PI * r;
  return (
    <g transform="rotate(-90 180 180)">
      <circle cx="180" cy="180" r={r} className="hud-track" />
      <circle cx="180" cy="180" r={r} fill="none" style={{ stroke: color, color }} strokeWidth="7" strokeLinecap="round"
              strokeDasharray={c} className="hud-arc" style={{ '--off': c * (1 - Math.min(1, value)), '--c0': c, animationDelay: delay }} />
    </g>
  );
}

export function EngineCore({ arm = {}, rules = [], totalTransactions = 0, totalRules = 0 }) {
  const avgConf = rules.length ? rules.reduce((a, r) => a + r.confidence, 0) / rules.length : 0;
  const maxConf = rules.length ? Math.max(...rules.map(r => r.confidence)) : 0;
  const coverage = totalTransactions ? (arm.baskets_used || 0) / totalTransactions : 0;
  const gauges = [
    ['Average confidence', avgConf, 'var(--hz-g1)'],
    ['Strongest confidence', maxConf, 'var(--hz-g2)'],
    ['Baskets covered', coverage, 'var(--hz-g3)'],
  ];
  return (
    <div className="holo-panel">
      <div className="holo-head"><span className="holo-dot" /> Rule engine core <span className="holo-tag">{(arm.algorithm || 'apriori').replace('fpgrowth', 'FP-Growth')} · {arm.mode || 'manual'}</span></div>
      <div className="hud-wrap">
        <svg viewBox="0 0 360 360" className="hud-svg" role="img" aria-label="Rule engine gauges">
          <defs>
            <filter id="hudFire" x="-30%" y="-30%" width="160%" height="160%">
              <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7" result="n">
                {!reduceMotion() && <animate attributeName="baseFrequency" values="0.03;0.05;0.03" dur="9s" repeatCount="indefinite" />}
              </feTurbulence>
              <feDisplacementMap in="SourceGraphic" in2="n" scale="16" />
            </filter>
            <radialGradient id="hudPlanet" cx="40%" cy="35%"><stop offset="0" stopColor="#fff7d6" /><stop offset=".25" stopColor="#ffb347" /><stop offset=".6" stopColor="#ff5a1f" /><stop offset="1" stopColor="#5a0d00" /></radialGradient>
            <radialGradient id="hudOrb"><stop offset="0" stopColor="#fff3c4" /><stop offset=".35" stopColor="#ffab3d" /><stop offset=".75" stopColor="#ff5a1f" stopOpacity=".55" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></radialGradient>
          </defs>
          <g className="hud-orbits">{[18, 78, 138].map((a, i) => (
            <g key={a} transform={`rotate(${a} 180 180)`}><ellipse cx="180" cy="180" rx="172" ry="44" className={`hud-orbit o${i}`} /><circle r="4" className="hud-moon"><animateMotion dur={`${7 + i * 3}s`} repeatCount="indefinite" path="M8,180 a172,44 0 1,0 344,0 a172,44 0 1,0 -344,0" /></circle></g>
          ))}</g>
          <g className="hud-data" aria-hidden="true">
            <text x="6" y="22">CORE.SYS 0x3F7A</text><text x="6" y="36">LIFT {(arm.avg_lift || 0).toFixed(2)}</text>
            <text x="354" y="22" textAnchor="end">RULES {totalRules}</text><text x="354" y="36" textAnchor="end">{(arm.algorithm || 'apriori').toUpperCase()}</text>
            <text x="6" y="350">SCAN {Math.round(coverage * 100)}%</text><text x="354" y="350" textAnchor="end">CONF {(avgConf * 100).toFixed(0)}%</text>
            {[[24, 300], [44, 312], [24, 324]].map(([x, y], i) => <polygon key={i} points={`${x},${y - 9} ${x + 8},${y - 4.5} ${x + 8},${y + 4.5} ${x},${y + 9} ${x - 8},${y + 4.5} ${x - 8},${y - 4.5}`} className="hud-hex" style={{ animationDelay: `${i * 0.4}s` }} />)}
          </g>
          <g className="hud-spin-slow"><circle cx="180" cy="180" r="170" className="hud-ring" strokeDasharray="2 10" />
            <circle cx="180" cy="10" r="4" fill="#3fe0cb" /><circle cx="350" cy="180" r="3" fill="#ffb44d" /></g>
          <g className="hud-spin-rev">{Array.from({ length: 72 }, (_, i) => {
            const a = (i * 5 * Math.PI) / 180, l = i % 6 ? 6 : 13;
            return <line key={i} x1={180 + 152 * Math.cos(a)} y1={180 + 152 * Math.sin(a)} x2={180 + (152 - l) * Math.cos(a)} y2={180 + (152 - l) * Math.sin(a)} className="hud-tick" />;
          })}</g>
          {gauges.map(([, v, c], i) => <Arc key={i} r={124 - i * 17} value={v} color={c} delay={`${200 + i * 180}ms`} />)}
          <circle cx="180" cy="180" r="80" fill="url(#hudOrb)" className="hud-orb" />
          <circle cx="180" cy="180" r="56" fill="url(#hudPlanet)" filter="url(#hudFire)" className="hud-planet" />
          <circle cx="180" cy="180" r="44" className="hud-core" />
          <text x="180" y="181" className="hud-num">{(arm.avg_lift || 0).toFixed(2)}×</text>
          <text x="180" y="203" className="hud-lbl">AVERAGE LIFT</text>
        </svg>
        <div className="hud-legend">
          {gauges.map(([l, v, c]) => (
            <div key={l}><span style={{ background: c }} /><p>{l}</p><b style={{ color: c }}>{(v * 100).toFixed(1)}%</b></div>
          ))}
          <div className="hud-stats">
            <p><i>Rules</i><b>{totalRules}</b></p>
            <p><i>Runtime</i><b>{arm.runtime_ms ? `${(arm.runtime_ms / 1000).toFixed(2)} s` : '—'}</b></p>
            <p><i>Baskets used</i><b>{(arm.baskets_used || 0).toLocaleString()}</b></p>
            <p><i>Products mined</i><b>{arm.items_used || '—'}</b></p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────── 3. Association rule tree ───────────── */
export function RuleTree({ rules = [] }) {
  const out = useMemo(() => {
    const m = {};
    rules.filter(single).forEach(r => { (m[r.antecedents[0]] ||= []).push({ to: r.consequents[0], conf: r.confidence, lift: r.lift, sup: r.support }); });
    Object.values(m).forEach(l => l.sort((a, b) => b.lift - a.lift));
    return m;
  }, [rules]);
  const roots = useMemo(() => Object.keys(out).sort((a, b) => out[b].length - out[a].length || out[b][0].lift - out[a][0].lift).slice(0, 5), [out]);
  const [root, setRoot] = useState(null);
  const [tip, setTip] = useState(null);
  const R = root && out[root] ? root : roots[0];

  const tree = useMemo(() => {
    if (!R) return null;
    const used = new Set([R]);
    const l1 = out[R].filter(e => !used.has(e.to) && used.add(e.to)).slice(0, 5);
    const k = l1.length;
    const nodes = l1.map((e, i) => {
      const rel = i - (k - 1) / 2, x = 380 + rel * (k > 3 ? 138 : 170), y = 182 + Math.abs(rel) * 22;
      const kids = (out[e.to] || []).filter(c => !used.has(c.to)).slice(0, 2);
      kids.forEach(c => used.add(c.to));
      return { ...e, from: R, x, y, kids: kids.map((c, j) => ({ ...c, from: e.to, x: Math.min(725, Math.max(35, x + (j - (kids.length - 1) / 2) * 92)), y: y - 112 + (j % 2) * 16 })) };
    });
    return nodes;
  }, [R, out]);

  if (!R || !tree) return <div className="holo-panel"><div className="holo-head">Association rule tree</div><p className="holo-foot">Run an analysis to grow the tree.</p></div>;
  const TX = 380, TY = 296;
  const l1Path = n => `M${TX},${TY} C${TX},${TY - 60} ${n.x},${n.y + 70} ${n.x},${n.y}`;
  const l2Path = (p, c) => `M${p.x},${p.y} C${p.x},${p.y - 50} ${c.x},${c.y + 45} ${c.x},${c.y}`;
  const node = (n, lvl, key) => (
    <g key={key} className="tree-node" style={{ '--d': `${700 + lvl * 650}ms` }} onMouseEnter={() => setTip(n)} onMouseLeave={() => setTip(null)}>
      <circle cx={n.x} cy={n.y} r={lvl ? 15 : 19} className="tree-halo" />
      <polygon points={`${n.x},${n.y - 13} ${n.x + 9},${n.y - 5} ${n.x + 9},${n.y + 6} ${n.x},${n.y + 13} ${n.x - 9},${n.y + 6} ${n.x - 9},${n.y - 5}`} fill="url(#gemG)" className={`tree-gem tree-crystal is-l${lvl}`} />
      <line x1={n.x - 9} y1={n.y - 5} x2={n.x + 9} y2={n.y + 6} className="tree-facet" />
      <text x={n.x} y={n.y + (lvl ? -20 : 30)} className="tree-lbl">{short(n.to, lvl ? 18 : 22)}</text>
    </g>
  );

  return (
    <div className="holo-panel">
      <div className="holo-head"><span className="holo-dot" /> Association rule tree <span className="holo-tag">grows from real rules</span></div>
      <div className="tree-roots" role="group" aria-label="Choose the root product">
        {roots.map(r => <button key={r} type="button" onClick={() => setRoot(r)} className={r === R ? 'on' : ''}>{short(r, 26)}</button>)}
      </div>
      <svg key={R} viewBox={`0 ${Math.max(0, Math.min(...tree.flatMap(n => [n.y, ...n.kids.map(c => c.y)])) - 45)} 760 ${420 - Math.max(0, Math.min(...tree.flatMap(n => [n.y, ...n.kids.map(c => c.y)])) - 45)}`} className="w-full" role="img" aria-label={`Products bought with ${titleCase(R)}`}>
        <defs>
          <linearGradient id="trunkG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" className="hz-trunk0" /><stop offset="1" className="hz-trunk1" /></linearGradient>
          <linearGradient id="gemG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e6fdff" /><stop offset=".5" stopColor="#5eead4" /><stop offset="1" stopColor="#0891b2" /></linearGradient>
          <filter id="treeGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <polygon points="150,384 610,384 690,418 70,418" className="tree-glass" />
        {[[120, 400, 260, 400], [500, 400, 640, 400], [300, 392, 300, 414], [460, 392, 460, 414]].map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} className="tree-circuit" />)}
        <g className="tree-datacol" aria-hidden="true">
          {tree.slice(0, 5).map((n, i) => <text key={`l${i}`} x="18" y={120 + i * 26}>{`${(n.conf * 100).toFixed(0)}% ${n.lift.toFixed(1)}x`}</text>)}
          {tree.slice(0, 5).map((n, i) => <text key={`r${i}`} x="742" y={120 + i * 26} textAnchor="end">{`SUP ${(n.sup * 100).toFixed(1)}%`}</text>)}
        </g>
        <ellipse cx="380" cy="392" rx="210" ry="20" className="tree-base" />
        <ellipse cx="380" cy="392" rx="120" ry="10" className="tree-base2" />
        {[-190, -150, -110, -80, -50, -30, 20, 40, 70, 95, 130, 160, 195].map((o, i) => <path key={i} d={`M${380 + (i - 6) * 1.2},372 C380,388 ${380 + o * 0.5},394 ${380 + o},${404 + (i % 3) * 5}`} className="tree-root" />)}
        {[-6, -4, -2, 0, 2, 4, 6].map(k => <path key={k} d={`M${380 + k * 1.6},378 C${380 + k * 2.4},350 ${TX - k * 1.4},${TY + 30} ${TX + k * 0.6},${TY}`} className="tree-trunk tree-fibre" pathLength="1" />)}
        <g filter="url(#treeGlow)">
          {tree.map((n, i) => <path key={i} id={`b1-${i}`} d={l1Path(n)} className="tree-branch" pathLength="1" style={{ '--d': '300ms', strokeWidth: 2 + n.conf * 6 }} />)}
          {tree.flatMap((n, i) => [-3, 3].map(o => <path key={`f${i}${o}`} d={`M${TX + o},${TY} C${TX + o},${TY - 60} ${n.x - o},${n.y + 70} ${n.x},${n.y}`} className="tree-branch tree-strand" pathLength="1" style={{ '--d': '300ms' }} />))}
          {tree.flatMap((n, i) => n.kids.map((c, j) => <path key={`${i}-${j}`} id={`b2-${i}-${j}`} d={l2Path(n, c)} className="tree-branch" pathLength="1" style={{ '--d': '950ms', strokeWidth: 1.4 + c.conf * 4 }} />))}
        </g>
        {!reduceMotion() && tree.map((n, i) => (
          <circle key={i} r="3.2" className="tree-spark"><animateMotion dur={`${2.4 + i * 0.35}s`} begin="1.2s" repeatCount="indefinite" path={l1Path(n)} /></circle>
        ))}
        {tree.map((n, i) => node(n, 0, i))}
        {tree.flatMap((n, i) => n.kids.map((c, j) => node(c, 1, `${i}-${j}`)))}
        <rect x="245" y="378" width="270" height="28" rx="14" className="tree-plate" />
        <text x="380" y="397" className="tree-root-lbl">{short(R, 34)}</text>
      </svg>
      <p className="holo-foot">
        {tip ? <>If a customer buys <b>{titleCase(tip.from)}</b>, they also buy <b>{titleCase(tip.to)}</b> · {(tip.conf * 100).toFixed(0)}% confidence · lift {tip.lift.toFixed(1)}×</>
             : 'Branch thickness = confidence. Hover a crystal to read its rule, or choose another root product above.'}
      </p>
    </div>
  );
}

/* ───────────── 4. Live cross-sell feed ───────────── */
export function RuleFeed({ rules = [] }) {
  const list = useMemo(() => rules.filter(single).sort((a, b) => b.lift - a.lift).slice(0, 14), [rules]);
  const [tick, setTick] = useState(3);
  const [pause, setPause] = useState(false);
  useEffect(() => {
    if (!list.length || pause || reduceMotion()) return undefined;
    const id = setInterval(() => setTick(t => t + 1), 2600);
    return () => clearInterval(id);
  }, [list.length, pause]);
  if (!list.length) return <div className="holo-panel"><div className="holo-head">Cross-sell feed</div><p className="holo-foot">No rules yet.</p></div>;
  const cards = [0, 1, 2, 3].map(s => ({ s, seq: tick - s, r: list[(((tick - s) % list.length) + list.length) % list.length] }));
  return (
    <div className="holo-panel feed-panel" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)}>
      <div className="holo-head"><span className="holo-dot is-green" /> Cross-sell alerts <span className="holo-tag">{pause ? 'paused' : 'live'}</span></div>
      <div className="feed-stage" aria-live="off">
        {cards.map(({ s, seq, r }) => (
          <div key={seq} className="feed-card" style={{ '--s': s }}>
            <div className="feed-ico"><Glyph name="basket" size={18} /></div>
            <div className="min-w-0 flex-1">
              <p className="feed-t">Basket has <b>{short(r.antecedents[0], 30)}</b></p>
              <p className="feed-s">Suggest → <b>{short(r.consequents[0], 30)}</b></p>
              <p className="feed-m"><span>{(r.confidence * 100).toFixed(0)}% sure</span><span>{r.lift.toFixed(1)}× lift</span><span>{(r.support * 100).toFixed(1)}% baskets</span></p>
            </div>
          </div>
        ))}
        <div className="feed-phone"><span className="feed-beam" /><Glyph name="check" size={22} stroke={2.4} /></div>
      </div>
      <p className="holo-foot">The {list.length} strongest rules, as the shop would see them at checkout · hover to pause</p>
    </div>
  );
}
