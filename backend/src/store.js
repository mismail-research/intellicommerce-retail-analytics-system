/**
 * Persistence layer — Firebase Firestore when configured, local JSON mirror otherwise.
 * Collections: users, uploads, rules, admin_params
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data/firestore');
const USERS = path.join(DATA_DIR, 'users.json');
const UPLOADS = path.join(DATA_DIR, 'uploads.json');
const RULES = path.join(DATA_DIR, 'rules.json');
const PARAMS = path.join(DATA_DIR, 'admin_params.json');
const HISTORY = path.join(DATA_DIR, 'history.json');
const AUDIT = path.join(DATA_DIR, 'audit.json');

let firebaseApp = null;
let db = null;
let mode = 'local';

function ensureLocal() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const f of [USERS, UPLOADS, RULES, PARAMS, HISTORY, AUDIT]) {
    if (!fs.existsSync(f)) fs.writeFileSync(f, f === PARAMS ? JSON.stringify({
      default_min_support: 0.02,
      default_min_confidence: 0.3,
      auto_supports: [0.01, 0.02, 0.03],
      auto_confidences: [0.3, 0.4, 0.5],
    }, null, 2) : '[]');
  }
}

function readJson(file) {
  ensureLocal();
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  ensureLocal();
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

async function initFirebase() {
  if (firebaseApp) return mode;
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const jsonInline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (!credPath && !jsonInline) {
    ensureLocal();
    mode = 'local';
    console.log('[store] Using local Firestore mirror (set FIREBASE_SERVICE_ACCOUNT_JSON to enable Firebase)');
    return mode;
  }

  try {
    const admin = require('firebase-admin');
    let credential;
    if (jsonInline) {
      credential = admin.credential.cert(JSON.parse(jsonInline));
    } else {
      credential = admin.credential.applicationDefault();
    }
    firebaseApp = admin.initializeApp({ credential, projectId: projectId || undefined });
    db = admin.firestore();
    mode = 'firebase';
    console.log('[store] Firebase Firestore connected');
  } catch (e) {
    console.warn('[store] Firebase init failed, falling back to local:', e.message);
    ensureLocal();
    mode = 'local';
  }
  return mode;
}

function getMode() {
  return mode;
}

// ——— Users ———
async function findUserByEmail(email) {
  if (mode === 'firebase') {
    const snap = await db.collection('users').where('email', '==', email).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { id: doc.id, ...doc.data() };
  }
  return readJson(USERS).find(u => u.email === email) || null;
}

async function findUserById(id) {
  if (mode === 'firebase') {
    const doc = await db.collection('users').doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  }
  return readJson(USERS).find(u => u.id === id) || null;
}

async function createUser(user) {
  if (mode === 'firebase') {
    await db.collection('users').doc(user.id).set(user);
    return user;
  }
  const users = readJson(USERS);
  users.push(user);
  writeJson(USERS, users);
  return user;
}

async function listUsers() {
  if (mode === 'firebase') {
    const snap = await db.collection('users').get();
    return snap.docs.map(d => {
      const { passwordHash, revokedTokens, ...u } = { id: d.id, ...d.data() };
      return u;
    });
  }
  return readJson(USERS).map(({ passwordHash, revokedTokens, ...u }) => u);
}

async function updateUserRole(userId, newRole) {
  if (mode === 'firebase') {
    await db.collection('users').doc(userId).update({ role: newRole });
    return true;
  }
  const users = readJson(USERS);
  const user = users.find(u => u.id === userId);
  if (user) {
    user.role = newRole;
    writeJson(USERS, users);
  }
  return true;
}

/** Apply a partial update to a user and return the updated record (or null if missing). */
async function updateUser(userId, patch) {
  if (mode === 'firebase') {
    const ref = db.collection('users').doc(userId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    return { id: userId, ...snap.data(), ...patch };
  }
  const users = readJson(USERS);
  const user = users.find(u => u.id === userId);
  if (!user) return null;
  Object.assign(user, patch);
  writeJson(USERS, users);
  return user;
}

async function seedDemoUsers(hashFn) {
  const demos = [
    { name: 'Store Owner', email: 'owner@demo.com', password: 'demo123', role: 'owner' },
    { name: 'System Admin', email: 'admin@demo.com', password: 'admin123', role: 'admin' },
  ];
  for (const d of demos) {
    const existing = await findUserByEmail(d.email);
    if (!existing) {
      await createUser({
        id: require('uuid').v4(),
        name: d.name,
        email: d.email,
        passwordHash: await hashFn(d.password, 10),
        role: d.role,
        createdAt: new Date().toISOString(),
      });
      console.log(`[store] Seeded ${d.role}: ${d.email}`);
    }
  }
}

// ——— Uploads ———
async function saveUpload(entry) {
  if (mode === 'firebase') {
    await db.collection('uploads').doc(entry.id).set(entry);
    return entry;
  }
  const list = readJson(UPLOADS);
  list.unshift(entry);
  writeJson(UPLOADS, list.slice(0, 100));
  return entry;
}

async function listUploads() {
  if (mode === 'firebase') {
    const snap = await db.collection('uploads').orderBy('uploadedAt', 'desc').limit(50).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return readJson(UPLOADS);
}

// ——— Rules ———
async function saveRules(userId, armResult) {
  const entry = {
    id: `${Date.now()}`,
    userId,
    algorithm: armResult.algorithm,
    rule_count: armResult.rule_count,
    avg_lift: armResult.avg_lift,
    runtime_ms: armResult.runtime_ms,
    mode: armResult.mode,
    rules: (armResult.rules || []).slice(0, 500),
    savedAt: new Date().toISOString(),
  };
  if (mode === 'firebase') {
    await db.collection('rules').doc(entry.id).set(entry);
    return entry;
  }
  const list = readJson(RULES);
  list.unshift(entry);
  writeJson(RULES, list.slice(0, 20));
  return entry;
}

async function getLatestRulesMeta() {
  if (mode === 'firebase') {
    const snap = await db.collection('rules').orderBy('savedAt', 'desc').limit(1).get();
    if (snap.empty) return null;
    const d = snap.docs[0].data();
    return { id: snap.docs[0].id, algorithm: d.algorithm, rule_count: d.rule_count, savedAt: d.savedAt };
  }
  const list = readJson(RULES);
  if (!list.length) return null;
  const d = list[0];
  return { id: d.id, algorithm: d.algorithm, rule_count: d.rule_count, savedAt: d.savedAt };
}

// ——— Admin params ———
async function getAdminParams() {
  if (mode === 'firebase') {
    const doc = await db.collection('admin_params').doc('defaults').get();
    if (!doc.exists) {
      const defaults = {
        default_min_support: 0.02,
        default_min_confidence: 0.3,
        auto_supports: [0.01, 0.02, 0.03],
        auto_confidences: [0.3, 0.4, 0.5],
      };
      await db.collection('admin_params').doc('defaults').set(defaults);
      return defaults;
    }
    return doc.data();
  }
  return readJson(PARAMS);
}

async function saveAdminParams(params) {
  if (mode === 'firebase') {
    await db.collection('admin_params').doc('defaults').set(params, { merge: true });
    return params;
  }
  const current = readJson(PARAMS);
  const merged = { ...current, ...params };
  writeJson(PARAMS, merged);
  return merged;
}

async function saveHistory(entry) {
  const item = {
    id: entry.id || `${Date.now()}`,
    type: entry.type || 'analysis',
    filename: entry.filename || 'online_retail.csv',
    algorithm: entry.algorithm || 'fpgrowth',
    mode: entry.mode || 'auto',
    rule_count: entry.rule_count || 0,
    runtime_ms: entry.runtime_ms || 0,
    avg_lift: entry.avg_lift || 0,
    min_support: entry.min_support || 0.02,
    min_confidence: entry.min_confidence || 0.3,
    user: entry.user || 'system',
    timestamp: new Date().toISOString(),
  };
  if (mode === 'firebase') {
    await db.collection('history').doc(item.id).set(item);
    return item;
  }
  const list = readJson(HISTORY);
  list.unshift(item);
  writeJson(HISTORY, list.slice(0, 200));
  return item;
}

/** Delete every history entry for which match(entry) is true. Returns how many were removed. */
async function deleteHistory(match) {
  if (mode === 'firebase') {
    const snap = await db.collection('history').get();
    const docs = snap.docs.filter(d => match({ id: d.id, ...d.data() }));
    await Promise.all(docs.map(d => d.ref.delete()));
    return docs.length;
  }
  const list = readJson(HISTORY);
  const left = list.filter(h => !match(h));
  writeJson(HISTORY, left);
  return list.length - left.length;
}

async function listHistory() {
  if (mode === 'firebase') {
    const snap = await db.collection('history').orderBy('timestamp', 'desc').limit(100).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return readJson(HISTORY);
}

/** Security audit log (newest first, last 1000 events kept locally). */
async function saveAudit(entry) {
  const item = { id: require('uuid').v4(), timestamp: new Date().toISOString(), ...entry };
  if (mode === 'firebase') {
    await db.collection('audit').doc(item.id).set(item);
    return item;
  }
  const list = readJson(AUDIT);
  list.unshift(item);
  writeJson(AUDIT, list.slice(0, 1000));
  return item;
}

/** Delete audit events for which match(event) is true. Returns how many were removed. */
async function deleteAudit(match) {
  if (mode === 'firebase') {
    const snap = await db.collection('audit').get();
    const docs = snap.docs.filter(d => match({ id: d.id, ...d.data() }));
    await Promise.all(docs.map(d => d.ref.delete()));
    return docs.length;
  }
  const list = readJson(AUDIT);
  const left = list.filter(e => !match(e));
  writeJson(AUDIT, left);
  return list.length - left.length;
}

/** Everyone's events (admin) or only one user's. */
async function listAudit(userId = null) {
  let list;
  if (mode === 'firebase') {
    const col = db.collection('audit');
    const snap = userId ? await col.where('userId', '==', userId).get() : await col.orderBy('timestamp', 'desc').limit(200).get();
    list = snap.docs.map(d => d.data()).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } else {
    list = readJson(AUDIT).filter(e => !userId || e.userId === userId);
  }
  return list.slice(0, 200);
}

module.exports = {
  saveAudit,
  listAudit,
  initFirebase,
  getMode,
  findUserByEmail,
  findUserById,
  createUser,
  listUsers,
  updateUserRole,
  updateUser,
  seedDemoUsers,
  saveUpload,
  listUploads,
  saveRules,
  getLatestRulesMeta,
  getAdminParams,
  saveAdminParams,
  saveHistory,
  listHistory,
  deleteHistory,
  deleteAudit,
};
