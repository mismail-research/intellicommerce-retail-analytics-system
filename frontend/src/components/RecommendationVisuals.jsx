import { useEffect, useMemo, useRef, useState } from 'react';
import { CardFx, rarityOf, tilt } from './Premium';
import Glyph from './Glyph';

/* ───────────────────────── helpers ───────────────────────── */

// Same keyword categories as ml/preprocess.py, with an icon per category
const CATEGORIES = [
  ['Bags & Boxes', '👜', ['BAG', 'BOX', 'CASE', 'TOTE']],
  ['Homeware', '🏠', ['HANGER', 'HOLDER', 'FRAME', 'HOOK', 'CLOCK', 'MIRROR', 'DOORMAT']],
  ['Lighting', '💡', ['LIGHT', 'CANDLE', 'LANTERN', 'LAMP', 'SHADE']],
  ['Kitchenware', '☕', ['MUG', 'PLATE', 'BOWL', 'CUP', 'TEA', 'KITCHEN', 'BOTTLE', 'SPOON', 'COFFEE']],
  ['Toys & Games', '🧸', ['TOY', 'GAME', 'DOLL', 'PUZZLE', 'BALLOON', 'PLAY']],
  ['Gifts & Seasonal', '🎁', ['HEART', 'STAR', 'FLOWER', 'GIFT', 'CHRISTMAS', 'DECORATION', 'CARD', 'RIBBON']],
];
export function categoryOf(name = '') {
  const up = name.toUpperCase();
  for (const [label, icon, words] of CATEGORIES) if (words.some(w => up.includes(w))) return { label, icon };
  return { label: 'Other', icon: '📦' };
}

const titleCase = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────────────────────── searchable product picker ───────────────────────── */

/** Product name with the typed text highlighted. */
function Highlight({ text, query }) {
  const t = titleCase(text);
  const q = query.trim();
  const i = q ? t.toUpperCase().indexOf(q.toUpperCase()) : -1;
  if (i < 0) return <span className="truncate">{t}</span>;
  return (
    <span className="truncate">
      {t.slice(0, i)}<mark className="picker-mark">{t.slice(i, i + q.length)}</mark>{t.slice(i + q.length)}
    </span>
  );
}

export function ProductPicker({ products, value, onChange, loading, accent = 'teal' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [scanning, setScanning] = useState(false);  // brief "searching" state after each keystroke
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const scanTimer = useRef(null);

  useEffect(() => () => clearTimeout(scanTimer.current), []);
  const onType = v => {
    setQuery(v);
    setOpen(true);
    setScanning(true);
    clearTimeout(scanTimer.current);
    scanTimer.current = setTimeout(() => setScanning(false), 420);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = q ? products.filter(p => p.toUpperCase().includes(q)) : products;
    return list.slice(0, 80);
  }, [products, query]);

  useEffect(() => {
    const close = e => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = p => { onChange(p); setQuery(''); setOpen(false); };
  const onKey = e => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { setOpen(true); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, filtered.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    if (e.key === 'Enter' && filtered[active]) { e.preventDefault(); choose(filtered[active]); }
    if (e.key === 'Escape') setOpen(false);
  };

  if (loading) return <div className="input-field flex-1 animate-pulse text-xs text-slate-500">Loading product catalog…</div>;

  const cat = categoryOf(value);
  const total = query.trim() ? products.filter(p => p.toUpperCase().includes(query.trim().toUpperCase())).length : products.length;
  return (
    <div ref={boxRef} className="relative flex-1">
      <div className={`rec-picker ${open ? 'rec-picker-open' : ''} ${scanning ? 'is-scanning' : ''}`} data-accent={accent}>
        <span className={`picker-icon ${scanning ? 'is-scanning' : ''}`} aria-hidden="true">{open ? '🔎' : cat.icon}</span>
        <input
          role="combobox"
          aria-expanded={open}
          aria-controls="rec-product-list"
          aria-label="Search products"
          className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-400"
          placeholder={value ? titleCase(value) : 'Search a product…'}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={e => onType(e.target.value)}
          onKeyDown={onKey}
        />
        <span className="hidden text-[12.5px] text-slate-500 sm:inline">
          {scanning ? <span className="picker-scanning-text">searching…</span> : `${query.trim() ? total : products.length} products`}
        </span>
        <span className="picker-scanbar" aria-hidden="true" />
      </div>
      {open && (
        <div id="rec-product-list" ref={listRef} role="listbox" className="rec-picker-list">
          <div className="picker-head" aria-hidden="true">
            {scanning
              ? <><span className="picker-dot" /><span className="picker-dot" /><span className="picker-dot" /> Scanning {products.length} products</>
              : query.trim()
                ? <><b className="text-teal-300">{total}</b>&nbsp;match{total === 1 ? '' : 'es'} for “{query.trim()}”{total > filtered.length ? ` · showing ${filtered.length}` : ''}</>
                : <>Most popular first · type to search</>}
          </div>
          {filtered.length === 0 && !scanning && (
            <div className="picker-empty" role="status">
              <span className="text-2xl" aria-hidden="true">🔍</span>
              No product matches “{query}”. Try a shorter word, like “mug” or “bag”.
            </div>
          )}
          {/* key={query} replays the staggered entrance on every keystroke */}
          <div key={query} className={scanning ? 'picker-items is-scanning' : 'picker-items'}>
            {filtered.map((p, i) => {
              const c = categoryOf(p);
              return (
                <div
                  key={p}
                  data-i={i}
                  role="option"
                  aria-selected={p === value}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={e => { e.preventDefault(); choose(p); }}
                  className={`rec-picker-item picker-item-in ${i === active ? 'is-active' : ''} ${p === value ? 'is-selected' : ''}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}
                >
                  <span aria-hidden="true">{c.icon}</span>
                  <Highlight text={p} query={query} />
                  {p === value && <span className="ml-auto text-teal-300">✓</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── idle preview (before running) ───────────────────────── */


/* Rotating glass AI cube on a neon grid, with a small network of data cubes around it */
const MINI = [[-230, -40, 0.9], [-170, 50, 0.6], [190, -55, 0.8], [240, 35, 0.55], [-120, -95, 0.45], [130, -100, 0.5]];
export function AiCube() {
  return (
    <div className="aic" data-sfx="hologram" aria-hidden="true">
      <div className="aic-floor" />
      <svg className="aic-links" viewBox="-300 -150 600 260">
        {MINI.map(([x, y], i) => <line key={i} x1="0" y1="-10" x2={x} y2={y} style={{ animationDelay: `${i * 0.3}s` }} />)}
      </svg>
      {MINI.map(([x, y, sc], i) => (
        <span key={i} className="aic-mini" style={{ '--x': `${x}px`, '--y': `${y}px`, '--s': sc, animationDelay: `${i * 0.5}s` }}>
          <i className="m-f" /><i className="m-t" /><i className="m-s" />
        </span>
      ))}
      <div className="aic-scene">
        <div className="aic-cube">
          {['front', 'back', 'right', 'left', 'top', 'bottom'].map(f => (
            <div key={f} className={`aic-face aic-${f}`}>
              <span className="aic-circuit" />
              {(f === 'front' || f === 'right' || f === 'left' || f === 'back') && <span className="aic-ring"><b><Glyph name="nodes" size={30} stroke={2} /></b></span>}
            </div>
          ))}
          <div className="aic-core" />
        </div>
      </div>
      <span className="aic-glow" />
    </div>
  );
}

export function IdlePreview({ product, engineLabel, hint }) {
  if (!product) return null;
  const cat = categoryOf(product);
  return (
    <div className="rec-stage aic-stage fade-in">
      <AiCube />
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-teal-300">Selected product</p>
      <h3 className="mt-1 max-w-xl text-center text-lg font-semibold text-white">{titleCase(product)}</h3>
      <span className="chip mt-2">{cat.label}</span>
      <p className="mt-4 max-w-md text-center text-sm text-slate-400">
        {hint || <>Press <b className="text-teal-300">Run recommendations</b> and the {engineLabel} will search for the products customers buy with it.</>}
      </p>
    </div>
  );
}

/* ───────────────────────── searching animation ───────────────────────── */

export function SearchingAnimation({ product, steps, catalog = [] }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [sparks, setSparks] = useState([]);  // candidate chips flying around the orb
  const [slow, setSlow] = useState(false);
  const idRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 7000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setStepIdx(i => Math.min(i + 1, steps.length - 1)), 700);
    return () => clearInterval(t);
  }, [steps.length]);

  useEffect(() => {
    if (reduceMotion() || !catalog.length) return undefined;
    const t = setInterval(() => {
      const name = catalog[Math.floor(Math.random() * catalog.length)];
      if (name === product) return;
      const angle = Math.random() * Math.PI * 2;
      const r = 120 + Math.random() * 40;
      const id = ++idRef.current;
      setSparks(s => [...s.slice(-7), { id, name, x: Math.cos(angle) * r * 1.35, y: Math.sin(angle) * r * 0.62, match: Math.random() < 0.4 }]);
    }, 380);
    return () => clearInterval(t);
  }, [catalog, product]);

  const cat = categoryOf(product);
  return (
    <div className="rec-stage" role="status" aria-live="polite">
      <div className="rec-scan">
        {/* matching lines from the orb to each candidate */}
        <svg className="rec-scan-lines" viewBox="-260 -130 520 260" aria-hidden="true">
          {sparks.map(s => (
            <line key={s.id} x1="0" y1="0" x2={s.x} y2={s.y} className={`rec-line ${s.match ? 'is-match' : ''}`} />
          ))}
        </svg>
        <div className="rec-radar" aria-hidden="true" />
        <span className="rec-ring" style={{ animationDelay: '0s' }} />
        <span className="rec-ring" style={{ animationDelay: '0.8s' }} />
        <span className="rec-ring" style={{ animationDelay: '1.6s' }} />
        <div className="rec-orb">
          <span className="text-3xl" aria-hidden="true">{cat.icon}</span>
        </div>
        {sparks.map(s => (
          <span
            key={s.id}
            className={`rec-spark ${s.match ? 'is-match' : ''}`}
            style={{ '--x': `${s.x}px`, '--y': `${s.y}px` }}
            aria-hidden="true"
          >
            {categoryOf(s.name).icon} {titleCase(s.name).slice(0, 22)}{s.name.length > 22 ? '…' : ''}
          </span>
        ))}
      </div>

      <p className="mt-2 text-sm font-medium text-white">
        Finding what goes with <span className="text-teal-300">{titleCase(product)}</span>
        <span className="rec-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
      </p>
      <ol className="mt-4 flex flex-wrap justify-center gap-2">
        {steps.map((s, i) => (
          <li key={s} className={`rec-step ${i < stepIdx ? 'is-done' : ''} ${i === stepIdx ? 'is-active' : ''}`}>
            <span className="rec-step-dot">{i < stepIdx ? '✓' : i + 1}</span>{s}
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

/* ───────────────────────── result cards ───────────────────────── */

function Ring({ value, color = 'var(--c-teal)', label }) {
  const pct = Math.max(0, Math.min(1, value || 0));
  const C = 2 * Math.PI * 26;
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(pct)); return () => cancelAnimationFrame(id); }, [pct]);
  return (
    <div className="relative h-16 w-16 shrink-0" title={`${label}: ${(pct * 100).toFixed(0)}%`}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgb(var(--fg) / 0.12)" strokeWidth="6" />
        <circle cx="32" cy="32" r="26" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - shown)} className="rec-ring-arc" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-bold text-white">{(pct * 100).toFixed(0)}%</span>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">{label}</span>
      </div>
    </div>
  );
}

function Meter({ label, value, max, display, color }) {
  const [w, setW] = useState(0);
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  useEffect(() => { const id = requestAnimationFrame(() => setW(pct)); return () => cancelAnimationFrame(id); }, [pct]);
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12.5px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono font-semibold text-slate-200">{display}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="rec-meter-fill h-full rounded-full" style={{ width: `${w}%`, background: color }} />
      </div>
    </div>
  );
}

/**
 * One recommendation card.
 * kind 'rule'   → confidence ring + lift / support meters (Apriori, FP-Growth, co-occurrence)
 * kind 'fusion' → HRE score meter + reason
 */
export function RecCard({ rec, rank, kind, maxLift = 1, maxScore = 1, source, accent = 'var(--c-teal)', delay = 0 }) {
  const cat = categoryOf(rec.product);
  const isRuleReason = rec.reason && rec.reason.toLowerCase().includes('association rule');
  return (
    <article className={`rec-card gcard r-${rarityOf(rank)[0]}`} style={{ animationDelay: `${delay}ms`, '--accent': accent }} {...tilt}>
      <CardFx rank={rank} />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`rec-rank ${rank === 1 ? 'is-top' : ''}`}>#{rank}</span>
          <span className="rec-cat" title={cat.label} aria-hidden="true">{cat.icon}</span>
        </div>
        <span className="chip text-[11.5px]">{cat.label}</span>
      </div>

      <h4 className="mt-3 line-clamp-2 min-h-[2.75rem] text-[15px] font-semibold leading-snug text-white" title={rec.product}>
        {titleCase(rec.product)}
      </h4>

      {kind === 'rule' ? (
        <div className="mt-4 flex items-center gap-4">
          <Ring value={rec.confidence} color={accent} label="conf." />
          <div className="flex-1 space-y-2.5">
            <Meter label="Lift" value={rec.lift || 0} max={maxLift} display={`${(rec.lift || 0).toFixed(2)}×`} color={accent} />
            <Meter label="Support" value={rec.support || 0} max={0.05} display={`${((rec.support || 0) * 100).toFixed(1)}%`} color="var(--c-sky)" />
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <Meter label="HRE fusion score" value={rec.score || 0} max={maxScore} display={(rec.score || 0).toFixed(3)} color={accent} />
        </div>
      )}

      <p className="mt-4 flex items-start gap-2 border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-400">
        <span aria-hidden="true">{kind === 'fusion' ? (isRuleReason ? '🔗' : '✨') : source === 'cooccurrence' ? '🛒' : '🔗'}</span>
        <span>
          {kind === 'fusion'
            ? rec.reason
            : source === 'cooccurrence'
              ? `Bought together in ${((rec.confidence || 0) * 100).toFixed(0)}% of baskets containing this product.`
              : `${((rec.confidence || 0) * 100).toFixed(0)}% of customers who bought the selected product also bought this, ${(rec.lift || 0).toFixed(1)}× more often than average.`}
        </span>
      </p>
    </article>
  );
}

/* ───────────────────────── results header + empty state ───────────────────────── */

export function ResultsHeader({ product, count, engine, note, onReset }) {
  return (
    <div className="rec-results-head fade-in">
      <div className="flex min-w-0 items-center gap-3">
        <span className="rec-cat text-xl" aria-hidden="true">{categoryOf(product).icon}</span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-teal-300">{count} matches · {engine}</p>
          <p className="truncate text-sm text-white">Customers who bought <b>{titleCase(product)}</b> also bought…</p>
          {note && <p className="mt-0.5 text-xs text-amber-300">{note}</p>}
        </div>
      </div>
      {onReset && <button type="button" onClick={onReset} className="btn-secondary shrink-0 text-xs">New search</button>}
    </div>
  );
}

export function NoMatches({ product, message }) {
  return (
    <div className="rec-stage fade-in">
      <div className="rec-idle-orb opacity-70"><span className="text-4xl" aria-hidden="true">🔍</span></div>
      <h3 className="mt-6 text-base font-semibold text-white">No matches for {titleCase(product)}</h3>
      <p className="mt-2 max-w-md text-center text-sm text-slate-400">{message}</p>
    </div>
  );
}

/** Keep the search animation on screen long enough to be seen, even when the API is instant. */
export async function withMinDuration(promise, ms = 1800) {
  const wait = new Promise(r => setTimeout(r, reduceMotion() ? 0 : ms));
  const [res] = await Promise.allSettled([promise, wait]);
  if (res.status === 'rejected') throw res.reason;
  return res.value;
}
