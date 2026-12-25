import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../api';
import ThemeToggle from '../components/ThemeToggle';
import PasswordStrength, { passwordOk } from '../components/PasswordStrength';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

  const submit = async e => {
    e.preventDefault();
    setErr('');

    if (!name.trim()) {
      setErr('Please enter your name.');
      return;
    }
    if (!email.trim()) {
      setErr('Please enter your email.');
      return;
    }
    if (!passwordOk(password)) {
      setErr('Please choose a stronger password (see the list under the password box).');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/register', { name: name.trim(), email: email.trim(), password });
      nav('/login', { state: { registered: true, registeredEmail: email } });
    } catch (e1) {
      setErr(e1.response?.data?.error || 'Registration failed. Please check details and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div className="absolute right-5 top-5 z-10"><ThemeToggle /></div>
      <div className="pointer-events-none absolute -left-24 top-20 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-10 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />

      <form onSubmit={submit} className="card relative w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-sm font-bold text-onaccent shadow-lg shadow-teal-500/20"
            style={{ fontFamily: 'Sora, system-ui, sans-serif' }}
          >
            IC
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white" style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>
              Create Account
            </h1>
            <p className="text-sm text-slate-400">Join IntelliCommerce Platform</p>
          </div>
        </div>

        {err && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {err}
          </div>
        )}

        <label className="mb-1 block text-xs font-medium text-slate-400">Full Name</label>
        <input
          type="text"
          className="input-field mb-4"
          placeholder="e.g. John Doe"
          value={name}
          onChange={e => setName(e.target.value)}
          required
        />

        <label className="mb-1 block text-xs font-medium text-slate-400">Email Address</label>
        <input
          type="email"
          className="input-field mb-4"
          placeholder="e.g. john@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
        />

        <p className="mb-4 text-xs text-slate-500">
          New accounts are created as Business User. An administrator can grant admin access later.
        </p>

        <label className="mb-1 block text-xs font-medium text-slate-400">Password</label>
        <input
          type="password"
          className="input-field"
          autoComplete="new-password"
          placeholder="••••••••"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
        />

        <div className="mb-5"><PasswordStrength password={password} /></div>

        <button type="submit" disabled={loading} className="btn-primary w-full disabled:opacity-50">
          {loading ? 'Creating Account...' : 'Sign Up'}
        </button>

        <div className="mt-5 text-center text-xs text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-teal-400 hover:underline">
            Sign In
          </Link>
        </div>
      </form>
    </div>
  );
}
