// טעינת מאגר החידות מהקובץ, והחלפה זמנית שלו (נשמר בזיכרון עד הפעלה מחדש)
import { readFileSync } from 'node:fs';
import { validateDb } from '../shared/validate';
import type { PuzzleDb } from '../shared/types';

export class PuzzleStore {
  private db: PuzzleDb;
  /** האם המאגר הנוכחי הוא החלפה זמנית ולא הקובץ */
  temporary = false;

  constructor(private file: string) {
    this.db = this.loadFile();
  }

  private loadFile(): PuzzleDb {
    const raw = JSON.parse(readFileSync(this.file, 'utf8'));
    const res = validateDb(raw);
    if (!res.db) throw new Error(`puzzles.json לא תקין: ${res.errors.join('; ')}`);
    if (!res.ok) console.warn('אזהרות במאגר החידות:\n' + res.errors.join('\n'));
    return res.db;
  }

  get(): PuzzleDb {
    return this.db;
  }

  /** מחליף את המאגר בזיכרון. מחזיר רשימת שגיאות (ריקה = הצליח) */
  replace(input: unknown): string[] {
    const res = validateDb(input);
    if (!res.ok || !res.db) return res.errors;
    this.db = res.db;
    this.temporary = true;
    return [];
  }

  resetToFile(): void {
    this.db = this.loadFile();
    this.temporary = false;
  }
}
