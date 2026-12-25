import { useEffect, useMemo, useState } from 'react';
import api from '../api';
import { TOP_OPTIONS, useTopN } from '../topN';
import { IdlePreview, NoMatches, ProductPicker, ResultsHeader, withMinDuration } from '../components/RecommendationVisuals';
import { FusionAnimation, FusionCard, WeightsReactor } from '../components/HybridVisuals';
import { RecRadar } from '../components/ModuleVisuals';
import { useSfxOn } from '../sfx';

export default function Hybrid() {
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [product, setProduct] = useState('');
  const [topN, setTopN] = useTopN();
  const [status, setStatus] = useState('idle');  // idle | loading | done | error
  useSfxOn(status, { loading: 'scan', done: 'deal', error: 'alarm' });
  const [recs, setRecs] = useState([]);
  const [hre, setHre] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get('/products')
      .then(r => { const list = r.data.products || []; setProducts(list); if (list.length) setProduct(list[0]); })
      .catch(e => setErr(e.response?.data?.error || e.message))
      .finally(() => setLoadingProducts(false));
    // weights chosen by the last evaluation run (the live model uses the same ones)
    api.get('/hybrid/weights').then(r => setHre(r.data?.hre || null)).catch(() => {});
  }, []);

  const choose = p => { setProduct(p); setStatus('idle'); setRecs([]); };

  const run = async () => {
    if (!product) return;
    setStatus('loading');
    setErr('');
    try {
      const { data } = await withMinDuration(api.post('/hybrid/recommend', { product, top_n: topN }), 3600);
      setRecs(data.recommendations || []);
      if (data.hre) setHre(h => ({ ...h, ...data.hre }));
      setStatus('done');
    } catch (e) {
      setErr(e.response?.data?.error || e.message || 'Hybrid recommendation failed');
      setStatus('error');
    }
  };

  const maxScore = useMemo(() => Math.max(0.0001, ...recs.map(r => r.score || 0)), [recs]);

  return (
    <div className="space-y-5">
      <div className="rec-panel rec-console">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white"><span className="text-teal-300">✦</span> Hybrid Recommendation Engine</h3>
            <p className="mt-1 max-w-2xl text-xs text-slate-400">
              Five signals score every candidate product; the HRE multiplies each by a learned weight and adds them up.
              The weights below were chosen automatically on validation data.
            </p>
          </div>
          <div className="hy-topn flex gap-1.5" role="group" aria-label="Number of results">
            {TOP_OPTIONS.map(n => (
              <button key={n} type="button" onClick={() => setTopN(n)} aria-pressed={topN === n}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${topN === n
                        ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
                Top {n}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4"><WeightsReactor hre={hre} /></div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <ProductPicker products={products} value={product} onChange={choose} loading={loadingProducts} />
          <button type="button" onClick={run} disabled={status === 'loading' || !product} className="rec-run">
            {status === 'loading' ? <><span className="rec-run-spinner" aria-hidden="true" /> Fusing signals…</> : <>⚡ Run hybrid recommendations</>}
          </button>
        </div>
      </div>

      {status === 'idle' && <IdlePreview product={product} engineLabel="hybrid engine" />}
      {status === 'loading' && <FusionAnimation product={product} hre={hre} />}
      {status === 'error' && <NoMatches product={product} message={`Something went wrong: ${err}. Is the ML service running?`} />}
      {status === 'done' && (
        recs.length === 0
          ? <NoMatches product={product} message="None of the five signals links this product to others yet. Try a more popular product." />
          : (
            <div className="space-y-4">
              <ResultsHeader product={product} count={recs.length} engine="HRE fusion" onReset={() => choose(product)} />
              <RecRadar product={product} title="Hybrid AI radar" items={recs.map(r => ({ name: r.product, value: (r.score || 0) / maxScore, label: `HRE score ${(r.score || 0).toFixed(3)} · ${(r.score || 0) / maxScore >= 0.999 ? 'strongest match' : `${(((r.score || 0) / maxScore) * 100).toFixed(0)}% of the top score`}` }))} />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {recs.map((r, i) => <FusionCard key={r.product} rec={r} rank={i + 1} maxScore={maxScore} delay={i * 110} />)}
              </div>
            </div>
          )
      )}
    </div>
  );
}
