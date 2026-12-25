import { useEffect, useMemo, useState } from 'react';
import api from '../api';
import appMode from '../config/appMode.json';
import { CountUp, StatTile } from '../components/AnalyzeVisuals';
import { EvalHolo } from '../components/ModuleVisuals';

const METRICS = [
  { key: 'ndcg@10', label: 'NDCG@10', desc: 'Rewards putting the right products near the top of the 10 suggestions.' },
  { key: 'hit@10', label: 'Hit@10', desc: 'Share of test carts where at least one hidden product was in the 10 suggestions.' },
  { key: 'precision@10', label: 'Precision', desc: 'Share of the 10 suggestions that were actually bought.' },
  { key: 'recall@10', label: 'Recall', desc: 'Share of the hidden products that were found.' },
  { key: 'f1', label: 'F1', desc: 'Balance of precision and recall.' },
];

const ERA = {
  proposed: ['Proposed', 'var(--c-teal)'], modern_ml: ['Gradient boosting', 'var(--c-pink)'], ml: ['Gradient boosting', 'var(--c-pink)'],
  old_ml: ['Ensemble trees', 'var(--c-rose)'], classic: ['Collaborative', 'var(--c-violet)'], legacy: ['Association rules', 'var(--c-sky)'],
  baseline: ['Baseline', 'var(--c-slate)'],
};

const MEDALS = ['🥇', '🥈', '🥉'];

function SplitTimeline({ p }) {
  const [grow, setGrow] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGrow(true)); return () => cancelAnimationFrame(id); }, []);
  if (!p) return null;
  const parts = [
    ['Train', p.train_baskets, 'var(--c-teal)', 'signals & rules learned here'],
    ['Ranker', p.ranker_baskets, 'var(--c-violet)', 'tree rankers trained'],
    ['Tune', p.tune_baskets, 'var(--c-amber)', 'HRE weights chosen'],
    ['Test', p.test_baskets, 'var(--c-rose)', 'scored once'],
  ];
  const total = parts.reduce((a, x) => a + (x[1] || 0), 0) || 1;
  return (
    <div>
      <div className="flex h-12 overflow-hidden rounded-xl border border-white/10">
        {parts.map(([l, n, c, d], i) => (
          <div key={l} className="eval-seg" title={`${l}: ${n?.toLocaleString()} baskets, ${d}`}
               style={{ flexBasis: grow ? `${(n / total) * 100}%` : '0%', background: c, transitionDelay: `${i * 120}ms` }}>
            <span className="truncate font-bold">{l}</span>
            <small className="truncate">{n?.toLocaleString()}</small>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[12.5px] text-slate-500">
        <span>{p.train_period ? `${p.train_period[0].slice(0, 10)} (oldest)` : 'oldest'}</span>
        <span>{p.split}</span>
        <span>{p.test_period ? `${p.test_period[1].slice(0, 10)} (newest)` : 'newest'}</span>
      </div>
    </div>
  );
}

function Leaderboard({ models, metric }) {
  const rows = useMemo(() => [...models].sort((a, b) => (b[metric] || 0) - (a[metric] || 0)), [models, metric]);
  const max = Math.max(0.0001, ...rows.map(r => (metric === 'ndcg@10' && r.ci95?.['ndcg@10'] ? r.ci95['ndcg@10'][1] : r[metric]) || 0)) * 1.08;
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); const id = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true))); return () => cancelAnimationFrame(id); }, [metric]);
  return (
    <div className="space-y-2.5">
      {rows.map((m, i) => {
        const [era, eraColor] = ERA[m.era] || ERA.baseline;
        const v = m[metric] || 0;
        const ci = metric === 'ndcg@10' ? m.ci95?.['ndcg@10'] : metric === 'hit@10' ? m.ci95?.['hit@10'] : null;
        return (
          <div key={m.name} className={`eval-row ${m.is_proposed ? 'is-proposed' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="w-8 text-center text-lg">{MEDALS[i] || <span className="text-xs font-bold text-slate-500">#{i + 1}</span>}</span>
            <div className="w-48 min-w-0 shrink-0">
              <p className={`truncate text-sm font-semibold ${m.is_proposed ? 'text-teal-300' : 'text-white'}`}>{m.name}{m.is_proposed ? ' ★' : ''}</p>
              <span className="text-[12px] font-medium" style={{ color: eraColor }}>{era}</span>
            </div>
            <div className="relative h-7 flex-1 rounded-lg bg-white/[0.035]">
              <div className={`eval-bar ${m.is_proposed ? 'is-proposed' : ''}`} style={{ width: on ? `${(v / max) * 100}%` : 0, transitionDelay: `${i * 50}ms` }} />
              {ci && on && (
                <div className="eval-ci" style={{ left: `${(ci[0] / max) * 100}%`, width: `${((ci[1] - ci[0]) / max) * 100}%` }}
                     title={`95% CI ${ci[0].toFixed(3)} – ${ci[1].toFixed(3)}`} />
              )}
            </div>
            <span className="w-14 text-right font-mono text-sm font-bold text-white">{v.toFixed(3)}</span>
            <span className="hidden w-24 text-right text-[12.5px] text-slate-500 lg:inline">{Number(m.runtime_ms).toFixed(1)} ms/req</span>
          </div>
        );
      })}
    </div>
  );
}

function HeadToHead({ models, imp }) {
  const hre = models.find(m => m.is_proposed);
  const best = models.find(m => m.name === imp?.best_single_model);
  if (!hre || !best) return null;
  const sig = imp['significant_at_0.05'];
  const p = imp.p_value_ndcg;
  const verdict = sig ? (imp.ndcg_gain_vs_best_single > 0 ? 'HRE is significantly better' : 'HRE is significantly worse')
                      : 'Statistically tied';
  const color = sig && imp.ndcg_gain_vs_best_single > 0 ? 'var(--c-green)' : sig ? 'var(--c-rose)' : 'var(--c-amber)';
  return (
    <div className="rec-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">Head to head</p>
          <h3 className="text-base font-semibold text-white">IntelliCommerce HRE vs {best.name}</h3>
        </div>
        <span className="rounded-full px-3 py-1 text-xs font-bold" style={{ background: `color-mix(in srgb, ${color} 13%, transparent)`, color, border: `1px solid color-mix(in srgb, ${color} 40%, transparent)` }}>{verdict}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {METRICS.slice(0, 3).map(mt => {
          const d = (hre[mt.key] || 0) - (best[mt.key] || 0);
          return (
            <div key={mt.key} className="rounded-xl border border-white/5 bg-white/[0.04] p-3">
              <p className="text-[12.5px] text-slate-400">{mt.label}</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-sm text-teal-300">{(hre[mt.key] || 0).toFixed(3)}</span>
                <span className="text-[12.5px] text-slate-500">vs</span>
                <span className="font-mono text-sm text-slate-200">{(best[mt.key] || 0).toFixed(3)}</span>
              </div>
              <p className={`mt-1 text-xs font-bold ${Math.abs(d) < 0.0005 ? 'text-slate-400' : d > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                {Math.abs(d) < 0.0005 ? '± 0.000' : `${d > 0 ? '+' : ''}${d.toFixed(3)}`}
              </p>
            </div>
          );
        })}
      </div>
      {p != null && (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-[12.5px] text-slate-400">
            <span>p-value (paired bootstrap on {hre && 'NDCG@10'})</span><span className="font-mono text-white">p = {p}</span>
          </div>
          <div className="relative h-2 rounded-full bg-gradient-to-r from-emerald-500/60 via-amber-400/50 to-rose-500/40">
            <span className="absolute top-0 h-2 w-px bg-white" style={{ left: '5%' }} title="0.05 threshold" />
            <span className="eval-pmark" style={{ left: `${Math.min(100, p * 100)}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {sig ? 'p < 0.05: the difference is very unlikely to be luck.'
                 : `p ≥ 0.05: a difference this small could easily come from which baskets happened to be in the test set, so the two models perform the same.`}
          </p>
        </div>
      )}
    </div>
  );
}

export default function Evaluation() {
  const isSupervisorMode = appMode.supervisorMode;
  const [data, setData] = useState(null);
  const [metric, setMetric] = useState('ndcg@10');
  const [err, setErr] = useState('');
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    api.get('/evaluation/models').then(r => setData(r.data)).catch(e => setErr(e.response?.data?.error || e.message));
  }, []);

  const exp = data?.experiment;
  const raw = exp?.models || [];
  const models = isSupervisorMode
    ? raw.filter(m => !/HRE|Hybrid/i.test(m.name)).map(m => (m.name.startsWith('ARM') ? { ...m, name: 'Apriori (ARM)' } : m))
    : raw;
  const imp = isSupervisorMode ? null : exp?.improvement;
  const p = exp?.protocol;
  const best = [...models].sort((a, b) => (b['ndcg@10'] || 0) - (a['ndcg@10'] || 0))[0];
  const armCmp = exp?.arm_comparison;

  if (err) return <div className="rec-stage !min-h-[14rem]"><p className="text-sm text-rose-300">{err}</p></div>;
  if (!data) return <div className="rec-stage !min-h-[14rem]"><span className="rec-run-spinner" /><p className="mt-3 text-sm text-slate-400">Loading evaluation results…</p></div>;
  if (!models.length) {
    return (
      <div className="rec-stage !min-h-[16rem]">
        <span className="text-4xl">📊</span>
        <h3 className="mt-4 text-base font-semibold text-white">No evaluation results yet</h3>
        <p className="mt-2 text-sm text-slate-400">Run <code className="rounded bg-white/10 px-1.5">python train.py</code> in the <code className="rounded bg-white/10 px-1.5">ml</code> folder.</p>
      </div>
    );
  }

  return (
    <div className="ev-page space-y-6">
      {/* hero */}
      <div className="rec-panel ev-hero">
        <span className="ev-hero-scan" aria-hidden="true" />
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-teal-300">Model evaluation · {exp.dataset}</p>
        <h2 className="mt-1 text-xl font-semibold text-white">
          {isSupervisorMode ? 'Benchmark results'
            : imp?.proposed_rank === 1 ? `IntelliCommerce HRE ranks #1 of ${models.length}`
            : `IntelliCommerce HRE ranks #${imp?.proposed_rank} of ${models.length}, statistically tied with ${imp?.best_single_model}`}
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">
          Every model recommended 10 products for the same {p?.test_cases?.toLocaleString()} unseen test carts. Half of each basket was shown, and the model had to guess the other half.
        </p>
        <div className="ev-tiles mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Models compared" value={models.length} color="var(--c-teal)" />
          <StatTile label="Test carts" value={p?.test_cases || 0} color="var(--c-rose)" delay={80} sub={p?.test_period ? `${p.test_period[0].slice(0, 7)} → ${p.test_period[1].slice(0, 7)}` : null} />
          <StatTile label="Best NDCG@10" value={best?.['ndcg@10'] || 0} decimals={3} color="var(--c-sky)" delay={160} sub={best?.name} />
          <StatTile label="Training baskets" value={p?.train_baskets || 0} color="var(--c-violet)" delay={240} sub="signals built only from these" />
        </div>
        <div className="ev-split mt-6"><p className="ev-split-k">DATA SPLIT PIPELINE</p><SplitTimeline p={p} /></div>
      </div>

      <EvalHolo models={models} metric={metric} label={METRICS.find(m => m.key === metric).label} />

      {/* leaderboard */}
      <div className="rec-panel">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">Leaderboard</p>
            <p className="text-sm text-slate-300">{METRICS.find(m => m.key === metric).desc}</p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Metric">
            {METRICS.map(m => (
              <button key={m.key} type="button" onClick={() => setMetric(m.key)} aria-pressed={metric === m.key}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${metric === m.key
                        ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <Leaderboard models={models} metric={metric} />
        <p className="mt-3 text-[12.5px] text-slate-500">Whiskers = 95% confidence interval (bootstrap over test carts). Overlapping whiskers mean the models are not reliably different.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {imp && <HeadToHead models={models} imp={imp} />}

        {armCmp && (
          <div className="rec-panel">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">Apriori vs FP-Growth</p>
            <h3 className="text-base font-semibold text-white">
              {armCmp.identical_rules ? 'Same rules, different cost' : 'Rule mining comparison'}
            </h3>
            <div className="mt-4 space-y-3">
              {[['Rules found', 'rule_count', '', 0], ['Runtime', 'runtime_ms', ' s', 2, 1000], ['Peak memory', 'peak_memory_mb', ' MB', 1]].map(([l, k, suf, dec, div = 1]) => {
                const a = (armCmp.apriori?.[k] || 0) / div, f = (armCmp.fpgrowth?.[k] || 0) / div, mx = Math.max(a, f, 0.0001);
                return (
                  <div key={k}>
                    <p className="mb-1 text-[12.5px] text-slate-400">{l}</p>
                    {[['Apriori', a, 'var(--c-sky)'], ['FP-Growth', f, 'var(--c-violet)']].map(([n, v, c]) => (
                      <div key={n} className="mb-1 grid grid-cols-[70px_1fr_70px] items-center gap-2 text-xs">
                        <span className="text-slate-300">{n}</span>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.05]"><div className="rec-meter-fill h-full rounded-full" style={{ width: `${(v / mx) * 100}%`, background: c }} /></div>
                        <span className="text-right font-mono text-slate-200"><CountUp value={v} decimals={dec} suffix={suf} /></span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {armCmp.identical_rules
                ? 'Both algorithms find exactly the same frequent item sets, so they share one row in the leaderboard. With 200 items and rules of up to 3 items, Apriori\'s vectorised implementation is the faster one here.'
                : 'The two algorithms produced different rule sets for these settings.'}
            </p>
          </div>
        )}
      </div>

      {/* glossary + full table */}
      <div className="rec-panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-slate-400">What the metrics mean</p>
          <button type="button" className="btn-secondary text-xs" onClick={() => setShowTable(s => !s)} aria-expanded={showTable}>
            {showTable ? 'Hide' : 'Show'} full results table
          </button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {METRICS.map(m => (
            <div key={m.key} className="rounded-xl border border-white/5 bg-white/[0.04] p-3">
              <p className="text-xs font-bold text-white">{m.label}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-slate-400">{m.desc}</p>
            </div>
          ))}
        </div>
        {showTable && (
          <div className="table-wrap fade-in mt-4">
            <table className="data-table">
              <thead>
                <tr><th>Rank</th><th>Model</th><th className="text-center">Hit@10</th><th className="text-center">NDCG@10</th><th className="text-center">NDCG 95% CI</th><th className="text-center">Precision</th><th className="text-center">Recall</th><th className="text-center">F1</th><th className="text-center">ms / request</th></tr>
              </thead>
              <tbody>
                {models.map(m => (
                  <tr key={m.name} className={m.is_proposed ? 'bg-teal-700/10' : ''}>
                    <td>#{m.rank}</td>
                    <td className="font-medium">{m.name}{m.is_proposed ? ' ★' : ''}
                      {m.note && !isSupervisorMode && <p className="mt-0.5 text-[12.5px] font-normal text-slate-500">{m.note}</p>}</td>
                    <td className="text-center">{m['hit@10']?.toFixed(3)}</td>
                    <td className="text-center">{m['ndcg@10']?.toFixed(3)}</td>
                    <td className="text-center text-xs text-slate-400">{m.ci95?.['ndcg@10'] ? `${m.ci95['ndcg@10'][0].toFixed(3)} – ${m.ci95['ndcg@10'][1].toFixed(3)}` : '—'}</td>
                    <td className="text-center">{m['precision@10']?.toFixed(3)}</td>
                    <td className="text-center">{m['recall@10']?.toFixed(3)}</td>
                    <td className="text-center">{m.f1?.toFixed(3)}</td>
                    <td className="text-center">{Number(m.runtime_ms).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
