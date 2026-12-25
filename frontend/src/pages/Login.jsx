import { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import api from '../api';
import ThemeToggle from '../components/ThemeToggle';
import appMode from '../config/appMode.json';
import LoginHologram from '../components/LoginHologram';
import CircuitBoard from '../components/CircuitBoard';
import Glyph from '../components/Glyph';

/* Decorative hologram panels: what the platform does, rising from the device */
const HOLO_MSGS = [
  ['shield', 'Session secured', 'Encrypted sign-in, auto lock'],
  ['spark', 'Recommendations ready', 'Top products ranked by HRE'],
  ['nodes', 'Rule discovered', 'Bought together, with confidence'],
  ['basket', 'Baskets analysed', 'One basket per invoice'],
  ['filter', 'Dataset cleaned', 'Cancelled and empty rows removed'],
];

export default function Login() {
  const location = useLocation();
  const registeredEmail = location.state?.registeredEmail || '';
  const isSupervisorMode = appMode.supervisorMode;

  const [email, setEmail] = useState(registeredEmail || (isSupervisorMode ? '' : 'owner@demo.com'));
  const [password, setPassword] = useState(registeredEmail || isSupervisorMode ? '' : 'demo123');
  const [err, setErr] = useState(() => sessionStorage.getItem('signOutReason') || '');
  useEffect(() => { sessionStorage.removeItem('signOutReason'); }, []);
  const [successMsg, setSuccessMsg] = useState(
    location.state?.registered ? 'Registration successful! Please sign in with your email and password.' : ''
  );
  const nav = useNavigate();
  const [welcome, setWelcome] = useState(null);  // signed-in user, shown as a hologram before the app opens

  const submit = async e => {
    e.preventDefault();
    setErr('');
    setSuccessMsg('');
    try {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setWelcome(data.user);
    } catch (e1) {
      setErr(e1.response?.data?.error || 'Login failed. Please check your credentials.');
    }
  };

  return (
    <div className="lg relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-8">
      <CircuitBoard variant="stage" className="lg-circuit" />
      <div className="absolute right-5 top-5 z-10"><ThemeToggle /></div>

      {welcome && <LoginHologram user={welcome} onDone={() => nav(isSupervisorMode ? '/analyze' : (welcome.role === 'admin' ? '/admin' : '/dashboard'))} />}
      <div className="lg-grid">
      <form onSubmit={submit} className="card lg-form relative w-full max-w-md">
        <span className="lg-form-edge" aria-hidden="true" />
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-onaccent shadow-lg shadow-teal-500/20"
            style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>
            IC
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white" style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>IntelliCommerce</h1>
            <p className="text-sm text-slate-400">Retail analytics & hybrid AI</p>
          </div>
        </div>

        {successMsg && (
          <p className="mb-4 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-sm text-teal-300">
            {successMsg}
          </p>
        )}

        {err && (
          <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {err}
          </p>
        )}

        <label className="mb-1 block text-xs font-medium text-slate-400">Email</label>
        <input className="input-field mb-4" placeholder="Email" value={email}
          onChange={e => setEmail(e.target.value)} required />

        <label className="mb-1 block text-xs font-medium text-slate-400">Password</label>
        <input type="password" className="input-field mb-5" placeholder="Password" value={password}
          onChange={e => setPassword(e.target.value)} required />

        <button className="btn-primary w-full">Sign in</button>

        <div className="mt-4 text-center text-xs text-slate-400">
          Don't have an account?{' '}
          <Link to="/register" className="font-semibold text-teal-400 hover:underline">
            Register now
          </Link>
        </div>

        {!isSupervisorMode && (
          <div className="mt-5 space-y-2 rounded-xl border border-white/5 bg-slate-900/60 p-3 text-xs text-slate-400">
            <p className="font-semibold text-slate-300">Quick Demo Logins:</p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => { setEmail('owner@demo.com'); setPassword('demo123'); }}
                className="flex items-center justify-between rounded-lg border border-teal-500/20 bg-teal-500/10 px-3 py-1.5 text-left text-xs font-medium text-teal-300 transition hover:bg-teal-500/20"
              >
                <span className="inline-flex items-center gap-2"><Glyph name="user" size={14} /> Business User / Store Manager</span>
                <span className="text-[11.5px] text-slate-400">owner@demo.com</span>
              </button>
              <button
                type="button"
                onClick={() => { setEmail('admin@demo.com'); setPassword('admin123'); }}
                className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-left text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
              >
                <span className="inline-flex items-center gap-2"><Glyph name="gear" size={14} /> Administrator</span>
                <span className="text-[11.5px] text-slate-400">admin@demo.com</span>
              </button>
            </div>
          </div>
        )}
      </form>
      <div className="lg-holo" aria-hidden="true">
        <div className="lg-panels">
          {HOLO_MSGS.map(([icon, t, sub], i) => (
            <div key={t} className="lg-panel" style={{ '--i': i }}>
              <span className="lg-panel-ico"><Glyph name={icon} size={18} /></span>
              <span><b>{t}</b><small>{sub}</small></span>
            </div>
          ))}
        </div>
        <div className="lg-device"><span className="lg-screen"><Glyph name="nodes" size={34} /></span></div>
        <span className="lg-device-glow" />
      </div>
      </div>
    </div>
  );
}
