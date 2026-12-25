import { useEffect, useId, useMemo, useRef, useState } from 'react';

/*
 * Premium dashboard effects: a 3D "neural globe" of products and rules (canvas, no library),
 * odometer digits, glowing sparklines and 3D tilt + glare for cards.
 * All data shown is real (rules, sales, products); only the motion is decoration.
 */

const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const titleCase = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

/* ───────────── 3D neural globe ───────────── */
export function NeuralGlobe({ rules = [] }) {
  const canvasRef = useRef(null);
  const capRef = useRef(null);
  const model = useMemo(() => {
    const pairs = rules.filter(r => r.antecedents?.length === 1 && r.consequents?.length === 1);
    const names = [...new Set(pairs.flatMap(r => [r.antecedents[0], r.consequents[0]]))];
    const pos = {};
    names.forEach(n => {
      const h = hash(n), lat = ((h % 997) / 997 - 0.5) * Math.PI * 0.85, lon = (((h >>> 10) % 991) / 991) * Math.PI * 2;
      pos[n] = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
    });
    const arcs = pairs.sort((a, b) => b.lift - a.lift).slice(0, 60).map((r, i) => {
      const a = pos[r.antecedents[0]], b = pos[r.consequents[0]], pts = [];
      const lift = 1 + 0.45 * Math.min(1, Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / Math.PI * 1.6);
      for (let k = 0; k <= 28; k++) {
        const t = k / 28, m = norm([a[0] + (b[0] - a[0]) * t + 1e-3, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]), r2 = 1 + (lift - 1) * Math.sin(Math.PI * t);
        pts.push(m.map(x => x * r2));
      }
      return { pts, r, phase: (i * 0.137) % 1 };
    });
    const dots = [];
    const N = 640, g = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y); dots.push([Math.cos(g * i) * rr, y, Math.sin(g * i) * rr]); }
    return { nodes: names.map(n => pos[n]), arcs, dots };
  }, [rules]);

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, raf = 0, visible = true, rotY = 0.6, rotX = -0.32, vy = 0.0022, drag = null, hi = -1;
    const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const ro = new ResizeObserver(size); ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(frame); }); io.observe(cv);
    const proj = (p, R) => {
      const cy = Math.cos(rotY), sy = Math.sin(rotY), x1 = p[0] * cy - p[2] * sy, z1 = p[0] * sy + p[2] * cy;
      const cx = Math.cos(rotX), sx = Math.sin(rotX), y1 = p[1] * cx - z1 * sx, z2 = p[1] * sx + z1 * cx;
      const s = 3.4 / (3.4 + z2);
      return [W / 2 + x1 * R * s, H / 2 + y1 * R * s, z2, s];
    };
    const t0 = performance.now();
    function frame(now) {
      raf = 0;
      if (!visible) return;
      const t = Math.max(0, (now - t0) / 1000), R = Math.min(W, H) * 0.36;
      if (!drag) rotY += vy;
      ctx.clearRect(0, 0, W, H);
      // atmosphere
      const atm = ctx.createRadialGradient(W / 2, H / 2, R * 0.6, W / 2, H / 2, R * 1.45);
      atm.addColorStop(0, 'rgba(56,189,248,0.0)'); atm.addColorStop(0.55, 'rgba(56,189,248,0.22)'); atm.addColorStop(1, 'rgba(139,92,246,0)');
      ctx.fillStyle = atm; ctx.beginPath(); ctx.arc(W / 2, H / 2, R * 1.45, 0, Math.PI * 2); ctx.fill();
      const core = ctx.createRadialGradient(W / 2 - R * 0.3, H / 2 - R * 0.35, R * 0.1, W / 2, H / 2, R);
      core.addColorStop(0, 'rgba(94,234,212,0.20)'); core.addColorStop(1, 'rgba(8,20,48,0.55)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(W / 2, H / 2, R, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      // orbit rings
      for (const [k, sp, col] of [[1.28, 0.35, '125,211,252'], [1.42, -0.22, '196,181,253']]) {
        ctx.strokeStyle = `rgba(${col},0.35)`; ctx.lineWidth = 1; ctx.beginPath();
        for (let a = 0; a <= 64; a++) { const th = (a / 64) * Math.PI * 2, p = proj([Math.cos(th) * k, Math.sin(th) * k * 0.08, Math.sin(th) * k], R); a ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
        const th = t * sp, p = proj([Math.cos(th) * k, Math.sin(th) * k * 0.08, Math.sin(th) * k], R);
        ctx.fillStyle = `rgba(${col},1)`; ctx.shadowColor = `rgb(${col})`; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(p[0], p[1], 3.2 * p[3], 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      }
      // sphere dots
      for (const d of model.dots) {
        const p = proj(d, R), front = p[2] < 0;
        ctx.fillStyle = front ? `rgba(125,211,252,${0.35 + 0.5 * -p[2]})` : 'rgba(125,211,252,0.07)';
        ctx.fillRect(p[0], p[1], front ? 1.6 : 1.1, front ? 1.6 : 1.1);
      }
      // highlighted rule changes every 2.6 s
      const h = model.arcs.length ? Math.floor(t / 2.6) % model.arcs.length : -1;
      if (h !== hi && capRef.current) {
        hi = h; const r = model.arcs[h]?.r;
        capRef.current.innerHTML = r ? `<b>${titleCase(r.antecedents[0])}</b> <i>→</i> <b>${titleCase(r.consequents[0])}</b> <span>${(r.confidence * 100).toFixed(0)}% · lift ${r.lift.toFixed(1)}×</span>` : '';
      }
      // arcs + travelling pulses
      model.arcs.forEach((a, i) => {
        const on = i === h, P = a.pts.map(q => proj(q, R));
        const g = ctx.createLinearGradient(P[0][0], P[0][1], P[P.length - 1][0], P[P.length - 1][1]);
        g.addColorStop(0, on ? 'rgba(94,234,212,1)' : 'rgba(45,212,191,0.28)'); g.addColorStop(1, on ? 'rgba(244,114,182,1)' : 'rgba(167,139,250,0.28)');
        ctx.strokeStyle = g; ctx.lineWidth = on ? 2.4 : 1; ctx.beginPath(); P.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
        const ph = (t * (on ? 0.55 : 0.32) + a.phase) % 1, idx = ph * (P.length - 1), k0 = Math.floor(idx), f = idx - k0, q0 = P[k0], q1 = P[Math.min(P.length - 1, k0 + 1)];
        const x = q0[0] + (q1[0] - q0[0]) * f, y = q0[1] + (q1[1] - q0[1]) * f;
        ctx.fillStyle = on ? '#fff' : 'rgba(255,255,255,0.75)'; ctx.shadowColor = on ? '#f472b6' : '#5eead4'; ctx.shadowBlur = on ? 18 : 8;
        ctx.beginPath(); ctx.arc(x, y, on ? 3.6 : 1.9, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        if (on) for (const q of [P[0], P[P.length - 1]]) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q[0], q[1], 5 + 3 * Math.sin(t * 6), 0, Math.PI * 2); ctx.stroke(); }
      });
      // product nodes
      for (const n of model.nodes) {
        const p = proj(n, R); if (p[2] > 0.25) continue;
        ctx.fillStyle = 'rgba(253,224,71,0.95)'; ctx.shadowColor = '#fde047'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(p[0], p[1], 2.4 * p[3], 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      }
      ctx.globalCompositeOperation = 'source-over';
      if (!calm()) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    const down = e => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture?.(e.pointerId); };
    const move = e => { if (!drag) return; rotY += (e.clientX - drag.x) * 0.008; rotX = Math.max(-1.2, Math.min(1.2, rotX + (e.clientY - drag.y) * 0.006)); vy = Math.sign(e.clientX - drag.x || 1) * 0.0022; drag = { x: e.clientX, y: e.clientY }; if (calm() && !raf) raf = requestAnimationFrame(frame); };
    const up = () => { drag = null; };
    cv.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); cv.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [model]);

  return (
    <div className="nglobe">
      <canvas ref={canvasRef} aria-label="3D globe of products, linked by the association rules found" role="img" />
      <div className="nglobe-legend"><span><i className="is-node" /> product</span><span><i className="is-arc" /> rule</span><span>drag to spin</span></div>
      <p className="nglobe-cap" ref={capRef} aria-live="off" />
    </div>
  );
}

/* ───────────── odometer digits ───────────── */
export function Odometer({ value = 0, decimals = 0, prefix = '', suffix = '' }) {
  const str = Number(value || 0).toLocaleString('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const [on, setOn] = useState(calm());
  useEffect(() => { const id = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true))); return () => cancelAnimationFrame(id); }, []);
  let n = 0;
  return (
    <span className="odo" aria-label={`${prefix}${str}${suffix}`}>
      <span aria-hidden="true">{prefix}</span>
      {[...str].map((ch, i) => {
        if (!/\d/.test(ch)) return <span key={i} aria-hidden="true">{ch}</span>;
        const d = +ch, k = n++;
        return (
          <span key={i} className="odo-col" aria-hidden="true">
            <span className="odo-strip" style={{ transform: `translateY(-${on ? (10 + d) * 5 : 0}%)`, transitionDelay: `${k * 90}ms` }}>
              {'01234567890123456789'.split('').map((x, j) => <span key={j}>{x}</span>)}
            </span>
          </span>
        );
      })}
      <span aria-hidden="true">{suffix}</span>
    </span>
  );
}

/* ───────────── glowing sparkline (area or bars) ───────────── */
export function Spark({ values = [], kind = 'area', label }) {
  const id = useId().replace(/:/g, '');
  const W = 220, H = 46;
  if (!values.length) return <div className="spark" style={{ height: H }} />;
  const max = Math.max(...values), min = kind === 'bars' ? 0 : Math.min(...values), span = max - min || 1;
  const xy = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * W, H - 4 - ((v - min) / span) * (H - 10)]);
  const line = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  return (
    <svg className={`spark is-${kind}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`sf${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".55" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
      </defs>
      {kind === 'bars'
        ? values.map((v, i) => {
          const bw = W / values.length, h = Math.max(2, ((v - min) / span) * (H - 6));
          return <rect key={i} x={i * bw + bw * 0.18} y={H - h} width={bw * 0.64} height={h} rx="1.5" fill={`url(#sf${id})`} stroke="currentColor" strokeWidth=".8" style={{ animationDelay: `${300 + i * 40}ms` }} />;
        })
        : (<>
          <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#sf${id})`} className="spark-fill" />
          <path d={line} className="spark-line" pathLength="1" />
          <circle cx={last[0] - 2} cy={last[1]} r="3" className="spark-dot" />
        </>)}
    </svg>
  );
}

/* ───────────── 3D tilt + cursor glare (spread onto any element) ───────────── */
export const tilt = {
  onMouseMove: e => {
    if (calm()) return;
    const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`); el.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`); el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  },
  onMouseLeave: e => { e.currentTarget.style.setProperty('--rx', '0deg'); e.currentTarget.style.setProperty('--ry', '0deg'); },
};


/* ----- glowing donut with pop-out slices ----- */
export function GlowDonut({ data = [], centerLabel = 'line items', format = v => v.toLocaleString() }) {
  const [hi, setHi] = useState(null);
  const [on, setOn] = useState(calm());
  useEffect(() => { const id = setTimeout(() => setOn(true), 80); return () => clearTimeout(id); }, []);
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  let cum = 0;
  const segs = data.map((d, i) => {
    const pct = (d.value / total) * 100, start = cum; cum += pct;
    const mid = ((start + pct / 2) / 100) * Math.PI * 2 - Math.PI / 2;
    return { ...d, i, pct, start, dx: Math.cos(mid) * 9, dy: Math.sin(mid) * 9 };
  });
  const cur = hi !== null ? segs[hi] : null;
  return (
    <div className="gdonut">
      <svg viewBox="0 0 260 260" role="img" aria-label="Share of line items by category">
        <circle cx="130" cy="130" r="122" className="gd-ticks" />
        <circle cx="130" cy="130" r="112" className="gd-orbit" />
        <circle cx="130" cy="130" r="70" className="gd-core" />
        {segs.map(s => (
          <circle key={s.name} cx="130" cy="130" r="92" pathLength="100" className={`gd-seg ${hi === s.i ? 'is-on' : ''} ${hi !== null && hi !== s.i ? 'is-dim' : ''}`}
                  style={{ stroke: s.fill, color: s.fill, strokeDasharray: `${on ? Math.max(0, s.pct - 0.8) : 0} 100`, strokeDashoffset: -s.start,
                    transitionDelay: `${s.i * 140}ms`, transform: hi === s.i ? `translate(${s.dx}px, ${s.dy}px) rotate(-90deg)` : 'rotate(-90deg)' }}
                  onMouseEnter={() => setHi(s.i)} onMouseLeave={() => setHi(null)} />
        ))}
        <text x="130" y="124" className="gd-big">{cur ? `${cur.pct.toFixed(1)}%` : format(total)}</text>
        <text x="130" y="146" className="gd-small">{cur ? cur.name : centerLabel}</text>
      </svg>
      <div className="gd-legend">
        {segs.map(s => (
          <button key={s.name} type="button" onMouseEnter={() => setHi(s.i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(s.i)} onBlur={() => setHi(null)}
                  className={hi === s.i ? 'is-on' : ''} style={{ '--c': s.fill }}>
            <i /><span>{s.name}</span><b>{s.pct.toFixed(0)}%</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ----- Apriori vs FP-Growth: speed race + memory gauges ----- */
export function RaceCompare({ cmp = [] }) {
  const [run, setRun] = useState(0);
  const [clock, setClock] = useState(0);
  const slow = Math.max(...cmp.map(r => r.runtime || 0), 1);
  const SCALE = 2.2;  // the race is shown 2.2x slower than real time so it can be followed
  useEffect(() => {
    if (calm()) { setClock(slow * SCALE); return undefined; }
    let raf; const t0 = performance.now();
    const tick = now => { const ms = now - t0; setClock(ms); if (ms < slow * SCALE + 200) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, slow]);
  const winner = [...cmp].sort((a, b) => (a.runtime || 0) - (b.runtime || 0))[0]?.name;
  const memMax = Math.max(...cmp.map(r => r.memory || 0), 1);
  const same = (k, d = 4) => cmp.length === 2 && Number(cmp[0][k]).toFixed(d) === Number(cmp[1][k]).toFixed(d);
  return (
    <div className="race">
      <div className="race-track-wrap">
        {cmp.map((r, i) => {
          const dur = (r.runtime || 0) * SCALE, done = clock >= dur, shown = Math.min(clock, dur) / SCALE;
          return (
            <div key={`${r.name}${run}`} className={`race-lane ${i ? 'is-b' : 'is-a'} ${done ? 'is-done' : ''}`}>
              <div className="race-meta"><b>{r.name}</b><span className="race-time">{(shown / 1000).toFixed(2)} s</span>{done && r.name === winner && <span className="race-win">🏆 Faster</span>}</div>
              <div className="race-track">
                <span className="race-lines" />
                <span className="race-car" style={{ animationDuration: `${dur}ms` }}><i /></span>
                <span className="race-flag">🏁</span>
              </div>
            </div>
          );
        })}
        <button type="button" className="race-replay" onClick={() => setRun(x => x + 1)}>↻ Replay race</button>
      </div>
      <div className="race-side">
        <div className="race-gauges">
          {cmp.map((r, i) => {
            const c = 2 * Math.PI * 34, v = (r.memory || 0) / memMax;
            return (
              <div key={r.name} className={`race-gauge ${i ? 'is-b' : 'is-a'}`}>
                <svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="34" className="rg-track" />
                  <circle cx="42" cy="42" r="34" className="rg-fill" style={{ strokeDasharray: c, '--off': c * (1 - v), '--c0': c }} transform="rotate(-90 42 42)" /></svg>
                <b>{Number(r.memory || 0).toFixed(1)}<small> MB</small></b><span>{r.name} memory</span>
              </div>
            );
          })}
        </div>
        <div className="race-same">
          <p className={same('rules', 0) ? 'is-eq' : ''}><span>Rules found</span><b>{cmp.map(r => r.rules).join(' = ')}</b>{same('rules', 0) && <em>✓ identical</em>}</p>
          <p className={same('lift', 2) ? 'is-eq' : ''}><span>Average lift</span><b>{cmp.map(r => `${Number(r.lift || 0).toFixed(2)}×`).join(' = ')}</b>{same('lift', 2) && <em>✓ identical</em>}</p>
        </div>
      </div>
    </div>
  );
}
/* ----- game card extras: rarity by rank, holo foil, glare, reveal burst ----- */
export const rarityOf = rank => (rank === 1 ? ['legendary', '\u2605 LEGENDARY'] : rank === 2 ? ['epic', '\u25C6 EPIC'] : rank === 3 ? ['rare', '\u25B2 RARE'] : ['common', '\u25CF COMMON']);
export function CardFx({ rank }) {
  const [k, label] = rarityOf(rank);
  return (
    <>
      <span className="gcard-foil" aria-hidden="true" />
      <span className="kpi-glare" aria-hidden="true" />
      <span className="gcard-rarity">{label}</span>
      {k === 'legendary' && <span className="gcard-burst" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--a': `${(i * 360) / 14}deg` }} />)}</span>}
    </>
  );
}
