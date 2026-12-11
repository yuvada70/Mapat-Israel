// ─────────────────────────────────────────────────────────────
//  מסך הקבוצה (טלפון): הצטרפות, סצנה, אתגרים, מנעול ומסך סיום
// ─────────────────────────────────────────────────────────────
import {
  COLORS, LOCK_TARGET,
  type CollectedDigit, type PublicChallenge, type PublicObject, type ServerMsg, type TeamView,
} from '../../shared/types';
import { muteButton, sfx } from './audio';
import { $, fmtTime, h, modal, toast } from './dom';
import { confetti, doorOverlay, flashGreen, flashRed } from './fx';
import { GameClock, Net } from './net';
import { mountScene } from './scene';

const app = $('#app');
const STORE = 'er-player';

let view: TeamView | null = null;
const clock = new GameClock();
let lockoutAt = new Map<string, number>(); // target → performance.now() של סוף הנעילה
let lastRoomIndex: number | null = null;
let sceneKey = '';
let openedBefore = new Set<string>();
let pendingObject: string | null = null;
let overlayBusy = false;
let celebrated = false;
let screen = '';

interface OpenModal {
  key: string;
  close: () => void;
  refresh: () => void;
}
let current: OpenModal | null = null;

const saved = (): { token: string; code: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? 'null');
  } catch {
    return null;
  }
};

// ═══════════ רשת ═══════════

const net = new Net(onMessage, () => {
  const s = saved();
  if (s?.token) net.send({ t: 'team:rejoin', token: s.token });
  else if (!view) renderJoin();
}, (ok) => document.body.classList.toggle('offline', !ok));

function onMessage(m: ServerMsg): void {
  switch (m.t) {
    case 'team:joined':
      localStorage.setItem(STORE, JSON.stringify({ token: m.token, code: m.code }));
      break;
    case 'team:invalid':
      localStorage.removeItem(STORE);
      view = null;
      closeModal();
      renderJoin(m.reason);
      break;
    case 'team:view':
      applyView(m.view);
      break;
    case 'tick':
      if (view) {
        view.game.status = m.status;
        view.game.elapsedMs = m.elapsedMs;
        clock.set(m.elapsedMs, m.status === 'running');
      }
      break;
    case 'fx':
      onFx(m.kind, m.target, m.by);
      break;
    case 'error':
      toast(m.msg, 'error');
      break;
    default:
      break;
  }
}

function onFx(kind: string, target?: string, by?: string): void {
  const me = view?.team.me;
  const other = by && by !== me;
  switch (kind) {
    case 'opened':
      sfx.open();
      if (other) toast(`🔦 ${by} בדק/ה חפץ בחדר`);
      break;
    case 'solved':
      sfx.success();
      flashGreen();
      if (other) toast(`✅ ${by} פתר/ה אתגר!`, 'ok');
      break;
    case 'wrong':
      sfx.wrong();
      flashRed();
      document.querySelector('.modal')?.classList.add('shake');
      setTimeout(() => document.querySelector('.modal')?.classList.remove('shake'), 500);
      if (other) toast(`❌ ${by} טעה/תה. נעילה ל-10 שניות`, 'error');
      if (target === LOCK_TARGET) lockCode = '';
      break;
    case 'hint':
      sfx.hint();
      if (other) toast(`💡 ${by} לקח/ה רמז`);
      break;
    case 'door':
      sfx.door();
      break;
    case 'finished':
      sfx.fanfare();
      break;
  }
}

// ═══════════ הצטרפות ═══════════

function renderJoin(reason?: string): void {
  screen = 'join';
  const params = new URLSearchParams(location.search);
  const codeInput = h('input', {
    id: 'code', class: 'code-input', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters',
    inputmode: 'text', placeholder: 'ABCD', value: (params.get('code') ?? '').toUpperCase(), dir: 'ltr',
  });
  const teamInput = h('input', { id: 'team', maxlength: '24', placeholder: 'למשל: צוות הכספים', autocomplete: 'off' });
  const nameInput = h('input', {
    id: 'name', maxlength: '20', placeholder: 'השם שלך', autocomplete: 'given-name',
    value: localStorage.getItem('er-name') ?? '',
  });
  const teamsBox = h('div', { class: 'chips' });
  const btn = h('button', { class: 'btn primary big', type: 'submit', text: 'נכנסים לחדר 🔦' });

  let lookupTimer: number | undefined;
  const lookup = () => {
    const code = codeInput.value.trim().toUpperCase();
    codeInput.value = code;
    teamsBox.replaceChildren();
    if (code.length !== 4) return;
    window.clearTimeout(lookupTimer);
    lookupTimer = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/game/${code}`).then((x) => x.json());
        if (!r.exists) {
          teamsBox.replaceChildren(h('div', { class: 'muted', text: 'לא מצאנו משחק עם הקוד הזה' }));
          return;
        }
        if (r.teams.length) {
          teamsBox.replaceChildren(
            h('div', { class: 'muted small', text: r.status === 'lobby' ? 'הצטרפו לקבוצה קיימת או צרו חדשה:' : 'המשחק התחיל. בחרו את הקבוצה שלכם:' }),
            ...r.teams.map((t: string) =>
              h('button', {
                type: 'button', class: 'chip', text: t,
                on: { click: () => { teamInput.value = t; nameInput.focus(); } },
              }),
            ),
          );
        }
      } catch {
        /* לא קריטי */
      }
    }, 250);
  };
  codeInput.addEventListener('input', lookup);

  const form = h(
    'form',
    { class: 'card join-card', autocomplete: 'off' },
    h('div', { class: 'logo', text: '🔐' }),
    h('h1', { text: 'חדר הבריחה' }),
    h('p', { class: 'muted', text: 'הקלידו את הקוד שמופיע על המסך הגדול' }),
    reason ? h('p', { class: 'notice', text: reason }) : null,
    h('label', { for: 'code', text: 'קוד משחק' }), codeInput,
    teamsBox,
    h('label', { for: 'team', text: 'שם הקבוצה' }), teamInput,
    h('label', { for: 'name', text: 'השם שלך' }), nameInput,
    btn,
    h('a', { class: 'link small', href: '/host.html', text: 'אני המנחה ←' }),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (code.length !== 4) return toast('קוד המשחק הוא 4 אותיות', 'error');
    if (!teamInput.value.trim()) return toast('צריך שם קבוצה', 'error');
    if (!nameInput.value.trim()) return toast('צריך את השם שלך', 'error');
    localStorage.setItem('er-name', nameInput.value.trim());
    sfx.click();
    net.send({ t: 'team:join', code, teamName: teamInput.value, playerName: nameInput.value });
  });
  app.replaceChildren(h('div', { class: 'center-screen' }, form));
  lookup();
  if (!codeInput.value) codeInput.focus();
}

// ═══════════ קבלת מצב ═══════════

function applyView(v: TeamView): void {
  const prev = view;
  view = v;
  clock.set(v.game.elapsedMs, v.game.status === 'running');
  const now = performance.now();
  lockoutAt = new Map();
  if (v.room) {
    for (const c of v.room.challenges) if (c.lockoutMs > 0) lockoutAt.set(c.id, now + c.lockoutMs);
    if (v.room.lock.lockoutMs > 0) lockoutAt.set(LOCK_TARGET, now + v.room.lock.lockoutMs);
  }

  // מעבר חדר
  const movedRoom = prev?.room && v.room && v.room.index > prev.room.index;
  if (movedRoom) {
    closeModal();
    lockCode = '';
    overlayBusy = true;
    void doorOverlay('🚪 הדלת נפתחה!', `ממשיכים לחדר ${v.room!.index + 1}: ${v.room!.name}`).then(() => {
      overlayBusy = false;
      render();
      maybeIntro();
    });
  }
  if (v.team.finished && !prev?.team.finished && prev) {
    closeModal();
    overlayBusy = true;
    void doorOverlay('🏆 ברחתם!', 'יצאתם מהחדר האחרון', 2600).then(() => {
      overlayBusy = false;
      render();
    });
  }
  if (!overlayBusy) render();
  else if (screen === 'play') updatePlayParts();

  // חפץ שביקשנו לפתוח – מציגים את מה שנחשף
  if (pendingObject && v.room) {
    const o = v.room.objects.find((x) => x.id === pendingObject);
    if (o?.opened) {
      pendingObject = null;
      openObject(o.id);
    }
  }
  current?.refresh();
  if (!movedRoom && !overlayBusy) maybeIntro();
}

function maybeIntro(): void {
  if (!view?.room || view.game.status !== 'running' || view.team.finished) return;
  const k = `er-intro-${view.game.code}-${view.team.id}-${view.room.index}`;
  if (sessionStorage.getItem(k)) return;
  sessionStorage.setItem(k, '1');
  const room = view.room;
  const close = modal(
    h(
      'div',
      { class: 'intro' },
      h('div', { class: 'eyebrow', text: `חדר ${room.index + 1} מתוך ${view.team.roomCount}` }),
      h('h2', { text: room.name }),
      h('p', { text: room.intro }),
      h('ul', { class: 'howto' },
        h('li', { text: '🔦 לחצו על חפצים בחדר כדי לחפש רמזים' }),
        h('li', { text: '🧩 פתרו את כל האתגרים ואספו ספרות צבעוניות' }),
        h('li', { text: '🚪 הקלידו את הקוד בדלת היציאה' }),
      ),
      h('button', { class: 'btn primary big', text: 'יאללה, מתחילים!', on: { click: () => close() } }),
    ),
    { className: 'intro-modal' },
  );
}

// ═══════════ ציור המסכים ═══════════

function render(): void {
  if (!view) return;
  const v = view;
  if (v.game.status === 'lobby') return renderLobby(v);
  if (v.game.status === 'ended' || v.team.finished) return renderDone(v);
  renderPlay(v);
}

function header(v: TeamView): HTMLElement {
  return h(
    'header',
    { class: 'topbar' },
    h('div', { class: 'tb-team' }, h('strong', { text: v.team.name }), h('span', { class: 'muted small', text: v.team.players.map((p) => p.name).join(' · ') })),
    h('div', { class: 'tb-timer', id: 'timer', text: '--:--' }),
    muteButton(),
  );
}

function renderLobby(v: TeamView): void {
  screen = 'lobby';
  app.replaceChildren(
    header(v),
    h(
      'div',
      { class: 'center-screen' },
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'logo pulse', text: '⏳' }),
        h('h2', { text: `ברוכים הבאים, ${v.team.name}!` }),
        h('p', { class: 'muted', text: 'ממתינים שהמנחה יתחיל את המשחק. כל חברי הקבוצה יכולים להצטרף מהטלפון שלהם עם אותו שם קבוצה.' }),
        h('div', { class: 'players' }, ...v.team.players.map((p) => h('span', { class: `player ${p.online ? 'on' : ''}`, text: p.name }))),
        h('p', { class: 'muted small', text: `קוד המשחק: ${v.game.code} · ${v.team.teamCount} קבוצות מחכות` }),
        h('button', {
          class: 'btn ghost', text: 'יציאה מהקבוצה',
          on: { click: () => { if (confirm('לצאת מהקבוצה?')) net.send({ t: 'team:leave' }); } },
        }),
      ),
    ),
  );
}

function renderDone(v: TeamView): void {
  const k = `done-${v.game.status}-${v.team.place}`;
  if (screen === k) return;
  screen = k;
  closeModal();
  const ended = v.game.status === 'ended';
  const total = v.team.finishMs !== undefined ? v.team.finishMs + v.team.penaltyMs : undefined;
  const medal = v.team.place === 1 ? '🥇' : v.team.place === 2 ? '🥈' : v.team.place === 3 ? '🥉' : '🏁';
  app.replaceChildren(
    header(v),
    h(
      'div',
      { class: 'center-screen' },
      h(
        'div',
        { class: 'card done-card' },
        h('div', { class: 'logo big-emoji', text: v.team.finished ? (ended ? medal : '🎉') : '⏰' }),
        h('h2', { text: v.team.finished ? 'ברחתם!' : 'המשחק הסתיים' }),
        total !== undefined
          ? h('div', { class: 'big-time', text: fmtTime(total) })
          : h('p', { text: `הגעתם עד חדר ${v.team.roomIndex + 1} מתוך ${v.team.roomCount}` }),
        v.team.penaltyMs > 0 && total !== undefined
          ? h('p', { class: 'muted small', text: `כולל ${fmtTime(v.team.penaltyMs)} עונש רמזים` })
          : null,
        ended && v.team.place
          ? h('p', { class: 'place', text: `מקום ${v.team.place} מתוך ${v.team.teamCount}` })
          : h('p', { class: 'muted', text: 'מחכים לשאר הקבוצות... הסתכלו על המסך הגדול 👀' }),
      ),
    ),
  );
  if (v.team.finished && !celebrated) {
    celebrated = true;
    confetti(6000);
  }
}

function renderPlay(v: TeamView): void {
  const room = v.room!;
  if (screen !== 'play' || lastRoomIndex !== room.index) {
    screen = 'play';
    lastRoomIndex = room.index;
    sceneKey = '';
    openedBefore = new Set(room.objects.filter((o) => o.opened).map((o) => o.id));
    window.scrollTo(0, 0);
    app.replaceChildren(
      header(v),
      h('div', { class: 'room-bar', id: 'roombar' }),
      h('div', { class: 'scene-wrap', id: 'scene' }),
      h('p', { class: 'scene-tip muted small', text: '🔦 לחצו על חפצים בחדר ועל הדלת' }),
      h('section', { class: 'digits-bar', id: 'digits' }),
      h('section', { class: 'challenges', id: 'challenges' }),
      h('div', { class: 'lock-card', id: 'lockcard' }),
      h('div', { class: 'paused-overlay', id: 'paused' }, h('div', { class: 'logo', text: '⏸️' }), h('h2', { text: 'המשחק מושהה' }), h('p', { class: 'muted', text: 'המנחה יחדש את המשחק בקרוב' })),
    );
  }
  updatePlayParts();
}

function updatePlayParts(): void {
  if (!view?.room || screen !== 'play') return;
  const v = view;
  const room = v.room!;
  if (room.index !== lastRoomIndex) return;

  // פס חדרים
  const dots = Array.from({ length: v.team.roomCount }, (_, i) =>
    h('span', { class: `rdot ${i < room.index ? 'done' : i === room.index ? 'cur' : ''}`, text: String(i + 1) }),
  );
  const hintsChip = h('span', { class: 'chip-stat', text: `💡 ${v.team.hintsLeft}` , title: 'רמזים שנשארו' });
  const pen = v.team.penaltyMs > 0 ? h('span', { class: 'chip-stat warn', text: `+${fmtTime(v.team.penaltyMs)}` }) : null;
  $('#roombar').replaceChildren(
    h('div', { class: 'rdots' }, ...dots),
    h('div', { class: 'room-name' }, h('span', { text: room.name })),
    h('div', { class: 'stats' }, hintsChip, pen),
  );

  // סצנה – מציירים מחדש רק כשמשהו בה השתנה
  const key = `${room.index}|${room.objects.map((o) => (o.opened ? 1 : 0)).join('')}|${room.lock.available}`;
  if (key !== sceneKey) {
    sceneKey = key;
    const animate = new Set(room.objects.filter((o) => o.opened && !openedBefore.has(o.id)).map((o) => o.id));
    openedBefore = new Set(room.objects.filter((o) => o.opened).map((o) => o.id));
    mountScene($('#scene'), {
      theme: room.theme,
      objects: room.objects,
      doorReady: room.lock.available,
      animate,
      onObject: (id) => onObjectTap(id),
      onDoor: () => openLock(),
    });
  }

  $('#digits').replaceChildren(
    h('div', { class: 'section-title', text: 'ספרות שמצאתם' }),
    room.digits.length
      ? h('div', { class: 'digit-row' }, ...room.digits.map(digitChip))
      : h('div', { class: 'muted small', text: 'עוד לא מצאתם ספרות. פתרו אתגרים וחפשו בחדר!' }),
  );

  const solved = room.challenges.filter((c) => c.solved).length;
  $('#challenges').replaceChildren(
    h('div', { class: 'section-title' }, `אתגרים · ${solved}/${room.challenges.length}`),
    h('div', { class: 'ch-grid' }, ...room.challenges.map(challengeCard)),
  );

  const lockBtn = h(
    'button',
    { class: `btn big ${room.lock.available ? 'primary glow' : 'locked'}`, on: { click: () => openLock() } },
    room.lock.available ? `🚪 לפתיחת ${room.lock.label}` : `🔒 ${room.lock.label}: פתרו קודם את כל האתגרים (${solved}/${room.challenges.length})`,
  );
  $('#lockcard').replaceChildren(lockBtn);

  $('#paused').classList.toggle('show', v.game.status === 'paused');
}

function digitChip(d: CollectedDigit): HTMLElement {
  const c = d.color ? COLORS[d.color] : undefined;
  return h(
    'div',
    { class: 'digit-chip', title: d.source, style: c ? `--dc:${c.hex}` : '' },
    h('span', { class: 'dg', text: d.digit }),
    h('span', { class: 'dl', text: c ? c.label : d.source }),
  );
}

function challengeCard(c: PublicChallenge): HTMLElement {
  const icon = c.solved ? '✅' : c.locked ? '🔒' : c.type === 'trivia' ? '❓' : '🧩';
  const status = c.solved
    ? c.reward?.digit ? `ספרה: ${c.reward.digit}` : 'נפתר'
    : c.locked ? 'נעול – חפשו בחדר' : c.type === 'trivia' ? 'שאלה אמריקאית' : 'תשובה חופשית';
  return h(
    'button',
    {
      class: `ch-card ${c.solved ? 'solved' : ''} ${c.locked ? 'locked' : ''}`,
      on: {
        click: () => {
          if (c.locked) {
            sfx.wrong();
            toast('האתגר הזה נעול. חפשו בחדר משהו שיפתח אותו 🔦');
            return;
          }
          sfx.click();
          openChallenge(c.id);
        },
      },
    },
    h('span', { class: 'ch-icon', text: icon }),
    h('span', { class: 'ch-text' }, h('strong', { text: c.locked ? '???' : c.title }), h('span', { class: 'muted small', text: status })),
    c.solved && c.reward?.color ? h('span', { class: 'ch-dot', style: `--dc:${COLORS[c.reward.color].hex}` }) : null,
  );
}

// ═══════════ חלונות ═══════════

function closeModal(): void {
  current?.close();
  current = null;
}

function show(key: string, build: (dyn: HTMLElement) => HTMLElement, refresh: (dyn: HTMLElement) => void): void {
  closeModal();
  const dyn = h('div', { class: 'dyn' });
  const content = build(dyn);
  refresh(dyn);
  const close = modal(content, { onClose: () => { if (current?.key === key) current = null; } });
  current = { key, close, refresh: () => refresh(dyn) };
}

function onObjectTap(id: string): void {
  if (!view?.room) return;
  const o = view.room.objects.find((x) => x.id === id);
  if (!o) return;
  if (view.game.status !== 'running') return toast('המשחק מושהה');
  if (o.opened) return openObject(id);
  pendingObject = id;
  net.send({ t: 'act:inspect', objectId: id });
}

function openObject(id: string): void {
  const get = (): PublicObject | undefined => view?.room?.objects.find((x) => x.id === id);
  const o = get();
  if (!o?.reveal) return;
  show(
    `obj:${id}`,
    (dyn) => h('div', { class: 'obj-modal' }, h('div', { class: 'eyebrow', text: '🔦 חיפשתם ב...' }), h('h2', { text: o.label }), dyn),
    (dyn) => {
      const cur = get();
      if (!cur?.reveal) return;
      const r = cur.reveal;
      const kids: HTMLElement[] = [h('p', { class: 'reveal-text', text: r.text })];
      if (r.kind === 'digit' && r.digit) {
        kids.push(h('div', { class: 'digit-row center' }, digitChip({ digit: r.digit, color: r.color, source: cur.label })));
        kids.push(h('p', { class: 'muted small', text: 'הספרה נוספה לרשימת הספרות שלכם' }));
      }
      if (r.kind === 'unlock' && r.challengeId) {
        const cid = r.challengeId;
        const ch = view?.room?.challenges.find((c) => c.id === cid);
        kids.push(h('div', { class: 'unlock-badge', text: ch?.solved ? '✅ האתגר שנפתח כאן כבר נפתר' : '🔓 נפתח אתגר חדש!' }));
        if (ch && !ch.solved) kids.push(h('button', { class: 'btn primary big', text: `ל${ch.title} ←`, on: { click: () => openChallenge(cid) } }));
      }
      dyn.replaceChildren(...kids);
    },
  );
}

function lockoutLeft(target: string): number {
  const at = lockoutAt.get(target);
  return at ? Math.max(0, at - performance.now()) : 0;
}

function hintBlock(target: string, hint: string | undefined, solved: boolean): HTMLElement | null {
  if (!view) return null;
  if (hint) return h('div', { class: 'hint-box' }, h('strong', { text: '💡 רמז: ' }), hint);
  if (solved) return null;
  const left = view.team.hintsLeft;
  const pen = view.game.settings.hintPenaltyMin;
  if (left <= 0) return h('div', { class: 'muted small center', text: 'נגמרו לכם הרמזים' });
  let armed = false;
  const btn = h('button', { class: 'btn ghost hint-btn', text: `💡 רמז (נשארו ${left}, עונש ${pen} דק')` });
  btn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      btn.textContent = `בטוחים? זה יוסיף ${pen} דקות. לחצו שוב`;
      btn.classList.add('armed');
      setTimeout(() => {
        armed = false;
        btn.textContent = `💡 רמז (נשארו ${left}, עונש ${pen} דק')`;
        btn.classList.remove('armed');
      }, 4000);
      return;
    }
    net.send({ t: 'act:hint', target });
  });
  return btn;
}

function lockoutBanner(target: string): HTMLElement | null {
  const ms = lockoutLeft(target);
  if (ms <= 0) return null;
  return h('div', { class: 'lockout', 'data-lockout': target }, `⛔ טעות! נעול עוד ${Math.ceil(ms / 1000)} שניות`);
}

function openChallenge(id: string): void {
  const get = (): PublicChallenge | undefined => view?.room?.challenges.find((x) => x.id === id);
  const c0 = get();
  if (!c0 || c0.locked) return;
  const input = h('input', { class: 'answer-input', placeholder: 'התשובה שלכם', autocomplete: 'off', maxlength: '80' });
  const submit = h('button', { class: 'btn primary big', type: 'submit', text: 'בדיקה' });
  const form = h('form', { class: 'answer-form' }, input, submit);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    net.send({ t: 'act:answer', challengeId: id, answer: val });
  });

  show(
    `ch:${id}`,
    (dyn) =>
      h(
        'div',
        { class: 'ch-modal' },
        h('div', { class: 'eyebrow', text: c0.type === 'trivia' ? '❓ טריוויה' : '🧩 חידה' }),
        h('h2', { text: c0.title }),
        h('p', { class: 'prompt', text: c0.prompt ?? '' }),
        dyn,
      ),
    (dyn) => {
      const c = get();
      if (!c) return;
      const kids: (HTMLElement | null)[] = [];
      const locked = lockoutLeft(id) > 0;
      if (c.solved) {
        kids.push(h('div', { class: 'solved-box' }, h('div', { class: 'big-emoji', text: '✅' }), h('strong', { text: 'נפתר!' })));
        if (c.reward?.digit) kids.push(h('div', { class: 'digit-row center' }, digitChip({ digit: c.reward.digit, color: c.reward.color, source: c.title })));
        if (c.reward?.note) kids.push(h('p', { class: 'reveal-text', text: c.reward.note }));
      } else if (c.type === 'trivia') {
        kids.push(
          h(
            'div',
            { class: 'options' },
            ...(c.options ?? []).map((opt, i) =>
              h('button', {
                class: 'btn option', text: opt, disabled: locked,
                on: { click: () => net.send({ t: 'act:answer', challengeId: id, answer: i }) },
              }),
            ),
          ),
        );
      } else {
        input.disabled = locked;
        submit.disabled = locked;
        kids.push(form);
      }
      kids.push(lockoutBanner(id));
      kids.push(hintBlock(id, c.hint, c.solved));
      dyn.replaceChildren(...kids.filter((x): x is HTMLElement => !!x));
      if (!c.solved && c.type === 'riddle' && !locked && document.activeElement !== input) {
        setTimeout(() => input.focus(), 50);
      }
    },
  );
}

let lockCode = '';

function openLock(): void {
  if (!view?.room) return;
  sfx.click();
  show(
    'lock',
    (dyn) =>
      h(
        'div',
        { class: 'lock-modal' },
        h('div', { class: 'eyebrow', text: '🚪 מנעול היציאה' }),
        h('h2', { text: view!.room!.lock.label }),
        dyn,
      ),
    (dyn) => {
      const room = view?.room;
      if (!room) return;
      const L = room.lock;
      const locked = lockoutLeft(LOCK_TARGET) > 0;
      const solved = room.challenges.filter((c) => c.solved).length;
      if (!L.available) {
        dyn.replaceChildren(
          h('div', { class: 'padlock', text: '🔒' }),
          h('p', { class: 'center', text: `המנעול עוד לא מגיב. פתרו קודם את כל האתגרים בחדר (${solved}/${room.challenges.length}).` }),
        );
        return;
      }
      const slots = h(
        'div',
        { class: `code-slots ${locked ? 'err' : ''}`, dir: 'ltr' },
        ...Array.from({ length: L.length }, (_, i) => h('span', { class: `slot ${lockCode[i] ? 'full' : ''}`, text: lockCode[i] ?? '' })),
      );
      const press = (d: string) => {
        if (locked) return;
        if (d === 'del') lockCode = lockCode.slice(0, -1);
        else if (lockCode.length < L.length) lockCode += d;
        sfx.lockClick();
        current?.refresh();
      };
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
      const pad = h(
        'div',
        { class: 'keypad', dir: 'ltr' },
        ...keys.map((k) =>
          k === 'ok'
            ? h('button', {
                class: 'key ok', text: 'פתח', disabled: locked || lockCode.length !== L.length,
                on: { click: () => net.send({ t: 'act:lock', code: lockCode }) },
              })
            : h('button', { class: `key ${k === 'del' ? 'del' : ''}`, text: k === 'del' ? '⌫' : k, disabled: locked, on: { click: () => press(k) } }),
        ),
      );
      dyn.replaceChildren(
        h('div', { class: 'muted small', text: 'הספרות שמצאתם:' }),
        h('div', { class: 'digit-row center' }, ...room.digits.map(digitChip)),
        slots,
        pad,
        ...[lockoutBanner(LOCK_TARGET), hintBlock(LOCK_TARGET, L.hint, false)].filter((x): x is HTMLElement => !!x),
      );
    },
  );
}

// ═══════════ טיימר ═══════════

setInterval(() => {
  if (!view) return;
  const t = document.getElementById('timer');
  if (t) {
    const left = view.game.durationMs - clock.get();
    t.textContent = fmtTime(left);
    t.classList.toggle('low', left < 5 * 60_000 && view.game.status === 'running');
  }
  // ספירה לאחור של נעילות
  document.querySelectorAll<HTMLElement>('[data-lockout]').forEach((el) => {
    const ms = lockoutLeft(el.dataset.lockout!);
    if (ms <= 0) current?.refresh();
    else el.textContent = `⛔ טעות! נעול עוד ${Math.ceil(ms / 1000)} שניות`;
  });
}, 250);

if (!saved()) renderJoin();
else app.replaceChildren(h('div', { class: 'center-screen' }, h('div', { class: 'logo pulse', text: '🔐' })));
