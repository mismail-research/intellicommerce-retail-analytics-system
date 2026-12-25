import { useEffect, useRef, useState } from 'react';
import api from './api';
import { clearSession } from './userSession';

export const IDLE_MINUTES = 30;
const WARN_SECONDS = 60;
const KEY = 'lastActivity';

/** End the session on the server (so the token stops working), then forget it here. */
export async function signOut(reason) {
  try { await api.post('/auth/logout', { reason }); } catch { /* server down or session already ended */ }
  clearSession();
}

/** Signs out after IDLE_MINUTES without activity in any tab. Returns seconds left during the final minute, else null. */
export function useIdleLogout(onIdle) {
  const [left, setLeft] = useState(null);
  const cb = useRef(onIdle);
  cb.current = onIdle;
  useEffect(() => {
    let last = Date.now();
    localStorage.setItem(KEY, String(last));
    let done = false;
    const touch = () => {
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      localStorage.setItem(KEY, String(now));
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, touch, { passive: true, capture: true }));
    const timer = setInterval(() => {
      const seen = Math.max(last, Number(localStorage.getItem(KEY)) || 0);  // activity in another tab counts too
      const s = Math.ceil(IDLE_MINUTES * 60 - (Date.now() - seen) / 1000);
      setLeft(s <= WARN_SECONDS ? Math.max(0, s) : null);
      if (s <= 0 && !done) { done = true; clearInterval(timer); cb.current(); }
    }, 1000);
    return () => {
      clearInterval(timer);
      events.forEach(e => window.removeEventListener(e, touch, { capture: true }));
    };
  }, []);
  return left;
}
