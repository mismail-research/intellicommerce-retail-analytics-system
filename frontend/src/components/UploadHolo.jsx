/* Green hologram for the CSV drop zone: a CSV sheet projected from a pad,
   with upload chevrons streaming upward. Purely decorative. */
const RAIN = Array.from({ length: 12 }, (_, i) => ({
  x: 8 + i * 22, d: 2.4 + ((i * 7) % 5) * 0.45, b: ((i * 3) % 7) * 0.35,
  s: ['1', '0', '1', '1', '0', '1', '0'].map((c, k) => ((i + k) % 3 ? c : (i + k) % 2 ? '1' : '0')).join(' '),
}));

export default function UploadHolo() {
  return (
    <svg viewBox="0 0 270 250" className="uh-svg" aria-hidden="true">
      <defs>
        <filter id="uhGlow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="uhBlur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="9" /></filter>
        <linearGradient id="uhDoc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#39ff88" stopOpacity=".32" /><stop offset="1" stopColor="#0b3d22" stopOpacity=".6" /></linearGradient>
        <linearGradient id="uhCone" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#39ff88" stopOpacity=".55" /><stop offset="1" stopColor="#39ff88" stopOpacity="0" /></linearGradient>
        <linearGradient id="uhScan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b9ffd6" stopOpacity="0" /><stop offset=".85" stopColor="#b9ffd6" stopOpacity=".35" /><stop offset="1" stopColor="#ffffff" stopOpacity=".9" /></linearGradient>
        <clipPath id="uhClip"><path d="M95,70 h62 l24,24 v110 h-86 z" /></clipPath>
      </defs>

      <g>
        {RAIN.map((r, i) => (
          <text key={i} x={r.x} y="0" writingMode="tb" fill="#39ff88" fillOpacity=".3" className="uh-rain">
            {r.s}
            <animate attributeName="y" from="-90" to="250" dur={`${r.d}s`} begin={`${r.b}s`} repeatCount="indefinite" />
          </text>
        ))}
      </g>

      {/* upload chevrons streaming up */}
      <g className="uh-arrows" filter="url(#uhGlow)">
        {[0, 1, 2].map(k => (
          <path key={k} d="M117,52 L135,34 L153,52" fill="none" stroke="#7dffb5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <animateTransform attributeName="transform" type="translate" values="0 30;0 -14" dur="1.5s" begin={`${k * 0.5}s`} repeatCount="indefinite" />
            <animate attributeName="opacity" values="0;1;0" dur="1.5s" begin={`${k * 0.5}s`} repeatCount="indefinite" />
          </path>
        ))}
      </g>

      <path className="uh-cone" d="M100,226 L62,80 L208,80 L170,226 Z" fill="url(#uhCone)" opacity=".35" />

      {/* CSV sheet */}
      <g className="uh-doc">
        <path d="M95,70 h62 l24,24 v110 h-86 z" fill="url(#uhDoc)" stroke="#5dffa0" strokeWidth="2" filter="url(#uhGlow)" />
        <path d="M157,70 v24 h24" fill="none" stroke="#5dffa0" strokeWidth="1.6" />
        <rect x="103" y="79" width="40" height="19" rx="4" fill="#39ff88" fillOpacity=".22" stroke="#5dffa0" strokeWidth="1.4" />
        <text x="123" y="93" textAnchor="middle" className="uh-tag">CSV</text>
        {[0, 1, 2, 3, 4, 5].map(r => [0, 1, 2].map(c => (
          <rect key={`${r}-${c}`} x={104 + c * 24} y={110 + r * 14} width="20" height="9" rx="1.5" fill="#39ff88" fillOpacity={(r + c) % 3 ? 0.25 : 0.6}>
            <animate attributeName="fill-opacity" values=".2;.75;.2" dur="2.4s" begin={`${(r * 3 + c) * 0.12}s`} repeatCount="indefinite" />
          </rect>
        )))}
        <g clipPath="url(#uhClip)"><rect className="uh-scan" x="95" y="30" width="86" height="40" fill="url(#uhScan)" /></g>
      </g>

      {/* projector pad */}
      <ellipse cx="135" cy="226" rx="88" ry="16" fill="#39ff88" opacity=".35" filter="url(#uhBlur)" />
      <ellipse cx="135" cy="228" rx="82" ry="14" fill="#03140b" stroke="#c9a25a" strokeWidth="3" />
      <ellipse cx="135" cy="224" rx="70" ry="11" fill="none" stroke="#39ff88" strokeWidth="2.5" strokeDasharray="14 8" filter="url(#uhGlow)">
        <animate attributeName="stroke-dashoffset" from="0" to="-88" dur="3s" repeatCount="indefinite" />
      </ellipse>
      <ellipse cx="135" cy="222" rx="44" ry="6.5" fill="#7dffb5" opacity=".75" filter="url(#uhGlow)">
        <animate attributeName="opacity" values=".5;.95;.5" dur="1.6s" repeatCount="indefinite" />
      </ellipse>
      <ellipse cx="135" cy="222" rx="18" ry="4" fill="none" stroke="#fff" strokeOpacity=".8">
        <animate attributeName="rx" values="18;86" dur="2.2s" repeatCount="indefinite" />
        <animate attributeName="ry" values="4;16" dur="2.2s" repeatCount="indefinite" />
        <animate attributeName="stroke-opacity" values=".8;0" dur="2.2s" repeatCount="indefinite" />
      </ellipse>
    </svg>
  );
}
