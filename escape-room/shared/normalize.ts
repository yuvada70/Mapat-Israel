// נרמול תשובות חופשיות בעברית: ניקוד, גרשיים, רווחים ואותיות סופיות

const FINALS: Record<string, string> = {
  'ך': 'כ',
  'ם': 'מ',
  'ן': 'נ',
  'ף': 'פ',
  'ץ': 'צ',
};

export function normalizeAnswer(input: string): string {
  return String(input ?? '')
    .normalize('NFC')
    .toLowerCase()
    // מקף עברי ומקפים למיניהם הופכים לרווח
    .replace(/[־\-–—_/\\]/g, ' ')
    // ניקוד וטעמים
    .replace(/[֑-ׇ]/g, '')
    // גרש, גרשיים, מרכאות ואפוסטרופים
    .replace(/["'`׳״“”‘’„]/g, '')
    // סימני פיסוק
    .replace(/[.,!?;:()[\]{}…]/g, '')
    // אותיות סופיות → רגילות
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .replace(/\s+/g, ' ')
    .trim();
}

function variants(s: string): string[] {
  const n = normalizeAnswer(s);
  const out = new Set<string>([n, n.replace(/ /g, '')]);
  // "המקלדת" ו"מקלדת" נחשבות אותה תשובה
  for (const v of [...out]) {
    if (v.startsWith('ה') && v.length > 2) out.add(v.slice(1));
  }
  return [...out].filter(Boolean);
}

export function answerMatches(input: string, answers: string[]): boolean {
  const mine = variants(input);
  if (mine.length === 0) return false;
  return answers.some((a) => {
    const theirs = variants(a);
    return mine.some((m) => theirs.includes(m));
  });
}
