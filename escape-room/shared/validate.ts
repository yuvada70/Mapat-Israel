// בדיקת תקינות של מאגר חידות (בשרת לפני שמירה, ובמסך המנהל לפני ייצוא)
import {
  COLORS, ICONS, THEMES,
  type Challenge, type ColorName, type IconName, type PuzzleDb, type Room,
  type SceneObject, type Theme,
} from './types';

const str = (v: unknown, max = 2000): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const num = (v: unknown, min: number, max: number, def: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
};

const color = (v: unknown): ColorName | undefined =>
  typeof v === 'string' && v in COLORS ? (v as ColorName) : undefined;

const digit = (v: unknown): string | undefined => {
  const s = str(v, 1);
  return /^\d$/.test(s) ? s : undefined;
};

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  db?: PuzzleDb;
}

/** מקבל JSON כלשהו, מחזיר מאגר מנוקה + רשימת שגיאות בעברית */
export function validateDb(input: unknown): ValidationResult {
  const errors: string[] = [];
  const raw = input as { rooms?: unknown };
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rooms)) {
    return { ok: false, errors: ['הקובץ חייב להכיל שדה rooms שהוא רשימה'] };
  }
  if (raw.rooms.length < 1 || raw.rooms.length > 10) {
    errors.push('צריך בין חדר אחד ל-10 חדרים');
  }

  const roomIds = new Set<string>();
  const rooms: Room[] = (raw.rooms as unknown[]).slice(0, 10).map((r0, ri) => {
    const r = (r0 ?? {}) as Record<string, unknown>;
    const where = `חדר ${ri + 1}`;
    const id = str(r.id, 40) || `room${ri + 1}`;
    if (roomIds.has(id)) errors.push(`${where}: המזהה "${id}" כפול`);
    roomIds.add(id);
    const name = str(r.name, 60);
    if (!name) errors.push(`${where}: חסר שם`);
    const theme: Theme = typeof r.theme === 'string' && r.theme in THEMES ? (r.theme as Theme) : 'office';

    // אתגרים
    const chIds = new Set<string>();
    const challenges: Challenge[] = (Array.isArray(r.challenges) ? r.challenges : []).slice(0, 20).map((c0, ci) => {
      const c = (c0 ?? {}) as Record<string, unknown>;
      const cw = `${where}, אתגר ${ci + 1}`;
      const cid = str(c.id, 40) || `c${ci + 1}`;
      if (chIds.has(cid)) errors.push(`${cw}: המזהה "${cid}" כפול`);
      chIds.add(cid);
      const type = c.type === 'riddle' ? 'riddle' : 'trivia';
      const prompt = str(c.prompt);
      if (!prompt) errors.push(`${cw}: חסר טקסט שאלה`);
      const rw = (c.reward ?? {}) as Record<string, unknown>;
      const reward = { digit: digit(rw.digit), color: color(rw.color), note: str(rw.note) || undefined };
      if (!reward.digit && !reward.note) errors.push(`${cw}: צריך ספרה או פתק כפרס`);
      const ch: Challenge = {
        id: cid,
        type,
        title: str(c.title, 60) || (type === 'trivia' ? 'שאלת טריוויה' : 'חידה'),
        prompt,
        hint: str(c.hint),
        reward,
      };
      if (!ch.hint) errors.push(`${cw}: חסר רמז`);
      if (type === 'trivia') {
        const opts = (Array.isArray(c.options) ? c.options : []).map((o) => str(o, 200)).filter(Boolean).slice(0, 6);
        if (opts.length < 2) errors.push(`${cw}: צריך לפחות 2 אפשרויות`);
        const ci2 = Number(c.correctIndex);
        if (!Number.isInteger(ci2) || ci2 < 0 || ci2 >= opts.length) errors.push(`${cw}: לא סומנה תשובה נכונה`);
        ch.options = opts;
        ch.correctIndex = Number.isInteger(ci2) ? ci2 : 0;
      } else {
        const ans = (Array.isArray(c.answers) ? c.answers : []).map((a) => str(a, 200)).filter(Boolean).slice(0, 20);
        if (ans.length < 1) errors.push(`${cw}: צריך לפחות תשובה נכונה אחת`);
        ch.answers = ans;
      }
      return ch;
    });

    // חפצים
    const objIds = new Set<string>();
    const objects: SceneObject[] = (Array.isArray(r.objects) ? r.objects : []).slice(0, 12).map((o0, oi) => {
      const o = (o0 ?? {}) as Record<string, unknown>;
      const ow = `${where}, חפץ ${oi + 1}`;
      const oid = str(o.id, 40) || `o${oi + 1}`;
      if (objIds.has(oid) || oid === '__door') errors.push(`${ow}: המזהה "${oid}" כפול`);
      objIds.add(oid);
      const rv = (o.reveal ?? {}) as Record<string, unknown>;
      const kind = rv.kind === 'digit' || rv.kind === 'unlock' ? rv.kind : 'note';
      const reveal: SceneObject['reveal'] = { kind, text: str(rv.text) };
      if (!reveal.text) errors.push(`${ow}: חסר טקסט שנחשף`);
      if (kind === 'digit') {
        reveal.digit = digit(rv.digit);
        reveal.color = color(rv.color);
        if (!reveal.digit) errors.push(`${ow}: חסרה ספרה`);
      }
      if (kind === 'unlock') {
        reveal.challengeId = str(rv.challengeId, 40);
        if (!chIds.has(reveal.challengeId)) errors.push(`${ow}: האתגר "${reveal.challengeId}" לא קיים בחדר`);
      }
      return {
        id: oid,
        label: str(o.label, 40) || 'חפץ',
        icon: typeof o.icon === 'string' && o.icon in ICONS ? (o.icon as IconName) : 'box',
        x: num(o.x, 0, 95, 40),
        y: num(o.y, 0, 60, 30),
        w: num(o.w, 4, 60, 12),
        h: num(o.h, 4, 60, 12),
        reveal,
      };
    });

    const l = (r.lock ?? {}) as Record<string, unknown>;
    const code = str(l.code, 8).replace(/\D/g, '');
    if (code.length < 3 || code.length > 6) errors.push(`${where}: קוד הדלת חייב להיות 3–6 ספרות`);
    if (challenges.length === 0) errors.push(`${where}: אין אף אתגר`);

    return {
      id,
      name,
      intro: str(r.intro),
      theme,
      objects,
      challenges,
      lock: { label: str(l.label, 40) || 'הדלת', code, hint: str(l.hint) },
    };
  });

  return { ok: errors.length === 0, errors, db: { version: 1, rooms } };
}
