import { useState } from 'react';
import { play } from '../sfx';

/* Holographic export station: PDF + CSV documents projected from a glowing pad.
   Purely visual wrapper around the existing export action (onExport). */
const RAIN = Array.from({ length: 14 }, (_, i) => ({
  x: 10 + i * 21, d: 2.2 + ((i * 7) % 5) * 0.45, b: ((i * 3) % 7) * 0.35,
  s: ['1', '0', '1', '1', '0', '1', '0'].map((c, k) => ((i + k) % 3 ? c : (i + k) % 2 ? '1' : '0')).join(' '),
}));

export default function ExportHolo({ onExport, users = 0, sets = 0 }) {
  const [state, setState] = useState('idle'); // idle | busy | done
  const run = async () => {
    if (state === 'busy') return;
    setState('busy'); play('powerup');
    try { await onExport?.(); setState('done'); play('success'); }
    catch { setState('idle'); return; }
    setTimeout(() => setState('idle'), 2600);
  };
  const label = state === 'busy' ? 'EXPORTING…' : state === 'done' ? 'EXPORT COMPLETE' : 'EXPORT ALL';
  return (
    <button type="button" className={`xh is-${state}`} onClick={run} aria-label="Export all data as CSV and PDF">
      <svg viewBox="0 0 320 250" className="xh-svg" aria-hidden="true">
        <defs>
          <filter id="xhGlow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="xhBlur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="9" /></filter>
          <linearGradient id="xhDoc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#39ff88" stopOpacity=".32" /><stop offset="1" stopColor="#0b3d22" stopOpacity=".55" /></linearGradient>
          <linearGradient id="xhCone" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#39ff88" stopOpacity=".55" /><stop offset="1" stopColor="#39ff88" stopOpacity="0" /></linearGradient>
          <linearGradient id="xhScan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b9ffd6" stopOpacity="0" /><stop offset=".85" stopColor="#b9ffd6" stopOpacity=".35" /><stop offset="1" stopColor="#ffffff" stopOpacity=".9" /></linearGradient>
          <clipPath id="xhPdfClip"><path d="M150,22 h66 l26,26 v130 h-92 z" /></clipPath>
        </defs>

        {/* falling binary rain */}
        <g className="xh-rain">
          {RAIN.map((r, i) => (
            <text key={i} x={r.x} y="0" writingMode="tb" fill="#39ff88" fillOpacity=".35">
              {r.s}
              <animate attributeName="y" from="-90" to="250" dur={`${r.d}s`} begin={`${r.b}s`} repeatCount="indefinite" />
            </text>
          ))}
        </g>

        {/* projector light cone */}
        <path className="xh-cone" d="M118,214 L60,40 L262,40 L204,214 Z" fill="url(#xhCone)" opacity=".35" />

        {/* CSV document (behind) */}
        <g className="xh-csv">
          <path d="M62,52 h58 l22,22 v104 h-80 z" fill="url(#xhDoc)" stroke="#39ff88" strokeWidth="1.6" filter="url(#xhGlow)" />
          <path d="M120,52 v22 h22" fill="none" stroke="#39ff88" strokeWidth="1.4" />
          <rect x="70" y="60" width="34" height="16" rx="3" fill="#39ff88" fillOpacity=".2" stroke="#39ff88" />
          <text x="87" y="72" textAnchor="middle" className="xh-tag">CSV</text>
          {[0, 1, 2, 3, 4, 5].map(r => [0, 1, 2].map(c => (
            <rect key={`${r}-${c}`} x={70 + c * 22} y={88 + r * 13} width="18" height="8" rx="1.5" fill="#39ff88" fillOpacity={(r + c) % 3 ? 0.25 : 0.6}>
              <animate attributeName="fill-opacity" values=".2;.7;.2" dur="2.4s" begin={`${(r * 3 + c) * 0.12}s`} repeatCount="indefinite" />
            </rect>
          )))}
        </g>

        {/* PDF document (front) */}
        <g className="xh-pdf">
          <path d="M150,22 h66 l26,26 v130 h-92 z" fill="url(#xhDoc)" stroke="#5dffa0" strokeWidth="2" filter="url(#xhGlow)" />
          <path d="M216,22 v26 h26" fill="none" stroke="#5dffa0" strokeWidth="1.6" />
          <rect x="158" y="32" width="42" height="20" rx="4" fill="#39ff88" fillOpacity=".22" stroke="#5dffa0" strokeWidth="1.4" />
          <text x="179" y="47" textAnchor="middle" className="xh-tag xh-tag-lg">PDF</text>
          {/* acrobat-like swirl */}
          <path d="M196,64 c-4,10 -2,22 6,34 c6,9 14,13 16,9 c2,-4 -10,-6 -22,-2 c-12,4 -20,10 -18,14 c2,4 10,-4 14,-18 c3,-12 6,-28 4,-37 z"
                fill="none" stroke="#7dffb5" strokeWidth="1.8" filter="url(#xhGlow)" />
          {[0, 1, 2].map(k => <rect key={k} x="160" y={128 + k * 8} width={k === 2 ? 44 : 72} height="3" rx="1.5" fill="#7dffb5" fillOpacity=".75" />)}
          {[10, 16, 8, 20, 13, 18].map((h, k) => (
            <rect key={k} x={160 + k * 7} y={172 - h} width="4.5" height={h} fill="#39ff88">
              <animate attributeName="height" values={`${h};${h * 0.45};${h}`} dur="1.8s" begin={`${k * 0.15}s`} repeatCount="indefinite" />
              <animate attributeName="y" values={`${172 - h};${172 - h * 0.45};${172 - h}`} dur="1.8s" begin={`${k * 0.15}s`} repeatCount="indefinite" />
            </rect>
          ))}
          <circle cx="222" cy="160" r="10" fill="none" stroke="#39ff88" strokeOpacity=".3" strokeWidth="4" />
          <circle cx="222" cy="160" r="10" fill="none" stroke="#7dffb5" strokeWidth="4" strokeDasharray="42 63" transform="rotate(-90 222 160)">
            <animate attributeName="stroke-dasharray" values="20 63;50 63;20 63" dur="3s" repeatCount="indefinite" />
          </circle>
          <g clipPath="url(#xhPdfClip)"><rect className="xh-scan" x="150" y="-40" width="92" height="40" fill="url(#xhScan)" /></g>
        </g>

        {/* projector pad */}
        <ellipse cx="160" cy="218" rx="92" ry="17" fill="#39ff88" opacity=".35" filter="url(#xhBlur)" />
        <ellipse cx="160" cy="220" rx="86" ry="15" fill="#03140b" stroke="#c9a25a" strokeWidth="3" />
        <ellipse cx="160" cy="216" rx="74" ry="12" fill="none" stroke="#39ff88" strokeWidth="2.5" strokeDasharray="14 8" filter="url(#xhGlow)">
          <animate attributeName="stroke-dashoffset" from="0" to="-88" dur="3s" repeatCount="indefinite" />
        </ellipse>
        <ellipse cx="160" cy="214" rx="46" ry="7" fill="#7dffb5" opacity=".75" filter="url(#xhGlow)">
          <animate attributeName="opacity" values=".5;.95;.5" dur="1.6s" repeatCount="indefinite" />
        </ellipse>
        <ellipse cx="160" cy="214" rx="20" ry="4" fill="none" stroke="#fff" strokeOpacity=".8">
          <animate attributeName="rx" values="20;90" dur="2.2s" repeatCount="indefinite" />
          <animate attributeName="ry" values="4;17" dur="2.2s" repeatCount="indefinite" />
          <animate attributeName="stroke-opacity" values=".8;0" dur="2.2s" repeatCount="indefinite" />
        </ellipse>
      </svg>
      <span className="xh-label">
        <b>{label}</b>
        <small>{state === 'done' ? 'users · datasets · summary saved' : `CSV + PDF · ${users} users · ${sets} datasets`}</small>
      </span>
    </button>
  );
}
