import { useEffect, useState } from 'react';

/** Colour theme: 'dark' | 'light'. Stored in localStorage and applied as <html data-theme>. */
const EVENT = 'ic-theme-changed';

export const getTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('theme', theme); } catch { /* private mode: theme lasts until reload */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useTheme() {
  const [theme, set] = useState(getTheme);
  useEffect(() => {
    const sync = () => set(getTheme());
    const fromOtherTab = (e) => {
      if (e.key !== 'theme' || !e.newValue) return;
      document.documentElement.dataset.theme = e.newValue === 'light' ? 'light' : 'dark';
      sync();
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', fromOtherTab);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', fromOtherTab);
    };
  }, []);
  return theme;
}
