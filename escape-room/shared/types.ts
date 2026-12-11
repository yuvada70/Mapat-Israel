// ─────────────────────────────────────────────────────────────
//  טיפוסים משותפים לשרת וללקוח
//  1. מבנה מאגר החידות (puzzles.json)
//  2. "תצוגות" שהשרת שולח ללקוחות (בלי תשובות!)
//  3. הודעות WebSocket
// ─────────────────────────────────────────────────────────────

// ═══════════ 1. מאגר החידות ═══════════

export type Theme = 'office' | 'lab' | 'vault';

export const THEMES: Record<Theme, string> = {
  office: 'משרד',
  lab: 'מעבדה',
  vault: 'כספת',
};

/** סוגי החפצים שאפשר לצייר בסצנה (ראו client/src/scene.ts) */
export type IconName =
  | 'desk' | 'drawers' | 'board' | 'computer' | 'plant'
  | 'tubes' | 'whiteboard' | 'microscope' | 'cabinet' | 'flask'
  | 'painting' | 'rug' | 'clock' | 'bookshelf' | 'lamp'
  | 'safe' | 'box';

export const ICONS: Record<IconName, string> = {
  desk: 'שולחן',
  drawers: 'מגירות',
  board: 'לוח מודעות',
  computer: 'מחשב',
  plant: 'עציץ',
  tubes: 'מבחנות',
  whiteboard: 'לוח מחיק',
  microscope: 'מיקרוסקופ',
  cabinet: 'ארון',
  flask: 'בקבוק מעבדה',
  painting: 'תמונה',
  rug: 'שטיח',
  clock: 'שעון',
  bookshelf: 'כוננית ספרים',
  lamp: 'מנורה',
  safe: 'כספת קטנה',
  box: 'קופסה',
};

export type ColorName =
  | 'red' | 'yellow' | 'green' | 'blue' | 'purple'
  | 'orange' | 'teal' | 'pink' | 'white';

export const COLORS: Record<ColorName, { label: string; hex: string }> = {
  red: { label: 'אדום', hex: '#ef4444' },
  yellow: { label: 'צהוב', hex: '#facc15' },
  green: { label: 'ירוק', hex: '#22c55e' },
  blue: { label: 'כחול', hex: '#3b82f6' },
  purple: { label: 'סגול', hex: '#a855f7' },
  orange: { label: 'כתום', hex: '#f97316' },
  teal: { label: 'טורקיז', hex: '#14b8a6' },
  pink: { label: 'ורוד', hex: '#ec4899' },
  white: { label: 'לבן', hex: '#f1f5f9' },
};

/** מה מקבלים כשפותרים אתגר: ספרה צבועה ו/או פתק */
export interface Reward {
  digit?: string;
  color?: ColorName;
  note?: string;
}

/** מה קורה כשלוחצים על חפץ בסצנה */
export interface ObjectReveal {
  /** note = פתק / רמז, digit = ספרה לקוד, unlock = פותח אתגר נעול */
  kind: 'note' | 'digit' | 'unlock';
  text: string;
  digit?: string;
  color?: ColorName;
  /** רק כש-kind = unlock: מזהה האתגר שנפתח */
  challengeId?: string;
}

/** חפץ בסצנה. המיקום והגודל ביחידות של תיבת התצוגה 100×64 */
export interface SceneObject {
  id: string;
  label: string;
  icon: IconName;
  x: number;
  y: number;
  w: number;
  h: number;
  reveal: ObjectReveal;
}

export type ChallengeType = 'trivia' | 'riddle';

export interface Challenge {
  id: string;
  type: ChallengeType;
  title: string;
  prompt: string;
  /** טריוויה: אפשרויות התשובה */
  options?: string[];
  /** טריוויה: אינדקס התשובה הנכונה (מתחיל מ-0) */
  correctIndex?: number;
  /** חידת היגיון/מילים: כל התשובות שנחשבות נכונות */
  answers?: string[];
  hint: string;
  reward: Reward;
}

/** מנעול דלת היציאה */
export interface ExitLock {
  /** איך קוראים לו בפיד, למשל "דלת המשרד" */
  label: string;
  /** הקוד הנכון – ספרות בלבד */
  code: string;
  /** הרמז שמקבלים בלחיצה על "רמז" במנעול */
  hint: string;
}

export interface Room {
  id: string;
  name: string;
  intro: string;
  theme: Theme;
  objects: SceneObject[];
  challenges: Challenge[];
  lock: ExitLock;
}

export interface PuzzleDb {
  version: 1;
  rooms: Room[];
}

// ═══════════ 2. הגדרות ותצוגות ═══════════

export interface GameSettings {
  durationMin: number;
  hintsPerTeam: number;
  hintPenaltyMin: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  durationMin: 45,
  hintsPerTeam: 3,
  hintPenaltyMin: 2,
};

export const WRONG_LOCKOUT_MS = 10_000;
export const LOCK_TARGET = '__lock';

export type GameStatus = 'lobby' | 'running' | 'paused' | 'ended';

export interface PublicObject {
  id: string;
  label: string;
  icon: IconName;
  x: number;
  y: number;
  w: number;
  h: number;
  opened: boolean;
  /** נשלח רק אחרי שהחפץ נפתח */
  reveal?: { kind: ObjectReveal['kind']; text: string; digit?: string; color?: ColorName; challengeId?: string };
}

export interface PublicChallenge {
  id: string;
  type: ChallengeType;
  title: string;
  locked: boolean;
  /** לא נשלח כשהאתגר נעול */
  prompt?: string;
  options?: string[];
  solved: boolean;
  /** נשלח רק אחרי פתרון */
  reward?: Reward;
  /** נשלח רק אחרי ניצול רמז */
  hint?: string;
  /** כמה מילישניות נשארו לנעילה אחרי טעות (0 = פתוח) */
  lockoutMs: number;
}

export interface CollectedDigit {
  digit: string;
  color?: ColorName;
  source: string;
}

export interface TeamRoomView {
  index: number;
  id: string;
  name: string;
  intro: string;
  theme: Theme;
  objects: PublicObject[];
  challenges: PublicChallenge[];
  digits: CollectedDigit[];
  lock: {
    label: string;
    length: number;
    available: boolean;
    hint?: string;
    lockoutMs: number;
  };
}

export interface TeamView {
  game: {
    code: string;
    status: GameStatus;
    elapsedMs: number;
    durationMs: number;
    settings: GameSettings;
  };
  team: {
    id: string;
    name: string;
    me: string;
    players: { name: string; online: boolean }[];
    roomIndex: number;
    roomCount: number;
    hintsLeft: number;
    penaltyMs: number;
    finished: boolean;
    finishMs?: number;
    place?: number;
    teamCount: number;
  };
  room: TeamRoomView | null;
}

export interface BoardTeam {
  id: string;
  name: string;
  place: number;
  players: number;
  online: number;
  roomIndex: number;
  roomCount: number;
  solvedInRoom: number;
  totalInRoom: number;
  hintsUsed: number;
  penaltyMs: number;
  finished: boolean;
  finishMs?: number;
  /** זמן סופי = זמן יציאה + עונשים (רק לקבוצות שסיימו) */
  scoreMs?: number;
}

export interface FeedItem {
  id: number;
  atMs: number;
  text: string;
  kind: 'info' | 'solve' | 'door' | 'hint' | 'finish';
}

export interface HostView {
  code: string;
  status: GameStatus;
  elapsedMs: number;
  durationMs: number;
  settings: GameSettings;
  roomNames: string[];
  teams: BoardTeam[];
  feed: FeedItem[];
}

// ═══════════ 3. הודעות WebSocket ═══════════

export type ClientMsg =
  | { t: 'host:create' }
  | { t: 'host:resume'; code: string; hostToken: string }
  | { t: 'host:settings'; settings: GameSettings }
  | { t: 'host:start' }
  | { t: 'host:pause' }
  | { t: 'host:unpause' }
  | { t: 'host:end' }
  | { t: 'team:join'; code: string; teamName: string; playerName: string }
  | { t: 'team:rejoin'; token: string }
  | { t: 'team:leave' }
  | { t: 'act:inspect'; objectId: string }
  | { t: 'act:answer'; challengeId: string; answer: string | number }
  | { t: 'act:lock'; code: string }
  | { t: 'act:hint'; target: string }
  | { t: 'ping' };

export type FxKind = 'solved' | 'wrong' | 'opened' | 'door' | 'finished' | 'hint';

export type ServerMsg =
  | { t: 'host:created'; code: string; hostToken: string }
  | { t: 'host:invalid' }
  | { t: 'host:view'; view: HostView }
  | { t: 'team:joined'; token: string; code: string }
  | { t: 'team:invalid'; reason: string }
  | { t: 'team:view'; view: TeamView }
  | { t: 'tick'; status: GameStatus; elapsedMs: number }
  | { t: 'fx'; kind: FxKind; target?: string; by?: string }
  | { t: 'error'; msg: string }
  | { t: 'pong' };
