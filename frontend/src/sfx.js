/* Sci-fi sound effects, synthesised with the Web Audio API (no audio files).
   Only animations and animated elements make sound - never typing, ordinary
   button clicks or scrolling. Sound can be switched off; the choice is saved. */
const KEY = 'ic-sound';
let ctx = null;
let master = null;
let lastPlay = {};
const listeners = new Set();

export const soundOn = () => localStorage.getItem(KEY) !== 'off';
export function setSound(on) {
  localStorage.setItem(KEY, on ? 'on' : 'off');
  listeners.forEach(fn => fn(on));
  if (on) play('toggle');
}
export const onSoundChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = 0.22;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ type = 'sine', f0 = 440, f1 = f0, t = 0, dur = 0.2, vol = 0.5, attack = 0.005 }) {
  const c = ctx; const s = c.currentTime + t;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), s + dur);
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + attack); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  o.connect(g); g.connect(master); o.start(s); o.stop(s + dur + 0.05);
}
function noise({ t = 0, dur = 0.4, vol = 0.3, from = 400, to = 4000, q = 1.2 }) {
  const c = ctx; const s = c.currentTime + t;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, s); bp.frequency.exponentialRampToValueAtTime(to, s + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  src.connect(bp); bp.connect(g); g.connect(master); src.start(s); src.stop(s + dur + 0.05);
}

const SOUNDS = {
  // UI-level
  toggle: () => { tone({ type: 'triangle', f0: 660, f1: 990, dur: 0.12, vol: 0.35 }); },
  blip: () => { tone({ type: 'sine', f0: 880, f1: 1320, dur: 0.09, vol: 0.3 }); tone({ type: 'sine', f0: 1320, f1: 1760, t: 0.06, dur: 0.08, vol: 0.2 }); },
  select: () => { tone({ type: 'triangle', f0: 520, f1: 780, dur: 0.12, vol: 0.35 }); tone({ type: 'sine', f0: 1040, f1: 1560, t: 0.08, dur: 0.14, vol: 0.25 }); },
  hover3d: () => { tone({ type: 'sine', f0: 300, f1: 600, dur: 0.18, vol: 0.18 }); },
  // animation events
  whoosh: () => { noise({ dur: 0.5, vol: 0.35, from: 300, to: 3000 }); },
  vault: () => { tone({ type: 'sawtooth', f0: 55, f1: 40, dur: 1.2, vol: 0.25, attack: 0.08 }); noise({ t: 0.1, dur: 1.1, vol: 0.25, from: 200, to: 1200, q: 0.8 }); tone({ type: 'square', f0: 110, f1: 80, t: 1.0, dur: 0.18, vol: 0.2 }); },
  powerup: () => { tone({ type: 'sawtooth', f0: 110, f1: 880, dur: 0.7, vol: 0.18, attack: 0.05 }); tone({ type: 'sine', f0: 220, f1: 1760, dur: 0.8, vol: 0.2, attack: 0.05 }); },
  hologram: () => { [0, 0.07, 0.14, 0.21].forEach((t, i) => tone({ type: 'sine', f0: 600 + i * 180, f1: 900 + i * 200, t, dur: 0.2, vol: 0.2 })); noise({ dur: 0.6, vol: 0.12, from: 2000, to: 6000, q: 3 }); },
  scan: () => { tone({ type: 'sine', f0: 400, f1: 2400, dur: 0.6, vol: 0.16, attack: 0.02 }); },
  success: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f, t: i * 0.08, dur: 0.25, vol: 0.28 })); },
  deal: () => { noise({ dur: 0.18, vol: 0.25, from: 1500, to: 5000, q: 2 }); tone({ type: 'sine', f0: 700, f1: 1100, t: 0.05, dur: 0.1, vol: 0.15 }); },
  lock: () => { tone({ type: 'square', f0: 180, f1: 90, dur: 0.12, vol: 0.25 }); tone({ type: 'square', f0: 240, f1: 120, t: 0.1, dur: 0.12, vol: 0.2 }); tone({ type: 'sine', f0: 1600, f1: 2200, t: 0.2, dur: 0.15, vol: 0.12 }); },
  alarm: () => { [0, 0.22].forEach(t => tone({ type: 'sawtooth', f0: 880, f1: 440, t, dur: 0.2, vol: 0.14 })); },
  data: () => { [0, 0.05, 0.1, 0.15, 0.2].forEach((t, i) => tone({ type: 'square', f0: 1200 + ((i * 397) % 900), f1: 1200 + ((i * 397) % 900), t, dur: 0.04, vol: 0.08 })); },
  rise: () => { tone({ type: 'triangle', f0: 200, f1: 900, dur: 0.35, vol: 0.22 }); },
  orbit: () => { tone({ type: 'sine', f0: 330, f1: 495, dur: 0.25, vol: 0.22 }); tone({ type: 'sine', f0: 495, f1: 742, t: 0.1, dur: 0.25, vol: 0.18 }); },
};

/* play(name): throttled so a burst of animations never stacks up into noise */
export function play(name, gapMs = 90) {
  if (!soundOn() || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (lastPlay[name] || 0) < gapMs) return;
  lastPlay[name] = now;
  if (!ac()) return;
  try { SOUNDS[name](); } catch { /* audio not available */ }
}

/* Animated elements -> the sound they make when clicked. Plain buttons, inputs,
   links and the page itself are deliberately NOT in this list. */
const CLICK_MAP = [
  ['[data-sfx]', null],
  ['.cr-pod', 'orbit'], ['.nk', 'rise'], ['.nr-row', 'scan'], ['.hw-block', 'rise'], ['.hw-svg', 'scan'],
  ['.dp3-node', 'data'], ['.hp-card', 'select'], ['.gl', 'lock'], ['.hx-avatar', 'hologram'],
  ['.sx-radar', 'scan'], ['.sh-radar', 'scan'], ['.sh-threat', 'alarm'], ['.shield', 'powerup'], ['.tg', 'blip'],
  ['.gcard', 'deal'], ['.nglobe', 'orbit'], ['.gdonut svg', 'blip'], ['.race', 'powerup'], ['.mv-panel svg', 'scan'],
  ['.dash-kpi', 'rise'], ['.holo-zone svg', 'scan'], ['.hx', 'hologram'], ['.intro-room', 'whoosh'], ['.login-holo', 'hologram'],
];

/* Any animated element above (or with data-sfx="name") plays its sound and flashes when clicked. */
export function installClickSfx() {
  document.addEventListener('click', e => {
    let el = null; let name = null;
    for (const [sel, snd] of CLICK_MAP) {
      const hit = e.target.closest?.(sel);
      if (hit) { el = hit; name = snd || hit.dataset.sfx; break; }
    }
    if (!el || !name) return;
    play(name);
    el.classList.remove('sfx-hit'); void el.getBoundingClientRect(); el.classList.add('sfx-hit');
    setTimeout(() => el.classList.remove('sfx-hit'), 500);
    const r = document.createElement('span'); r.className = 'sfx-ring';
    r.style.left = `${e.clientX}px`; r.style.top = `${e.clientY}px`;
    document.body.appendChild(r); setTimeout(() => r.remove(), 650);
  }, true);
}

/* Play a sound when a page's status/step changes (e.g. running -> done). */
import { useEffect, useRef } from 'react';
export function useSfxOn(value, map) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const snd = typeof map === 'function' ? map(value) : map[value];
    if (snd) play(snd);
  }, [value]);
}
