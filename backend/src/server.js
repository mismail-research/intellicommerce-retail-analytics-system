// override: backend/.env wins over machine-wide variables (e.g. a global PORT=8765
// set by another tool), so the API always lands on the port the frontend proxies to.
try { require('dotenv').config({ path: require('path').join(__dirname, '../.env'), override: true, quiet: true }); } catch {}
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const uploadRoutes = require('./routes/upload');
const apiRoutes = require('./routes/api');
const profileRoutes = require('./routes/profile');
const { initFirebase, seedDemoUsers, getMode } = require('./store');
const { securityHeaders, originAllowed, originGuard } = require('./security');

const app = express();
const PORT = process.env.PORT || 4000;
app.disable('x-powered-by');

const DATA_DIR = path.join(__dirname, '../../data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'processed'), { recursive: true });

app.use(securityHeaders);
app.use(cors({
  origin: (origin, callback) => callback(null, originAllowed(origin)),
  credentials: true,
}));
app.use(originGuard);

// General flood protection (login / register / password have their own stricter limits)
app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  message: { error: 'Too many requests. Please wait a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
}));

app.use(cookieParser());
// Profile routes parse their own (larger, photo-sized) bodies, so mount them first
app.use('/api/profile', profileRoutes);
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_, res) => res.json({
  status: 'ok',
  service: 'IntelliCommerce API',
  store: getMode(),
}));

app.use('/api/auth', authRoutes);
app.use('/api', uploadRoutes);
app.use('/api', apiRoutes);
app.use('/api', (_, res) => res.status(404).json({ error: 'Not found' }));

// Last resort: never send stack traces to the browser
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.name === 'MulterError' ? 400 : err.status || 500;
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
});

async function start() {
  await initFirebase();
  await seedDemoUsers(bcrypt.hash.bind(bcrypt));
  app.listen(PORT, () => console.log(`Backend running on http://localhost:${PORT} [store=${getMode()}]`));
}

start().catch(err => {
  console.error(err);
  process.exit(1);
});
