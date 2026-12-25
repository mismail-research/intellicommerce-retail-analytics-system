import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, '../frontend/src/config/appMode.json');

const arg = (process.argv[2] || '').toLowerCase();

let mode = true; // default supervisor
if (arg === 'normal' || arg === 'unhide' || arg === 'full' || arg === '0' || arg === 'false') {
  mode = false;
} else if (arg === 'supervisor' || arg === 'hide' || arg === '1' || arg === 'true') {
  mode = true;
} else {
  // Read current and toggle if no arg passed
  try {
    const current = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    mode = !current.supervisorMode;
  } catch (e) {
    mode = true;
  }
}

const content = { supervisorMode: mode };
fs.writeFileSync(configPath, JSON.stringify(content, null, 2) + '\n', 'utf-8');

console.log('======================================================');
if (mode) {
  console.log(' [MODE SWITCH] -> SUPERVISOR PRESENTATION MODE ACTIVE');
  console.log(' - UI limited strictly to: Apriori & HRE');
  console.log(' - Quick Demo Logins: HIDDEN');
} else {
  console.log(' [MODE SWITCH] -> NORMAL FULL MODE ACTIVE');
  console.log(' - All pages & navigation options: RESTORED');
  console.log(' - Quick Demo Logins: RESTORED');
}
console.log('======================================================');
