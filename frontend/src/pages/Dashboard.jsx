import { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area, CartesianGrid, ReferenceDot } from 'recharts';
import api from '../api';
import { TOP_OPTIONS, useTopN } from '../topN';
import { downloadCsv, downloadPdf } from '../exportUtils';
import appMode from '../config/appMode.json';
import { displayNameOf, useCurrentUser } from '../userSession';
import { CountUp } from '../components/AnalyzeVisuals';
import { categoryOf } from '../components/RecommendationVisuals';
import { HoloSales, EngineCore, RuleTree, RuleFeed } from '../components/DashboardVisuals';
import HoloWave from '../components/HoloWave';
import { FibreRank } from '../components/ConsoleVisuals';
import { NeuralGlobe, Odometer, Spark, tilt, GlowDonut, RaceCompare } from '../components/Premium';

const COLORS = ['var(--c-teal)', 'var(--c-sky)', 'var(--c-amber)', 'var(--c-rose)', 'var(--c-green)', 'var(--c-violet)'];

// Compact axis labels (1.2M, 90K) so large values aren't clipped by the axis width
const compact = v => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
const money = v => `£${Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v)}`;
const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/**
 * One tooltip for every chart. Recharts colours pie-slice tooltip text black by default
 * (unreadable on the dark card), so all text here is set explicitly to light colours.
 */
function ChartTooltip({ active, payload, label, format = v => Number(v).toLocaleString(), unit = '' }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  const color = p.payload?.fill || p.color || p.fill || 'var(--c-teal)';
  const name = label ?? p.name ?? p.payload?.name;
  return (
    <div className="dash-tip">
      {name !== undefined && <p className="dash-tip-title">{typeof name === 'string' && name.length > 34 ? titleCase(name) : name}</p>}
      {payload.map(item => (
        <p key={item.dataKey || item.name} className="dash-tip-row">
          <span className="dash-tip-dot" style={{ background: item.payload?.fill || item.color || color }} />
          <span className="text-slate-300">{item.payload?.tipLabel || item.name || item.dataKey}</span>
          <b className="ml-auto text-white">{format(item.value)}{unit}</b>
        </p>
      ))}
    </div>
  );
}

/** Dark value bubble pinned above a peak month (light and dark theme). */
function PeakBubble({ viewBox, value }) {
  if (!viewBox) return null;
  const { x, y } = viewBox, w = 64;
  return (
    <g className="peak-bubble">
      <rect x={x - w / 2} y={y - 40} width={w} height={24} rx={8} />
      <path d={`M${x - 6},${y - 16} L${x},${y - 9} L${x + 6},${y - 16} Z`} />
      <text x={x} y={y - 23.5}>{value}</text>
    </g>
  );
}

export default function Dashboard() {
  const isSupervisorMode = appMode.supervisorMode;
  const [data, setData] = useState(null);
  const [compareData, setCompareData] = useState(null);
  const [liveRules, setLiveRules] = useState([]);
  const [err, setErr] = useState('');

  // Modal State for Card Clicks: 'transactions' | 'products' | 'rules' | 'recommendations' | null
  const [activeModal, setActiveModal] = useState(null);

  // Data states for modal content
  const [productsList, setProductsList] = useState([]);
  const [rulesList, setRulesList] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [recsList, setRecsList] = useState([]);
  const [modalSearch, setModalSearch] = useState('');
  const [modalLoading, setModalLoading] = useState(false);

  const [topN, setTopN] = useTopN();  // same choice as the Hybrid / Selective pages
  const userName = displayNameOf(useCurrentUser());

  useEffect(() => {
    Promise.all([
      api.get('/dashboard'),
      api.get('/compare').catch(() => ({ data: null })),
    ]).then(([resDash, resComp]) => {
      setData(resDash.data);
      if (resComp.data) {
        setCompareData(resComp.data);
      }
    }).catch(e => setErr(e.response?.data?.error || e.message));
    // Rules for the Live AI view (loaded separately so the main dashboard never waits for them)
    api.get('/rules?page=1&limit=500').then(r => setLiveRules(r.data?.rules || [])).catch(() => setLiveRules([]));
  }, []);

  // Fetch real data when a card modal opens
  const openCardModal = async (cardType) => {
    setActiveModal(cardType);
    setModalSearch('');
    setModalLoading(true);

    try {
      if (cardType === 'products' || cardType === 'recommendations') {
        const { data: prodData } = await api.get('/products');
        const list = prodData.products || [];
        setProductsList(list);
        if (list.length > 0) {
          setSelectedProduct(list[0]);
          if (cardType === 'recommendations') {
            fetchRecs(list[0]);
          }
        }
      }

      if (cardType === 'rules') {
        const { data: rulesData } = await api.get('/rules?page=1&limit=100');
        setRulesList(rulesData.rules || []);
      }
    } catch (e) {
      console.error('Failed loading modal data', e);
    } finally {
      setModalLoading(false);
    }
  };

  const fetchRecs = async (prodName) => {
    if (!prodName) return;
    setModalLoading(true);
    try {
      const { data: recData } = await api.get(`/recommend?product=${encodeURIComponent(prodName)}`);
      setRecsList(recData.recommendations || []);
    } catch (e) {
      setRecsList([]);
    } finally {
      setModalLoading(false);
    }
  };

  // Derived insights (memoised before any early return so hook order stays stable)
  const insights = useMemo(() => {
    if (!data) return null;
    const trend = data.sales_trend || [];
    const bestMonth = trend.reduce((b, t) => (t.sales > (b?.sales ?? -Infinity) ? t : b), null);
    const totalSales = trend.reduce((a, t) => a + (t.sales || 0), 0);
    const cats = data.categories || [];
    const catTotal = cats.reduce((a, c) => a + c.value, 0) || 1;
    const topCat = cats[0];
    const last = trend[trend.length - 2], prev = trend[trend.length - 3];  // last complete months
    const mom = last && prev && prev.sales ? ((last.sales - prev.sales) / prev.sales) * 100 : null;
    return { bestMonth, totalSales, catTotal, topCat, mom, last };
  }, [data]);

  if (err) {
    return (
      <div className="rec-stage !min-h-[16rem]">
        <span className="text-4xl" aria-hidden="true">⚠️</span>
        <h3 className="mt-4 text-base font-semibold text-white">Dashboard data is unavailable</h3>
        <p className="mt-2 max-w-md text-center text-sm text-slate-400">{err}. Check that the ML service (port 5000) is running.</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-5">
        <div className="dash-skeleton h-28" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="dash-skeleton h-36" />)}</div>
        <div className="dash-skeleton h-80" />
      </div>
    );
  }

  const avgLift = data.arm?.avg_lift || 0;

  const exportCsv = () => {
    const rows = [
      { metric: 'Transactions', value: data.total_transactions },
      { metric: 'Products', value: data.total_products },
      { metric: 'Rules Generated', value: data.total_rules },
      { metric: 'Average Rule Lift', value: avgLift },
      ...((data.top_products || []).slice(0, topN).map(p => ({ metric: `Top Product: ${p.name}`, value: p.quantity }))),
      ...((data.sales_trend || []).map(t => ({ metric: `Monthly Sales: ${t.date}`, value: t.sales }))),
      ...((data.categories || []).map(c => ({ metric: `Category: ${c.name}`, value: c.value }))),
    ];
    downloadCsv('kpi_summary.csv', rows, ['metric', 'value']);
  };

  const exportPdf = async () => {
    const lines = [
      `User: ${userName}`,
      `Transactions: ${data.total_transactions}`,
      `Products: ${data.total_products}`,
      `Rules Generated: ${data.total_rules}`,
      `Average Rule Lift: ${avgLift}`,
      '',
      `Top ${topN} Products:`,
      ...(data.top_products || []).slice(0, topN).map(p => `  • ${p.name}: ${p.quantity}`),
      '',
      'Monthly Sales Trend:',
      ...(data.sales_trend || []).map(t => `  • ${t.date}: ${t.sales.toLocaleString()}`),
      '',
      'Product Categories Share:',
      ...(data.categories || []).map(c => `  • ${c.name}: ${c.value.toLocaleString()} items`),
    ];
    await downloadPdf('kpi_summary.pdf', 'IntelliCommerce — KPI Summary', lines);
  };

  const compareChartData = compareData ? [
    {
      name: 'Apriori',
      rules: compareData.apriori?.rule_count,
      runtime: compareData.apriori?.runtime_ms,
      lift: compareData.apriori?.avg_lift,
      memory: compareData.apriori?.peak_memory_mb,
    },
    {
      name: 'FP-Growth',
      rules: compareData.fpgrowth?.rule_count,
      runtime: compareData.fpgrowth?.runtime_ms,
      lift: compareData.fpgrowth?.avg_lift,
      memory: compareData.fpgrowth?.peak_memory_mb,
    },
  ] : [];

  const cards = [
    { type: 'transactions', title: 'Transactions', value: data.total_transactions, subtitle: 'Order baskets (invoices)', icon: '🛒', tag: 'View records', accent: 'var(--c-teal)',
      spark: (data.sales_trend || []).map(t => t.sales), sparkKind: 'area', sparkLabel: 'Monthly sales trend' },
    { type: 'products', title: 'Products', value: data.total_products, subtitle: 'Unique retail SKUs', icon: '📦', tag: 'View catalog', accent: 'var(--c-sky)',
      spark: (data.top_products || []).slice(0, 10).map(p => p.quantity), sparkKind: 'bars', sparkLabel: 'Units of the top 10 products' },
    { type: 'rules', title: 'Rules generated', value: data.total_rules, subtitle: 'Association rules mined', icon: '⚡', tag: 'View rules', accent: 'var(--c-amber)',
      spark: [...liveRules].sort((a, b) => b.lift - a.lift).slice(0, 24).map(r => r.lift), sparkKind: 'bars', sparkLabel: 'Lift of the strongest rules' },
    { type: 'recommendations', title: 'Average rule lift', value: avgLift, decimals: 2, suffix: '×', subtitle: 'How much rules beat chance', icon: '🎯', tag: 'Try engine', accent: 'var(--c-violet)',
      spark: [...liveRules].map(r => r.confidence).sort((a, b) => b - a), sparkKind: 'area', sparkLabel: 'Confidence of every rule' },
  ];

  const cats = (data.categories || []).map((c, i) => ({ ...c, fill: COLORS[i % COLORS.length], tipLabel: 'Line items' }));
  const topProducts = (data.top_products || []).slice(0, topN).map(p => ({ ...p, short: titleCase(p.name).slice(0, 28) + (p.name.length > 28 ? '…' : ''), tipLabel: 'Units sold' }));
  const maxQty = Math.max(1, ...topProducts.map(p => p.quantity));
  const cmp = compareChartData;

  return (
    <div className="space-y-6">
      {/* ── Hero ── */}
      <div className="dash-hero hero-x">
        <div className="hero-aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="relative grid items-center gap-2 lg:grid-cols-[1.1fr_1fr]">
          <div className="py-2">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.18em] text-teal-300">Retail intelligence overview</p>
            <h2 className="mt-1 text-2xl font-bold text-white" style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>
              Welcome back, <span className="dash-name">{userName}</span> 👋
            </h2>
            {insights?.totalSales ? (
              <p className="hero-total"><Odometer prefix="£" value={insights.totalSales / 1e6} decimals={2} suffix="M" /></p>
            ) : null}
            <p className="mt-1 text-sm text-slate-400">
              {insights?.totalSales ? <>in sales across {data.sales_trend.length} months · </> : null}
              click any card to explore the records behind it.
            </p>
            <div className="hero-chips">
              <span>🧺 {data.total_transactions?.toLocaleString()} baskets</span>
              <span>📦 {data.total_products?.toLocaleString()} products</span>
              <span>⚡ {data.total_rules} rules</span>
              <span>🎯 {avgLift.toFixed(2)}× avg lift</span>
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={exportCsv} className="btn-secondary text-xs">⬇ CSV</button>
              <button onClick={exportPdf} className="btn-secondary text-xs">⬇ PDF</button>
            </div>
          </div>
          <NeuralGlobe rules={liveRules} />
        </div>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <button key={c.type} type="button" onClick={() => openCardModal(c.type)} className="dash-kpi is-tilt" style={{ '--c': c.accent, animationDelay: `${i * 80}ms` }} {...tilt}>
            <div className="flex items-start justify-between">
              <span className="dash-kpi-icon" aria-hidden="true">{c.icon}</span>
              <span className="dash-kpi-tag">{c.tag} →</span>
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white"><Odometer value={c.value || 0} decimals={c.decimals || 0} suffix={c.suffix || ''} /></p>
            <p className="mt-1 text-sm font-semibold text-white">{c.title}</p>
            <p className="text-xs text-slate-400">{c.subtitle}</p>
            <div className="kpi-spark" style={{ color: c.accent }}><Spark values={c.spark || []} kind={c.sparkKind} label={c.sparkLabel} /><small>{c.sparkLabel}</small></div>
            <span className="dash-kpi-glow" aria-hidden="true" />
            <span className="kpi-glare" aria-hidden="true" />
          </button>
        ))}
      </div>

      {/* ── Insights strip ── */}
      {insights && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {insights.bestMonth && (
            <div className="dash-insight" style={{ '--c': 'var(--c-teal)' }}>
              <span aria-hidden="true">🏆</span>
              <div><p className="text-[12.5px] uppercase tracking-wider text-slate-500">Best month</p>
                <p className="text-sm text-white"><b>{insights.bestMonth.date}</b> · {money(insights.bestMonth.sales)}</p></div>
            </div>
          )}
          {insights.mom !== null && (
            <div className="dash-insight" style={{ '--c': insights.mom >= 0 ? 'var(--c-green)' : 'var(--c-rose)' }}>
              <span aria-hidden="true">{insights.mom >= 0 ? '📈' : '📉'}</span>
              <div><p className="text-[12.5px] uppercase tracking-wider text-slate-500">Last full month vs previous</p>
                <p className="text-sm text-white"><b style={{ color: insights.mom >= 0 ? 'var(--c-green)' : 'var(--c-rose)' }}>{insights.mom >= 0 ? '+' : ''}{insights.mom.toFixed(1)}%</b> · {insights.last.date}</p></div>
            </div>
          )}
          {insights.topCat && (
            <div className="dash-insight" style={{ '--c': 'var(--c-amber)' }}>
              <span aria-hidden="true">{categoryOf(insights.topCat.name).icon}</span>
              <div><p className="text-[12.5px] uppercase tracking-wider text-slate-500">Largest category</p>
                <p className="text-sm text-white"><b>{insights.topCat.name}</b> · {((insights.topCat.value / insights.catTotal) * 100).toFixed(0)}% of line items</p></div>
            </div>
          )}
        </div>
      )}

      {/* ── Live AI view: holographic panels built from the same real data ── */}
      <section className="holo-zone" aria-label="Live AI view">
        <div className="holo-title">
          <div><h3>Live AI view</h3><p>Your sales, the rule engine and its recommendations, animated from the active dataset</p></div>
          <span className="holo-live">DATASET ONLINE</span>
        </div>
        <div className="relative grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="xl:col-span-3"><HoloSales trend={data.sales_trend || []} /></div>
          <div className="xl:col-span-2"><EngineCore arm={data.arm || {}} rules={liveRules} totalTransactions={data.total_transactions} totalRules={data.total_rules} /></div>
          <div className="xl:col-span-3"><RuleTree rules={liveRules} /></div>
          <div className="xl:col-span-2"><RuleFeed rules={liveRules} /></div>
        </div>
      </section>

      {/* ── Sales trend ── */}
      {data.sales_trend?.length > 0 && (
        <div className="dash-card fx3d stage-card sales-3d">
          <div className="dash-card-head">
            <div><h3>Monthly sales</h3><p>Revenue per month (quantity × unit price)</p></div>
            <span className="chip">{data.sales_trend[0].date} → {data.sales_trend[data.sales_trend.length - 1].date}</span>
          </div>
          <HoloWave data={data.sales_trend} format={money} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* ── Top products (ranked bars, readable names) ── */}
        <div className="dash-card fx3d stage-card tp-3d lg:col-span-3">
          <div className="dash-card-head">
            <div><h3>Top {topN} products</h3><p>Best sellers by units sold</p></div>
            <div className="flex gap-1.5" role="group" aria-label="Number of products">
              {TOP_OPTIONS.map(n => (
                <button key={n} type="button" onClick={() => setTopN(n)} aria-pressed={topN === n}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${topN === n
                          ? 'border-teal-400 bg-teal-500/15 text-white' : 'border-white/10 text-slate-400 hover:text-white'}`}>
                  Top {n}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            {topProducts.map((p, i) => (
              <div key={p.name} className="dash-rank" style={{ animationDelay: `${i * 90}ms` }}>
                <span className={`rec-rank ${i === 0 ? 'is-top' : ''}`}>#{i + 1}</span>
                <span className="rec-cat shrink-0" aria-hidden="true">{categoryOf(p.name).icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <span className="truncate text-white" title={p.name}>{titleCase(p.name)}</span>
                    <span className="shrink-0 font-mono text-slate-300">{p.quantity.toLocaleString()}</span>
                  </div>
                  <div className="bar3d-track">
                    <div className="dash-rank-bar bar3d" style={{ '--w': `${(p.quantity / maxQty) * 100}%`, animationDelay: `${200 + i * 90}ms` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Category donut ── */}
        <div className="dash-card fx3d stage-card cat-card lg:col-span-2">
          <div className="dash-card-head"><div><h3>Product categories</h3><p>Share of line items</p></div></div>
          <FibreRank items={cats.slice(0, 6).map(c => ({ label: c.name, value: c.value, pct: (c.value / Math.max(1, cats.reduce((a, x) => a + x.value, 0))) * 100, display: compact(c.value) }))} unit=" line items" caption={'CATEGORIES \u2192 SHARE \u2192 RANKING'} />
        </div>
      </div>

      {/* ── Apriori vs FP-Growth ── */}
      {!isSupervisorMode && compareData && cmp.length > 0 && (
        <div className="dash-card fx3d stage-card race-card">
          <div className="dash-card-head">
            <div><h3>Apriori vs FP-Growth</h3><p>Same data, same thresholds (support 2%, confidence 30%)</p></div>
            <span className="chip border-teal-500/30 bg-teal-500/10 text-teal-300">Faster: {compareData.winner_speed === 'fpgrowth' ? 'FP-Growth' : 'Apriori'}</span>
          </div>
          <RaceCompare cmp={cmp} />
        </div>
      )}

      {/* ————————————————— REAL DATA MODAL OVERLAY ————————————————— */}
      {activeModal && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="relative w-full max-w-4xl max-h-[85vh] flex flex-col rounded-2xl border border-white/10 bg-slate-900 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-slate-900/90">
              <div className="flex items-center gap-3">
                <span className="text-xl">
                  {activeModal === 'transactions' && '🛒'}
                  {activeModal === 'products' && '📦'}
                  {activeModal === 'rules' && '⚡'}
                  {activeModal === 'recommendations' && '🎯'}
                </span>
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {activeModal === 'transactions' && 'Real Transaction Baskets & Records'}
                    {activeModal === 'products' && 'Real Product Catalog & Frequency Records'}
                    {activeModal === 'rules' && 'Real Association Rules Records (IF → THEN)'}
                    {activeModal === 'recommendations' && 'Real AI Cross-Sell Recommendations Records'}
                  </h3>
                  <p className="text-xs text-slate-400">Live records from active dataset</p>
                </div>
              </div>
              <button
                onClick={() => setActiveModal(null)}
                className="rounded-xl border border-white/10 bg-slate-800 p-2 text-slate-400 hover:bg-slate-700 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {modalLoading ? (
                <p className="text-center text-sm text-slate-400 py-8">Loading real dataset records...</p>
              ) : (
                <>
                  {/* MODAL 1: TRANSACTIONS RECORD */}
                  {activeModal === 'transactions' && (
                    <div>
                      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="card !p-3">
                          <p className="text-xs text-slate-400">Total Baskets</p>
                          <p className="text-lg font-bold text-teal-300">{data.total_transactions?.toLocaleString()}</p>
                        </div>
                        <div className="card !p-3">
                          <p className="text-xs text-slate-400">Total Catalog Items</p>
                          <p className="text-lg font-bold text-sky-300">{data.total_products?.toLocaleString()}</p>
                        </div>
                        <div className="card !p-3">
                          <p className="text-xs text-slate-400">Active Dataset Source</p>
                          <p className="text-xs font-semibold text-amber-300 mt-1">UCI Online Retail II</p>
                        </div>
                      </div>

                      <h4 className="text-xs font-semibold text-slate-300 mb-2">Monthly Basket Trend Records:</h4>
                      <div className="table-wrap mb-4">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Month / Period</th>
                              <th className="text-right">Transaction Volume</th>
                              <th className="text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(data.sales_trend || []).map((t, i) => (
                              <tr key={i}>
                                <td className="font-mono text-xs">{t.date}</td>
                                <td className="text-right font-semibold text-teal-300">{t.sales?.toLocaleString()}</td>
                                <td className="text-right"><span className="chip text-[11.5px] text-teal-300">Processed</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* MODAL 2: PRODUCTS RECORD */}
                  {activeModal === 'products' && (
                    <div>
                      <div className="mb-4 flex gap-2">
                        <input
                          type="text"
                          placeholder="Search products catalog..."
                          value={modalSearch}
                          onChange={e => setModalSearch(e.target.value)}
                          className="input-field text-xs flex-1"
                        />
                      </div>

                      <div className="table-wrap max-h-[50vh] overflow-y-auto">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Rank</th>
                              <th>Product Description / SKU</th>
                              <th className="text-right">Category Share</th>
                              <th className="text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {productsList
                              .filter(p => p.toLowerCase().includes(modalSearch.toLowerCase()))
                              .slice(0, 50)
                              .map((p, i) => (
                                <tr key={i}>
                                  <td className="text-xs text-slate-400 font-mono">#{i + 1}</td>
                                  <td className="font-medium text-slate-100 text-xs">{p}</td>
                                  <td className="text-right text-xs text-slate-300">Catalog Item</td>
                                  <td className="text-right"><span className="chip text-[11.5px] text-sky-300">Active SKU</span></td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* MODAL 3: RULES GENERATED RECORD */}
                  {activeModal === 'rules' && (
                    <div>
                      <div className="mb-4 flex justify-between items-center">
                        <p className="text-xs text-slate-400">Total Rules Loaded: {rulesList.length}</p>
                        <button
                          onClick={() => {
                            downloadCsv('association_rules.csv', rulesList.map(r => ({
                              antecedents: (r.antecedents || []).join(' | '),
                              consequents: (r.consequents || []).join(' | '),
                              support: r.support,
                              confidence: r.confidence,
                              lift: r.lift,
                            })), ['antecedents', 'consequents', 'support', 'confidence', 'lift']);
                          }}
                          className="btn-secondary text-xs"
                        >
                          Export CSV
                        </button>
                      </div>

                      <div className="table-wrap max-h-[50vh] overflow-y-auto">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>IF (Antecedent)</th>
                              <th>THEN (Consequent)</th>
                              <th className="text-center">Support</th>
                              <th className="text-center">Confidence</th>
                              <th className="text-center">Lift</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rulesList.slice(0, 50).map((r, i) => (
                              <tr key={i}>
                                <td className="text-xs text-slate-200">{r.antecedents?.join(', ')}</td>
                                <td className="text-xs text-teal-300 font-medium">{r.consequents?.join(', ')}</td>
                                <td className="text-center text-xs">{(r.support * 100).toFixed(1)}%</td>
                                <td className="text-center text-xs font-semibold">{(r.confidence * 100).toFixed(1)}%</td>
                                <td className={`text-center text-xs font-bold ${r.lift >= 2 ? 'text-teal-300' : 'text-amber-400'}`}>
                                  {r.lift?.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* MODAL 4: RECOMMENDATIONS RECORD */}
                  {activeModal === 'recommendations' && (
                    <div>
                      <div className="mb-4">
                        <label className="text-xs text-slate-400 block mb-1">Select Target Product:</label>
                        <select
                          className="input-field bg-slate-900 text-white border-white/10 text-xs w-full"
                          value={selectedProduct}
                          onChange={e => {
                            setSelectedProduct(e.target.value);
                            fetchRecs(e.target.value);
                          }}
                        >
                          {productsList.map(p => (
                            <option key={p} value={p} className="bg-slate-900 text-white">{p}</option>
                          ))}
                        </select>
                      </div>

                      <h4 className="text-xs font-semibold text-slate-300 mb-3">Live Cross-Sell Recommendations:</h4>
                      {recsList.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">No recommendations found for this item.</p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          {recsList.map((r, i) => (
                            <div key={i} className="card border-l-4 border-l-purple-500 !p-4">
                              <p className="text-xs font-semibold text-white mb-2">{r.product}</p>
                              <p className="text-2xl font-extrabold text-teal-300">{(r.confidence * 100).toFixed(0)}%</p>
                              <p className="text-[12.5px] text-slate-400 mt-1">Confidence · Lift {r.lift?.toFixed(2)}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="border-t border-white/10 px-6 py-3 bg-slate-900/90 flex justify-end">
              <button onClick={() => setActiveModal(null)} className="btn-secondary text-xs">
                Close Overlay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
