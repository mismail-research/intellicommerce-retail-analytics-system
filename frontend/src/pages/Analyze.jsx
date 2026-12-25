import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { getActiveDataset } from '../datasetStore';
import appMode from '../config/appMode.json';
import Glyph from '../components/Glyph';
import { MiningAnimation, MODE_SCRIPT, RuleCard, StatTile, SweepGrid, withMinDuration } from '../components/AnalyzeVisuals';
import { useSfxOn } from '../sfx';

const MODES = [
  { key: 'manual', title: 'Manual', engine: 'Apriori', icon: 'grid', color: 'var(--c-sky)',
    text: 'Level-by-level candidate generation with your own support and confidence thresholds.' },
  { key: 'auto', title: 'Auto', engine: 'FP-Growth sweep', icon: 'tree', color: 'var(--c-violet)',
    text: 'Builds an FP-tree and tries 9 threshold settings, keeping the one with the best average lift.' },
  { key: 'hybrid', title: 'Hybrid', engine: 'Apriori + FP-Growth', icon: 'spark', color: 'var(--c-teal)',
    text: 'Runs both engines on the same data and merges their rules into one de-duplicated set.' },
];

function Slider({ label, value, min, max, step, onChange, hint }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="font-medium text-slate-300">{label}</span>
        <span className="font-mono font-bold text-teal-300">{(value * 100).toFixed(0)}%</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)}
             className="w-full cursor-pointer accent-teal-500" />
      {hint && <p className="mt-1 text-[12.5px] text-slate-500">{hint}</p>}
    </div>
  );
}

export default function Analyze() {
  const isSupervisorMode = appMode.supervisorMode;
  const modes = MODES.filter(m => !isSupervisorMode || m.key === 'manual');
  const [mode, setMode] = useState(isSupervisorMode ? 'manual' : 'hybrid');
  const [support, setSupport] = useState(0.02);
  const [confidence, setConfidence] = useState(0.3);
  const [status, setStatus] = useState('idle');  // idle | running | done | error
  useSfxOn(status, { running: 'powerup', done: 'success', error: 'alarm' });
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [grid, setGrid] = useState(null);

  const dataset = getActiveDataset();
  const current = MODES.find(m => m.key === mode);

  useEffect(() => {
    api.get('/admin/params').then(r => setGrid(r.data)).catch(() => {});
  }, []);

  const run = async () => {
    setStatus('running');
    setErr('');
    setResult(null);
    try {
      const payload = { mode, min_support: support, min_confidence: confidence };
      if (dataset?.csv_path) Object.assign(payload, { csv_path: dataset.csv_path, txn_col: dataset.txn_col, product_col: dataset.product_col });
      const { data } = await withMinDuration(api.post('/analyze', payload), 4200);
      setResult(data);
      setStatus('done');
    } catch (e) {
      setErr(e.response?.data?.error || e.message || 'Analysis failed');
      setStatus('error');
    }
  };

  const topRules = useMemo(() => (result?.rules || []).slice(0, 6), [result]);
  const maxLift = useMemo(() => Math.max(1, ...topRules.map(r => r.lift || 0)), [topRules]);
  const fmtPct = list => (list || []).map(v => `${(v * 100).toFixed(0)}%`).join(', ');

  return (
    <div className="an-page space-y-6">
      {/* Dataset banner */}
      <div className="rec-panel flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="rec-cat text-xl" aria-hidden="true"><Glyph name="database" /></span>
          <div>
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-teal-300">Active dataset</p>
            <h3 className="text-base font-semibold text-white">{dataset ? dataset.filename : 'UCI Online Retail II (default)'}</h3>
            {dataset && (
              <p className="mt-0.5 text-xs text-slate-400">
                Invoice column <span className="font-mono text-slate-200">{dataset.txn_col}</span> · Product column <span className="font-mono text-slate-200">{dataset.product_col}</span>
              </p>
            )}
          </div>
        </div>
        <span className="chip self-start border-teal-500/30 bg-teal-500/10 text-teal-300 sm:self-auto">● Ready for mining</span>
      </div>

      {/* Mode cards */}
      <div className="hp">
        <p className="hp-title">1 · Choose the mining engine</p>
        <div className="hp-rays" aria-hidden="true">{modes.map((m, i) => <span key={m.key} style={{ '--i': i, '--n': modes.length }} className={mode === m.key ? 'is-on' : ''} />)}</div>
        <div className={`hp-cards grid grid-cols-1 gap-5 ${modes.length > 1 ? 'md:grid-cols-3' : 'max-w-xl mx-auto'}`}>
          {modes.map((m, i) => (
            <button key={m.key} type="button" className="mode-card hp-card" style={{ '--c': m.color, '--f': `${i * 0.6}s` }}
                    aria-pressed={mode === m.key} onClick={() => setMode(m.key)} disabled={status === 'running'}>
              <span className="mode-check" aria-hidden="true">✓</span>
              <span className="mode-ico" aria-hidden="true"><Glyph name={m.icon} size={26} /></span><span className="mode-scan" aria-hidden="true" />
              <p className="mt-2 text-base font-semibold text-white">{m.title} mode</p>
              <p className="text-xs font-semibold" style={{ color: m.color }}>{m.engine}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{m.text}</p>
            </button>
          ))}
        </div>
        <div className="hp-base" aria-hidden="true">
          <span className="hp-disc" /><span className="hp-disc d2" /><span className="hp-core" />
          <span className="hp-label">{`${current.title.toUpperCase()} ENGINE · ${current.engine.toUpperCase()}`}</span>
        </div>
      </div>

      {/* Settings + run */}
      <div className="rec-panel">
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">2 · Settings</p>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end">
          {mode === 'auto' ? (
            <div className="flex-1 rounded-xl border border-violet-400/20 bg-violet-500/5 p-4 text-sm text-slate-300">
              <p className="font-semibold text-white">No manual thresholds needed</p>
              <p className="mt-1 text-xs text-slate-400">
                FP-Growth will try support {fmtPct(grid?.auto_supports) || '1%, 2%, 3%'} × confidence {fmtPct(grid?.auto_confidences) || '30%, 40%, 50%'} (set by the admin)
                and keep the setting with the best average lift.
              </p>
            </div>
          ) : (
            <div className="grid flex-1 grid-cols-1 gap-6 sm:grid-cols-2">
              <Slider label="Minimum support" value={support} min={0.01} max={0.1} step={0.01} onChange={setSupport}
                      hint="Share of baskets an item set must appear in. Retail data is sparse: 1–3% works well." />
              <Slider label="Minimum confidence" value={confidence} min={0.1} max={0.9} step={0.05} onChange={setConfidence}
                      hint="How often the 'then' item is bought when the 'if' items are." />
            </div>
          )}
          <button type="button" onClick={run} disabled={status === 'running'} className="rec-run lg:w-64"
                  style={{ background: `linear-gradient(135deg, #0b5f58, #0c7a70)` }}>
            {status === 'running'
              ? <><span className="rec-run-spinner" aria-hidden="true" /> Mining patterns…</>
              : <><Glyph name="bolt" size={18} /> Run {current.title.toLowerCase()} analysis</>}
          </button>
        </div>
      </div>

      {/* Running */}
      {status === 'running' && <MiningAnimation mode={mode} support={support} confidence={confidence} />}

      {status === 'error' && (
        <div className="rec-stage fade-in !min-h-[14rem]">
          <span className="text-rose-300" aria-hidden="true"><Glyph name="alert" size={40} /></span>
          <h3 className="mt-4 text-base font-semibold text-white">The analysis could not finish</h3>
          <p className="mt-2 max-w-lg text-center text-sm text-slate-400">{err}. Check that the ML service (port 5000) is running.</p>
        </div>
      )}

      {status === 'idle' && (
        <div className="rec-stage fade-in !min-h-[16rem]">
          <div className="rec-idle-orb"><span className="rec-idle-glyph" aria-hidden="true"><Glyph name={current.icon} size={40} /></span><span className="rec-idle-ring" /><span className="rec-idle-ring rec-idle-ring-2" /></div>
          <h3 className="mt-6 text-base font-semibold text-white">{MODE_SCRIPT[mode].name} is ready</h3>
          <p className="mt-2 max-w-md text-center text-sm text-slate-400">
            Press <b className="text-teal-300">Run {current.title.toLowerCase()} analysis</b> to scan every basket and discover which products are bought together.
          </p>
        </div>
      )}

      {/* Results */}
      {status === 'done' && result && (
        <div className="space-y-5">
          <div className="rec-results-head fade-in">
            <div className="flex items-center gap-3">
              <span className="rec-cat text-xl" aria-hidden="true">✅</span>
              <div>
                <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-teal-300">Analysis complete · saved to History</p>
                <p className="text-sm text-white">
                  {({ apriori: 'Apriori', fpgrowth: 'FP-Growth' })[result.algorithm] || result.algorithm} found <b>{result.rule_count}</b> association rules
                  {mode === 'auto' && result.min_support ? ` (best setting: support ${(result.min_support * 100).toFixed(0)}%, confidence ${(result.min_confidence * 100).toFixed(0)}%)` : ''}
                </p>
              </div>
            </div>
            <Link to="/rules" className="btn-secondary shrink-0 text-xs">Browse all rules →</Link>
          </div>

          <div className="ev-tiles an-tiles grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile label="Rules found" value={result.rule_count} color="var(--c-teal)" delay={0} />
            <StatTile label="Average lift" value={result.avg_lift} decimals={2} suffix="×" color="var(--c-sky)" delay={80}
                      sub="> 1 means bought together more than by chance" />
            <StatTile label="Runtime" value={result.runtime_ms / 1000} decimals={2} suffix=" s" color="var(--c-amber)" delay={160}
                      sub={mode === 'auto' ? 'all 9 sweep runs' : mode === 'hybrid' ? 'both engines' : null} />
            {result.baskets_used
              ? <StatTile label="Baskets mined" value={result.baskets_used} color="var(--c-violet)" delay={240} sub={`top ${result.items_used} products`} />
              : <StatTile label="Support / confidence" value={(result.min_support || support) * 100} suffix="%" color="var(--c-violet)" delay={240}
                          sub={`confidence ≥ ${((result.min_confidence || confidence) * 100).toFixed(0)}%`} />}
          </div>

          {result.apriori_rules !== undefined && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <StatTile label="Apriori rules" value={result.apriori_rules} color="var(--c-sky)" delay={0} />
              <StatTile label="FP-Growth rules" value={result.fpgrowth_rules} color="var(--c-violet)" delay={80} />
              <StatTile label="Unique after merge" value={result.rule_count} color="var(--c-teal)" delay={160}
                        sub={result.apriori_rules === result.fpgrowth_rules && result.rule_count === result.apriori_rules
                          ? 'Both engines found exactly the same rules' : null} />
            </div>
          )}

          {mode === 'auto' && <SweepGrid sweep={result.sweep} chosen={result} />}

          {topRules.length > 0 && (
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Strongest patterns discovered</p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {topRules.map((r, i) => (
                  <RuleCard key={`${r.antecedents.join('|')}>${r.consequents.join('|')}`} rule={r} rank={i + 1} maxLift={maxLift}
                            color={current.color} delay={300 + i * 110} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
