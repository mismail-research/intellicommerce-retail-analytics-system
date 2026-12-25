import { useId, useMemo, useState } from 'react';

/* Holographic 3D wave chart for monthly sales: an extruded wireframe ribbon (sales),
   a red 3-month trend line, floating value tags, and a glowing ring platform whose
   blocks are the best months. Same data as before; hover any month for its value. */
export default function HoloWave({ data = [], format = v => v }) {
  const uid = useId().replace(/:/g, '');
  const [hi, setHi] = useState(null);
  const W = 1000, TOP = 30, BASE = 270, L = 64, R = 960, DX = 16, DY = -12;
  const g = useMemo(() => {
    const n = data.length;
    const max = Math.max(...data.map(d => d.sales), 1) * 1.08;
    const x = i => L + (i * (R - L)) / Math.max(n - 1, 1);
    const y = v => BASE - (v / max) * (BASE - TOP);
    const pts = data.map((d, i) => [x(i), y(d.sales)]);
    const smooth = ps => ps.reduce((acc, [px, py], i) => {
      if (!i) return `M${px},${py}`;
      const [qx, qy] = ps[i - 1]; const cx = (qx + px) / 2;
      return `${acc} C${cx},${qy} ${cx},${py} ${px},${py}`;
    }, '');
    const front = smooth(pts);
    const back = smooth(pts.map(([a, b]) => [a + DX, b + DY]));
    const area = `${front} L${R},${BASE} L${L},${BASE} Z`;
    const ma = data.map((_, i) => { const w = data.slice(Math.max(0, i - 2), i + 1); return w.reduce((s, d) => s + d.sales, 0) / w.length; });
    const trend = smooth(ma.map((v, i) => [x(i), y(v)]));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => ({ v: (max / 1.08) * f, y: y((max / 1.08) * f) }));
    const top = [...data.map((d, i) => ({ ...d, i }))].sort((a, b) => b.sales - a.sales);
    return { n, x, y, pts, front, back, area, trend, ticks, top, max };
  }, [data]);
  if (!data.length) return null;
  const tags = new Set(g.top.slice(0, 5).map(t => t.i));
  const blocks = g.top.slice(0, 6).sort((a, b) => a.i - b.i);
  const PCX = 500, PCY = 385, PRX = 400, PRY = 62;
  const cur = hi !== null ? data[hi] : null;
  const step = (R - L) / Math.max(g.n - 1, 1);

  return (
    <div className="hw">
      <svg viewBox={`0 0 ${W} 470`} className="hw-svg" role="img" aria-label="Monthly sales as a 3D holographic wave">
        <defs>
          <linearGradient id={`hwA${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b82ff" stopOpacity="0.55" /><stop offset="1" stopColor="#3b82ff" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`hwS${uid}`} x1="0" x2="1">
            <stop offset="0" stopColor="#22e3ff" /><stop offset="0.6" stopColor="#5b8cff" /><stop offset="1" stopColor="#c07bff" />
          </linearGradient>
          <filter id={`hwG${uid}`} x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <radialGradient id={`hwP${uid}`}><stop offset="0" stopColor="#2a7bff" stopOpacity="0.55" /><stop offset="0.7" stopColor="#1240c0" stopOpacity="0.15" /><stop offset="1" stopColor="#1240c0" stopOpacity="0" /></radialGradient>
        </defs>

        {/* grid + axis */}
        {g.ticks.map(t => (
          <g key={t.y}><line x1={L} x2={R + DX} y1={t.y} y2={t.y} className="hw-grid" /><text x={L - 8} y={t.y + 4} className="hw-ax" textAnchor="end">{format(t.v)}</text></g>
        ))}
        {data.map((d, i) => (i % 3 === 0 || i === g.n - 1) && <text key={d.date} x={g.x(i)} y={BASE + 18} className="hw-ax" textAnchor="middle">{d.date}</text>)}

        {/* extruded ribbon: back line, mesh struts, filled front */}
        <path d={g.back} className="hw-back" fill="none" />
        {g.pts.map(([px, py], i) => (
          <g key={i} className="hw-strut" style={{ animationDelay: `${i * 30}ms` }}>
            <line x1={px} y1={py} x2={px + DX} y2={py + DY} />
            <line x1={px} y1={py} x2={px} y2={BASE} className="hw-drop" />
          </g>
        ))}
        <path d={g.area} fill={`url(#hwA${uid})`} className="hw-area" />
        <path d={g.trend} className="hw-trend" fill="none" />
        <path d={g.front} className="hw-line" stroke={`url(#hwS${uid})`} fill="none" filter={`url(#hwG${uid})`} pathLength="1" />
        <rect x={L} y={TOP - 10} width="70" height={BASE - TOP + 10} className="hw-beam" />

        {g.pts.map(([px, py], i) => (
          <g key={`p${i}`} className={`hw-pt ${tags.has(i) ? 'is-tag' : ''}`}>
            <circle cx={px} cy={py} r={tags.has(i) ? 4.5 : 2.6} />
            {tags.has(i) && <text x={px + 8} y={py - 10} className="hw-tag">{format(data[i].sales)}</text>}
          </g>
        ))}

        {/* hover scanner */}
        {data.map((d, i) => (
          <rect key={`h${i}`} x={g.x(i) - step / 2} y={TOP - 10} width={step} height={BASE - TOP + 30} fill="transparent"
                onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} />
        ))}
        {cur && (
          <g className="hw-scan" pointerEvents="none">
            <line x1={g.x(hi)} x2={g.x(hi)} y1={TOP - 10} y2={BASE} />
            <circle cx={g.x(hi)} cy={g.y(cur.sales)} r="7" />
            <g transform={`translate(${Math.min(g.x(hi) + 12, R - 150)},${Math.max(g.y(cur.sales) - 54, TOP)})`}>
              <rect width="140" height="44" rx="8" className="hw-tip" />
              <text x="10" y="17" className="hw-tip-k">{cur.date}</text>
              <text x="10" y="35" className="hw-tip-v">{format(cur.sales)}</text>
            </g>
          </g>
        )}

        {/* holographic platform with best-month blocks */}
        <ellipse cx={PCX} cy={PCY} rx={PRX} ry={PRY} fill={`url(#hwP${uid})`} />
        <ellipse cx={PCX} cy={PCY} rx={PRX} ry={PRY} className="hw-ring r0" fill="none" />
        <ellipse cx={PCX} cy={PCY} rx={PRX * 0.78} ry={PRY * 0.78} className="hw-ring r1" fill="none" />
        <ellipse cx={PCX} cy={PCY} rx={PRX * 0.52} ry={PRY * 0.52} className="hw-ring r2" fill="none" />
        <ellipse cx={PCX} cy={PCY} rx={PRX * 0.26} ry={PRY * 0.26} className="hw-ring r3" fill="none" />
        <text x={PCX} y={PCY + 5} className="hw-core" textAnchor="middle">TOP 6 MONTHS</text>
        {blocks.map((b, k) => {
          const a = Math.PI * (0.12 + (k / Math.max(blocks.length - 1, 1)) * 0.76);
          const bx = PCX - PRX * 0.9 * Math.cos(a); const by = PCY + PRY * 0.9 * Math.sin(a) - 4;
          const h = 14 + (b.sales / (g.max / 1.08)) * 40; const w = 34; const d = 12;
          const hot = k % 2 === 0;
          return (
            <g key={b.date} className={`hw-block ${hot ? 'is-hot' : ''}`} style={{ animationDelay: `${600 + k * 120}ms` }}
               onMouseEnter={() => setHi(b.i)} onMouseLeave={() => setHi(null)}>
              <polygon points={`${bx + w / 2},${by - h} ${bx + w / 2 + d},${by - h - d * 0.6} ${bx + w / 2 + d},${by - d * 0.6} ${bx + w / 2},${by}`} className="hw-b-side" />
              <rect x={bx - w / 2} y={by - h} width={w} height={h} className="hw-b-front" />
              <polygon points={`${bx - w / 2},${by - h} ${bx - w / 2 + d},${by - h - d * 0.6} ${bx + w / 2 + d},${by - h - d * 0.6} ${bx + w / 2},${by - h}`} className="hw-b-top" />
              <text x={bx + 4} y={by + 16} className="hw-b-l" textAnchor="middle">{b.date}</text>
            </g>
          );
        })}
      </svg>
      <div className="hw-legend"><span><i className="l-s" /> Monthly sales</span><span><i className="l-t" /> 3-month trend</span><span><i className="l-b" /> Best months</span></div>
    </div>
  );
}
