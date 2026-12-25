import { setTheme, useTheme } from '../theme';

/** Sliding dark / light switch (header, login and register pages). */
export default function ThemeToggle() {
  const light = useTheme() === 'light';
  const label = `Switch to ${light ? 'dark' : 'light'} theme`;
  return (
    <button type="button" role="switch" aria-checked={light} aria-label="Light theme" title={label}
      className="theme-toggle" onClick={() => setTheme(light ? 'dark' : 'light')}>
      <span aria-hidden="true">🌙</span><span aria-hidden="true">☀️</span>
      <span className="theme-toggle-knob" aria-hidden="true">{light ? '☀️' : '🌙'}</span>
    </button>
  );
}
