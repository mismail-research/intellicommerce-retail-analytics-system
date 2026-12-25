import { useEffect, useMemo, useState } from 'react';
import api from '../api';
import { TOP_OPTIONS, useTopN } from '../topN';
import appMode from '../config/appMode.json';
import {
  IdlePreview, NoMatches, ProductPicker, RecCard, ResultsHeader, SearchingAnimation, withMinDuration,
} from '../components/RecommendationVisuals';
import { RecRadar } from '../components/ModuleVisuals';
import { useSfxOn } from '../sfx';
import Glyph from '../components/Glyph';

/* Status steps shown while each engine "searches" */
const STEPS = {
  arm: ['Reading the product', 'Scanning association rules', 'Matching IF → THEN patterns', 'Ranking by lift'],
  hybrid: ['Encoding the cart', 'Item-CF neighbours', 'Firing ARM rules', 'SVD taste vectors', 'Tree re-ranking', 'Fusing scores'],
  cooc: ['Reading the product', 'Scanning baskets', 'Counting co-purchases', 'Ranking pairs'],
};

const ENGINES = {
  hybrid_hre: { label: 'Hybrid HRE engine', steps: STEPS.hybrid, accent: 'var(--c-teal)' },
  apriori_arm: { label: 'Apriori rule engine', steps: STEPS.arm, accent: 'var(--c-sky)' },
  fpgrowth_tree: { label: 'FP-Growth rule engine', steps: STEPS.arm, accent: 'var(--c-violet)' },
  cooccurrence: { label: 'Co-occurrence engine', steps: STEPS.cooc, accent: 'var(--c-amber)' },
};

/** Basic / rule-based call shared by several engines. */
async function fetchRuleRecs(product) {
  const { data } = await api.get(`/recommend?product=${encodeURIComponent(product)}`);
  return { recs: data.recommendations || [], source: data.source };
}

/**
 * One workspace = product picker + Run button + (idle preview | search animation | result cards).
 * `run(product)` must resolve to { recs, kind: 'rule' | 'fusion', source?, note?, engine }.
 */
function RecWorkspace({ title, subtitle, badge, products, productsLoading, engine, run, extraControls, runLabel = 'Run recommendations' }) {
  const [product, setProduct] = useState('');
  const [status, setStatus] = useState('idle');  // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useSfxOn(status, { loading: 'scan', done: 'deal', error: 'alarm' });

  useEffect(() => { if (!product && products.length) setProduct(products[0]); }, [products, product]);

  const choose = p => { setProduct(p); setStatus('idle'); setResult(null); setError(''); };

  const go = async () => {
    if (!product) return;
    setStatus('loading');
    setError('');
    try {
      const res = await withMinDuration(run(product), 2200);
      setResult(res);
      setStatus('done');
    } catch (e) {
      setError(e.response?.data?.error || e.message || 'Recommendation failed');
      setStatus('error');
    }
  };

  const maxLift = useMemo(() => Math.max(1, ...(result?.recs || []).map(r => r.lift || 0)), [result]);
  const maxScore = useMemo(() => Math.max(0.0001, ...(result?.recs || []).map(r => r.score || 0)), [result]);

  return (
    <div className="space-y-5">
      <div className="rec-panel rec-console">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">{title}</h3>
            <p className="mt-1 max-w-2xl text-xs text-slate-400">{subtitle}</p>
          </div>
          {badge && <span className="chip text-[11.5px] font-semibold" style={{ color: engine.accent, borderColor: `color-mix(in srgb, ${engine.accent} 33%, transparent)` }}>{badge}</span>}
        </div>

        {extraControls}

        <div className="flex flex-col gap-3 sm:flex-row">
          <ProductPicker products={products} value={product} onChange={choose} loading={productsLoading} />
          <button type="button" onClick={go} disabled={status === 'loading' || !product} className="rec-run">
            {status === 'loading' ? <><span className="rec-run-spinner" aria-hidden="true" /> Searching…</> : <>✦ {runLabel}</>}
          </button>
        </div>
      </div>

      {status === 'idle' && <IdlePreview product={product} engineLabel={engine.label} />}

      {status === 'loading' && <SearchingAnimation product={product} steps={engine.steps} catalog={products} />}

      {status === 'error' && (
        <NoMatches product={product} message={`Something went wrong: ${error}. Is the ML service running?`} />
      )}

      {status === 'done' && result && (
        result.recs.length === 0 ? (
          <NoMatches
            product={product}
            message={result.emptyMessage || 'No rule or co-purchase pattern links this product to others yet. Try a more popular product, or lower the confidence filter.'}
          />
        ) : (
          <div className="space-y-4">
            <ResultsHeader product={product} count={result.recs.length} engine={result.engine} note={result.note} onReset={() => choose(product)} />
            <RecRadar product={product} items={result.recs.map(r => (result.kind === 'rule'
              ? { name: r.product, value: r.confidence || 0, label: `${((r.confidence || 0) * 100).toFixed(0)}% confidence · lift ${(r.lift || 0).toFixed(2)}×` }
              : { name: r.product, value: (r.score || 0) / maxScore, label: `Fusion score ${(r.score || 0).toFixed(3)}` }))} />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {result.recs.map((r, i) => (
                <RecCard
                  key={r.product}
                  rec={r}
                  rank={i + 1}
                  kind={result.kind}
                  source={result.source}
                  maxLift={maxLift}
                  maxScore={maxScore}
                  accent={engine.accent}
                  delay={i * 110}
                />
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}

export default function Recommendations() {
  const isSupervisorMode = appMode.supervisorMode;
  const [activeTab, setActiveTab] = useState('basic');
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);

  // Selective tab settings
  const [selectedModel, setSelectedModel] = useState(isSupervisorMode ? 'apriori_arm' : 'hybrid_hre');
  const [minConf, setMinConf] = useState(0.25);
  const [topN, setTopN] = useTopN();

  useEffect(() => {
    api.get('/products')
      .then(r => setProducts(r.data.products || []))
      .catch(e => console.error('Failed to load products catalog', e))
      .finally(() => setProductsLoading(false));
  }, []);

  const tabs = [
    ['basic', 'Basic', 'Association rules', '🔗'],
    ['hybrid', 'Hybrid AI', 'HRE fusion', '✨'],
    ['selective', 'Selective AI', 'Pick the engine', '🎛️'],
  ].filter(([k]) => !isSupervisorMode || k !== 'hybrid');

  /* ── engine runners ── */
  const runBasic = async product => {
    const { recs, source } = await fetchRuleRecs(product);
    return {
      recs, source, kind: 'rule',
      engine: source === 'cooccurrence' ? 'Co-occurrence fallback' : 'Association rules',
      note: source === 'cooccurrence' ? 'No association rule starts with this product, so these are its most frequent basket companions.' : null,
    };
  };

  const runHybrid = async (product, n = 6) => {
    const { data } = await api.post('/hybrid/recommend', { product, top_n: n });
    return { recs: data.recommendations || [], kind: 'fusion', engine: 'HRE fusion' };
  };

  const runSelective = async product => {
    const eng = ENGINES[selectedModel];
    if (selectedModel === 'hybrid_hre') {
      return { ...(await runHybrid(product, topN)), engine: eng.label };
    }
    const { recs, source } = await fetchRuleRecs(product);
    if (selectedModel === 'cooccurrence') {
      return { recs: recs.slice(0, topN), source, kind: 'rule', engine: eng.label };
    }
    const kept = recs.filter(r => (r.confidence || 0) >= minConf).slice(0, topN);
    return {
      recs: kept, source, kind: 'rule', engine: eng.label,
      note: source === 'cooccurrence' ? 'No rule matched, so co-occurrence results are shown.' : null,
      emptyMessage: recs.length
        ? `${recs.length} match${recs.length > 1 ? 'es' : ''} found, but none reach ${(minConf * 100).toFixed(0)}% confidence. Lower the filter to see them.`
        : undefined,
    };
  };

  const selectiveControls = (
    <div className="rec-ctl mb-4 grid grid-cols-1 gap-4 rounded-xl border border-white/5 bg-white/[0.04] p-4 md:grid-cols-3">
      <div className="md:col-span-1">
        <p className="mb-2 text-xs font-medium text-slate-300">Engine</p>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(ENGINES)
            .filter(([k]) => !isSupervisorMode || (k !== 'hybrid_hre' && k !== 'fpgrowth_tree'))
            .map(([k, e]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSelectedModel(k)}
                aria-pressed={selectedModel === k}
                className="rounded-lg border px-2.5 py-2 text-left text-[12.5px] font-semibold transition"
                style={selectedModel === k
                  ? { borderColor: e.accent, background: `color-mix(in srgb, ${e.accent} 12%, transparent)`, color: 'var(--strong)' }
                  : { borderColor: 'rgb(var(--fg) / 0.14)', color: 'var(--c-slate)' }}
              >
                {e.label.replace(' engine', '').replace(' rule', '')}
              </button>
            ))}
        </div>
      </div>
      <div>
        <div className="mb-2 flex justify-between text-xs">
          <span className="font-medium text-slate-300">Min confidence</span>
          <span className="font-mono font-bold text-teal-300">{(minConf * 100).toFixed(0)}%</span>
        </div>
        <input type="range" min="0.05" max="0.9" step="0.05" value={minConf}
               onChange={e => setMinConf(+e.target.value)}
               disabled={selectedModel === 'hybrid_hre' || selectedModel === 'cooccurrence'}
               className="w-full cursor-pointer accent-teal-500 disabled:opacity-40" />
        <p className="mt-1 text-[12.5px] text-slate-500">Applies to the Apriori and FP-Growth engines.</p>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-slate-300">How many results</p>
        <div className="flex gap-2">
          {TOP_OPTIONS.map(n => (
            <button key={n} type="button" onClick={() => setTopN(n)} aria-pressed={topN === n}
                    className={`flex-1 rounded-lg border py-2 text-xs font-semibold transition ${topN === n
                      ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
              Top {n}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="hp hp-rec">
        <p className="hp-title">Choose the recommendation engine</p>
        <div className="hp-rays" aria-hidden="true">{tabs.map(([k], i) => <span key={k} style={{ '--i': i, '--n': tabs.length }} className={activeTab === k ? 'is-on' : ''} />)}</div>
        <div className="rec-tabs hp-cards hp-tabs" role="tablist" aria-label="Recommendation engines">
          {tabs.map(([k, t, sub], i) => (
            <button key={k} type="button" role="tab" aria-selected={activeTab === k} onClick={() => setActiveTab(k)}
                    className="rec-tab mode-card hp-card" aria-pressed={activeTab === k}
                    style={{ '--c': ['var(--c-teal)', 'var(--c-violet)', 'var(--c-sky)'][i % 3], '--f': `${i * 0.6}s` }}>
              <span className="mode-ico" aria-hidden="true"><Glyph name={{ basic: 'nodes', hybrid: 'spark', selective: 'grid' }[k] || 'chip'} size={24} /></span>
              <span className="mode-scan" aria-hidden="true" />
              <span className="flex flex-col text-left">
                <span className="text-base font-semibold text-white">{t}</span>
                <span className="text-[12.5px] font-semibold" style={{ color: 'var(--c)' }}>{sub}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="hp-base" aria-hidden="true">
          <span className="hp-disc" /><span className="hp-disc d2" /><span className="hp-core" />
          <span className="hp-label">{`${(tabs.find(([k]) => k === activeTab) || [])[1] || ''} \u00B7 ENGINE ONLINE`.toUpperCase()}</span>
        </div>
      </div>

      {/* key={tab} gives each tab its own state and replays the page fade */}
      <div key={activeTab} className="page-enter">
        {activeTab === 'basic' && (
          <RecWorkspace
            title="Basic recommendations"
            subtitle="Lift-ranked cross-sell suggestions from the association rules mined by Apriori / FP-Growth. If no rule starts with the product, the most frequent basket companions are shown instead."
            badge="ARM · co-occurrence fallback"
            products={products}
            productsLoading={productsLoading}
            engine={{ label: 'association-rule engine', steps: STEPS.arm, accent: 'var(--c-teal)' }}
            run={runBasic}
          />
        )}
        {activeTab === 'hybrid' && (
          <RecWorkspace
            title="Hybrid AI recommendations (HRE)"
            subtitle="Blends item-CF, association rules, SVD matrix factorisation, popularity and a gradient-boosted ranker into one score, with the weights tuned on validation data."
            badge="Multi-model fusion"
            products={products}
            productsLoading={productsLoading}
            engine={{ label: 'Hybrid HRE engine', steps: STEPS.hybrid, accent: 'var(--c-teal)' }}
            run={p => runHybrid(p)}
            runLabel="Run hybrid recommendations"
          />
        )}
        {activeTab === 'selective' && (
          <RecWorkspace
            title="Selective AI console"
            subtitle="Choose the engine, the minimum confidence and how many results to return, then run it on any product."
            badge={ENGINES[selectedModel].label}
            products={products}
            productsLoading={productsLoading}
            engine={ENGINES[selectedModel]}
            run={runSelective}
            extraControls={selectiveControls}
          />
        )}
      </div>
    </div>
  );
}
