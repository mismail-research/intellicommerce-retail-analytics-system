const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authMiddleware } = require('../db');
const { saveUpload, listUploads, saveHistory } = require('../store');
const { audit } = require('../security');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '../../../data/uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  // Strip any directory parts / odd characters so a crafted name can't escape UPLOAD_DIR
  filename: (_, file, cb) => {
    const safe = path.basename(file.originalname).replace(/[^\w.\-]+/g, '_').slice(-120);
    cb(null, `${Date.now()}-${safe}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const isCsv = file.originalname.toLowerCase().endsWith('.csv');
    if (isCsv) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error('Invalid file format. Only CSV files (.csv) are allowed.'), { status: 400 }));
    }
  },
});

/** A renamed .exe / .zip / image is not a CSV: check the content, not just the name. */
async function looksLikeText(file) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { bytesRead, buffer } = await fh.read(Buffer.alloc(65536), 0, 65536, 0);
    const head = buffer.subarray(0, bytesRead);
    return bytesRead > 0 && !head.includes(0) && /[,;\t]/.test(head.toString('latin1'));
  } finally { await fh.close(); }
}

router.post('/upload', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    if (!(await looksLikeText(req.file.path))) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      await audit(req, 'upload_rejected', { user: req.user, detail: req.file.originalname, level: 'warning' });
      return res.status(400).json({ error: 'That file is not a real CSV, so it was rejected.' });
    }
    const entry = {
      id: req.file.filename,
      filename: req.file.filename,
      originalname: req.file.originalname,
      path: req.file.path,
      size: req.file.size,
      txn_col: req.body.txn_col || null,
      product_col: req.body.product_col || null,
      uploadedBy: req.user.email,
      uploadedAt: new Date().toISOString(),
    };
    await saveUpload(entry);
    try {
      await saveHistory({
        type: 'upload',
        filename: req.file.originalname,
        user: req.user?.email || 'User',
        rule_count: 0,
        runtime_ms: 0,
        avg_lift: 0,
        algorithm: 'Dataset Upload',
        mode: 'csv_upload',
      });
    } catch {}
    res.json(entry);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/datasets', authMiddleware, async (req, res) => {
  try {
    const all = await listUploads();
    res.json({ datasets: req.user.role === 'admin' ? all : all.filter(u => u.uploadedBy === req.user.email) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
