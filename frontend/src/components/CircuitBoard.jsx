import { useEffect, useRef } from 'react';

/* Live circuit board: red + blue copper traces (orthogonal / 45-degree) with glowing
   data pulses racing along them. variant="bg" = faint app background,
   variant="stage" = bright, dense board for hero scenes. Pure decoration. */
const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

function buildTraces(w, h, cell, density) {
  const cols = Math.ceil(w / cell); const rows = Math.ceil(h / cell);
  const count = Math.round((cols * rows) * density);
  const traces = [];
  for (let t = 0; t < count; t++) {
    let x = Math.floor(Math.random() * cols); let y = Math.floor(Math.random() * rows);
    let d = DIRS[Math.floor(Math.random() * 4)];
    const pts = [[x * cell, y * cell]];
    const len = 3 + Math.floor(Math.random() * 9);
    for (let s = 0; s < len; s++) {
      if (Math.random() < 0.3) {
        const turn = DIRS.filter(n => !(n[0] === -d[0] && n[1] === -d[1]));
        d = turn[Math.floor(Math.random() * turn.length)];
      }
      x += d[0]; y += d[1];
      pts.push([x * cell, y * cell]);
    }
    let total = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
    traces.push({ pts, seg, total, red: Math.random() < 0.42, pos: Math.random() * total, speed: 40 + Math.random() * 90, pulse: Math.random() < 0.55 });
  }
  return traces;
}

function pointAt(tr, dist) {
  let d = dist;
  for (let i = 0; i < tr.seg.length; i++) {
    if (d <= tr.seg[i]) {
      const f = d / tr.seg[i]; const a = tr.pts[i]; const b = tr.pts[i + 1];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    d -= tr.seg[i];
  }
  return tr.pts[tr.pts.length - 1];
}

export default function CircuitBoard({ variant = 'stage', className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const ctx = cv.getContext('2d');
    const stage = variant === 'stage';
    let traces = []; let base = null; let raf; let last = performance.now(); let w = 0; let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const isLight = () => document.documentElement.dataset.theme === 'light' && !stage;
    const palette = () => (isLight()
      ? { red: '225,29,72', blue: '79,70,229', a: 0.16, pa: 0.75 }
      : { red: '255,45,85', blue: '47,123,255', a: stage ? 0.55 : 0.2, pa: stage ? 1 : 0.8 });

    const paintBase = () => {
      if (!w || !h) return;
      const p = palette();
      base = document.createElement('canvas'); base.width = w * dpr; base.height = h * dpr;
      const b = base.getContext('2d'); b.scale(dpr, dpr); b.lineCap = 'round'; b.lineJoin = 'round';
      traces.forEach(tr => {
        const c = tr.red ? p.red : p.blue;
        b.strokeStyle = `rgba(${c},${p.a})`; b.lineWidth = stage ? 1.6 : 1.2;
        b.beginPath(); tr.pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.stroke();
        const [ex, ey] = tr.pts[tr.pts.length - 1];
        b.fillStyle = `rgba(${c},${p.a * 1.4})`; b.beginPath(); b.arc(ex, ey, stage ? 2.6 : 2, 0, Math.PI * 2); b.fill();
        const [sx, sy] = tr.pts[0];
        b.strokeStyle = `rgba(${c},${p.a * 1.2})`; b.lineWidth = 1; b.beginPath(); b.arc(sx, sy, stage ? 3.4 : 2.6, 0, Math.PI * 2); b.stroke();
      });
    };
    const fit = () => {
      w = cv.offsetWidth; h = cv.offsetHeight; if (!w || !h) return;
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      traces = buildTraces(w, h, stage ? 22 : 34, stage ? 0.05 : 0.022);
      paintBase();
    };
    const frame = now => {
      const dt = Math.min(now - last, 60) / 1000; last = now;
      if (!w) return;
      const p = palette();
      ctx.clearRect(0, 0, w, h);
      if (base) ctx.drawImage(base, 0, 0, w, h);
      traces.forEach(tr => {
        if (!tr.pulse) return;
        tr.pos = (tr.pos + tr.speed * dt) % (tr.total + 60);
        if (tr.pos > tr.total) return;
        const c = tr.red ? p.red : p.blue;
        for (let k = 0; k < 6; k++) {
          const q = pointAt(tr, Math.max(0, tr.pos - k * 5));
          ctx.fillStyle = `rgba(${c},${p.pa * (1 - k / 6)})`;
          ctx.beginPath(); ctx.arc(q[0], q[1], (stage ? 2.4 : 1.8) * (1 - k / 9), 0, Math.PI * 2); ctx.fill();
        }
        const head = pointAt(tr, tr.pos);
        const g = ctx.createRadialGradient(head[0], head[1], 0, head[0], head[1], stage ? 12 : 8);
        g.addColorStop(0, `rgba(${c},${p.pa * 0.8})`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(head[0], head[1], stage ? 12 : 8, 0, Math.PI * 2); ctx.fill();
      });
    };
    const loop = now => { raf = requestAnimationFrame(loop); if (!document.hidden) frame(now); };
    fit();
    if (calm()) frame(performance.now()); else raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(() => { fit(); if (calm()) frame(performance.now()); });
    ro.observe(cv);
    const mo = new MutationObserver(() => paintBase());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); };
  }, [variant]);
  return <canvas ref={ref} className={`circuit circuit-${variant} ${className}`} aria-hidden="true" />;
}
