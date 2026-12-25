import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { downloadCsv, downloadPdf } from '../exportUtils';
import { RuleCard, StatTile } from '../components/AnalyzeVisuals';
import { categoryOf } from '../components/RecommendationVisuals';

const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const PAGE = { cards: 12, table: 25 };

/** Type to search, or pick a product from the drop-down list of everything that appears in the rules. */
function RuleProductPicker({ products, query, picked, onType, onPick, onClear }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  // With a product already chosen the list shows every option again, so it is easy to switch
  const options = useMemo(() => {
    const q = picked ? '' : query.trim().toUpperCase();
    return q ? products.filter(p => p.name.toUpperCase().includes(q)) : products;
  }, [products, query, picked]);

  useEffect(() => {
    const close = e => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  useEffect(() => { setActive(0); }, [query, open]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const pick = name => { onPick(name); setOpen(false); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else setActive(a => Math.min(a + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && open && options[active]) { e.preventDefault(); pick(options[active].name); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <div className={`rec-picker ${open ? 'rec-picker-open' : ''}`}>
        <span aria-hidden="true">{picked ? categoryOf(picked).icon : '🔎'}</span>
        <input
          ref={inputRef}
          role="combobox" aria-expanded={open} aria-controls="rule-product-list" aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `rule-opt-${active}` : undefined}
          className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
          placeholder="Select a product or type to search…"
          value={picked ? titleCase(picked) : query}
          onFocus={e => { setOpen(true); e.target.select(); }}
          onClick={() => setOpen(true)}
          onChange={e => { onType(e.target.value); setOpen(true); }}
          onKeyDown={onKey}
          aria-label="Select a product"
        />
        {query && <button type="button" className="text-xs text-slate-400 hover:text-white" onClick={onClear}>Clear</button>}
        <button type="button" tabIndex={-1} aria-label={open ? 'Close product list' : 'Open product list'} className="px-1 text-xs text-slate-400 hover:text-white"
                onMouseDown={e => { e.preventDefault(); if (open) setOpen(false); else { inputRef.current?.focus(); setOpen(true); } }}>
          {open ? '▲' : '▼'}
        </button>
      </div>
      {open && (
        <div id="rule-product-list" ref={listRef} role="listbox" aria-label="Products" className="rec-picker-list holo-list">
          <span className="holo-scan" aria-hidden="true" />
          <div className="picker-head" aria-hidden="true"><b className="text-teal-300">{options.length}</b> product{options.length === 1 ? '' : 's'} found in the rules</div>
          {options.length === 0 && <div className="picker-empty" role="status">No product in the rules matches “{query}”.</div>}
          {options.map((p, i) => (
            <div key={p.name} id={`rule-opt-${i}`} data-i={i} role="option" aria-selected={p.name === picked}
                 onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); pick(p.name); }}
                 className={`rec-picker-item ${i === active ? 'is-active' : ''} ${p.name === picked ? 'is-selected' : ''}`}>
              <span aria-hidden="true">{categoryOf(p.name).icon}</span>
              <span className="truncate">{titleCase(p.name)}</span>
              <span className="ml-auto shrink-0 text-[12.5px] text-slate-500">{p.count} rule{p.count === 1 ? '' : 's'}{p.name === picked ? ' ✓' : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Rules() {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sort, setSort] = useState('lift');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');  // exact product chosen from the list ('' while free-typing)
  const [view, setView] = useState('cards');
  const [page, setPage] = useState(1);

  // Load every rule once (the engine keeps at most 500) so sorting and search cover
  // all rules, not just the 20 on the current server page.
  useEffect(() => {
    api.get('/rules?page=1&limit=500')
      .then(r => setRules(r.data.rules || []))
      .catch(e => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoading(false));
  }, []);

  const products = useMemo(() => {
    const n = new Map();
    for (const r of rules) for (const x of new Set([...r.antecedents, ...r.consequents])) n.set(x, (n.get(x) || 0) + 1);
    return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  }, [rules]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = q ? rules.filter(r => [...r.antecedents, ...r.consequents].some(x => (picked ? x === picked : x.toUpperCase().includes(q)))) : rules;
    return [...list].sort((a, b) => (b[sort] || 0) - (a[sort] || 0));
  }, [rules, query, picked, sort]);

  useEffect(() => { setPage(1); }, [query, sort, view]);

  const per = PAGE[view];
  const pages = Math.max(1, Math.ceil(filtered.length / per));
  const shown = filtered.slice((page - 1) * per, page * per);
  const maxLift = Math.max(1, ...rules.map(r => r.lift || 0));
  const avg = k => (rules.length ? rules.reduce((a, r) => a + (r[k] || 0), 0) / rules.length : 0);

  const exportCsv = () => downloadCsv('association_rules.csv', filtered.map(r => ({
    antecedents: r.antecedents.join(' | '), consequents: r.consequents.join(' | '),
    support: r.support, confidence: r.confidence, lift: r.lift,
  })), ['antecedents', 'consequents', 'support', 'confidence', 'lift']);

  const exportPdf = () => downloadPdf('association_rules.pdf', 'IntelliCommerce — Association Rules', [
    `Rules: ${filtered.length}${query ? ` (filtered by "${query}")` : ''} · sorted by ${sort}`, '',
    ...filtered.slice(0, 100).map((r, i) => `${i + 1}. IF ${r.antecedents.join(', ')} → THEN ${r.consequents.join(', ')} | support=${r.support} conf=${r.confidence} lift=${r.lift}`),
  ]);

  if (loading) {
    return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="dash-skeleton h-56" />)}</div>;
  }
  if (err) return <div className="rec-stage !min-h-[14rem]"><p className="text-sm text-rose-300">{err}</p></div>;
  if (!rules.length) {
    return (
      <div className="rec-stage !min-h-[18rem]">
        <span className="text-4xl" aria-hidden="true">⛏️</span>
        <h3 className="mt-4 text-base font-semibold text-white">No rules mined yet</h3>
        <p className="mt-2 text-sm text-slate-400">Run an analysis first to discover which products are bought together.</p>
        <Link to="/analyze" className="rec-run mt-5">⚡ Go to Analyze</Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Rules" value={rules.length} color="var(--c-teal)" />
        <StatTile label="Average lift" value={avg('lift')} decimals={2} suffix="×" color="var(--c-sky)" delay={80} />
        <StatTile label="Strongest lift" value={maxLift} decimals={2} suffix="×" color="var(--c-violet)" delay={160} />
        <StatTile label="Average confidence" value={avg('confidence') * 100} decimals={0} suffix="%" color="var(--c-amber)" delay={240} />
      </div>

      <div className="rec-panel rules-bar holo-bar flex flex-col gap-3 lg:flex-row lg:items-center"
           onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`); }}
           onMouseLeave={e => { e.currentTarget.style.removeProperty('--mx'); e.currentTarget.style.removeProperty('--my'); }}>
        <span className="hb-fx" aria-hidden="true"><i className="hb-c hb-tl" /><i className="hb-c hb-tr" /><i className="hb-c hb-bl" /><i className="hb-c hb-br" /><i className="hb-sweep" /><i className="hb-tag">RULE SCANNER · {products.length} PRODUCTS</i></span>
        <RuleProductPicker products={products} query={query} picked={picked}
          onType={v => { setPicked(''); setQuery(v); }}
          onPick={name => { setPicked(name); setQuery(titleCase(name)); }}
          onClear={() => { setPicked(''); setQuery(''); }} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Sort</span>
          {['lift', 'confidence', 'support'].map(s => (
            <button key={s} type="button" onClick={() => setSort(s)} aria-pressed={sort === s}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition ${sort === s ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
              {s}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-white/10" />
          {[['cards', '▦ Cards'], ['table', '☰ Table']].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${view === v ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
              {l}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-white/10" />
          <button type="button" onClick={exportCsv} className="btn-secondary text-xs">⬇ CSV</button>
          <button type="button" onClick={exportPdf} className="btn-secondary text-xs">⬇ PDF</button>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        {filtered.length} rule{filtered.length === 1 ? '' : 's'}{query ? ` containing “${query}”` : ''} · sorted by {sort} · page {page} of {pages}
      </p>

      {filtered.length === 0 ? (
        <div className="rec-stage !min-h-[12rem]"><span className="text-3xl">🔍</span><p className="mt-3 text-sm text-slate-400">No rule mentions “{query}”.</p></div>
      ) : view === 'cards' ? (
        <div key={`${page}-${sort}-${query}`} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r, i) => (
            <RuleCard key={`${r.antecedents.join('|')}>${r.consequents.join('|')}`} rule={r} rank={(page - 1) * per + i + 1}
                      maxLift={maxLift} color="var(--c-teal)" delay={i * 50} />
          ))}
        </div>
      ) : (
        <div className="table-wrap fade-in">
          <table className="data-table">
            <thead><tr><th>#</th><th>IF customers buy</th><th>THEN they also buy</th><th className="text-center">Support</th><th className="text-center">Confidence</th><th className="text-center">Lift</th></tr></thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={`${r.antecedents.join('|')}>${r.consequents.join('|')}`}>
                  <td className="font-mono text-xs text-slate-500">{(page - 1) * per + i + 1}</td>
                  <td className="text-slate-200">{r.antecedents.map(titleCase).join(' + ')}</td>
                  <td className="font-medium text-teal-300">{r.consequents.map(titleCase).join(' + ')}</td>
                  <td className="text-center">{(r.support * 100).toFixed(1)}%</td>
                  <td className="text-center">{(r.confidence * 100).toFixed(0)}%</td>
                  <td className="text-center font-semibold text-white">{r.lift.toFixed(2)}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="btn-secondary text-xs disabled:opacity-40">← Prev</button>
          {Array.from({ length: pages }, (_, i) => i + 1).filter(n => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, arr) => (
            <span key={n} className="flex items-center gap-2">
              {i > 0 && n - arr[i - 1] > 1 && <span className="text-slate-600">…</span>}
              <button type="button" onClick={() => setPage(n)} aria-current={n === page}
                      className={`h-8 min-w-8 rounded-lg px-2 text-xs font-semibold ${n === page ? 'bg-teal-500/20 text-white ring-1 ring-teal-400' : 'text-slate-400 hover:text-white'}`}>{n}</button>
            </span>
          ))}
          <button type="button" disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="btn-secondary text-xs disabled:opacity-40">Next →</button>
        </div>
      )}
    </div>
  );
}
