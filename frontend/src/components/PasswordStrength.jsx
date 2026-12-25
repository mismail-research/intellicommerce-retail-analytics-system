// Same rules as backend/src/security.js (the server is what enforces them)
export const RULES = [
  ['8+ characters', p => p.length >= 8],
  ['Small & capital letters', p => /[a-z]/.test(p) && /[A-Z]/.test(p)],
  ['A number', p => /\d/.test(p)],
  ['A symbol (! @ # …)', p => /[^A-Za-z0-9]/.test(p)],
];
export const passwordOk = p => RULES.every(([, test]) => test(p));

export default function PasswordStrength({ password }) {
  const met = RULES.filter(([, test]) => test(password)).length;
  const color = met <= 1 ? 'var(--c-rose)' : met < 4 ? 'var(--c-amber)' : 'var(--c-green)';
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {RULES.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full bg-white/10 transition" style={i < met ? { background: color } : undefined} />)}
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
        {RULES.map(([label, test]) => {
          const ok = test(password);
          return <li key={label} style={ok ? { color: 'var(--c-green)' } : undefined} className={ok ? '' : 'text-slate-500'}>{ok ? '✓' : '○'} {label}</li>;
        })}
      </ul>
    </div>
  );
}
