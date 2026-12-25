const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { authMiddleware, requireAdmin } = require('../db');
const { audit } = require('../security');

const router = express.Router();
const ML = process.env.ML_SERVICE_URL || 'http://localhost:5000';
const LIT = path.join(__dirname, '../../../research/literature_baselines.json');
const RESULTS = path.join(__dirname, '../../../data/processed/model_results.json');

async function mlGet(p) {
  const { data } = await axios.get(`${ML}${p}`, { timeout: 300000 });
  return data;
}
async function mlPost(p, body = {}) {
  const { data } = await axios.post(`${ML}${p}`, body, { timeout: 600000 });
  return data;
}

// Pass ML 4xx validation errors through; anything else means the ML service failed.
function mlError(res, e) {
  const status = e.response?.status;
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: e.response.data?.error || e.message });
  }
  res.status(502).json({ error: 'ML service unavailable', detail: e.response?.data?.error || e.message });
}

function readJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Dashboard / rules / compare always go through the ML service. It keeps its own
// in-memory + on-disk caches and checks they were built from the *active* CSV;
// reading the cache files directly here served stale data from other datasets.
router.get('/dashboard', authMiddleware, async (_, res) => {
  try { res.json(await mlGet('/ml/dashboard')); }
  catch (e) { mlError(res, e); }
});

router.get('/products', authMiddleware, async (_, res) => {
  try { res.json(await mlGet('/ml/products')); }
  catch (e) { mlError(res, e); }
});

router.post('/analyze', authMiddleware, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.csv_path) {
      await mlPost('/ml/preprocess', {
        csv_path: body.csv_path,
        txn_col: body.txn_col,
        product_col: body.product_col,
      });
    }
    // Auto mode uses the admin-configured sweep grid
    if ((body.mode || 'auto') === 'auto') {
      const { getAdminParams } = require('../store');
      const params = await getAdminParams();
      body.auto_supports = params.auto_supports;
      body.auto_confidences = params.auto_confidences;
    }
    const result = await mlPost('/ml/arm/analyze', body);
    try {
      const { saveRules, saveHistory } = require('../store');
      await saveRules(req.user.id, result);
      await saveHistory({
        type: 'analysis',
        filename: body.csv_path ? path.basename(body.csv_path) : 'online_retail.csv',
        algorithm: result.algorithm || 'ARM Engine',
        mode: result.mode || body.mode || 'auto',
        rule_count: result.rule_count || 0,
        runtime_ms: result.runtime_ms || 0,
        avg_lift: result.avg_lift || 0,
        min_support: body.min_support || 0.02,
        min_confidence: body.min_confidence || 0.3,
        user: req.user?.email || 'User',
      });
    } catch {}
    res.json(result);
  } catch (e) { mlError(res, e); }
});

router.get('/history', authMiddleware, async (req, res) => {
  try {
    const { listHistory } = require('../store');
    const all = await listHistory();
    // Owners see their own activity; only admins see everyone's
    res.json({ history: req.user.role === 'admin' ? all : all.filter(h => h.user === req.user.email) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Owners may delete only their own activity; admins may delete anyone's.
const canTouch = (req, h) => req.user.role === 'admin' || h.user === req.user.email;

router.delete('/history/:id', authMiddleware, async (req, res) => {
  try {
    const { deleteHistory } = require('../store');
    const id = String(req.params.id);
    const n = await deleteHistory(h => String(h.id) === id && canTouch(req, h));
    if (!n) return res.status(404).json({ error: 'History entry not found' });
    await audit(req, 'history_deleted', { user: req.user, detail: `entry ${id}` });
    res.json({ deleted: n });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/history', authMiddleware, async (req, res) => {
  try {
    const { deleteHistory } = require('../store');
    const n = await deleteHistory(h => canTouch(req, h));
    await audit(req, 'history_cleared', { user: req.user, detail: `${n} entries`, level: 'warning' });
    res.json({ deleted: n });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin only. Every deletion leaves one new line saying who deleted what,
// so the security log can never be wiped without a trace.
router.delete('/security/events/:id', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { deleteAudit } = require('../store');
    const id = String(req.params.id);
    let gone = null;
    const n = await deleteAudit(e => { if (String(e.id) === id) { gone = e; return true; } return false; });
    if (!n) return res.status(404).json({ error: 'Log entry not found' });
    await audit(req, 'log_entry_deleted', { user: req.user, detail: `${gone?.type || 'event'} of ${gone?.email || 'unknown'}`, level: 'warning' });
    res.json({ deleted: n });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/security/events', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { deleteAudit } = require('../store');
    const n = await deleteAudit(() => true);
    await audit(req, 'log_cleared', { user: req.user, detail: `${n} entries removed`, level: 'danger' });
    res.json({ deleted: n });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/security/events', authMiddleware, requireAdmin, async (_, res) => {
  try {
    const { listAudit } = require('../store');
    res.json({ events: await listAudit() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/rules', authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.max(1, Math.min(500, parseInt(req.query.limit || '20', 10)));
    const rules = (await mlGet('/ml/arm/rules')).rules || [];
    const start = (page - 1) * limit;
    res.json({
      rules: rules.slice(start, start + limit),
      count: rules.length,
      page,
      limit,
      total_pages: Math.ceil(rules.length / limit) || 1,
    });
  } catch (e) { mlError(res, e); }
});

router.get('/recommend', authMiddleware, async (req, res) => {
  try { res.json(await mlGet(`/ml/recommend?product=${encodeURIComponent(req.query.product || '')}`)); }
  catch (e) { mlError(res, e); }
});

router.get('/compare', authMiddleware, async (_, res) => {
  try { res.json(await mlGet('/ml/compare')); }
  catch (e) { mlError(res, e); }
});

router.post('/hybrid/recommend', authMiddleware, async (req, res) => {
  try { res.json(await mlPost('/ml/hybrid/recommend', req.body)); }
  catch (e) { mlError(res, e); }
});

// Fusion weights shown on the Hybrid page (the full evaluation is for administrators only)
router.get('/hybrid/weights', authMiddleware, (_, res) => res.json({ hre: readJson(RESULTS)?.hre || null }));

router.get('/evaluation/models', authMiddleware, requireAdmin, async (_, res) => {
  try {
    const literature = JSON.parse(fs.readFileSync(LIT, 'utf8'));
    let ours = { models: [], improvement: null };
    if (fs.existsSync(RESULTS)) ours = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
    else {
      try { ours = await mlGet('/ml/evaluate/results'); } catch {}
    }
    res.json({ literature, experiment: ours });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/evaluation/run', authMiddleware, requireAdmin, async (req, res) => {
  try { res.json(await mlPost('/ml/evaluate/all', req.body || {})); }
  catch (e) { mlError(res, e); }
});

router.post('/preprocess', authMiddleware, async (req, res) => {
  try { res.json(await mlPost('/ml/preprocess', req.body)); }
  catch (e) { mlError(res, e); }
});

router.get('/export/rules.csv', authMiddleware, async (_, res) => {
  try {
    const rules = (await mlGet('/ml/arm/rules')).rules || [];
    const header = 'antecedents,consequents,support,confidence,lift\n';
    const rows = rules.map(r =>
      `"${(r.antecedents || []).join(' | ')}","${(r.consequents || []).join(' | ')}",${r.support},${r.confidence},${r.lift}`
    ).join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=association_rules.csv');
    res.send(header + rows);
  } catch (e) { mlError(res, e); }
});

router.get('/export/kpi.json', authMiddleware, async (_, res) => {
  try {
    const dash = await mlGet('/ml/dashboard');
    res.setHeader('Content-Disposition', 'attachment; filename=kpi_summary.json');
    res.json(dash);
  } catch (e) { mlError(res, e); }
});

router.get('/admin/summary', authMiddleware, requireAdmin, async (_, res) => {
  try {
    const { listUsers, listUploads, getLatestRulesMeta } = require('../store');
    const [users, uploads, rulesMeta, dataset] = await Promise.all([
      listUsers(),
      listUploads(),
      getLatestRulesMeta(),
      mlGet('/ml/dataset').catch(() => ({})),
    ]);
    res.json({ users, uploads, rulesMeta, dataset });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/admin/params', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { saveAdminParams, getAdminParams } = require('../store');
    const body = req.body || {};
    const patch = {};
    const fraction = v => typeof v === 'number' && v > 0 && v <= 1;
    for (const k of ['default_min_support', 'default_min_confidence']) {
      if (body[k] === undefined) continue;
      if (!fraction(body[k])) return res.status(400).json({ error: `${k} must be a number between 0 and 1` });
      patch[k] = body[k];
    }
    for (const k of ['auto_supports', 'auto_confidences']) {
      if (body[k] === undefined) continue;
      if (!Array.isArray(body[k]) || !body[k].length || body[k].length > 10 || !body[k].every(fraction)) return res.status(400).json({ error: `${k} must be a list of numbers between 0 and 1` });
      patch[k] = body[k];
    }
    await saveAdminParams(patch);
    await audit(req, 'settings_changed', { user: req.user, detail: 'Analysis defaults' });
    res.json({ ok: true, params: await getAdminParams() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/admin/user-role', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { userId, role } = req.body || {};
    if (!userId || !['owner', 'admin'].includes(role)) {
      return res.status(400).json({ error: "userId and role ('owner' or 'admin') are required" });
    }
    const { updateUserRole, findUserById } = require('../store');
    if (userId === req.user.id) return res.status(400).json({ error: 'You cannot change your own role' });
    const target = await findUserById(String(userId));
    if (!target) return res.status(404).json({ error: 'User not found' });
    await updateUserRole(target.id, role);
    await audit(req, 'role_changed', { user: req.user, detail: `${target.email} is now ${role}`, level: 'warning' });
    res.json({ ok: true, message: `User role updated to ${role}` });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/** Block or unblock an account; blocking also ends every session it has open. */
router.post('/admin/user-status', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { userId, blocked } = req.body || {};
    if (!userId || typeof blocked !== 'boolean') return res.status(400).json({ error: 'userId and blocked (true or false) are required' });
    if (userId === req.user.id) return res.status(400).json({ error: 'You cannot block your own account' });
    const { findUserById, updateUser } = require('../store');
    const target = await findUserById(String(userId));
    if (!target) return res.status(404).json({ error: 'User not found' });
    await updateUser(target.id, blocked
      ? { blocked: true, sessionVersion: (target.sessionVersion || 0) + 1, revokedTokens: [] }
      : { blocked: false });
    await audit(req, blocked ? 'user_blocked' : 'user_unblocked', { user: req.user, detail: target.email, level: blocked ? 'danger' : 'info' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/** Sign a user out of every device. */
router.post('/admin/user-signout', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { findUserById, updateUser } = require('../store');
    const target = await findUserById(String(req.body?.userId || ''));
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'Use your Profile page to sign yourself out everywhere' });
    await updateUser(target.id, { sessionVersion: (target.sessionVersion || 0) + 1, revokedTokens: [] });
    await audit(req, 'user_signed_out', { user: req.user, detail: target.email, level: 'warning' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/admin/unlock', authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { updateUser } = require('../store');
    const user = await updateUser(String(req.body?.userId || ''), { failedLogins: 0, lockedUntil: null });
    if (!user) return res.status(404).json({ error: 'User not found' });
    await audit(req, 'account_unlocked', { user: req.user, detail: `Unlocked ${user.email}` });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/admin/params', authMiddleware, async (_, res) => {
  try {
    const { getAdminParams } = require('../store');
    res.json(await getAdminParams());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
