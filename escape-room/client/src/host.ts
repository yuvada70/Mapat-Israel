// ─────────────────────────────────────────────────────────────
//  מסך המנחה (מקרן): יצירת משחק, לובי, לוח התקדמות חי ופודיום
// ─────────────────────────────────────────────────────────────
import type { BoardTeam, HostView, ServerMsg } from '../../shared/types';
import { muteButton, sfx } from './audio';
import { $, fmtTime, h, toast } from './dom';
import { confetti } from './fx';
import { GameClock, Net } from './net';

const app = $('#app');
const STORE = 'er-host';
let view: HostView | null = null;
const clock = new GameClock();
let screen = '';
let lastFeedId = 0;
let celebrated = false;

const saved = (): { code: string; hostToken: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? 'null');
  } catch {
    return null;
  }
};

const net = new Net(onMessage, () => {
  const s = saved();
  if (s) net.send({ t: 'host:resume', code: s.code, hostToken: s.hostToken });
  else renderStart();
}, (ok) => document.body.classList.toggle('offline', !ok));

function onMessage(m: ServerMsg): void {
  switch (m.t) {
    case 'host:created':
      localStorage.setItem(STORE, JSON.stringify({ code: m.code, hostToken: m.hostToken }));
      break;
    case 'host:invalid':
      localStorage.removeItem(STORE);
      renderStart();
      break;
    case 'host:view':
      apply(m.view);
      break;
    case 'tick':
      if (view) {
        view.status = m.status;
        clock.set(m.elapsedMs, m.status === 'running');
      }
      break;
    case 'error':
      toast(m.msg, 'error');
      break;
    default:
      break;
  }
}

function joinUrl(code: string): string {
  return `${location.origin}/?code=${code}`;
}

// ═══════════ פתיחה ═══════════

function renderStart(): void {
  screen = 'start';
  view = null;
  app.replaceChildren(
    h(
      'div',
      { class: 'center-screen' },
      h(
        'div',
        { class: 'card host-start' },
        h('div', { class: 'logo', text: '🔐' }),
        h('h1', { text: 'חדר הבריחה – מסך המנחה' }),
        h('p', { class: 'muted', text: 'פתחו את המסך הזה על המקרן. הקבוצות יצטרפו מהטלפון עם קוד או QR.' }),
        h('button', {
          class: 'btn primary big', text: '✨ יצירת משחק חדש',
          on: { click: () => { sfx.click(); net.send({ t: 'host:create' }); } },
        }),
        h('a', { class: 'link small', href: '/admin.html', text: 'עריכת מאגר החידות (מנהל) ←' }),
      ),
    ),
  );
}

// ═══════════ עדכון ═══════════

function apply(v: HostView): void {
  const prevStatus = view?.status;
  view = v;
  clock.set(v.elapsedMs, v.status === 'running');

  // צליל לאירועים חדשים בפיד
  const newest = v.feed[0]?.id ?? 0;
  if (lastFeedId && newest > lastFeedId) {
    const fresh = v.feed.filter((f) => f.id > lastFeedId);
    if (fresh.some((f) => f.kind === 'finish')) sfx.fanfare();
    else if (fresh.some((f) => f.kind === 'door')) sfx.door();
    else if (fresh.some((f) => f.kind === 'solve')) sfx.success();
  }
  lastFeedId = newest;

  if (v.status === 'lobby') renderLobby(v);
  else if (v.status === 'ended') renderEnded(v, prevStatus !== undefined && prevStatus !== 'ended');
  else renderLive(v);
}

// ═══════════ לובי ═══════════

function renderLobby(v: HostView): void {
  if (screen !== 'lobby') {
    screen = 'lobby';
    const url = joinUrl(v.code);
    const num = (id: string, label: string, value: number, min: number, max: number, unit: string) =>
      h('label', { class: 'set-field', for: id }, h('span', { text: label }),
        h('span', { class: 'set-input' }, h('input', { id, type: 'number', min: String(min), max: String(max), value: String(value), inputmode: 'numeric' }), h('span', { class: 'muted small', text: unit })));
    const settings = h(
      'form',
      { class: 'card settings', id: 'settings' },
      h('h3', { text: '⚙️ הגדרות' }),
      num('s-dur', 'משך המשחק', v.settings.durationMin, 5, 180, 'דקות'),
      num('s-hints', 'רמזים לקבוצה', v.settings.hintsPerTeam, 0, 20, 'רמזים'),
      num('s-pen', 'עונש לרמז', v.settings.hintPenaltyMin, 0, 30, 'דקות'),
    );
    let t: number | undefined;
    settings.addEventListener('input', () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        net.send({
          t: 'host:settings',
          settings: {
            durationMin: Number(($('#s-dur') as HTMLInputElement).value),
            hintsPerTeam: Number(($('#s-hints') as HTMLInputElement).value),
            hintPenaltyMin: Number(($('#s-pen') as HTMLInputElement).value),
          },
        });
      }, 400);
    });
    settings.addEventListener('submit', (e) => e.preventDefault());

    app.replaceChildren(
      h('header', { class: 'host-top' }, h('div', { class: 'brand', text: '🔐 חדר הבריחה' }), h('div', { class: 'spacer' }), muteButton(), newGameBtn()),
      h(
        'div',
        { class: 'lobby-grid' },
        h(
          'div',
          { class: 'card join-panel' },
          h('div', { class: 'muted', text: 'היכנסו מהטלפון והקלידו את הקוד' }),
          h('div', { class: 'giant-code', dir: 'ltr', text: v.code }),
          h('img', { class: 'qr', src: `/api/qr?text=${encodeURIComponent(url)}`, alt: 'QR להצטרפות' }),
          h('div', { class: 'join-url', dir: 'ltr', text: url.replace(/^https?:\/\//, '') }),
        ),
        h(
          'div',
          { class: 'lobby-side' },
          h('div', { class: 'card' }, h('h3', { id: 'teams-title' }), h('div', { class: 'team-list', id: 'team-list' })),
          settings,
          h('button', {
            class: 'btn primary huge', id: 'start-btn', text: '🚀 התחילו!',
            on: { click: () => { sfx.click(); net.send({ t: 'host:start' }); } },
          }),
        ),
      ),
    );
  }
  $('#teams-title').textContent = `👥 קבוצות שהצטרפו (${v.teams.length})`;
  $('#team-list').replaceChildren(
    ...(v.teams.length
      ? v.teams.map((t) => h('div', { class: 'team-pill pop' }, h('strong', { text: t.name }), h('span', { class: 'muted small', text: `${t.online}/${t.players} שחקנים` })))
      : [h('div', { class: 'muted', text: 'ממתינים לקבוצות...' })]),
  );
  ($('#start-btn') as HTMLButtonElement).disabled = v.teams.length === 0;
}

function newGameBtn(): HTMLElement {
  return h('button', {
    class: 'btn ghost small-btn', text: 'משחק חדש',
    on: {
      click: () => {
        if (view && view.status !== 'ended' && view.status !== 'lobby' && !confirm('המשחק הנוכחי עדיין רץ. ליצור משחק חדש?')) return;
        localStorage.removeItem(STORE);
        celebrated = false;
        net.send({ t: 'host:create' });
      },
    },
  });
}

// ═══════════ לוח חי ═══════════

function renderLive(v: HostView): void {
  if (screen !== 'live') {
    screen = 'live';
    app.replaceChildren(
      h(
        'header',
        { class: 'host-top' },
        h('div', { class: 'brand' }, '🔐 ', h('span', { dir: 'ltr', text: v.code })),
        h('div', { class: 'host-timer', id: 'htimer', text: '--:--' }),
        h('div', { class: 'spacer' }),
        h('div', { class: 'controls', id: 'controls' }),
        muteButton(),
      ),
      h(
        'div',
        { class: 'live-grid' },
        h('section', { class: 'board', id: 'board' }),
        h('aside', { class: 'card feed' }, h('h3', { text: '📣 מה קורה עכשיו' }), h('ul', { id: 'feed' })),
      ),
      h('div', { class: 'paused-banner', id: 'pbanner', text: '⏸️ המשחק מושהה' }),
    );
  }
  const paused = v.status === 'paused';
  $('#controls').replaceChildren(
    h('button', {
      class: 'btn ghost', text: paused ? '▶️ המשך' : '⏸️ השהיה',
      on: { click: () => net.send({ t: paused ? 'host:unpause' : 'host:pause' }) },
    }),
    h('button', {
      class: 'btn danger', text: '🏁 סיום',
      on: { click: () => { if (confirm('לסיים את המשחק עכשיו ולהציג את התוצאות?')) net.send({ t: 'host:end' }); } },
    }),
  );
  $('#pbanner').classList.toggle('show', paused);
  $('#board').replaceChildren(...(v.teams.length ? v.teams.map((t) => boardRow(v, t)) : [h('div', { class: 'muted', text: 'אין קבוצות' })]));
  $('#feed').replaceChildren(
    ...v.feed.map((f) => h('li', { class: `feed-${f.kind}` }, h('span', { class: 'feed-time', text: fmtTime(f.atMs) }), h('span', { text: f.text }))),
  );
}

function boardRow(v: HostView, t: BoardTeam): HTMLElement {
  const segs = Array.from({ length: t.roomCount }, (_, i) => {
    let pct = 0;
    if (t.finished || i < t.roomIndex) pct = 100;
    else if (i === t.roomIndex) pct = t.totalInRoom ? Math.round((t.solvedInRoom / t.totalInRoom) * 90) : 0;
    return h('div', { class: `seg ${pct === 100 ? 'full' : ''}`, title: v.roomNames[i] ?? '' }, h('div', { class: 'seg-fill', style: `width:${pct}%` }), h('span', { class: 'seg-label', text: v.roomNames[i] ?? `חדר ${i + 1}` }));
  });
  const status = t.finished
    ? `🏆 ברחו! ${fmtTime(t.scoreMs ?? 0)}`
    : `חדר ${t.roomIndex + 1}/${t.roomCount} · ${t.solvedInRoom}/${t.totalInRoom} אתגרים`;
  return h(
    'div',
    { class: `board-row ${t.finished ? 'finished' : ''}` },
    h('div', { class: 'place-badge', text: String(t.place) }),
    h(
      'div',
      { class: 'br-main' },
      h('div', { class: 'br-head' },
        h('strong', { class: 'br-name', text: t.name }),
        h('span', { class: 'muted small', text: `${t.online}/${t.players} 📱` }),
        h('span', { class: 'br-status', text: status })),
      h('div', { class: 'segs' }, ...segs),
      h('div', { class: 'br-meta muted small' }, `💡 ${t.hintsUsed} רמזים`, t.penaltyMs ? ` · עונש +${fmtTime(t.penaltyMs)}` : ''),
    ),
  );
}

// ═══════════ סיום ═══════════

function renderEnded(v: HostView, fresh: boolean): void {
  screen = 'ended';
  const top = v.teams.slice(0, 3);
  const podiumOrder = [top[1], top[0], top[2]]; // 2 · 1 · 3
  const medals = ['🥇', '🥈', '🥉'];
  const resultText = (t: BoardTeam) =>
    t.finished ? fmtTime(t.scoreMs ?? 0) : `חדר ${t.roomIndex + 1} · ${t.solvedInRoom}/${t.totalInRoom}`;
  app.replaceChildren(
    h('header', { class: 'host-top' }, h('div', { class: 'brand', text: '🏁 המשחק הסתיים' }), h('div', { class: 'spacer' }), muteButton(), newGameBtn()),
    h(
      'div',
      { class: 'podium' },
      ...podiumOrder.map((t) =>
        t
          ? h('div', { class: `pod pod-${t.place}` },
              h('div', { class: 'pod-medal', text: medals[t.place - 1] ?? '' }),
              h('div', { class: 'pod-name', text: t.name }),
              h('div', { class: 'pod-time', text: resultText(t) }),
              h('div', { class: 'pod-block', text: String(t.place) }))
          : h('div', { class: 'pod empty' }),
      ),
    ),
    h(
      'div',
      { class: 'card results' },
      h('h3', { text: 'כל התוצאות' }),
      h('table', { class: 'results-table' },
        h('thead', null, h('tr', null, h('th', { text: 'מקום' }), h('th', { text: 'קבוצה' }), h('th', { text: 'תוצאה' }), h('th', { text: 'זמן יציאה' }), h('th', { text: 'עונש רמזים' }))),
        h('tbody', null, ...v.teams.map((t) => h('tr', { class: t.finished ? '' : 'dnf' },
          h('td', { text: String(t.place) }),
          h('td', { text: t.name }),
          h('td', { text: resultText(t) }),
          h('td', { text: t.finishMs !== undefined ? fmtTime(t.finishMs) : 'לא סיימו' }),
          h('td', { text: t.penaltyMs ? `+${fmtTime(t.penaltyMs)}` : '–' }))))),
    ),
  );
  if ((fresh || !celebrated) && v.teams.length) {
    celebrated = true;
    confetti(8000);
    if (fresh) sfx.fanfare();
  }
}

// ═══════════ טיימר ═══════════

setInterval(() => {
  const el = document.getElementById('htimer');
  if (!el || !view) return;
  const left = view.durationMs - clock.get();
  el.textContent = fmtTime(left);
  el.classList.toggle('low', left < 5 * 60_000);
}, 250);

if (!saved()) renderStart();
