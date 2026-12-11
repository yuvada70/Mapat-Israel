// ─────────────────────────────────────────────────────────────
//  השרת: Express לקבצים ול-API של המנהל, ו-WebSocket למשחק
// ─────────────────────────────────────────────────────────────
import express from 'express';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer, WebSocket } from 'ws';
import { GameManager, type Conn } from './game';
import { PuzzleStore } from './puzzleStore';
import type { ClientMsg, ServerMsg } from '../shared/types';

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
// בבנייה: dist/server.cjs ← dist/public ו-shared/puzzles.json
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = process.env.PUBLIC_DIR ?? path.join(ROOT, 'dist', 'public');
const PUZZLES_FILE = process.env.PUZZLES_FILE ?? path.join(ROOT, 'shared', 'puzzles.json');

const store = new PuzzleStore(PUZZLES_FILE);
const games = new GameManager(() => store.get());

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, games: games.games.size });
});

// ─── QR להצטרפות ───
app.get('/api/qr', async (req, res) => {
  const text = String(req.query.text ?? '').slice(0, 300);
  if (!/^https?:\/\//.test(text)) return res.status(400).send('bad text');
  try {
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0b0f19', light: '#ffffff' } });
    res.type('image/svg+xml').setHeader('Cache-Control', 'public, max-age=3600').send(svg);
  } catch {
    res.status(500).send('qr error');
  }
});

// ─── מידע ציבורי על משחק (לפני הצטרפות) ───
app.get('/api/game/:code', (req, res) => {
  const g = games.games.get(String(req.params.code).toUpperCase());
  if (!g) return res.json({ exists: false });
  res.json({ exists: true, status: g.status, teams: g.teams.map((t) => t.name) });
});

// ─── מנהל ───
function checkPassword(given: unknown): boolean {
  if (!ADMIN_PASSWORD || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
}

const admin = express.Router();
admin.use((req, res, next) => {
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({ error: 'מסך המנהל כבוי: לא הוגדר משתנה הסביבה ADMIN_PASSWORD' });
  }
  if (!checkPassword(req.get('x-admin-password'))) {
    return res.status(401).json({ error: 'סיסמה שגויה' });
  }
  next();
});
admin.get('/puzzles', (_req, res) => {
  res.json({ db: store.get(), temporary: store.temporary });
});
admin.put('/puzzles', (req, res) => {
  const errors = store.replace(req.body?.db);
  if (errors.length) return res.status(400).json({ error: 'המאגר לא תקין', errors });
  res.json({ ok: true, temporary: true });
});
admin.post('/reset', (_req, res) => {
  try {
    store.resetToFile();
    res.json({ ok: true, db: store.get() });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});
admin.get('/export', (_req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="puzzles.json"');
  res.type('application/json').send(JSON.stringify(store.get(), null, 2));
});
app.use('/api/admin', admin);

// ─── קבצים סטטיים ───
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ['html'],
    setHeaders(res, file) {
      if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);
app.use((_req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, 'index.html')));

// ─── WebSocket ───
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
let connSeq = 0;

wss.on('connection', (ws: WebSocket & { alive?: boolean }) => {
  ws.alive = true;
  const conn: Conn = {
    id: ++connSeq,
    send(msg: ServerMsg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
  };
  // הגבלת קצב פשוטה: עד 30 הודעות בשנייה
  let windowStart = Date.now();
  let count = 0;

  ws.on('pong', () => (ws.alive = true));
  ws.on('message', (data) => {
    const now = Date.now();
    if (now - windowStart > 1000) {
      windowStart = now;
      count = 0;
    }
    if (++count > 30) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    try {
      games.handle(conn, msg);
    } catch (e) {
      console.error('שגיאה בטיפול בהודעה', e);
      conn.send({ t: 'error', msg: 'שגיאה בשרת' });
    }
  });
  ws.on('close', () => games.disconnect(conn));
});

// פינג כל 25 שניות: שומר את החיבור פתוח מאחורי הפרוקסי של Render
const heartbeat = setInterval(() => {
  for (const ws of wss.clients as Set<WebSocket & { alive?: boolean }>) {
    if (ws.alive === false) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
}, 25_000);

let tickCount = 0;
const ticker = setInterval(() => {
  games.tick();
  if (++tickCount % 5 === 0) games.broadcastTicks();
}, 1000);

server.listen(PORT, () => {
  console.log(`🔐 חדר הבריחה רץ על פורט ${PORT}`);
  if (!ADMIN_PASSWORD) console.log('⚠️  ADMIN_PASSWORD לא הוגדר – מסך המנהל כבוי');
});

function shutdown() {
  clearInterval(heartbeat);
  clearInterval(ticker);
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
