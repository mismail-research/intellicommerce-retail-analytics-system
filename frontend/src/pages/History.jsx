import { useEffect, useMemo, useState } from 'react';
import api from '../api';
import { downloadCsv } from '../exportUtils';
import appMode from '../config/appMode.json';
import { StatTile } from '../components/AnalyzeVisuals';
import Glyph from '../components/Glyph';

const ALGO = {
  apriori: { label: 'Apriori', icon: '🧮', color: 'var(--c-sky)' },
  fpgrowth: { label: 'FP-Growth', icon: '🌳', color: 'var(--c-violet)' },
  hybrid: { label: 'Hybrid', icon: '✦', color: 'var(--c-teal)' },
  upload: { label: 'Upload', icon: '📤', color: 'var(--c-amber)' },
};
const algoOf = h => (h.type === 'upload' ? ALGO.upload
  : /hybrid/i.test(h.algorithm || h.mode || '') ? ALGO.hybrid
  : /fp/i.test(h.algorithm || '') ? ALGO.fpgrowth : ALGO.apriori);

function timeAgo(ts) {
  if (!ts) return '';
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return 'just now';
  const units = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [sec, name] of units) if (s >= sec) { const n = Math.floor(s / sec); return `${n} ${name}${n > 1 ? 's' : ''} ago`; }
  return '';
}
const dayLabel = ts => {
  const d = new Date(ts), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};

export default function History() {
  const isSupervisorMode = appMode.supervisorMode;
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');

  const load = async () => {
    setLoading(true); setErr('');
    try { const { data } = await api.get('/history'); setHistory(data.history || []); }
    catch (e) { setErr(e.response?.data?.error || e.message || 'Failed to load history'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const [removing, setRemoving] = useState(null);  // id being deleted, or 'all'
  const removeOne = async h => {
    if (!h.id || !window.confirm('Delete this history entry? This cannot be undone.')) return;
    setRemoving(h.id); setErr('');
    try {
      await api.delete(`/history/${encodeURIComponent(h.id)}`);
      await new Promise(r => setTimeout(r, 380));  // let the fade-out finish
      setHistory(list => list.filter(x => x.id !== h.id));
    } catch (e) { setErr(e.response?.data?.error || e.message || 'Could not delete the entry'); }
    finally { setRemoving(null); }
  };
  const removeAll = async () => {
    if (!history.length || !window.confirm(`Delete all ${history.length} history entries? This cannot be undone.`)) return;
    setRemoving('all'); setErr('');
    try { await api.delete('/history'); await load(); }
    catch (e) { setErr(e.response?.data?.error || e.message || 'Could not clear the history'); }
    finally { setRemoving(null); }
  };

  const visible = isSupervisorMode
    ? history.filter(h => !/fpgrowth|fp-growth|hybrid|hre/i.test(`${h.algorithm} ${h.mode}`))
    : history;
  const filtered = visible.filter(h => filter === 'all' || h.type === filter);

  const groups = useMemo(() => {
    const out = [];
    for (const h of filtered) {
      const label = h.timestamp ? dayLabel(h.timestamp) : 'Unknown date';
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(h);
    }
    return out;
  }, [filtered]);

  const analyses = visible.filter(h => h.type === 'analysis');
  const avgRuntime = analyses.length ? analyses.reduce((a, h) => a + (h.runtime_ms || 0), 0) / analyses.length / 1000 : 0;

  const exportCsv = () => downloadCsv('execution_history.csv', filtered.map(h => ({
    timestamp: h.timestamp ? new Date(h.timestamp).toLocaleString() : '', type: h.type, filename: h.filename,
    algorithm: h.algorithm, mode: h.mode, rules: h.rule_count || 0, runtime_ms: h.runtime_ms || 0, avg_lift: h.avg_lift || 0, user: h.user,
  })), ['timestamp', 'type', 'filename', 'algorithm', 'mode', 'rules', 'runtime_ms', 'avg_lift', 'user']);

  return (
    <div className="hist-page space-y-5">
      <div className="ev-tiles an-tiles grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Total activity" value={visible.length} color="var(--c-teal)" />
        <StatTile label="Analysis runs" value={analyses.length} color="var(--c-sky)" delay={80} />
        <StatTile label="Dataset uploads" value={visible.length - analyses.length} color="var(--c-amber)" delay={160} />
        <StatTile label="Average run time" value={avgRuntime} decimals={2} suffix=" s" color="var(--c-violet)" delay={240} />
      </div>

      <div className="rec-panel hist-bar flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5" role="group" aria-label="Filter">
          {[['all', 'All activity'], ['analysis', 'Analysis runs'], ['upload', 'Uploads']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${filter === k ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={load} className="btn-secondary text-xs">↻ Refresh</button>
          <button type="button" onClick={exportCsv} className="btn-secondary text-xs">⬇ CSV</button>
          <button type="button" onClick={removeAll} disabled={!history.length || removing === 'all'} className="hist-clear">
            <Glyph name="trash" size={14} /> {removing === 'all' ? 'Deleting…' : 'Delete all'}
          </button>
        </div>
      </div>

      {err && <p className="text-sm text-rose-300">{err}</p>}
      {loading && <div className="space-y-3">{[0, 1, 2, 3].map(i => <div key={i} className="dash-skeleton h-20" />)}</div>}

      {!loading && filtered.length === 0 && (
        <div className="rec-stage !min-h-[14rem]">
          <span className="text-4xl" aria-hidden="true">🕒</span>
          <h3 className="mt-4 text-base font-semibold text-white">Nothing here yet</h3>
          <p className="mt-2 text-sm text-slate-400">Upload a dataset or run an analysis and it will appear on this timeline.</p>
        </div>
      )}

      {!loading && groups.map(g => (
        <section key={g.label}>
          <p className="hist-day mb-2">{g.label}</p>
          <ol className="hist-line">
            {g.items.map((h, i) => {
              const a = algoOf(h);
              return (
                <li key={h.id || `${h.timestamp}-${i}`} className={`hist-item ${removing === h.id || removing === 'all' ? 'is-removing' : ''}`} style={{ '--c': a.color, animationDelay: `${Math.min(i, 10) * 50}ms` }}>
                  <span className="hist-dot" aria-hidden="true">{a.icon}</span>
                  <div className="hist-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="rounded-md px-2 py-0.5 text-[12px] font-bold uppercase tracking-wider" style={{ color: a.color, background: `color-mix(in srgb, ${a.color} 12%, transparent)` }}>
                          {h.type === 'upload' ? 'Upload' : `${a.label} · ${h.mode || 'run'}`}
                        </span>
                        <span className="truncate font-mono text-xs text-slate-300">{h.filename || '—'}</span>
                      </div>
                      <span className="text-[12.5px] text-slate-500" title={h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}>
                        {timeAgo(h.timestamp)} · {h.timestamp ? new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    {h.type === 'analysis' && (
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                        <span className="text-slate-400">Rules <b className="text-white">{h.rule_count ?? '—'}</b></span>
                        <span className="text-slate-400">Avg lift <b className="text-white">{h.avg_lift ? `${Number(h.avg_lift).toFixed(2)}×` : '—'}</b></span>
                        <span className="text-slate-400">Time <b className="text-white">{h.runtime_ms ? `${(h.runtime_ms / 1000).toFixed(2)} s` : '—'}</b></span>
                        {h.min_support && <span className="text-slate-400">Support / conf <b className="text-white">{(h.min_support * 100).toFixed(0)}% / {(h.min_confidence * 100).toFixed(0)}%</b></span>}
                      </div>
                    )}
                    {h.user && <p className="mt-1.5 text-[12.5px] text-slate-500">by {h.user}</p>}
                    {h.id && (
                      <button type="button" className="hist-del" onClick={() => removeOne(h)} disabled={!!removing}
                              title="Delete this entry" aria-label={`Delete history entry ${h.filename || ''}`}>
                        <Glyph name="trash" size={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
