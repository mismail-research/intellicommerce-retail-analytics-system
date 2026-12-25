import { useEffect, useState } from 'react';
import { play } from '../sfx';

/*
 * Opening animation (once per browser session): a vault door unlocks and opens, a data room
 * appears behind it and the name INTELLICOMMERCE lights up letter by letter in neon.
 * Click or press any key to skip. Skipped automatically when the user prefers reduced motion.
 */
const KEY = 'ic-intro-seen';
const NAME = 'INTELLICOMMERCE';
const PANELS = [
  ['SALES', [40, 55, 48, 70, 62, 85]], ['BASKETS', [30, 42, 38, 51, 66, 72]], ['RULES', [20, 26, 44, 40, 58, 73]],
  ['LIFT', [60, 52, 70, 64, 80, 93]], ['HYBRID AI', [35, 48, 61, 57, 74, 88]], ['TOP ITEMS', [70, 64, 55, 47, 38, 30]],
];

function shouldShow() {
  try {
    if (new URLSearchParams(window.location.search).has('intro')) return true;  // ?intro replays it
    if (sessionStorage.getItem(KEY)) return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return !navigator.webdriver;  // automated test browsers skip it
  } catch { return false; }
}

export default function IntroSplash() {
  const [show, setShow] = useState(shouldShow);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!show) return undefined;
    play('vault'); const glow = setTimeout(() => play('powerup'), 1600);
    const close = () => { setLeaving(true); try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } setTimeout(() => setShow(false), 650); };
    const t = setTimeout(close, 4600);
    window.addEventListener('keydown', close, { once: true });
    window.__icIntroClose = close;
    return () => { clearTimeout(t); clearTimeout(glow); window.removeEventListener('keydown', close); };
  }, [show]);

  if (!show) return null;
  return (
    <div className={`intro ${leaving ? 'is-leaving' : ''}`} onClick={() => window.__icIntroClose?.()} role="presentation">
      {/* the data room behind the door */}
      <div className="intro-room">
        <div className="intro-grid" />
        {PANELS.map(([t, v], i) => (
          <div key={t} className="intro-panel" style={{ '--i': i }}>
            <p>{t}</p>
            <svg viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points={v.map((y, j) => `${j * 20},${40 - y * 0.4}`).join(' ')} /></svg>
            <div className="intro-bars">{v.map((y, j) => <i key={j} style={{ height: `${y}%`, animationDelay: `${1.3 + j * 0.06 + i * 0.05}s` }} />)}</div>
          </div>
        ))}
        <h1 className="intro-name" aria-label={NAME}>
          {[...NAME].map((c, i) => <span key={i} style={{ '--i': i }}>{c}</span>)}
        </h1>
        <p className="intro-tag">Retail sales pattern analytics &amp; hybrid AI recommendations</p>
      </div>
      {/* the vault door: two halves that slide apart once the wheel has turned */}
      {['l', 'r'].map(s => (
        <div key={s} className={`intro-door is-${s}`}>
          <div className="intro-wheel">
            <div className="intro-teeth" /><div className="intro-ring" /><div className="intro-hub"><span /><span /><span /></div>
          </div>
          {[0, 1, 2, 3].map(b => <i key={b} className="intro-bolt" style={{ '--b': b }} />)}
        </div>
      ))}
      <button type="button" className="intro-skip" onClick={() => window.__icIntroClose?.()}>Skip ›</button>
    </div>
  );
}
