import { useEffect, useState } from 'react';
import api from '../api';
import { downloadCsv, downloadPdf } from '../exportUtils';
import { useCurrentUser } from '../userSession';
import Glyph from '../components/Glyph';
import { CommandRing, NeonKpi, NeonRanking, ThresholdGauge } from '../components/ConsoleVisuals';
import { useSfxOn } from '../sfx';
import ExportHolo from '../components/ExportHolo';
import ThreatMatrix from '../components/ThreatMatrix';

const DAY = 86400000;
const recent = (list, key) => list.filter(x => x[key] && Date.now() - new Date(x[key]).getTime() < 30 * DAY).length;

export default function Admin() {
  const me = useCurrentUser();
  const [summary, setSummary] = useState(null);
  const [params, setParams] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useSfxOn(msg, m => (m ? 'success' : null));
  useSfxOn(err, e => (e ? 'alarm' : null));

  const load = async () => {
    try {
      const [s, p] = await Promise.all([
        api.get('/admin/summary'),
        api.get('/admin/params'),
      ]);
      setSummary(s.data);
      setParams(p.data);
      setErr('');
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  };

  useEffect(() => { load(); }, []);

  // Display only: top rules for the neon ranking panel (same endpoint the Rules page uses)
  const [topRules, setTopRules] = useState([]);
  useEffect(() => {
    api.get('/rules?page=1&limit=500').then(r => setTopRules(r.data?.rules || [])).catch(() => {});
  }, []);

  const saveParams = async () => {
    try {
      const { data } = await api.post('/admin/params', {
        ...params,
        default_min_support: Number(params.default_min_support),
        default_min_confidence: Number(params.default_min_confidence),
      });
      setParams(data.params);
      setMsg('Parameters saved');
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
    }
  };

  const unlock = async (userId) => {
    try { await api.post('/admin/unlock', { userId }); setMsg('Account unlocked'); await load(); }
    catch (e) { setErr(e.response?.data?.error || e.message); }
  };

  const act = async (url, body, done, question) => {
    if (question && !window.confirm(question)) return;
    setMsg(''); setErr('');
    try { await api.post(url, body); setMsg(done); await load(); }
    catch (e) { setErr(e.response?.data?.error || e.message); }
  };

  const exportAll = async () => {
    const users = summary?.users || [];
    downloadCsv('users_export.csv', users.map(u => ({
      email: u.email, role: u.role, createdAt: u.createdAt,
    })), ['email', 'role', 'createdAt']);
    const uploads = summary?.uploads || [];
    downloadCsv('datasets_export.csv', uploads.map(u => ({
      filename: u.filename || u.originalname,
      size: u.size,
      uploadedBy: u.uploadedBy,
      uploadedAt: u.uploadedAt,
    })), ['filename', 'size', 'uploadedBy', 'uploadedAt']);
    await downloadPdf('admin_summary.pdf', 'IntelliCommerce — Admin Summary', [
      `Users: ${users.length}`,
      `Uploads: ${uploads.length}`,
      `Latest rules: ${summary?.rulesMeta?.rule_count ?? 'n/a'} (${summary?.rulesMeta?.algorithm || '-'})`,
      `Active CSV: ${summary?.dataset?.csv_path || '-'}`,
    ]);
  };

  if (err && !summary) return <p className="text-red-300">{err}</p>;
  if (!summary || !params) return <p className="text-slate-400">Loading admin...</p>;

  const users = summary.users || [];
  const uploads = summary.uploads || [];
  const alerts = users.filter(u => u.blocked || (u.lockedUntil && new Date(u.lockedUntil) > new Date())).length;
  const admins = users.filter(u => u.role === 'admin').length;
  const ruleCount = summary.rulesMeta?.rule_count ?? 0;
  const algo = String(summary.rulesMeta?.algorithm || 'ARM').toUpperCase();
  const newUsers = recent(users, 'createdAt');
  const newSets = recent(uploads, 'uploadedAt');

  return (
    <div className="adm-page">
      <div className="adm-top mb-6">
        <div className="adm-kpis grid grid-cols-1 gap-4 md:grid-cols-3">
          <NeonKpi label="Users" value={users.length} icon={<Glyph name="users" />} hue="var(--c-teal)"
                   rise={Math.min(users.length / 10, 1)} sub={`${admins} admin${admins === 1 ? '' : 's'} · ${users.length - admins} owner${users.length - admins === 1 ? '' : 's'}`}
                   callout={newUsers ? `+${newUsers} in 30 days` : null} />
          <NeonKpi label="Datasets" value={uploads.length} icon={<Glyph name="folder" />} hue="var(--c-sky)"
                   rise={Math.min(uploads.length / 10, 1)} sub="CSV files uploaded"
                   callout={newSets ? `+${newSets} in 30 days` : null} />
          <NeonKpi label="Latest Rules" value={ruleCount} icon={<Glyph name="nodes" />} hue="var(--c-violet)"
                   rise={Math.min(ruleCount / 100, 1)} sub={`Mined with ${algo}`} />
        </div>
        <ExportHolo onExport={exportAll} users={users.length} sets={uploads.length} />
      </div>
      {msg && <p className="mb-3 text-sm text-teal-300">{msg}</p>}
      {err && <p className="mb-3 text-sm text-red-300">{err}</p>}

      <section className="adm-hero mb-6">
        <CommandRing
          core={{ kicker: 'ADMIN CONTROL CORE', title: 'IntelliCommerce', sub: `${algo} · ${ruleCount} rules live` }}
          nodes={[
            { key: 'u', icon: <Glyph name="users" />, value: users.length, label: 'Users', hue: 'var(--c-teal)', target: 'adm-users' },
            { key: 'd', icon: <Glyph name="folder" />, value: uploads.length, label: 'Datasets', hue: 'var(--c-sky)', target: 'adm-data' },
            { key: 'r', icon: <Glyph name="nodes" />, value: ruleCount, label: 'Rules', hue: 'var(--c-violet)', target: 'adm-rank' },
            { key: 's', icon: <Glyph name="target" />, value: `${(Number(params.default_min_support) * 100).toFixed(1)}%`, label: 'Min support', hue: 'var(--c-amber)', target: 'adm-defaults' },
            { key: 'c', icon: <Glyph name="chart" />, value: `${Math.round(Number(params.default_min_confidence) * 100)}%`, label: 'Min confidence', hue: 'var(--c-pink)', target: 'adm-defaults' },
            { key: 'a', icon: <Glyph name="shield" />, value: alerts, label: alerts === 1 ? 'Account alert' : 'Account alerts', hue: 'var(--c-rose)', target: 'adm-users' },
          ]}
        />
      </section>

      <ThreatMatrix />

      {topRules.length > 0 && (
        <section id="adm-rank" className="card adm-glass mb-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">Top rule ranking</h3>
            <p className="text-xs text-slate-400">The 4 strongest rules by lift. More light fibres = stronger link. Hover a rank to trace it.</p>
          </div>
          <NeonRanking rules={topRules} />
        </section>
      )}

      <div id="adm-defaults" className="card adm-glass mb-6 space-y-3">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <div className="space-y-3">
        <h3 className="text-sm font-semibold">Analysis Defaults</h3>
        <label className="block text-xs text-slate-400">Default min support</label>
        <input type="number" step="0.01" value={params.default_min_support}
          onChange={e => setParams({ ...params, default_min_support: e.target.value })}
          className="input-field" />
        <input type="range" min="0.005" max="0.1" step="0.005" aria-label="Default min support slider" className="adm-range"
          style={{ '--f': `${Math.min(Number(params.default_min_support) / 0.1, 1) * 100}%` }}
          value={Math.min(Number(params.default_min_support) || 0, 0.1)}
          onChange={e => setParams({ ...params, default_min_support: e.target.value })} />
        <label className="block text-xs text-slate-400">Default min confidence</label>
        <input type="number" step="0.05" value={params.default_min_confidence}
          onChange={e => setParams({ ...params, default_min_confidence: e.target.value })}
          className="input-field" />
        <input type="range" min="0.05" max="1" step="0.05" aria-label="Default min confidence slider" className="adm-range"
          style={{ '--f': `${Math.min(Number(params.default_min_confidence), 1) * 100}%` }}
          value={Math.min(Number(params.default_min_confidence) || 0, 1)}
          onChange={e => setParams({ ...params, default_min_confidence: e.target.value })} />
        <button onClick={saveParams} className="btn-primary">Save Parameters</button>
        </div>
        <div className="adm-gauges">
          <ThresholdGauge value={params.default_min_support} max={0.1} label="min support" hue="var(--c-amber)"
            hint={`A product pair must appear in at least ${(Number(params.default_min_support) * 100).toFixed(1)}% of baskets.`} />
          <ThresholdGauge value={params.default_min_confidence} max={1} label="min confidence" hue="var(--c-pink)"
            hint={`A rule is kept only if it is right at least ${Math.round(Number(params.default_min_confidence) * 100)}% of the time.`} />
        </div>
        </div>
      </div>

      <h3 id="adm-users" className="mb-2 text-sm font-semibold">Users</h3>
      <div className="table-wrap adm-table mb-8">
        <table className="data-table">
          <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Created</th><th>Manage</th></tr></thead>
          <tbody>
            {(summary.users || []).map(u => (
              <tr key={u.id || u.email}>
                <td><span className="adm-who"><span className={`adm-orb ${u.role === 'admin' ? 'is-admin' : ''}`} aria-hidden="true">{(u.email || '?')[0].toUpperCase()}</span>{u.email}</span></td>
                <td><span className="chip capitalize">{u.role}</span></td>
                <td>{u.blocked ? <span className="text-rose-300">🚫 Blocked</span> : u.lockedUntil && new Date(u.lockedUntil) > new Date()
                  ? <span className="inline-flex items-center gap-2 text-rose-300">🔒 Locked <button type="button" className="btn-secondary !px-2 !py-0.5 text-[12.5px]" onClick={() => unlock(u.id)}>Unlock</button></span>
                  : <span className="text-teal-300">Active</span>}</td>
                <td className="text-slate-400">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—'}</td>
                <td className="text-slate-400">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}</td>
                <td>{u.id === me.id ? <span className="text-slate-500">You</span> : (
                  <span className="inline-flex flex-wrap gap-1.5">
                    <button type="button" className="btn-secondary !px-2 !py-0.5 text-[12.5px]"
                            onClick={() => act('/admin/user-role', { userId: u.id, role: u.role === 'admin' ? 'owner' : 'admin' }, `${u.email} is now ${u.role === 'admin' ? 'owner' : 'admin'}`, `Make ${u.email} ${u.role === 'admin' ? 'an owner' : 'an administrator'}?`)}>
                      {u.role === 'admin' ? 'Make owner' : 'Make admin'}
                    </button>
                    <button type="button" className="btn-secondary !px-2 !py-0.5 text-[12.5px]"
                            onClick={() => act('/admin/user-signout', { userId: u.id }, `${u.email} was signed out of all devices`, `Sign ${u.email} out of all devices?`)}>
                      Sign out
                    </button>
                    <button type="button" className={`btn-secondary !px-2 !py-0.5 text-[12.5px] ${u.blocked ? '' : '!text-rose-300'}`}
                            onClick={() => act('/admin/user-status', { userId: u.id, blocked: !u.blocked }, `${u.email} ${u.blocked ? 'unblocked' : 'blocked'}`, u.blocked ? null : `Block ${u.email}? They will be signed out and cannot sign in.`)}>
                      {u.blocked ? 'Unblock' : 'Block'}
                    </button>
                  </span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 id="adm-data" className="mb-2 text-sm font-semibold">Uploaded Datasets</h3>
      <div className="table-wrap adm-table">
        <table className="data-table">
          <thead><tr><th>File</th><th>By</th><th>Columns</th><th>When</th></tr></thead>
          <tbody>
            {(summary.uploads || []).map(u => (
              <tr key={u.id}>
                <td>{u.originalname || u.filename}</td>
                <td>{u.uploadedBy}</td>
                <td className="text-slate-400">{u.txn_col} / {u.product_col}</td>
                <td className="text-slate-400">{u.uploadedAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
