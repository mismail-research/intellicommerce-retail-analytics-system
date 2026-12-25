import { useEffect, useState } from 'react';
import api from '../api';
import { StatTile } from './AnalyzeVisuals';
import Glyph from './Glyph';
import SecurityHud, { EVENT_GLYPH } from './SecurityHud';

const LABEL = {
  login_success: ['Signed in', '🔓'], login_failed: ['Failed sign-in', '⚠️'], login_blocked: ['Sign-in blocked', '⛔'], account_locked: ['Account locked', '🔒'],
  account_unlocked: ['Account unlocked', '🗝️'], account_created: ['Account created', '👤'], logout: ['Signed out', '🚪'], logout_all: ['Signed out everywhere', '📴'],
  password_changed: ['Password changed', '🔑'], password_failed: ['Wrong current password', '⚠️'], email_changed: ['Email changed', '✉️'], role_changed: ['Role changed', '🛡️'],
  settings_changed: ['Settings changed', '⚙️'], access_denied: ['Access denied', '⛔'], upload_rejected: ['Upload rejected', '📄'],
  log_entry_deleted: ['Log entry deleted', '🗑️'], log_cleared: ['Security log cleared', '🗑️'], history_deleted: ['History entry deleted', '🗑️'], history_cleared: ['History cleared', '🗑️'],
  user_blocked: ['Account blocked', '🚫'], user_unblocked: ['Account unblocked', '✅'], user_signed_out: ['Signed out by admin', '📴'],
};
const COLOR = { info: 'var(--c-teal)', warning: 'var(--c-amber)', danger: 'var(--c-rose)' };

/** Sign-ins and other security events of all users (administrators only). */
export default function SecurityLog() {
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(null);  // id being deleted, or 'all'
  const load = () => api.get('/security/events').then(r => setEvents(r.data.events || [])).catch(e => setErr(e.response?.data?.error || e.message));
  useEffect(() => { load(); }, []);
  const removeOne = async e => {
    if (!window.confirm('Delete this log entry? A note that you deleted it will be kept.')) return;
    setBusy(e.id);
    try { await api.delete(`/security/events/${encodeURIComponent(e.id)}`); await new Promise(r => setTimeout(r, 380)); await load(); }
    catch (x) { window.alert(x.response?.data?.error || x.message || 'Could not delete the entry'); }
    finally { setBusy(null); }
  };
  const removeAll = async () => {
    if (!events?.length || !window.confirm(`Delete the entire security log (${events.length} entries)? This cannot be undone. One line recording that you cleared it will be kept.`)) return;
    setBusy('all');
    try { await api.delete('/security/events'); await new Promise(r => setTimeout(r, 380)); await load(); }
    catch (x) { window.alert(x.response?.data?.error || x.message || 'Could not clear the log'); }
    finally { setBusy(null); }
  };
  if (err) return <p className="text-sm text-rose-300">{err}</p>;
  if (!events) return <div className="space-y-3">{[0, 1, 2].map(i => <div key={i} className="dash-skeleton h-16" />)}</div>;
  const count = (...types) => events.filter(e => types.includes(e.type)).length;
  return (
    <div className="sec-page space-y-5">
      <SecurityHud events={events} />
      <div className="ev-tiles an-tiles grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Security events" value={events.length} color="var(--c-teal)" />
        <StatTile label="Sign-ins" value={count('login_success')} color="var(--c-sky)" delay={80} />
        <StatTile label="Failed sign-ins" value={count('login_failed', 'login_blocked', 'account_locked')} color="var(--c-amber)" delay={160} />
        <StatTile label="Accounts locked" value={count('account_locked')} color="var(--c-rose)" delay={240} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">All users, newest first (latest 200).</p>
        <button type="button" onClick={removeAll} disabled={!events.length || busy === 'all'} className="hist-clear">
          <Glyph name="trash" size={14} /> {busy === 'all' ? 'Clearing…' : 'Delete entire log'}
        </button>
      </div>
      {events.length === 0 && <div className="rec-stage !min-h-[10rem]"><p className="text-sm text-slate-400">No security events yet.</p></div>}
      <ol className="hist-line">
        {events.map((e, i) => {
          const [label, icon] = LABEL[e.type] || [e.type, '•'];
          return (
            <li key={e.id} className={`hist-item ${busy === e.id || busy === 'all' ? 'is-removing' : ''}`} style={{ '--c': COLOR[e.level] || COLOR.info, animationDelay: `${Math.min(i, 10) * 40}ms` }}>
              <span className="hist-dot" aria-hidden="true">{EVENT_GLYPH[e.type] ? <Glyph name={EVENT_GLYPH[e.type]} size={15} /> : icon}</span>
              <div className="hist-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{label}{e.detail && <span className="ml-2 text-xs font-normal text-slate-400">{e.detail}</span>}</p>
                  <span className="text-[12.5px] text-slate-500">{new Date(e.timestamp).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-[12.5px] text-slate-400">{e.email} · {e.device} · {String(e.ip || '').replace('::ffff:', '').replace(/^::1$/, 'this computer').replace(/^127\.0\.0\.1$/, 'this computer')}</p>
                <button type="button" className="hist-del" onClick={() => removeOne(e)} disabled={!!busy}
                        title="Delete this log entry" aria-label={`Delete log entry: ${label}`}>
                  <Glyph name="trash" size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
