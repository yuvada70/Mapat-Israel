// מעתיק את קבצי ה-HTML וה-CSS לתיקיית הבנייה
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'client');
const out = path.join(__dirname, '..', 'dist', 'public');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) {
  if (f.endsWith('.html') || f.endsWith('.css')) fs.copyFileSync(path.join(src, f), path.join(out, f));
}
console.log('static files copied');
