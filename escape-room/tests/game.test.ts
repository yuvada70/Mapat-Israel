import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { answerMatches, normalizeAnswer } from '../shared/normalize';
import { validateDb } from '../shared/validate';
import { GameManager, type Conn } from '../server/game';
import type { PuzzleDb, ServerMsg, TeamView } from '../shared/types';

// הבדיקות של מנוע המשחק רצות על עותק קבוע של המאגר ההתחלתי,
// כדי ששינוי של shared/puzzles.json לא ישבור את הבנייה
const raw = JSON.parse(readFileSync(path.join(__dirname, 'fixture-puzzles.json'), 'utf8'));
const live = JSON.parse(readFileSync(path.join(__dirname, '..', 'shared', 'puzzles.json'), 'utf8'));

// ═══════════ נרמול ═══════════

test('נרמול: ניקוד, סופיות, גרשיים ורווחים', () => {
  assert.equal(normalizeAnswer('  מִקְלֶדֶת  '), 'מקלדת');
  assert.equal(normalizeAnswer('שלום'), 'שלומ');
  assert.equal(normalizeAnswer('צה"ל'), 'צהל');
  assert.equal(normalizeAnswer("ג'ירפה"), 'גירפה');
  assert.equal(normalizeAnswer('חמש-עשרה'), 'חמש עשרה');
  assert.equal(normalizeAnswer('a   B'), 'a b');
});

test('התאמת תשובות', () => {
  assert.ok(answerMatches('המקלדת', ['מקלדת']));
  assert.ok(answerMatches('מקלדת!', ['המקלדת']));
  assert.ok(answerMatches('חמשעשרה', ['חמש עשרה']));
  assert.ok(answerMatches(' 15 ', ['15']));
  assert.ok(answerMatches('KEYBOARD', ['keyboard']));
  assert.ok(answerMatches('שֵׁם', ['שם']));
  assert.ok(!answerMatches('עכבר', ['מקלדת']));
  assert.ok(!answerMatches('', ['מקלדת']));
});

// ═══════════ המאגר ═══════════

test('הקובץ shared/puzzles.json תקין', () => {
  const res = validateDb(live);
  assert.deepEqual(res.errors, [], 'שגיאות בקובץ shared/puzzles.json');
});

test('המאגר ההתחלתי תקין, והקוד בכל חדר מורכב מהספרות שאפשר לאסוף', () => {
  const res = validateDb(raw);
  assert.deepEqual(res.errors, []);
  const db = res.db!;
  assert.equal(db.rooms.length, 3);
  for (const r of db.rooms) {
    assert.equal(r.challenges.filter((c) => c.type === 'trivia').length, 3, r.name);
    assert.equal(r.challenges.filter((c) => c.type === 'riddle').length, 2, r.name);
    assert.ok(r.objects.length >= 4 && r.objects.length <= 5, r.name);
    assert.equal(r.lock.code.length, 4);
    const pool = [
      ...r.challenges.map((c) => c.reward.digit),
      ...r.objects.map((o) => (o.reveal.kind === 'digit' ? o.reveal.digit : undefined)),
    ].filter(Boolean).sort().join('');
    assert.equal(pool, r.lock.code.split('').sort().join(''), r.name);
  }
});

test('בדיקת תקינות מוצאת שגיאות', () => {
  const bad = structuredClone(raw);
  bad.rooms[0].lock.code = '12';
  bad.rooms[0].objects[2].reveal.challengeId = 'nope';
  bad.rooms[0].challenges[0].correctIndex = 9;
  const res = validateDb(bad);
  assert.equal(res.ok, false);
  assert.equal(res.errors.length, 3);
});

// ═══════════ מנוע המשחק ═══════════

class FakeConn implements Conn {
  static seq = 0;
  id = ++FakeConn.seq;
  ctx: Conn['ctx'];
  msgs: ServerMsg[] = [];
  send(m: ServerMsg) {
    this.msgs.push(m);
  }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    for (let i = this.msgs.length - 1; i >= 0; i--) if (this.msgs[i]!.t === t) return this.msgs[i] as Extract<ServerMsg, { t: T }>;
    return undefined;
  }
  view(): TeamView {
    return this.last('team:view')!.view;
  }
}

function setup() {
  let now = 1_000_000;
  const db = validateDb(raw).db as PuzzleDb;
  const gm = new GameManager(() => db, () => now);
  const host = new FakeConn();
  gm.handle(host, { t: 'host:create' });
  const code = host.last('host:created')!.code;
  return { gm, host, code, db, advance: (ms: number) => (now += ms), getNow: () => now };
}

function solveRoom(gm: GameManager, c: FakeConn, db: PuzzleDb, idx: number) {
  const room = db.rooms[idx]!;
  for (const o of room.objects) gm.handle(c, { t: 'act:inspect', objectId: o.id });
  for (const ch of room.challenges) {
    gm.handle(c, { t: 'act:answer', challengeId: ch.id, answer: ch.type === 'trivia' ? ch.correctIndex! : ch.answers![0]! });
  }
  gm.handle(c, { t: 'act:lock', code: room.lock.code });
}

test('משחק מלא: הצטרפות, סנכרון בין שחקנים, טעויות, רמזים, מעבר חדרים ודירוג', () => {
  const { gm, host, code, db, advance } = setup();
  const a1 = new FakeConn();
  const a2 = new FakeConn();
  const b1 = new FakeConn();
  gm.handle(a1, { t: 'team:join', code, teamName: 'הכספים', playerName: 'דנה' });
  gm.handle(a2, { t: 'team:join', code: code.toLowerCase(), teamName: ' הכספים ', playerName: 'יוסי' });
  gm.handle(b1, { t: 'team:join', code, teamName: 'השיווק', playerName: 'רון' });
  assert.equal(host.last('host:view')!.view.teams.length, 2);
  assert.equal(a2.view().team.players.length, 2);

  gm.handle(host, { t: 'host:start' });
  const v = a1.view();
  assert.equal(v.game.status, 'running');
  assert.ok(v.room);

  // התשובות לא נשלחות ללקוח
  const json = JSON.stringify(a1.msgs);
  assert.ok(!json.includes('correctIndex'));
  assert.ok(!json.includes('"answers"'));
  assert.ok(!json.includes(db.rooms[0]!.lock.code));
  assert.ok(!json.includes(db.rooms[0]!.challenges[0]!.hint));

  // אתגר נעול עד שפותחים את החפץ
  const t3 = a1.view().room!.challenges.find((c) => c.id === 't3')!;
  assert.equal(t3.locked, true);
  assert.equal(t3.prompt, undefined);
  gm.handle(a1, { t: 'act:answer', challengeId: 't3', answer: 0 });
  assert.match(a1.last('error')!.msg, /נעול/);
  gm.handle(a2, { t: 'act:inspect', objectId: 'drawers' });
  assert.equal(a1.view().room!.challenges.find((c) => c.id === 't3')!.locked, false);

  // טעות → נעילה של 10 שניות, גם לשחקן השני
  gm.handle(a1, { t: 'act:answer', challengeId: 't1', answer: 0 });
  assert.ok(a2.view().room!.challenges.find((c) => c.id === 't1')!.lockoutMs > 9000);
  gm.handle(a2, { t: 'act:answer', challengeId: 't1', answer: 1 });
  assert.match(a2.last('error')!.msg, /חכו/);
  advance(10_001);
  gm.handle(a2, { t: 'act:answer', challengeId: 't1', answer: 1 });
  const s1 = a1.view().room!.challenges.find((c) => c.id === 't1')!;
  assert.equal(s1.solved, true);
  assert.equal(s1.reward!.digit, '8');

  // רמז: עונש זמן, רמז שני לאותו אתגר בחינם
  gm.handle(a1, { t: 'act:hint', target: 'r1' });
  gm.handle(a2, { t: 'act:hint', target: 'r1' });
  assert.equal(a1.view().team.penaltyMs, 2 * 60_000);
  assert.equal(a1.view().team.hintsLeft, 2);
  assert.ok(a1.view().room!.challenges.find((c) => c.id === 'r1')!.hint);

  // תשובה חופשית עם ניקוד ו-ה"א הידיעה
  gm.handle(a1, { t: 'act:answer', challengeId: 'r1', answer: 'הַמִּקְלֶדֶת' });
  assert.equal(a1.view().room!.challenges.find((c) => c.id === 'r1')!.solved, true);

  // מנעול לפני שכל האתגרים נפתרו
  gm.handle(a1, { t: 'act:lock', code: '8264' });
  assert.match(a1.last('error')!.msg, /קודם/);

  // קבוצה א' מסיימת את כל החדרים
  solveRoom(gm, a1, db, 0);
  assert.equal(a2.view().team.roomIndex, 1);
  assert.ok(a2.msgs.some((m) => m.t === 'fx' && m.kind === 'door'));
  // קוד שגוי בחדר 2
  solveRoom(gm, a1, db, 1);
  assert.equal(a1.view().team.roomIndex, 2);
  advance(60_000);
  solveRoom(gm, a1, db, 2);
  assert.equal(a1.view().team.finished, true);

  // קבוצה ב' רק בחדר 1, עם התקדמות חלקית
  gm.handle(b1, { t: 'act:answer', challengeId: 't1', answer: 1 });

  const board = host.last('host:view')!.view;
  assert.equal(board.teams[0]!.name, 'הכספים');
  assert.equal(board.teams[0]!.finished, true);
  assert.equal(board.teams[0]!.scoreMs, board.teams[0]!.finishMs! + 2 * 60_000);
  assert.equal(board.teams[1]!.solvedInRoom, 1);
  assert.ok(board.feed.some((f) => f.kind === 'finish'));

  gm.handle(host, { t: 'host:end' });
  assert.equal(b1.view().game.status, 'ended');
  assert.equal(b1.view().team.place, 2);
  assert.equal(a1.view().team.place, 1);
});

test('התחברות מחדש מחזירה בדיוק לאותו מצב', () => {
  const { gm, host, code } = setup();
  const p = new FakeConn();
  gm.handle(p, { t: 'team:join', code, teamName: 'צוות', playerName: 'נועה' });
  const token = p.last('team:joined')!.token;
  gm.handle(host, { t: 'host:start' });
  gm.handle(p, { t: 'act:inspect', objectId: 'desk' });
  gm.handle(p, { t: 'act:answer', challengeId: 't2', answer: 1 });
  gm.disconnect(p);
  assert.equal(host.last('host:view')!.view.teams[0]!.online, 0);

  const p2 = new FakeConn();
  gm.handle(p2, { t: 'team:rejoin', token });
  const v = p2.view();
  assert.equal(v.team.me, 'נועה');
  assert.equal(v.room!.objects.find((o) => o.id === 'desk')!.opened, true);
  assert.equal(v.room!.challenges.find((c) => c.id === 't2')!.solved, true);
  assert.deepEqual(v.room!.digits.map((d) => d.digit), ['2']);

  const bad = new FakeConn();
  gm.handle(bad, { t: 'team:rejoin', token: 'xxx' });
  assert.ok(bad.last('team:invalid'));
});

test('המנחה: השהיה, המשך, זמן נגמר, וקבוצה חדשה אחרי ההתחלה', () => {
  const { gm, host, code, advance } = setup();
  const p = new FakeConn();
  gm.handle(p, { t: 'team:join', code, teamName: 'א', playerName: 'x' });
  gm.handle(host, { t: 'host:settings', settings: { durationMin: 10, hintsPerTeam: 1, hintPenaltyMin: 3 } });
  gm.handle(host, { t: 'host:start' });

  const late = new FakeConn();
  gm.handle(late, { t: 'team:join', code, teamName: 'חדשה', playerName: 'y' });
  assert.match(late.last('error')!.msg, /קבוצה קיימת/);
  gm.handle(late, { t: 'team:join', code, teamName: 'א', playerName: 'y' });
  assert.ok(late.last('team:joined'));

  advance(60_000);
  gm.handle(host, { t: 'host:pause' });
  advance(5 * 60_000);
  gm.handle(p, { t: 'act:inspect', objectId: 'desk' });
  assert.match(p.last('error')!.msg, /מושהה/);
  gm.handle(host, { t: 'host:unpause' });
  assert.equal(Math.round(p.view().game.elapsedMs / 1000), 60);

  gm.handle(p, { t: 'act:hint', target: 't1' });
  gm.handle(p, { t: 'act:hint', target: 't2' });
  assert.match(p.last('error')!.msg, /נגמרו/);
  assert.equal(p.view().team.penaltyMs, 3 * 60_000);

  advance(9 * 60_000);
  gm.tick();
  assert.equal(p.view().game.status, 'ended');
  // reconnecting host
  const h2 = new FakeConn();
  const created = host.last('host:created')!;
  gm.handle(h2, { t: 'host:resume', code: created.code, hostToken: created.hostToken });
  assert.equal(h2.last('host:view')!.view.status, 'ended');
});
