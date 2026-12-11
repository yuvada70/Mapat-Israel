// ─────────────────────────────────────────────────────────────
//  מסך המנהל: עריכת מאגר החידות, תצוגה מקדימה, ייצוא וייבוא
// ─────────────────────────────────────────────────────────────
import {
  COLORS, ICONS, THEMES,
  type Challenge, type ColorName, type IconName, type PuzzleDb, type Room, type SceneObject, type Theme,
} from '../../shared/types';
import { validateDb } from '../../shared/validate';
import { $, h, toast } from './dom';
import { mountScene } from './scene';

const app = $('#app');
let password = sessionStorage.getItem('er-admin') ?? '';
let db: PuzzleDb | null = null;
let roomIdx = 0;
let dirty = false;
let temporary = false;
let forceOpen: string | null = null;

async function api(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`/api/admin${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-admin-password': password, ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? `שגיאה ${res.status}`), { status: res.status, body });
  return body;
}

// ═══════════ כניסה ═══════════

function renderLogin(msg?: string): void {
  const input = h('input', { type: 'password', id: 'pw', placeholder: 'סיסמת מנהל', autocomplete: 'current-password' });
  const form = h(
    'form',
    { class: 'card join-card' },
    h('div', { class: 'logo', text: '🛠️' }),
    h('h1', { text: 'עריכת מאגר החידות' }),
    msg ? h('p', { class: 'notice', text: msg }) : null,
    h('label', { for: 'pw', text: 'סיסמה' }),
    input,
    h('button', { class: 'btn primary big', type: 'submit', text: 'כניסה' }),
    h('a', { class: 'link small', href: '/host.html', text: '← למסך המנחה' }),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    password = input.value;
    await load();
  });
  app.replaceChildren(h('div', { class: 'center-screen' }, form));
  input.focus();
}

async function load(): Promise<void> {
  try {
    const r = await api('/puzzles');
    sessionStorage.setItem('er-admin', password);
    db = r.db;
    temporary = r.temporary;
    dirty = false;
    roomIdx = 0;
    renderEditor();
  } catch (e) {
    sessionStorage.removeItem('er-admin');
    renderLogin((e as Error).message);
  }
}

// ═══════════ עזרי טפסים ═══════════

function markDirty(): void {
  dirty = true;
  updateStatus();
  schedulePreview();
}

function text(label: string, get: () => string, set: (v: string) => void, opts: { area?: boolean; ltr?: boolean; ph?: string } = {}): HTMLElement {
  const el = opts.area
    ? h('textarea', { rows: '3', placeholder: opts.ph ?? '' })
    : h('input', { type: 'text', placeholder: opts.ph ?? '', dir: opts.ltr ? 'ltr' : 'auto' });
  el.value = get();
  el.addEventListener('input', () => {
    set(el.value);
    markDirty();
  });
  return h('label', { class: 'f' }, h('span', { text: label }), el);
}

function numberField(label: string, get: () => number, set: (v: number) => void): HTMLElement {
  const el = h('input', { type: 'number', step: '0.5', value: String(get()) });
  el.addEventListener('input', () => {
    set(Number(el.value));
    markDirty();
  });
  return h('label', { class: 'f f-num' }, h('span', { text: label }), el);
}

function select<T extends string>(label: string, options: Record<string, string>, get: () => T | undefined, set: (v: T | undefined) => void, allowEmpty = false): HTMLElement {
  const el = h('select', null,
    allowEmpty ? h('option', { value: '', text: '—' }) : null,
    ...Object.entries(options).map(([k, v]) => h('option', { value: k, text: v })));
  el.value = get() ?? '';
  el.addEventListener('change', () => {
    set((el.value || undefined) as T | undefined);
    markDirty();
    renderEditor();
  });
  return h('label', { class: 'f' }, h('span', { text: label }), el);
}

const colorOptions = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, v.label]));
const iconOptions = ICONS as Record<string, string>;

function uid(prefix: string, taken: string[]): string {
  let i = 1;
  while (taken.includes(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

function moveBtns<T>(arr: T[], i: number): HTMLElement {
  const mv = (d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    markDirty();
    renderEditor();
  };
  return h('span', { class: 'mv-btns' },
    h('button', { class: 'icon-btn', type: 'button', text: '▲', title: 'למעלה', on: { click: () => mv(-1) } }),
    h('button', { class: 'icon-btn', type: 'button', text: '▼', title: 'למטה', on: { click: () => mv(1) } }));
}

function delBtn(what: string, onDel: () => void): HTMLElement {
  return h('button', {
    class: 'icon-btn danger-text', type: 'button', text: '🗑️', title: `מחיקת ${what}`,
    on: { click: () => { if (confirm(`למחוק את ה${what}?`)) { onDel(); markDirty(); renderEditor(); } } },
  });
}

// ═══════════ העורך ═══════════

function renderEditor(): void {
  if (!db) return;
  if (roomIdx >= db.rooms.length) roomIdx = Math.max(0, db.rooms.length - 1);
  const room = db.rooms[roomIdx];
  // שומרים אילו פריטים היו פתוחים, כדי שציור מחדש לא יסגור אותם
  const openKeys = new Set([...document.querySelectorAll<HTMLDetailsElement>('details[open]')].map((d) => d.dataset.key));
  if (forceOpen) openKeys.add(forceOpen);
  forceOpen = null;

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const res = validateDb(parsed);
      if (!res.db) throw new Error(res.errors.join('\n'));
      db = res.db;
      roomIdx = 0;
      dirty = true;
      renderEditor();
      toast(res.ok ? 'הקובץ נטען. לחצו "שמירה בשרת" כדי לבדוק אותו במשחק' : 'הקובץ נטען, אבל יש בו שגיאות', res.ok ? 'ok' : 'error');
    } catch (e) {
      toast(`קובץ לא תקין: ${(e as Error).message}`, 'error');
    }
  });

  const toolbar = h(
    'header',
    { class: 'host-top admin-top' },
    h('div', { class: 'brand', text: '🛠️ מאגר החידות' }),
    h('span', { id: 'status', class: 'status-pill' }),
    h('div', { class: 'spacer' }),
    h('button', { class: 'btn primary', text: '💾 שמירה בשרת (זמני)', on: { click: save } }),
    h('button', { class: 'btn', text: '⬇️ ייצוא JSON', on: { click: exportJson } }),
    h('button', { class: 'btn', text: '⬆️ ייבוא JSON', on: { click: () => fileInput.click() } }),
    h('button', { class: 'btn ghost', text: '↺ חזרה לקובץ המקורי', on: { click: resetToFile } }),
    fileInput,
  );

  const tabs = h(
    'nav',
    { class: 'room-tabs' },
    ...db.rooms.map((r, i) =>
      h('button', { class: `tab ${i === roomIdx ? 'active' : ''}`, text: `${i + 1}. ${r.name || 'ללא שם'}`, on: { click: () => { roomIdx = i; renderEditor(); } } }),
    ),
    h('button', {
      class: 'tab add', text: '+ חדר',
      on: {
        click: () => {
          db!.rooms.push(newRoom(db!.rooms.map((r) => r.id)));
          roomIdx = db!.rooms.length - 1;
          markDirty();
          renderEditor();
        },
      },
    }),
  );

  app.replaceChildren(
    toolbar,
    h('div', { class: 'admin-help muted small' },
      'השינויים נשמרים בשרת רק עד ההפעלה מחדש הבאה (ב-Render החינמי אין דיסק קבוע). כדי לשמור לתמיד: ייצוא JSON והחלפת הקובץ shared/puzzles.json ב-GitHub.'),
    h('div', { id: 'errors' }),
    tabs,
    room ? roomEditor(room) : h('p', { class: 'muted', text: 'אין חדרים. הוסיפו חדר.' }),
  );
  document.querySelectorAll<HTMLDetailsElement>('details[data-key]').forEach((d) => {
    if (openKeys.has(d.dataset.key)) d.open = true;
  });
  updateStatus();
  schedulePreview(0);
}

function roomEditor(room: Room): HTMLElement {
  const meta = h(
    'div',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', { text: `חדר ${roomIdx + 1}` }), h('div', { class: 'spacer' }),
      moveBtns(db!.rooms, roomIdx),
      delBtn('חדר', () => { db!.rooms.splice(roomIdx, 1); roomIdx = Math.max(0, roomIdx - 1); })),
    h('div', { class: 'f-grid' },
      text('שם החדר', () => room.name, (v) => (room.name = v)),
      select<Theme>('נושא חזותי', THEMES, () => room.theme, (v) => (room.theme = v ?? 'office')),
      text('מזהה (באנגלית)', () => room.id, (v) => (room.id = v), { ltr: true })),
    text('תיאור פתיחה', () => room.intro, (v) => (room.intro = v), { area: true }),
    h('h4', { text: '🚪 מנעול היציאה' }),
    h('div', { class: 'f-grid' },
      text('שם הדלת (לפיד)', () => room.lock.label, (v) => (room.lock.label = v)),
      text('קוד (ספרות)', () => room.lock.code, (v) => (room.lock.code = v.replace(/\D/g, '')), { ltr: true })),
    text('רמז למנעול', () => room.lock.hint, (v) => (room.lock.hint = v), { area: true }),
  );

  const preview = h('div', { class: 'card preview-card' },
    h('h3', { text: '👁️ תצוגה מקדימה' }),
    h('div', { class: 'scene-wrap', id: 'preview' }),
    h('div', { id: 'preview-out', class: 'preview-out muted small', text: 'לחצו על חפץ כדי לראות מה הוא חושף' }));

  const chs = h(
    'div',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', { text: `🧩 אתגרים (${room.challenges.length})` }), h('div', { class: 'spacer' }),
      h('button', { class: 'btn small-btn', text: '+ טריוויה', on: { click: () => addChallenge(room, 'trivia') } }),
      h('button', { class: 'btn small-btn', text: '+ חידה', on: { click: () => addChallenge(room, 'riddle') } })),
    ...room.challenges.map((c, i) => challengeEditor(room, c, i)),
  );

  const objs = h(
    'div',
    { class: 'card' },
    h('div', { class: 'card-head' }, h('h3', { text: `🔦 חפצים בסצנה (${room.objects.length})` }), h('div', { class: 'spacer' }),
      h('button', { class: 'btn small-btn', text: '+ חפץ', on: { click: () => addObject(room) } })),
    h('p', { class: 'muted small', text: 'מיקום וגודל ביחידות של הסצנה: רוחב 0–100, גובה 0–64. הקיר בגובה 0–44 והרצפה 44–64. הדלת תמיד בצד שמאל.' }),
    ...room.objects.map((o, i) => objectEditor(room, o, i)),
  );

  return h('div', { class: 'admin-grid' }, h('div', { class: 'admin-col' }, meta, chs, objs), h('div', { class: 'admin-col sticky' }, preview));
}

function challengeEditor(room: Room, c: Challenge, i: number): HTMLElement {
  const body: HTMLElement[] = [
    h('div', { class: 'f-grid' },
      text('כותרת', () => c.title, (v) => (c.title = v)),
      text('מזהה', () => c.id, (v) => (c.id = v), { ltr: true })),
    text('השאלה', () => c.prompt, (v) => (c.prompt = v), { area: true }),
  ];
  if (c.type === 'trivia') {
    c.options ??= ['', '', '', ''];
    const radios = h('div', { class: 'opts-edit' },
      ...c.options.map((_, oi) => {
        const radio = h('input', { type: 'radio', name: `correct-${roomIdx}-${i}`, title: 'התשובה הנכונה' });
        radio.checked = c.correctIndex === oi;
        radio.addEventListener('change', () => { c.correctIndex = oi; markDirty(); });
        const inp = h('input', { type: 'text', placeholder: `אפשרות ${oi + 1}` });
        inp.value = c.options![oi] ?? '';
        inp.addEventListener('input', () => { c.options![oi] = inp.value; markDirty(); });
        return h('div', { class: 'opt-row' }, radio, inp);
      }));
    body.push(h('div', { class: 'f' }, h('span', { text: 'אפשרויות (סמנו את הנכונה)' }), radios));
  } else {
    body.push(text('תשובות נכונות (אחת בכל שורה)', () => (c.answers ?? []).join('\n'),
      (v) => (c.answers = v.split('\n').map((x) => x.trim()).filter(Boolean)), { area: true, ph: 'מקלדת\nהמקלדת' }));
    body.push(h('p', { class: 'muted small', text: 'הבדיקה מתעלמת מרווחים, ניקוד, גרשיים, ה"א הידיעה בהתחלה ואותיות סופיות.' }));
  }
  body.push(text('רמז', () => c.hint, (v) => (c.hint = v)));
  body.push(h('div', { class: 'f-grid' },
    text('ספרה בפרס', () => c.reward.digit ?? '', (v) => (c.reward.digit = v.replace(/\D/g, '').slice(0, 1) || undefined), { ltr: true }),
    select<ColorName>('צבע הספרה', colorOptions, () => c.reward.color, (v) => (c.reward.color = v), true)));
  body.push(text('פתק בפרס (לא חובה)', () => c.reward.note ?? '', (v) => (c.reward.note = v || undefined), { area: true }));

  const unlockedBy = room.objects.filter((o) => o.reveal.kind === 'unlock' && o.reveal.challengeId === c.id).map((o) => o.label);
  return h('details', { class: 'item', 'data-key': `r${roomIdx}-ch-${i}` },
    h('summary', null,
      h('span', { text: c.type === 'trivia' ? '❓' : '🧩' }),
      h('strong', { text: c.title || '(ללא כותרת)' }),
      h('span', { class: 'muted small', text: c.prompt.slice(0, 50) }),
      unlockedBy.length ? h('span', { class: 'tag', text: `🔒 נפתח ע"י ${unlockedBy.join(', ')}` }) : null,
      c.reward.digit ? h('span', { class: 'tag', style: c.reward.color ? `--dc:${COLORS[c.reward.color].hex}` : '', text: `ספרה ${c.reward.digit}` }) : null,
      h('span', { class: 'spacer' }), moveBtns(room.challenges, i), delBtn('אתגר', () => room.challenges.splice(i, 1))),
    h('div', { class: 'item-body' }, ...body));
}

function objectEditor(room: Room, o: SceneObject, i: number): HTMLElement {
  const r = o.reveal;
  const chOptions = Object.fromEntries(room.challenges.map((c) => [c.id, `${c.title} (${c.id})`]));
  const body: HTMLElement[] = [
    h('div', { class: 'f-grid' },
      text('שם', () => o.label, (v) => (o.label = v)),
      select<IconName>('ציור', iconOptions, () => o.icon, (v) => (o.icon = v ?? 'box')),
      text('מזהה', () => o.id, (v) => (o.id = v), { ltr: true })),
    h('div', { class: 'f-grid four' },
      numberField('x', () => o.x, (v) => (o.x = v)),
      numberField('y', () => o.y, (v) => (o.y = v)),
      numberField('רוחב', () => o.w, (v) => (o.w = v)),
      numberField('גובה', () => o.h, (v) => (o.h = v))),
    select<'note' | 'digit' | 'unlock'>('מה החפץ חושף', { note: 'פתק / רמז', digit: 'ספרה לקוד', unlock: 'פותח אתגר נעול' }, () => r.kind, (v) => (r.kind = v ?? 'note')),
    text('הטקסט שמופיע', () => r.text, (v) => (r.text = v), { area: true }),
  ];
  if (r.kind === 'digit') {
    body.push(h('div', { class: 'f-grid' },
      text('ספרה', () => r.digit ?? '', (v) => (r.digit = v.replace(/\D/g, '').slice(0, 1) || undefined), { ltr: true }),
      select<ColorName>('צבע', colorOptions, () => r.color, (v) => (r.color = v), true)));
  }
  if (r.kind === 'unlock') {
    body.push(select<string>('האתגר שנפתח', chOptions, () => r.challengeId, (v) => (r.challengeId = v), true));
  }
  return h('details', { class: 'item', 'data-key': `r${roomIdx}-obj-${i}` },
    h('summary', null,
      h('span', { text: '🔦' }),
      h('strong', { text: o.label || '(ללא שם)' }),
      h('span', { class: 'muted small', text: ICONS[o.icon] }),
      h('span', { class: 'tag', text: r.kind === 'note' ? 'פתק' : r.kind === 'digit' ? `ספרה ${r.digit ?? '?'}` : 'פותח אתגר' }),
      h('span', { class: 'spacer' }), moveBtns(room.objects, i), delBtn('חפץ', () => room.objects.splice(i, 1))),
    h('div', { class: 'item-body' }, ...body));
}

function addChallenge(room: Room, type: 'trivia' | 'riddle'): void {
  const id = uid(type === 'trivia' ? 't' : 'r', room.challenges.map((c) => c.id));
  room.challenges.push(
    type === 'trivia'
      ? { id, type, title: 'שאלת טריוויה', prompt: '', options: ['', '', '', ''], correctIndex: 0, hint: '', reward: {} }
      : { id, type, title: 'חידה', prompt: '', answers: [], hint: '', reward: {} },
  );
  forceOpen = `r${roomIdx}-ch-${room.challenges.length - 1}`;
  markDirty();
  renderEditor();
}

function addObject(room: Room): void {
  room.objects.push({
    id: uid('obj', room.objects.map((o) => o.id)),
    label: 'חפץ חדש', icon: 'box', x: 40, y: 30, w: 12, h: 12,
    reveal: { kind: 'note', text: '' },
  });
  forceOpen = `r${roomIdx}-obj-${room.objects.length - 1}`;
  markDirty();
  renderEditor();
}

function newRoom(taken: string[]): Room {
  return {
    id: uid('room', taken),
    name: 'חדר חדש',
    intro: '',
    theme: 'office',
    objects: [],
    challenges: [],
    lock: { label: 'הדלת', code: '1234', hint: '' },
  };
}

// ═══════════ תצוגה מקדימה ובדיקה ═══════════

let previewTimer: number | undefined;
function schedulePreview(delay = 250): void {
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => {
    renderPreview();
    renderErrors();
  }, delay);
}

function renderPreview(): void {
  const el = document.getElementById('preview');
  const room = db?.rooms[roomIdx];
  if (!el || !room) return;
  const out = $('#preview-out');
  mountScene(el, {
    theme: room.theme,
    objects: room.objects.map((o) => ({ ...o, x: Number(o.x) || 0, y: Number(o.y) || 0, w: Number(o.w) || 10, h: Number(o.h) || 10 })),
    doorReady: true,
    onObject: (id) => {
      const o = room.objects.find((x) => x.id === id);
      if (!o) return;
      el.querySelector(`[data-obj="${CSS.escape(id)}"]`)?.classList.toggle('opened');
      const r = o.reveal;
      const extra = r.kind === 'digit' ? ` → ספרה ${r.digit ?? '?'} (${r.color ? COLORS[r.color].label : 'ללא צבע'})`
        : r.kind === 'unlock' ? ` → פותח את "${room.challenges.find((c) => c.id === r.challengeId)?.title ?? r.challengeId}"` : '';
      out.replaceChildren(h('strong', { text: `${o.label}: ` }), r.text || '(אין טקסט)', h('em', { text: extra }));
    },
    onDoor: () => {
      const digits = [
        ...room.challenges.filter((c) => c.reward.digit).map((c) => `${c.reward.digit}${c.reward.color ? ` (${COLORS[c.reward.color].label})` : ''}`),
        ...room.objects.filter((o) => o.reveal.kind === 'digit').map((o) => `${o.reveal.digit}${o.reveal.color ? ` (${COLORS[o.reveal.color].label})` : ''}`),
      ];
      out.replaceChildren(h('strong', { text: `🚪 קוד: ${room.lock.code}` }), ` · ספרות בחדר: ${digits.join(', ') || 'אין'}`);
    },
  });
}

function renderErrors(): void {
  const el = document.getElementById('errors');
  if (!el || !db) return;
  const res = validateDb(db);
  const warnings: string[] = [];
  // בדיקה נוספת: האם ספרות הקוד מופיעות בין הספרות שאפשר לאסוף
  db.rooms.forEach((r, i) => {
    const pool = [
      ...r.challenges.map((c) => c.reward.digit).filter(Boolean),
      ...r.objects.filter((o) => o.reveal.kind === 'digit').map((o) => o.reveal.digit).filter(Boolean),
    ] as string[];
    const sortedPool = [...pool].sort().join('');
    const sortedCode = r.lock.code.split('').sort().join('');
    if (r.lock.code && sortedPool !== sortedCode) {
      warnings.push(`חדר ${i + 1}: הספרות שאפשר לאסוף (${pool.join(', ') || 'אין'}) לא תואמות בדיוק לקוד ${r.lock.code}`);
    }
  });
  el.replaceChildren(
    ...(res.errors.length ? [h('div', { class: 'errors' }, h('strong', { text: `⚠️ ${res.errors.length} שגיאות:` }), h('ul', null, ...res.errors.map((e) => h('li', { text: e }))))] : []),
    ...(warnings.length ? [h('div', { class: 'warnings' }, h('ul', null, ...warnings.map((e) => h('li', { text: e }))))] : []),
  );
}

function updateStatus(): void {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = dirty ? '● יש שינויים שלא נשמרו' : temporary ? 'מאגר זמני בשרת (לא מהקובץ)' : 'תואם לקובץ puzzles.json';
  el.className = `status-pill ${dirty ? 'dirty' : temporary ? 'temp' : 'clean'}`;
}

// ═══════════ פעולות ═══════════

async function save(): Promise<void> {
  if (!db) return;
  const res = validateDb(db);
  if (!res.ok) {
    renderErrors();
    toast('יש שגיאות. תקנו אותן לפני השמירה', 'error');
    return;
  }
  try {
    await api('/puzzles', { method: 'PUT', body: JSON.stringify({ db: res.db }) });
    dirty = false;
    temporary = true;
    updateStatus();
    toast('נשמר בשרת! משחקים חדשים ישתמשו במאגר הזה (עד הפעלה מחדש)', 'ok');
  } catch (e) {
    const body = (e as { body?: { errors?: string[] } }).body;
    toast(body?.errors?.[0] ?? (e as Error).message, 'error');
  }
}

function exportJson(): void {
  if (!db) return;
  const res = validateDb(db);
  if (!res.ok && !confirm(`יש ${res.errors.length} שגיאות במאגר. לייצא בכל זאת?`)) return;
  const blob = new Blob([JSON.stringify(res.db ?? db, null, 2) + '\n'], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'puzzles.json' });
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
  toast('הקובץ ירד. העלו אותו ל-GitHub במקום shared/puzzles.json', 'ok');
}

async function resetToFile(): Promise<void> {
  if (!confirm('לבטל את כל השינויים ולחזור למאגר שבקובץ puzzles.json?')) return;
  try {
    const r = await api('/reset', { method: 'POST' });
    db = r.db;
    dirty = false;
    temporary = false;
    renderEditor();
    toast('חזרנו למאגר המקורי', 'ok');
  } catch (e) {
    toast((e as Error).message, 'error');
  }
}

window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

if (password) void load();
else renderLogin();
