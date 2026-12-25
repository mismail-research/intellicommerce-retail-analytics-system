import { useEffect, useRef, useState } from 'react';
import api from '../api';
import PasswordStrength, { passwordOk } from '../components/PasswordStrength';
import Glyph from '../components/Glyph';
import { DecodeText, EnergyShield, HoloAvatar, SignInTimeline } from '../components/ConsoleVisuals';
import { clearSession, saveSession, useCurrentUser } from '../userSession';
import { useSfxOn } from '../sfx';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Center-crop and shrink a picked image to a 256x256 JPEG data URL (~20-40 KB). */
function resizeImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(
        img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size,
      );
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image')); };
    img.src = url;
  });
}

function Notice({ msg }) {
  if (!msg) return null;
  const ok = msg.type === 'ok';
  return (
    <p role={ok ? 'status' : 'alert'}
       className={`fade-in mt-4 rounded-xl border px-3 py-2 text-sm ${ok
         ? 'border-teal-500/30 bg-teal-500/10 text-teal-200'
         : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>
      {msg.text}
    </p>
  );
}

export default function Profile() {
  const user = useCurrentUser();
  const fileRef = useRef(null);

  const [form, setForm] = useState({ name: '', email: '', phone: '', company: '' });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState(null);
  useSfxOn(msg?.text, () => (msg ? (msg.type === 'ok' ? 'success' : 'alarm') : null));
  useSfxOn(pwMsg?.text, () => (pwMsg ? (pwMsg.type === 'ok' ? 'lock' : 'alarm') : null));

  const fillForm = (u) => setForm({ name: u.name || '', email: u.email || '', phone: u.phone || '', company: u.company || '' });

  // Load the latest profile from the server (localStorage may be from an older login)
  useEffect(() => {
    api.get('/profile')
      .then(r => { saveSession(r.data.user); fillForm(r.data.user); })
      .catch(() => fillForm(user));
  }, []);

  const errorText = (e) => e.response?.data?.error || e.message;

  const saveDetails = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const { data } = await api.put('/profile', form);
      saveSession(data.user, data.token);
      fillForm(data.user);
      setEditing(false);
      setMsg({ type: 'ok', text: 'Profile updated.' });
    } catch (err) {
      setMsg({ type: 'error', text: errorText(err) });
    } finally {
      setSaving(false);
    }
  };

  const cancelEdit = () => { fillForm(user); setEditing(false); setMsg(null); };

  const onPhotoPicked = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';  // allow re-picking the same file
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setMsg({ type: 'error', text: 'Please choose a PNG, JPEG or WebP image.' });
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setMsg({ type: 'error', text: 'That image is larger than 5 MB.' });
      return;
    }
    setPhotoBusy(true);
    setMsg(null);
    try {
      const avatar = await resizeImage(file);
      const { data } = await api.put('/profile', { avatar });
      saveSession(data.user, data.token);
      setMsg({ type: 'ok', text: 'Profile photo updated.' });
    } catch (err) {
      setMsg({ type: 'error', text: errorText(err) });
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    setMsg(null);
    try {
      const { data } = await api.put('/profile', { avatar: null });
      saveSession(data.user, data.token);
      setMsg({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err) {
      setMsg({ type: 'error', text: errorText(err) });
    } finally {
      setPhotoBusy(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwMsg(null);
    if (!passwordOk(pw.newPassword)) return setPwMsg({ type: 'error', text: 'Please choose a stronger new password.' });
    if (pw.newPassword !== pw.confirm) return setPwMsg({ type: 'error', text: 'New passwords do not match.' });
    setPwSaving(true);
    try {
      const { data } = await api.put('/profile/password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      saveSession(data.user, data.token);
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      setPwMsg({ type: 'ok', text: 'Password changed. Your other devices were signed out.' });
    } catch (err) {
      setPwMsg({ type: 'error', text: errorText(err) });
    } finally {
      setPwSaving(false);
    }
  };

  const [secMsg, setSecMsg] = useState(null);
  const when = ts => (ts ? new Date(ts).toLocaleString() : 'Not recorded');
  const signOutEverywhere = async () => {
    if (!window.confirm('Sign out of every device, including this one?')) return;
    try {
      await api.post('/auth/logout-all');
      clearSession();
      window.location.assign('/login');
    } catch (err) { setSecMsg({ type: 'error', text: errorText(err) }); }
  };

  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    : '—';

  const completion = [user.name, user.email, user.phone, user.company, user.avatar].filter(Boolean).length / 5;
  const ICONS = { name: <Glyph name="user" size={13} />, email: <Glyph name="mail" size={13} />, phone: <Glyph name="phone" size={13} />, company: <Glyph name="store" size={13} /> };

  const field = (key, label, type = 'text', placeholder = '', i = 0) => (
    <div className={`pf-field ${editing ? 'is-live' : 'is-locked'}`} style={{ '--i': i }}>
      <label htmlFor={`profile-${key}`} className="mb-1 block text-xs font-medium text-slate-400">
        <span className="pf-ficon" aria-hidden="true">{ICONS[key]}</span>{label}
        <span className="pf-lock" aria-hidden="true">{editing ? 'UNLOCKED' : 'LOCKED'}</span>
      </label>
      <input
        id={`profile-${key}`}
        type={type}
        className="input-field disabled:cursor-default disabled:opacity-100"
        value={form[key]}
        placeholder={editing ? placeholder : '—'}
        disabled={!editing}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
        required={key === 'name' || key === 'email'}
      />
      <span className="pf-line" aria-hidden="true" />
    </div>
  );

  return (
    <div className="pf-page grid max-w-5xl gap-6 lg:grid-cols-[300px_1fr]">
      {/* ── Identity card ── */}
      <div className="card pf-panel pf-id flex flex-col items-center text-center">
        <span className="pf-id-tag" aria-hidden="true">{'ID · VERIFIED'}</span>
        <HoloAvatar user={user} busy={photoBusy} completion={completion} />
        <h2 className="mt-4 text-lg font-semibold text-white"><DecodeText text={user.name || user.email || ''} /></h2>
        <p className="text-sm text-slate-400">{user.email}</p>
        <span className="chip pf-role mt-2 uppercase tracking-wider text-teal-300">{user.role || 'owner'}</span>

        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPhotoPicked} />
        <div className="mt-5 flex w-full flex-col gap-2">
          <button type="button" className="btn-primary w-full text-xs" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
            {user.avatar ? 'Change photo' : 'Upload photo'}
          </button>
          {user.avatar && (
            <button type="button" className="btn-secondary w-full text-xs" disabled={photoBusy} onClick={removePhoto}>
              Remove photo
            </button>
          )}
          <p className="text-[12.5px] text-slate-500">PNG, JPEG or WebP, up to 5 MB. Cropped to a square.</p>
        </div>

        <dl className="pf-dl mt-6 w-full space-y-2 border-t border-white/5 pt-4 text-left text-xs">
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Account ID</dt><dd className="font-mono text-slate-300">{user.id ? `${user.id.slice(0, 8)}…` : '—'}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Member since</dt><dd className="text-slate-300">{memberSince}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Status</dt><dd className="font-medium text-teal-400">● Active</dd></div>
        </dl>
      </div>

      <div className="space-y-6">
        {/* ── Personal details ── */}
        <form className={`card pf-panel ${editing ? 'is-editing' : ''}`} onSubmit={saveDetails}>
          <div className="mb-5 flex items-start justify-between gap-4">
            <div className="pf-head">
              <span className="pf-hicon" aria-hidden="true"><Glyph name="id" /></span>
              <div>
              <h3 className="text-base font-semibold text-white">Personal details</h3>
              <p className="mt-0.5 text-xs text-slate-500">Your name and contact information.</p>
              </div>
            </div>
            {!editing && (
              <button type="button" className="btn-secondary text-xs" onClick={() => { setEditing(true); setMsg(null); }}>
                ✎ Edit details
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {field('name', 'Full name', 'text', 'e.g. Ayesha Khan', 0)}
            {field('email', 'Email address', 'email', 'you@example.com', 1)}
            {field('phone', 'Phone (optional)', 'tel', '+92 300 1234567', 2)}
            {field('company', 'Store / company (optional)', 'text', 'Your business name', 3)}
          </div>
          <p className="mt-3 text-[12.5px] text-slate-500">
            Your role ({user.role || 'owner'}) can only be changed by an administrator.
          </p>

          {editing && (
            <div className="fade-in mt-5 flex justify-end gap-2">
              <button type="button" className="btn-secondary text-xs" onClick={cancelEdit} disabled={saving}>Cancel</button>
              <button type="submit" className="btn-primary text-xs" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          )}
          <Notice msg={msg} />
        </form>

        {/* ── Password ── */}
        <form className="card pf-panel" onSubmit={changePassword}>
          <div className="pf-head">
            <span className="pf-hicon" aria-hidden="true"><Glyph name="key" /></span>
            <div>
              <h3 className="text-base font-semibold text-white">Change password</h3>
              <p className="mt-0.5 text-xs text-slate-500">You stay signed in here; all other devices are signed out.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              ['currentPassword', 'Current password', 'current-password'],
              ['newPassword', 'New password', 'new-password'],
              ['confirm', 'Confirm new password', 'new-password'],
            ].map(([key, label, ac]) => (
              <div key={key} className="pf-field is-live">
                <label htmlFor={`pw-${key}`} className="mb-1 block text-xs font-medium text-slate-400">{label}</label>
                <input
                  id={`pw-${key}`}
                  type="password"
                  autoComplete={ac}
                  className="input-field"
                  value={pw[key]}
                  onChange={e => setPw(p => ({ ...p, [key]: e.target.value }))}
                  required
                />
                <span className="pf-line" aria-hidden="true" />
              </div>
            ))}
          </div>
          <EnergyShield password={pw.newPassword} confirm={pw.confirm} />
          {pw.newPassword && <PasswordStrength password={pw.newPassword} />}
          <div className="mt-5 flex justify-end">
            <button type="submit" className="btn-primary text-xs" disabled={pwSaving}>{pwSaving ? 'Updating…' : 'Update password'}</button>
          </div>
          <Notice msg={pwMsg} />
        </form>

        <div className="card pf-panel">
          <div className="pf-head">
            <span className="pf-hicon" aria-hidden="true"><Glyph name="radar" /></span>
            <h3 className="text-base font-semibold text-white">Sign-in security</h3>
          </div>
          <dl className="mt-4 text-xs">
            <SignInTimeline prev={when(user.previousLoginAt)} last={when(user.lastLoginAt)} />
          </dl>
          <p className="mt-4 text-xs text-slate-400">Lost a phone or used a shared computer? Sign out everywhere, including here. If you do not recognise a sign-in above, change your password.</p>
          <button type="button" className="btn-secondary mt-4 text-xs" onClick={signOutEverywhere}>Sign out of all devices</button>
          <Notice msg={secMsg} />
        </div>
      </div>
    </div>
  );
}
