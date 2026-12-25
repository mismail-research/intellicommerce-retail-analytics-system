import { useEffect, useMemo, useRef, useState } from 'react';
import { CardFx, rarityOf, tilt } from './Premium';

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/* What the engine "does" in each mode: pipeline steps + terminal log lines */
export const MODE_SCRIPT = {
  manual: {
    name: 'Apriori',
    color: 'var(--c-sky)',
    steps: ['Load baskets', 'Encode top 200 items', 'Count 1-itemsets (C1)', 'Join → C2 candidates', 'Prune → C3', 'Generate rules'],
    log: [
      'preprocess(csv) → cleaning invoices, dropping returns & postage',
      'TransactionEncoder → one-hot matrix [baskets × 200 items]',
      'apriori(min_support={s}) level 1: counting single items',
      'level 2: joining frequent items into candidate pairs',
      'level 3: pruning triples with an infrequent subset',
      'association_rules(confidence ≥ {c}, lift ≥ 1) → ranking by lift',
    ],
  },
  auto: {
    name: 'FP-Growth sweep',
    color: 'var(--c-violet)',
    steps: ['Load baskets', 'Build FP-tree', 'Sweep 9 settings', 'Mine conditional trees', 'Pick best lift', 'Generate rules'],
    log: [
      'preprocess(csv) → cleaning invoices, dropping returns & postage',
      'fpgrowth: pass 1 counting items, pass 2 inserting baskets into the tree',
      'one FP-Growth pass at the lowest support, reused for all 9 grid cells',
      'mining conditional pattern bases, least frequent item first',
      'scoring each run: average lift (needs ≥ 10 rules)',
      'association_rules → keeping the winning configuration',
    ],
  },
  hybrid: {
    name: 'Hybrid (Apriori + FP-Growth)',
    color: 'var(--c-teal)',
    steps: ['Load baskets', 'Apriori levels', 'FP-tree mining', 'Merge rule sets', 'Remove duplicates', 'Rank by lift'],
    log: [
      'preprocess(csv) → cleaning invoices, dropping returns & postage',
      'engine A: apriori(min_support={s}) level-wise candidate generation',
      'engine B: fpgrowth(min_support={s}) tree projection, no candidates',
      'merging both rule sets (antecedent, consequent) keys',
      'de-duplicating identical rules found by both engines',
      'ranking the unified set by lift',
    ],
  },
};

/* ───────────────────────── mining animation ───────────────────────── */

// Fixed "lattice" of item nodes in 3 tiers (1-, 2-, 3-itemsets)
const TIERS = [
  [70, 7], [180, 6], [290, 4],
].flatMap(([x, n], tier) => Array.from({ length: n }, (_, i) => ({
  id: `${tier}-${i}`, tier, x: x + 250, y: 30 + (i + 0.5) * (200 / n),
})));

export function MiningAnimation({ mode, support, confidence }) {
  const script = MODE_SCRIPT[mode];
  const [step, setStep] = useState(0);
  const [lines, setLines] = useState([]);
  const [links, setLinks] = useState([]);
  const [lit, setLit] = useState({});        // node id → 'on' | 'pruned'
  const [elapsed, setElapsed] = useState(0);
  const [scanned, setScanned] = useState(0);
  const idRef = useRef(0);
  const logRef = useRef(null);

  // pipeline steps + typed log lines
  useEffect(() => {
    let i = 0;
    const fill = s => s.replace('{s}', support).replace('{c}', confidence);
    setLines([fill(script.log[0])]);
    const t = setInterval(() => {
      i += 1;
      if (i < script.steps.length) {
        setStep(i);
        setLines(l => [...l, fill(script.log[i])]);
      } else {
        setLines(l => [...l.slice(-12), `… still working (${['scoring rules', 'counting supports', 'checking lift'][i % 3]})`]);
      }
    }, 950);
    return () => clearInterval(t);
  }, [mode, support, confidence, script]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }); }, [lines]);

  // timer + basket counter (eases towards the typical dataset size)
  useEffect(() => {
    const t0 = performance.now();
    const t = setInterval(() => {
      const s = (performance.now() - t0) / 1000;
      setElapsed(s);
      setScanned(Math.round(33849 * (1 - Math.exp(-s / 2.2))));
    }, 100);
    return () => clearInterval(t);
  }, []);

  // pattern network: nodes light up and get linked, some are pruned
  useEffect(() => {
    if (reduceMotion()) return undefined;
    const t = setInterval(() => {
      const a = TIERS[Math.floor(Math.random() * TIERS.length)];
      const nextTier = TIERS.filter(n => n.tier === Math.min(2, a.tier + 1) && n.tier !== a.tier);
      const pruned = Math.random() < 0.22;
      setLit(prev => ({ ...prev, [a.id]: pruned ? 'pruned' : 'on' }));
      if (!pruned && nextTier.length) {
        const b = nextTier[Math.floor(Math.random() * nextTier.length)];
        const id = ++idRef.current;
        setLinks(l => [...l.slice(-14), { id, a, b }]);
        setLit(prev => ({ ...prev, [b.id]: 'on' }));
      }
      if (pruned) setTimeout(() => setLit(prev => { const n = { ...prev }; delete n[a.id]; return n; }), 900);
    }, 260);
    return () => clearInterval(t);
  }, []);

  const found = useMemo(() => links.length * 3 + Math.floor(elapsed * 4), [links.length, elapsed]);

  return (
    <div className="mine-stage" role="status" aria-live="polite" style={{ '--engine': script.color }}>
      <div className="mine-head">
        <div className="flex items-center gap-3">
          <span className="mine-core" aria-hidden="true"><span /></span>
          <div>
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.18em]" style={{ color: script.color }}>Mining in progress</p>
            <p className="text-sm font-semibold text-white">{script.name} is discovering buying patterns<span className="rec-dots"><i>.</i><i>.</i><i>.</i></span></p>
          </div>
        </div>
        <span className="font-mono text-xs text-slate-400">{elapsed.toFixed(1)} s</span>
      </div>

      <div className="mine-body">
        {/* visual */}
        <div className="mine-visual">
          <svg viewBox="0 0 600 240" className="h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="beam" x1="0" x2="1">
                <stop offset="0" stopColor={script.color} stopOpacity="0" />
                <stop offset="0.5" stopColor={script.color} stopOpacity="0.55" />
                <stop offset="1" stopColor={script.color} stopOpacity="0" />
              </linearGradient>
              <clipPath id="streamClip"><rect x="0" y="0" width="238" height="226" rx="10" /></clipPath>
            </defs>
            <rect x="0" y="10" width="238" height="216" rx="10" fill="rgb(var(--fg) / 0.04)" stroke="rgb(var(--fg) / 0.1)" />
            {/* basket stream */}
            <g clipPath="url(#streamClip)">
            {Array.from({ length: 7 }, (_, r) => (
              <g key={r} className="mine-row" style={{ animationDuration: `${2.4 + (r % 3) * 0.5}s`, animationDelay: `${-r * 0.37}s` }}>
                {/* two identical copies of a 9-item row → seamless loop when shifted by 234px */}
                {Array.from({ length: 18 }, (_, k) => (
                  <rect key={k} x={-234 + k * 26 + ((r * 7 + (k % 9) * 3) % 5) * 2} y={22 + r * 29} width={14 + ((r + k) % 3) * 4} height="10" rx="3"
                        className="mine-item" style={{ opacity: 0.25 + ((r * 3 + (k % 9)) % 5) * 0.12 }} />
                ))}
              </g>
            ))}
            </g>
            <rect x="212" y="10" width="26" height="220" fill="url(#beam)" className="mine-beam" />
            <text x="10" y="236" className="mine-label">baskets</text>
            <text x="300" y="236" className="mine-label">1-itemsets</text>
            <text x="415" y="236" className="mine-label">pairs</text>
            <text x="520" y="236" className="mine-label">triples</text>

            {/* lattice links + nodes */}
            {links.map(l => (
              <line key={l.id} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} className="mine-link" />
            ))}
            {TIERS.map(n => (
              <circle key={n.id} cx={n.x} cy={n.y} r={n.tier === 0 ? 7 : n.tier === 1 ? 8.5 : 10}
                      className={`mine-node ${lit[n.id] === 'on' ? 'is-on' : ''} ${lit[n.id] === 'pruned' ? 'is-pruned' : ''}`} />
            ))}
          </svg>
        </div>

        {/* terminal log */}
        <div className="mine-log" ref={logRef}>
          {lines.map((l, i) => (
            <p key={i} className="mine-log-line">
              <span style={{ color: script.color }}>›</span> {l}
              {i === lines.length - 1 && <span className="mine-caret" />}
            </p>
          ))}
        </div>
      </div>

      <div className="mine-foot">
        <div className="mine-counters">
          <div><span>{scanned.toLocaleString()}</span><small>baskets scanned</small></div>
          <div><span>{found.toLocaleString()}</span><small>candidate patterns</small></div>
          <div><span>{(support * 100).toFixed(0)}% / {(confidence * 100).toFixed(0)}%</span><small>support / confidence</small></div>
        </div>
        <ol className="flex flex-wrap gap-2">
          {script.steps.map((s, i) => (
            <li key={s} className={`rec-step ${i < step ? 'is-done' : ''} ${i === step ? 'is-active' : ''}`}>
              <span className="rec-step-dot">{i < step ? '✓' : i + 1}</span>{s}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ───────────────────────── results ───────────────────────── */

export function CountUp({ value, decimals = 0, duration = 1100, suffix = '' }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const target = Number(value) || 0;
    if (reduceMotion()) { setV(target); return undefined; }
    let raf;
    const t0 = performance.now();
    const tick = now => {
      const k = Math.min(1, (now - t0) / duration);
      setV(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>;
}

export function StatTile({ label, value, decimals, suffix, color, delay = 0, sub }) {
  return (
    <div className="mine-stat" style={{ '--c': color, animationDelay: `${delay}ms` }}>
      <p className="stat-label">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-white"><CountUp value={value} decimals={decimals} suffix={suffix} /></p>
      {sub && <p className="mt-0.5 text-[12.5px] text-slate-500">{sub}</p>}
    </div>
  );
}

export function RuleCard({ rule, rank, maxLift, color, delay }) {
  const [w, setW] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setW(1)); return () => cancelAnimationFrame(id); }, []);
  return (
    <article className={`rec-card gcard r-${rarityOf(rank)[0]}`} style={{ animationDelay: `${delay}ms`, '--accent': color }} {...tilt}>
      <CardFx rank={rank} />
      <div className="mb-3 flex items-center justify-between">
        <span className={`rec-rank ${rank === 1 ? 'is-top' : ''}`}>#{rank}</span>
        <span className="font-mono text-xs font-bold" style={{ color }}>lift {rule.lift.toFixed(2)}×</span>
      </div>
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">If a customer buys</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {rule.antecedents.map(a => <span key={a} className="mine-chip">{titleCase(a)}</span>)}
      </div>
      <div className="my-2 flex items-center gap-2 text-slate-500" aria-hidden="true">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/20" />
        <span style={{ color }}>↓</span>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/20" />
      </div>
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">They also buy</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {rule.consequents.map(c => <span key={c} className="mine-chip is-then" style={{ borderColor: `color-mix(in srgb, ${color} 40%, transparent)` }}>{titleCase(c)}</span>)}
      </div>
      <div className="mt-4 space-y-2 border-t border-white/5 pt-3">
        {[['Confidence', rule.confidence, 1, `${(rule.confidence * 100).toFixed(0)}%`, color],
          ['Lift', rule.lift, maxLift, `${rule.lift.toFixed(2)}×`, 'var(--c-sky)'],
          ['Support', rule.support, 0.06, `${(rule.support * 100).toFixed(1)}%`, 'var(--c-amber)']].map(([l, v, m, d, c]) => (
          <div key={l} className="grid grid-cols-[72px_1fr_52px] items-center gap-2 text-[12.5px]">
            <span className="text-slate-400">{l}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div className="rec-meter-fill h-full rounded-full" style={{ width: `${w * Math.min(100, (v / m) * 100)}%`, background: c }} />
            </div>
            <span className="text-right font-mono text-slate-200">{d}</span>
          </div>
        ))}
      </div>
    </article>
  );
}

/** Auto mode: 3×3 grid of the configurations FP-Growth tried, winner highlighted. */
export function SweepGrid({ sweep, chosen }) {
  if (!sweep?.length) return null;
  const supports = [...new Set(sweep.map(s => s.min_support))].sort((a, b) => a - b);
  const confs = [...new Set(sweep.map(s => s.min_confidence))].sort((a, b) => a - b);
  const get = (s, c) => sweep.find(x => x.min_support === s && x.min_confidence === c);
  const maxRules = Math.max(1, ...sweep.map(x => x.rule_count || 0));
  const maxLift = Math.max(0.0001, ...sweep.map(x => x.avg_lift || 0));
  const total = supports.length * confs.length;
  const pct = v => `${(v * 100).toFixed(0)}%`;
  const win = sweep.find(x => x.min_support === chosen?.min_support && x.min_confidence === chosen?.min_confidence);
  return (
    <div className="sw" style={{ '--n': total }}>
      <div className="sw-head">
        <div>
          <p className="sw-kicker"><span className="sw-live" /> AUTO-TUNING</p>
          <h3 className="sw-title">{`We tested ${total} settings and picked the best one`}</h3>
          <p className="sw-sub">Each box is one setting. <b className="sw-k-rules">Blue bar</b> = how many rules it found. <b className="sw-k-lift">Gold bar</b> = how strong those rules are (lift). The glowing box won: the highest lift with at least 10 rules.</p>
        </div>
        {win && (
          <div className="sw-pick">
            <span className="sw-pick-k">{'★ CHOSEN SETTING'}</span>
            <span className="sw-pick-v">{`support ${pct(win.min_support)} · confidence ${pct(win.min_confidence)}`}</span>
            <span className="sw-pick-r">{`${win.rule_count} rules · lift ${Number(win.avg_lift).toFixed(1)}×`}</span>
          </div>
        )}
      </div>

      <div className="sw-grid" style={{ gridTemplateColumns: `88px repeat(${confs.length}, minmax(0, 1fr))` }}>
        <span className="sw-axis-corner"><span>{'support ↓'}</span><span>{'confidence →'}</span></span>
        {confs.map(c => <span key={c} className="sw-col">{`confidence ${pct(c)}`}</span>)}
        {supports.map((s, si) => (
          <div key={s} className="contents">
            <span className="sw-row">{`support ${pct(s)}`}</span>
            {confs.map((c, ci) => {
              const cell = get(s, c);
              const isWin = cell && cell === win;
              const few = (cell?.rule_count || 0) < 10;
              const k = si * confs.length + ci;
              return (
                <div key={c} className={`sw-cell ${isWin ? 'is-win' : ''} ${few ? 'is-few' : ''}`} style={{ '--k': k }}
                     title={`support ${pct(s)}, confidence ${pct(c)}: ${cell?.rule_count ?? 0} rules, average lift ${cell?.avg_lift ?? 0}`}>
                  <span className="sw-scan" aria-hidden="true" />
                  <span className="sw-num"><b>{cell?.rule_count ?? '–'}</b> rules</span>
                  <span className="sw-bar sw-bar-rules"><i style={{ width: `${Math.max(3, ((cell?.rule_count || 0) / maxRules) * 100)}%` }} /></span>
                  <span className="sw-lift">{`lift ${Number(cell?.avg_lift || 0).toFixed(1)}×`}</span>
                  <span className="sw-bar sw-bar-lift"><i style={{ width: `${Math.max(3, ((cell?.avg_lift || 0) / maxLift) * 100)}%` }} /></span>
                  {isWin && <span className="sw-badge">{'★ BEST'}</span>}
                  {few && !isWin && <span className="sw-few">too few rules</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="sw-foot">Lower support / confidence finds more rules but weaker ones; higher settings find fewer, stronger rules.</p>
    </div>
  );
}

export async function withMinDuration(promise, ms) {
  const wait = new Promise(r => setTimeout(r, reduceMotion() ? 0 : ms));
  const [res] = await Promise.allSettled([promise, wait]);
  if (res.status === 'rejected') throw res.reason;
  return res.value;
}
