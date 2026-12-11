// ─────────────────────────────────────────────────────────────
//  מנוע המשחק: משחקים, קבוצות, טיימרים, בדיקת תשובות וניקוד.
//  לא תלוי ב-WebSocket: מקבל "חיבור" (Conn) עם פונקציית send.
//  התשובות הנכונות נשארות כאן ואף פעם לא נשלחות ללקוח.
// ─────────────────────────────────────────────────────────────
import { randomBytes } from 'node:crypto';
import { answerMatches } from '../shared/normalize';
import {
  DEFAULT_SETTINGS, LOCK_TARGET, WRONG_LOCKOUT_MS,
  type BoardTeam, type ClientMsg, type CollectedDigit, type FeedItem, type FxKind,
  type GameSettings, type GameStatus, type HostView, type PublicChallenge,
  type PublicObject, type PuzzleDb, type Room, type ServerMsg, type TeamView,
} from '../shared/types';

export interface Conn {
  id: number;
  send(msg: ServerMsg): void;
  ctx?: { kind: 'host'; code: string } | { kind: 'player'; code: string; teamId: string; playerId: string };
}

interface Player {
  id: string;
  name: string;
  token: string;
  conns: Set<Conn>;
}

interface Team {
  id: string;
  name: string;
  key: string;
  players: Player[];
  roomIndex: number;
  /** מפתחות בצורה `${roomIndex}:${id}` */
  opened: Set<string>;
  solved: Set<string>;
  hintsUsed: Set<string>;
  lockouts: Map<string, number>;
  penaltyMs: number;
  finishMs?: number;
  /** כמה אתגרים נפתרו בסך הכול (לשבירת שוויון) */
  totalSolved: number;
}

export interface Game {
  code: string;
  hostToken: string;
  hosts: Set<Conn>;
  db: PuzzleDb;
  settings: GameSettings;
  status: GameStatus;
  startedAt?: number;
  pausedAt?: number;
  pausedTotal: number;
  endedElapsed?: number;
  teams: Team[];
  feed: FeedItem[];
  feedSeq: number;
  lastActivity: number;
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_GAMES = 300;
const MAX_TEAMS = 30;
const MAX_PLAYERS = 12;
const IDLE_MS = 4 * 60 * 60 * 1000;

const token = () => randomBytes(16).toString('hex');
const shortId = () => randomBytes(4).toString('hex');
const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const cleanName = (s: unknown, max: number) =>
  typeof s === 'string' ? s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function fmtTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function clampSettings(s: Partial<GameSettings> | undefined): GameSettings {
  const n = (v: unknown, min: number, max: number, d: number) => {
    const x = Math.round(Number(v));
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d;
  };
  return {
    durationMin: n(s?.durationMin, 5, 180, DEFAULT_SETTINGS.durationMin),
    hintsPerTeam: n(s?.hintsPerTeam, 0, 20, DEFAULT_SETTINGS.hintsPerTeam),
    hintPenaltyMin: n(s?.hintPenaltyMin, 0, 30, DEFAULT_SETTINGS.hintPenaltyMin),
  };
}

export class GameManager {
  games = new Map<string, Game>();
  private tokens = new Map<string, { code: string; teamId: string; playerId: string }>();

  constructor(
    private getDb: () => PuzzleDb,
    private now: () => number = Date.now,
  ) {}

  // ═══════════ זמן ═══════════

  elapsed(g: Game): number {
    if (g.status === 'lobby' || g.startedAt === undefined) return 0;
    if (g.status === 'ended') return g.endedElapsed ?? 0;
    const ref = g.status === 'paused' && g.pausedAt !== undefined ? g.pausedAt : this.now();
    return Math.max(0, ref - g.startedAt - g.pausedTotal);
  }

  /** נקרא פעם בשנייה מהשרת */
  tick(): void {
    const now = this.now();
    for (const g of this.games.values()) {
      if (g.status === 'running' && this.elapsed(g) >= g.settings.durationMin * 60_000) {
        this.addFeed(g, '⏰ הזמן נגמר!', 'info');
        this.endGame(g);
      }
      const hasConns = g.hosts.size > 0 || g.teams.some((t) => t.players.some((p) => p.conns.size > 0));
      if (!hasConns && now - g.lastActivity > IDLE_MS) this.deleteGame(g);
    }
  }

  /** נשלח כל כמה שניות לכל המחוברים כדי לסנכרן את השעונים */
  broadcastTicks(): void {
    for (const g of this.games.values()) {
      if (g.status !== 'running') continue;
      const msg: ServerMsg = { t: 'tick', status: g.status, elapsedMs: this.elapsed(g) };
      for (const c of this.allConns(g)) c.send(msg);
    }
  }

  // ═══════════ ניתוב הודעות ═══════════

  handle(conn: Conn, msg: ClientMsg): void {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    if (msg.t === 'ping') return conn.send({ t: 'pong' });
    if (msg.t === 'host:create') return this.hostCreate(conn);
    if (msg.t === 'host:resume') return this.hostResume(conn, msg.code, msg.hostToken);
    if (msg.t === 'team:join') return this.teamJoin(conn, msg.code, msg.teamName, msg.playerName);
    if (msg.t === 'team:rejoin') return this.teamRejoin(conn, msg.token);

    const ctx = conn.ctx;
    if (!ctx) return conn.send({ t: 'error', msg: 'החיבור לא מזוהה. רעננו את הדף.' });
    const g = this.games.get(ctx.code);
    if (!g) return conn.send({ t: 'error', msg: 'המשחק לא נמצא' });
    g.lastActivity = this.now();

    if (ctx.kind === 'host') {
      switch (msg.t) {
        case 'host:settings':
          if (g.status !== 'lobby') return conn.send({ t: 'error', msg: 'אפשר לשנות הגדרות רק לפני ההתחלה' });
          g.settings = clampSettings(msg.settings);
          return this.changed(g);
        case 'host:start': return this.startGame(conn, g);
        case 'host:pause':
          if (g.status !== 'running') return;
          g.status = 'paused';
          g.pausedAt = this.now();
          this.addFeed(g, '⏸️ המשחק הושהה', 'info');
          return this.changed(g);
        case 'host:unpause':
          if (g.status !== 'paused' || g.pausedAt === undefined) return;
          g.pausedTotal += this.now() - g.pausedAt;
          g.pausedAt = undefined;
          g.status = 'running';
          this.addFeed(g, '▶️ המשחק ממשיך', 'info');
          return this.changed(g);
        case 'host:end':
          if (g.status === 'ended') return;
          this.addFeed(g, '🏁 המנחה סיים את המשחק', 'info');
          return this.endGame(g);
        default:
          return;
      }
    }

    // ─── שחקן ───
    const team = g.teams.find((t) => t.id === ctx.teamId);
    const player = team?.players.find((p) => p.id === ctx.playerId);
    if (!team || !player) return conn.send({ t: 'error', msg: 'השחקן לא נמצא' });

    if (msg.t === 'team:leave') return this.teamLeave(conn, g, team, player);

    if (g.status === 'lobby') return conn.send({ t: 'error', msg: 'המשחק עוד לא התחיל' });
    if (g.status === 'paused') return conn.send({ t: 'error', msg: 'המשחק מושהה' });
    if (g.status === 'ended') return conn.send({ t: 'error', msg: 'המשחק הסתיים' });
    if (team.finishMs !== undefined) return conn.send({ t: 'error', msg: 'כבר ברחתם! 🎉' });

    switch (msg.t) {
      case 'act:inspect': return this.inspect(conn, g, team, player, msg.objectId);
      case 'act:answer': return this.answer(conn, g, team, player, msg.challengeId, msg.answer);
      case 'act:lock': return this.tryLock(conn, g, team, player, msg.code);
      case 'act:hint': return this.useHint(conn, g, team, player, msg.target);
      default: return;
    }
  }

  disconnect(conn: Conn): void {
    const ctx = conn.ctx;
    if (!ctx) return;
    const g = this.games.get(ctx.code);
    if (!g) return;
    g.lastActivity = this.now();
    if (ctx.kind === 'host') {
      g.hosts.delete(conn);
      return;
    }
    const team = g.teams.find((t) => t.id === ctx.teamId);
    const p = team?.players.find((x) => x.id === ctx.playerId);
    if (p) {
      p.conns.delete(conn);
      this.changed(g, team);
    }
  }

  // ═══════════ מנחה ═══════════

  private newCode(): string {
    for (let i = 0; i < 1000; i++) {
      let c = '';
      const bytes = randomBytes(4);
      for (let j = 0; j < 4; j++) c += CODE_LETTERS[bytes[j]! % CODE_LETTERS.length];
      if (!this.games.has(c)) return c;
    }
    throw new Error('no free code');
  }

  private hostCreate(conn: Conn): void {
    if (this.games.size >= MAX_GAMES) {
      // מפנים את המשחק הישן ביותר שאין בו אף מחובר
      const idle = [...this.games.values()]
        .filter((g) => this.allConns(g).length === 0)
        .sort((a, b) => a.lastActivity - b.lastActivity)[0];
      if (!idle) return conn.send({ t: 'error', msg: 'השרת עמוס, נסו שוב בעוד כמה דקות' });
      this.deleteGame(idle);
    }
    this.detach(conn);
    const g: Game = {
      code: this.newCode(),
      hostToken: token(),
      hosts: new Set([conn]),
      // עותק של המאגר: שינויים במסך המנהל לא ישברו משחק שרץ
      db: structuredClone(this.getDb()),
      settings: { ...DEFAULT_SETTINGS },
      status: 'lobby',
      pausedTotal: 0,
      teams: [],
      feed: [],
      feedSeq: 0,
      lastActivity: this.now(),
    };
    this.games.set(g.code, g);
    conn.ctx = { kind: 'host', code: g.code };
    conn.send({ t: 'host:created', code: g.code, hostToken: g.hostToken });
    this.sendHost(g);
  }

  private hostResume(conn: Conn, code: string, hostToken: string): void {
    const g = this.games.get(String(code ?? '').toUpperCase());
    if (!g || g.hostToken !== hostToken) return conn.send({ t: 'host:invalid' });
    this.detach(conn);
    g.hosts.add(conn);
    conn.ctx = { kind: 'host', code: g.code };
    g.lastActivity = this.now();
    this.sendHost(g);
  }

  private startGame(conn: Conn, g: Game): void {
    if (g.status !== 'lobby') return;
    if (g.teams.length === 0) return conn.send({ t: 'error', msg: 'עוד לא הצטרפה אף קבוצה' });
    g.status = 'running';
    g.startedAt = this.now();
    g.pausedTotal = 0;
    this.addFeed(g, `🚀 המשחק התחיל! ${g.teams.length} קבוצות במרוץ`, 'info');
    this.changed(g);
  }

  private endGame(g: Game): void {
    g.endedElapsed = this.elapsed(g);
    g.status = 'ended';
    g.pausedAt = undefined;
    this.changed(g);
  }

  private deleteGame(g: Game): void {
    for (const t of g.teams) for (const p of t.players) this.tokens.delete(p.token);
    this.games.delete(g.code);
  }

  // ═══════════ קבוצות ═══════════

  private teamJoin(conn: Conn, code0: string, teamName0: string, playerName0: string): void {
    const code = String(code0 ?? '').trim().toUpperCase();
    const g = this.games.get(code);
    if (!g) return conn.send({ t: 'error', msg: 'לא מצאנו משחק עם הקוד הזה' });
    const teamName = cleanName(teamName0, 24);
    const playerName = cleanName(playerName0, 20);
    if (!teamName) return conn.send({ t: 'error', msg: 'צריך שם קבוצה' });
    if (!playerName) return conn.send({ t: 'error', msg: 'צריך שם שחקן' });
    if (g.status === 'ended') return conn.send({ t: 'error', msg: 'המשחק הזה כבר הסתיים' });

    let team = g.teams.find((t) => t.key === nameKey(teamName));
    if (!team) {
      if (g.status !== 'lobby') {
        return conn.send({ t: 'error', msg: 'המשחק כבר התחיל. אפשר להצטרף רק לקבוצה קיימת' });
      }
      if (g.teams.length >= MAX_TEAMS) return conn.send({ t: 'error', msg: 'הגעתם למספר המקסימלי של קבוצות' });
      team = {
        id: shortId(),
        name: teamName,
        key: nameKey(teamName),
        players: [],
        roomIndex: 0,
        opened: new Set(),
        solved: new Set(),
        hintsUsed: new Set(),
        lockouts: new Map(),
        penaltyMs: 0,
        totalSolved: 0,
      };
      g.teams.push(team);
      this.addFeed(g, `👋 קבוצת "${team.name}" הצטרפה`, 'info');
    }
    if (team.players.length >= MAX_PLAYERS) return conn.send({ t: 'error', msg: 'הקבוצה מלאה' });

    this.detach(conn);
    const p: Player = { id: shortId(), name: playerName, token: token(), conns: new Set([conn]) };
    team.players.push(p);
    this.tokens.set(p.token, { code: g.code, teamId: team.id, playerId: p.id });
    conn.ctx = { kind: 'player', code: g.code, teamId: team.id, playerId: p.id };
    g.lastActivity = this.now();
    conn.send({ t: 'team:joined', token: p.token, code: g.code });
    this.changed(g, team);
  }

  private teamRejoin(conn: Conn, tok: string): void {
    const ref = this.tokens.get(String(tok ?? ''));
    const g = ref && this.games.get(ref.code);
    const team = g?.teams.find((t) => t.id === ref!.teamId);
    const p = team?.players.find((x) => x.id === ref!.playerId);
    if (!g || !team || !p) return conn.send({ t: 'team:invalid', reason: 'המשחק הקודם כבר לא קיים' });
    this.detach(conn);
    p.conns.add(conn);
    conn.ctx = { kind: 'player', code: g.code, teamId: team.id, playerId: p.id };
    g.lastActivity = this.now();
    conn.send({ t: 'team:joined', token: p.token, code: g.code });
    this.changed(g, team);
  }

  private teamLeave(conn: Conn, g: Game, team: Team, p: Player): void {
    team.players = team.players.filter((x) => x !== p);
    this.tokens.delete(p.token);
    for (const c of p.conns) c.ctx = undefined;
    if (team.players.length === 0 && g.status === 'lobby') {
      g.teams = g.teams.filter((t) => t !== team);
      this.addFeed(g, `קבוצת "${team.name}" עזבה`, 'info');
    }
    conn.send({ t: 'team:invalid', reason: 'יצאתם מהמשחק' });
    this.changed(g, team);
  }

  /** ניתוק החיבור מכל הקשר קודם (למשל טלפון שעבר ממשחק למשחק) */
  private detach(conn: Conn): void {
    if (conn.ctx) this.disconnect(conn);
    conn.ctx = undefined;
  }

  // ═══════════ פעולות במשחק ═══════════

  private room(g: Game, t: Team): Room {
    return g.db.rooms[t.roomIndex]!;
  }

  private key(t: Team, id: string): string {
    return `${t.roomIndex}:${id}`;
  }

  private isChallengeLocked(room: Room, t: Team, chId: string): boolean {
    const unlockers = room.objects.filter((o) => o.reveal.kind === 'unlock' && o.reveal.challengeId === chId);
    return unlockers.length > 0 && !unlockers.some((o) => t.opened.has(this.key(t, o.id)));
  }

  private lockoutLeft(t: Team, target: string): number {
    const until = t.lockouts.get(this.key(t, target));
    return until ? Math.max(0, until - this.now()) : 0;
  }

  private inspect(conn: Conn, g: Game, t: Team, p: Player, objectId: string): void {
    const room = this.room(g, t);
    const obj = room.objects.find((o) => o.id === objectId);
    if (!obj) return conn.send({ t: 'error', msg: 'החפץ לא נמצא' });
    const k = this.key(t, obj.id);
    if (t.opened.has(k)) return;
    t.opened.add(k);
    this.fx(t, 'opened', obj.id, p.name);
    this.changed(g, t);
  }

  private answer(conn: Conn, g: Game, t: Team, p: Player, chId: string, answer: unknown): void {
    const room = this.room(g, t);
    const ch = room.challenges.find((c) => c.id === chId);
    if (!ch) return conn.send({ t: 'error', msg: 'האתגר לא נמצא' });
    if (this.isChallengeLocked(room, t, ch.id)) return conn.send({ t: 'error', msg: 'האתגר עדיין נעול. חפשו אותו בחדר' });
    const k = this.key(t, ch.id);
    if (t.solved.has(k)) return;
    if (this.lockoutLeft(t, ch.id) > 0) return conn.send({ t: 'error', msg: 'חכו רגע, האתגר נעול אחרי טעות' });

    let ok = false;
    if (ch.type === 'trivia') ok = Number(answer) === ch.correctIndex;
    else ok = typeof answer === 'string' && answer.length <= 200 && answerMatches(answer, ch.answers ?? []);

    if (!ok) {
      t.lockouts.set(k, this.now() + WRONG_LOCKOUT_MS);
      this.fx(t, 'wrong', ch.id, p.name);
      return this.changed(g, t);
    }
    t.solved.add(k);
    t.totalSolved++;
    t.lockouts.delete(k);
    this.fx(t, 'solved', ch.id, p.name);
    this.addFeed(g, `✅ "${t.name}" פתרו את "${ch.title}" בחדר ${t.roomIndex + 1}`, 'solve');
    this.changed(g, t);
  }

  private tryLock(conn: Conn, g: Game, t: Team, p: Player, code0: string): void {
    const room = this.room(g, t);
    if (!this.allSolved(room, t)) return conn.send({ t: 'error', msg: 'קודם פתרו את כל האתגרים בחדר' });
    if (this.lockoutLeft(t, LOCK_TARGET) > 0) return conn.send({ t: 'error', msg: 'המנעול נעול לכמה שניות אחרי טעות' });
    const code = String(code0 ?? '').replace(/\D/g, '').slice(0, 10);
    const k = this.key(t, LOCK_TARGET);
    if (code !== room.lock.code) {
      t.lockouts.set(k, this.now() + WRONG_LOCKOUT_MS);
      this.fx(t, 'wrong', LOCK_TARGET, p.name);
      return this.changed(g, t);
    }
    const elapsed = this.elapsed(g);
    this.addFeed(g, `🚪 "${t.name}" פתחו את ${room.lock.label} בחדר ${t.roomIndex + 1}!`, 'door');
    if (t.roomIndex >= g.db.rooms.length - 1) {
      t.finishMs = elapsed;
      this.fx(t, 'finished', LOCK_TARGET, p.name);
      this.addFeed(g, `🏆 "${t.name}" ברחו! זמן: ${fmtTime(elapsed + t.penaltyMs)}`, 'finish');
      if (g.teams.every((x) => x.finishMs !== undefined)) {
        this.addFeed(g, '🎉 כל הקבוצות ברחו!', 'info');
        return this.endGame(g);
      }
    } else {
      t.roomIndex++;
      this.fx(t, 'door', LOCK_TARGET, p.name);
    }
    this.changed(g, t);
  }

  private useHint(conn: Conn, g: Game, t: Team, p: Player, target: string): void {
    const room = this.room(g, t);
    const isLock = target === LOCK_TARGET;
    if (!isLock) {
      const ch = room.challenges.find((c) => c.id === target);
      if (!ch) return conn.send({ t: 'error', msg: 'האתגר לא נמצא' });
      if (this.isChallengeLocked(room, t, ch.id)) return conn.send({ t: 'error', msg: 'האתגר עדיין נעול' });
      if (t.solved.has(this.key(t, ch.id))) return;
    }
    const k = this.key(t, target);
    if (t.hintsUsed.has(k)) return this.changed(g, t);
    if (t.hintsUsed.size >= g.settings.hintsPerTeam) return conn.send({ t: 'error', msg: 'נגמרו לכם הרמזים' });
    t.hintsUsed.add(k);
    t.penaltyMs += g.settings.hintPenaltyMin * 60_000;
    this.fx(t, 'hint', target, p.name);
    this.addFeed(g, `💡 "${t.name}" השתמשו ברמז (+${g.settings.hintPenaltyMin} דק')`, 'hint');
    this.changed(g, t);
  }

  private allSolved(room: Room, t: Team): boolean {
    return room.challenges.every((c) => t.solved.has(this.key(t, c.id)));
  }

  // ═══════════ תצוגות ═══════════

  ranking(g: Game): Team[] {
    return [...g.teams].sort((a, b) => {
      const af = a.finishMs !== undefined;
      const bf = b.finishMs !== undefined;
      if (af && bf) return a.finishMs! + a.penaltyMs - (b.finishMs! + b.penaltyMs);
      if (af !== bf) return af ? -1 : 1;
      if (a.roomIndex !== b.roomIndex) return b.roomIndex - a.roomIndex;
      const as = this.solvedInRoom(g, a);
      const bs = this.solvedInRoom(g, b);
      if (as !== bs) return bs - as;
      return a.penaltyMs - b.penaltyMs;
    });
  }

  private solvedInRoom(g: Game, t: Team): number {
    const room = g.db.rooms[t.roomIndex];
    if (!room) return 0;
    if (t.finishMs !== undefined) return room.challenges.length;
    return room.challenges.filter((c) => t.solved.has(this.key(t, c.id))).length;
  }

  hostView(g: Game): HostView {
    const ranked = this.ranking(g);
    const teams: BoardTeam[] = ranked.map((t, i) => {
      const room = g.db.rooms[t.roomIndex]!;
      return {
        id: t.id,
        name: t.name,
        place: i + 1,
        players: t.players.length,
        online: t.players.filter((p) => p.conns.size > 0).length,
        roomIndex: t.roomIndex,
        roomCount: g.db.rooms.length,
        solvedInRoom: this.solvedInRoom(g, t),
        totalInRoom: room.challenges.length,
        hintsUsed: t.hintsUsed.size,
        penaltyMs: t.penaltyMs,
        finished: t.finishMs !== undefined,
        finishMs: t.finishMs,
        scoreMs: t.finishMs !== undefined ? t.finishMs + t.penaltyMs : undefined,
      };
    });
    return {
      code: g.code,
      status: g.status,
      elapsedMs: this.elapsed(g),
      durationMs: g.settings.durationMin * 60_000,
      settings: g.settings,
      roomNames: g.db.rooms.map((r) => r.name),
      teams,
      feed: g.feed.slice(0, 40),
    };
  }

  teamView(g: Game, t: Team, p: Player): TeamView {
    const ranked = this.ranking(g);
    const view: TeamView = {
      game: {
        code: g.code,
        status: g.status,
        elapsedMs: this.elapsed(g),
        durationMs: g.settings.durationMin * 60_000,
        settings: g.settings,
      },
      team: {
        id: t.id,
        name: t.name,
        me: p.name,
        players: t.players.map((x) => ({ name: x.name, online: x.conns.size > 0 })),
        roomIndex: t.roomIndex,
        roomCount: g.db.rooms.length,
        hintsLeft: Math.max(0, g.settings.hintsPerTeam - t.hintsUsed.size),
        penaltyMs: t.penaltyMs,
        finished: t.finishMs !== undefined,
        finishMs: t.finishMs,
        place: g.status === 'ended' || t.finishMs !== undefined ? ranked.indexOf(t) + 1 : undefined,
        teamCount: g.teams.length,
      },
      room: null,
    };
    if (g.status === 'lobby') return view;

    const room = this.room(g, t);
    const digits: CollectedDigit[] = [];
    const objects: PublicObject[] = room.objects.map((o) => {
      const opened = t.opened.has(this.key(t, o.id));
      const po: PublicObject = { id: o.id, label: o.label, icon: o.icon, x: o.x, y: o.y, w: o.w, h: o.h, opened };
      if (opened) {
        po.reveal = { kind: o.reveal.kind, text: o.reveal.text };
        if (o.reveal.kind === 'unlock') po.reveal.challengeId = o.reveal.challengeId;
        if (o.reveal.kind === 'digit' && o.reveal.digit) {
          po.reveal.digit = o.reveal.digit;
          po.reveal.color = o.reveal.color;
          digits.push({ digit: o.reveal.digit, color: o.reveal.color, source: o.label });
        }
      }
      return po;
    });
    const challenges: PublicChallenge[] = room.challenges.map((c) => {
      const locked = this.isChallengeLocked(room, t, c.id);
      const solved = t.solved.has(this.key(t, c.id));
      const pc: PublicChallenge = {
        id: c.id,
        type: c.type,
        title: c.title,
        locked,
        solved,
        lockoutMs: this.lockoutLeft(t, c.id),
      };
      if (!locked) {
        pc.prompt = c.prompt;
        if (c.type === 'trivia') pc.options = c.options;
      }
      if (solved) {
        pc.reward = c.reward;
        if (c.reward.digit) digits.push({ digit: c.reward.digit, color: c.reward.color, source: c.title });
      }
      if (t.hintsUsed.has(this.key(t, c.id))) pc.hint = c.hint;
      return pc;
    });
    view.room = {
      index: t.roomIndex,
      id: room.id,
      name: room.name,
      intro: room.intro,
      theme: room.theme,
      objects,
      challenges,
      digits,
      lock: {
        label: room.lock.label,
        length: room.lock.code.length,
        available: this.allSolved(room, t),
        hint: t.hintsUsed.has(this.key(t, LOCK_TARGET)) ? room.lock.hint : undefined,
        lockoutMs: this.lockoutLeft(t, LOCK_TARGET),
      },
    };
    return view;
  }

  // ═══════════ שליחה ═══════════

  private allConns(g: Game): Conn[] {
    const out = [...g.hosts];
    for (const t of g.teams) for (const p of t.players) out.push(...p.conns);
    return out;
  }

  private sendHost(g: Game): void {
    if (g.hosts.size === 0) return;
    const msg: ServerMsg = { t: 'host:view', view: this.hostView(g) };
    for (const c of g.hosts) c.send(msg);
  }

  private sendTeam(g: Game, t: Team): void {
    for (const p of t.players) {
      if (p.conns.size === 0) continue;
      const msg: ServerMsg = { t: 'team:view', view: this.teamView(g, t, p) };
      for (const c of p.conns) c.send(msg);
    }
  }

  /** שינוי במצב: שולחים תצוגה מעודכנת לקבוצה (או לכולן) ולמנחה */
  private changed(g: Game, t?: Team): void {
    g.lastActivity = this.now();
    // הדירוג משתנה לכולם כשקבוצה מסיימת, ולכן במצב סיום שולחים לכולן
    if (t && g.status !== 'ended') this.sendTeam(g, t);
    else for (const x of g.teams) this.sendTeam(g, x);
    this.sendHost(g);
  }

  private fx(t: Team, kind: FxKind, target: string, by: string): void {
    const msg: ServerMsg = { t: 'fx', kind, target, by };
    for (const p of t.players) for (const c of p.conns) c.send(msg);
  }

  private addFeed(g: Game, text: string, kind: FeedItem['kind']): void {
    g.feed.unshift({ id: ++g.feedSeq, atMs: this.elapsed(g), text, kind });
    if (g.feed.length > 80) g.feed.length = 80;
  }
}
