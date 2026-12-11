// ─────────────────────────────────────────────────────────────
//  ציור הסצנות ב-SVG: רקע לכל נושא, דלת, וחפצים לחיצים.
//  כל חפץ מצויר בתיבה של 100×100 ומוקטן למיקום שלו בסצנה.
//  תיבת התצוגה של הסצנה: 100×64 (קיר 0–44, רצפה 44–64).
// ─────────────────────────────────────────────────────────────
import type { IconName, Theme } from '../../shared/types';
import { esc } from './dom';

export const VIEW_W = 100;
export const VIEW_H = 64;

export interface SceneObj {
  id: string;
  label: string;
  icon: IconName;
  x: number;
  y: number;
  w: number;
  h: number;
  opened?: boolean;
}

// ═══════════ חפצים (כל אחד בתיבה 0..100) ═══════════

const ICON_SVG: Record<IconName, string> = {
  desk: `
    <rect x="0" y="8" width="100" height="12" rx="2" fill="#8b5a2b"/>
    <rect x="0" y="8" width="100" height="4" rx="2" fill="#a86f3c"/>
    <rect x="5" y="20" width="7" height="80" fill="#5e3a1b"/>
    <rect x="88" y="20" width="7" height="80" fill="#5e3a1b"/>
    <g class="mv"><rect x="30" y="20" width="40" height="16" fill="#7a4c25" stroke="#4a2c12" stroke-width="1"/>
    <rect x="45" y="26" width="10" height="3" rx="1.5" fill="#e0b07a"/></g>
    <rect x="80" y="-2" width="9" height="10" rx="2" fill="#e5e7eb"/>
    <path d="M89 1 q5 3 0 6" stroke="#e5e7eb" stroke-width="1.6" fill="none"/>
    <rect x="12" y="2" width="20" height="6" fill="#f8fafc" transform="rotate(-4 22 5)"/>
    <rect class="reveal-on" x="40" y="10.5" width="12" height="4" fill="#fde047"/>`,
  drawers: `
    <rect x="2" y="2" width="96" height="96" rx="3" fill="#475569"/>
    <rect x="2" y="2" width="96" height="6" rx="3" fill="#64748b"/>
    <rect x="9" y="38" width="82" height="25" rx="2" fill="#3b4a5e"/>
    <rect x="44" y="48" width="12" height="4" rx="2" fill="#cbd5e1"/>
    <rect x="9" y="68" width="82" height="25" rx="2" fill="#3b4a5e"/>
    <rect x="44" y="78" width="12" height="4" rx="2" fill="#cbd5e1"/>
    <rect x="12" y="11" width="76" height="22" fill="#111827"/>
    <g class="mv"><rect x="9" y="9" width="82" height="25" rx="2" fill="#3b4a5e" stroke="#1e293b"/>
    <rect x="44" y="19" width="12" height="4" rx="2" fill="#cbd5e1"/></g>
    <rect class="reveal-on" x="30" y="12" width="20" height="10" fill="#fef3c7"/>`,
  board: `
    <rect x="0" y="0" width="100" height="100" rx="3" fill="#6b4423"/>
    <rect x="6" y="6" width="88" height="88" fill="#c8a165"/>
    <rect x="12" y="14" width="22" height="24" fill="#fde68a" transform="rotate(-6 23 26)"/>
    <rect x="42" y="12" width="26" height="30" fill="#f8fafc" transform="rotate(4 55 27)"/>
    <rect x="72" y="18" width="18" height="20" fill="#bbf7d0"/>
    <rect x="16" y="52" width="28" height="26" fill="#fecaca" transform="rotate(3 30 65)"/>
    <line x1="46" y1="20" x2="64" y2="20" stroke="#94a3b8" stroke-width="2"/>
    <line x1="46" y1="27" x2="62" y2="27" stroke="#94a3b8" stroke-width="2"/>
    <g class="mv"><rect x="54" y="52" width="32" height="22" fill="#f1f5f9" stroke="#94a3b8"/>
    <path d="M54 52 L70 65 L86 52" fill="none" stroke="#94a3b8" stroke-width="1.5"/></g>
    <circle cx="23" cy="15" r="2.5" fill="#ef4444"/><circle cx="55" cy="13" r="2.5" fill="#3b82f6"/>
    <circle cx="81" cy="19" r="2.5" fill="#22c55e"/><circle cx="30" cy="53" r="2.5" fill="#eab308"/>
    <circle cx="70" cy="53" r="2.5" fill="#ef4444"/>`,
  computer: `
    <rect x="4" y="2" width="92" height="66" rx="5" fill="#111827"/>
    <rect class="screen" x="10" y="8" width="80" height="54" rx="2" fill="#0e7490"/>
    <g class="screen-saver"><circle cx="30" cy="30" r="6" fill="#67e8f9" opacity=".7"/><circle cx="62" cy="42" r="4" fill="#a5f3fc" opacity=".6"/></g>
    <text class="reveal-on" x="50" y="40" font-size="12" text-anchor="middle" fill="#ecfeff" font-family="monospace">🎨=🔑</text>
    <rect x="42" y="68" width="16" height="14" fill="#374151"/>
    <rect x="26" y="82" width="48" height="6" rx="2" fill="#4b5563"/>
    <rect x="8" y="90" width="84" height="9" rx="2" fill="#1f2937"/>`,
  plant: `
    <g class="mv">
    <ellipse cx="50" cy="32" rx="16" ry="30" fill="#15803d"/>
    <ellipse cx="30" cy="42" rx="12" ry="24" fill="#16a34a" transform="rotate(-30 30 42)"/>
    <ellipse cx="70" cy="42" rx="12" ry="24" fill="#22c55e" transform="rotate(30 70 42)"/>
    <ellipse cx="50" cy="48" rx="10" ry="18" fill="#4ade80"/></g>
    <path d="M22 62 L78 62 L70 100 L30 100 Z" fill="#c2410c"/>
    <rect x="18" y="58" width="64" height="9" rx="2" fill="#ea580c"/>`,
  tubes: `
    <rect x="0" y="54" width="100" height="10" rx="2" fill="#64748b"/>
    <rect x="4" y="90" width="92" height="10" rx="2" fill="#475569"/>
    <rect x="6" y="60" width="4" height="32" fill="#475569"/><rect x="90" y="60" width="4" height="32" fill="#475569"/>
    <g class="mv">
    ${[['#14b8a6', 10], ['#ec4899', 32], ['#a855f7', 54], ['#f97316', 76]]
      .map(([c, x]) => `<rect x="${x}" y="6" width="14" height="80" rx="7" fill="rgba(226,232,240,.25)" stroke="#e2e8f0" stroke-width="1.5"/>
      <rect x="${Number(x) + 2}" y="40" width="10" height="44" rx="5" fill="${c}"/>`)
      .join('')}
    </g>`,
  whiteboard: `
    <rect x="0" y="0" width="100" height="88" rx="2" fill="#94a3b8"/>
    <rect x="4" y="4" width="92" height="80" fill="#f8fafc"/>
    <path d="M12 20 q10 -8 20 0 t20 0" stroke="#2563eb" stroke-width="2" fill="none" opacity=".55"/>
    <text x="12" y="42" font-size="10" fill="#475569" opacity=".6" font-family="serif">E = mc²</text>
    <text x="12" y="62" font-size="9" fill="#dc2626" opacity=".4" font-family="serif">H₂O + ? =</text>
    <path d="M60 50 l20 -20 M62 30 l18 18" stroke="#94a3b8" stroke-width="2" opacity=".5"/>
    <g class="reveal-on"><circle cx="74" cy="66" r="12" fill="none" stroke="#a855f7" stroke-width="3"/>
    <text x="74" y="71" font-size="14" font-weight="bold" text-anchor="middle" fill="#a855f7">3</text></g>
    <rect x="10" y="86" width="80" height="6" fill="#64748b"/>
    <rect x="20" y="84" width="10" height="3" fill="#a855f7"/><rect x="34" y="84" width="10" height="3" fill="#2563eb"/>`,
  microscope: `
    <rect x="14" y="88" width="72" height="12" rx="3" fill="#334155"/>
    <path d="M60 88 L60 40 Q60 24 44 24" stroke="#475569" stroke-width="10" fill="none"/>
    <g class="mv"><rect x="26" y="4" width="16" height="44" rx="4" fill="#cbd5e1" transform="rotate(-20 34 26)"/>
    <rect x="22" y="0" width="16" height="8" rx="2" fill="#1e293b" transform="rotate(-20 30 4)"/></g>
    <rect x="18" y="60" width="44" height="6" rx="2" fill="#64748b"/>
    <rect class="reveal-on" x="26" y="56" width="18" height="4" fill="#e0f2fe"/>
    <circle cx="66" cy="76" r="5" fill="#94a3b8"/>`,
  cabinet: `
    <rect x="0" y="0" width="100" height="100" rx="2" fill="#1e3a3f"/>
    <rect x="6" y="5" width="88" height="90" fill="#0f2427"/>
    <rect x="10" y="30" width="80" height="3" fill="#335155"/><rect x="10" y="62" width="80" height="3" fill="#335155"/>
    <rect class="reveal-on" x="20" y="20" width="26" height="10" fill="#fef9c3"/>
    <rect x="56" y="18" width="8" height="12" fill="#22c55e"/><rect x="66" y="50" width="10" height="12" fill="#f97316"/>
    <g class="mv door-l"><rect x="4" y="3" width="46" height="94" fill="#2d5c63" stroke="#0f2427"/>
    <rect x="40" y="44" width="4" height="12" rx="2" fill="#cbd5e1"/></g>
    <g class="mv door-r"><rect x="50" y="3" width="46" height="94" fill="#2d5c63" stroke="#0f2427"/>
    <rect x="56" y="44" width="4" height="12" rx="2" fill="#cbd5e1"/></g>
    <path d="M20 14 L32 14 L26 4 Z" fill="#facc15" opacity=".9"/>`,
  flask: `
    <path d="M38 4 L62 4 L62 34 L92 94 Q94 100 86 100 L14 100 Q6 100 8 94 L38 34 Z" fill="rgba(226,232,240,.22)" stroke="#e2e8f0" stroke-width="2"/>
    <path d="M24 64 L76 64 L90 94 Q92 98 86 98 L14 98 Q8 98 10 94 Z" fill="#4ade80" opacity=".85"/>
    <g class="bubbles"><circle cx="40" cy="80" r="4" fill="#bbf7d0"/><circle cx="58" cy="72" r="3" fill="#bbf7d0"/><circle cx="50" cy="88" r="2.5" fill="#bbf7d0"/></g>
    <rect x="34" y="0" width="32" height="6" rx="2" fill="#94a3b8"/>`,
  painting: `
    <g class="mv">
    <rect x="0" y="0" width="100" height="100" rx="2" fill="#b8860b"/>
    <rect x="7" y="7" width="86" height="86" fill="#1e3a5f"/>
    <circle cx="70" cy="30" r="10" fill="#fde68a"/>
    <path d="M7 80 L32 46 L52 70 L68 52 L93 82 L93 93 L7 93 Z" fill="#14532d"/>
    <path d="M7 93 L7 84 Q50 74 93 88 L93 93 Z" fill="#0f766e"/>
    </g>`,
  rug: `
    <g class="mv">
    <rect x="0" y="6" width="100" height="88" rx="6" fill="#7f1d1d"/>
    <rect x="6" y="14" width="88" height="72" rx="4" fill="none" stroke="#fbbf24" stroke-width="3"/>
    <path d="M50 22 L80 50 L50 78 L20 50 Z" fill="#b45309" stroke="#fbbf24" stroke-width="2"/>
    <circle cx="50" cy="50" r="8" fill="#fbbf24"/>
    </g>
    <text class="reveal-on" x="88" y="92" font-size="14" font-weight="bold" fill="#facc15">5</text>`,
  clock: `
    <circle cx="50" cy="50" r="48" fill="#78350f"/>
    <circle cx="50" cy="50" r="42" fill="#fef3c7"/>
    <circle cx="50" cy="14" r="5" fill="#22c55e"/>
    <circle cx="86" cy="50" r="5" fill="#ef4444"/>
    <circle cx="50" cy="86" r="5" fill="#3b82f6"/>
    <circle cx="14" cy="50" r="5" fill="#eab308"/>
    <line x1="50" y1="50" x2="74" y2="50" stroke="#1f2937" stroke-width="5" stroke-linecap="round"/>
    <line x1="50" y1="50" x2="50" y2="20" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>
    <circle cx="50" cy="50" r="4" fill="#1f2937"/>`,
  bookshelf: `
    <rect x="0" y="0" width="100" height="100" fill="#4a2c17"/>
    <rect x="5" y="3" width="90" height="94" fill="#2b190c"/>
    ${[3, 35, 67].map((y) => `<rect x="5" y="${y + 28}" width="90" height="4" fill="#5c3a1e"/>`).join('')}
    ${[
      [8, 10, '#b91c1c'], [17, 8, '#1d4ed8'], [26, 11, '#15803d'], [38, 9, '#a16207'], [64, 10, '#6d28d9'], [75, 8, '#be185d'], [84, 9, '#0f766e'],
    ].map(([x, w, c]) => `<rect x="${x}" y="8" width="${w}" height="23" fill="${c}"/>`).join('')}
    ${[
      [8, 12, '#0e7490'], [21, 9, '#9a3412'], [31, 10, '#4338ca'], [56, 11, '#166534'], [68, 9, '#b45309'], [78, 13, '#7f1d1d'],
    ].map(([x, w, c]) => `<rect x="${x}" y="40" width="${w}" height="23" fill="${c}"/>`).join('')}
    ${[
      [10, 9, '#1e40af'], [20, 13, '#854d0e'], [44, 10, '#065f46'], [56, 9, '#9d174d'], [70, 12, '#374151'],
    ].map(([x, w, c]) => `<rect x="${x}" y="72" width="${w}" height="23" fill="${c}"/>`).join('')}
    <g class="mv"><rect x="48" y="40" width="7" height="23" fill="#facc15"/></g>`,
  lamp: `
    <g class="glow"><ellipse cx="50" cy="38" rx="44" ry="26" fill="#fde68a" opacity=".18"/></g>
    <path d="M22 30 L78 30 L64 4 L36 4 Z" fill="#d97706"/>
    <rect x="47" y="30" width="6" height="62" fill="#78716c"/>
    <ellipse cx="50" cy="96" rx="22" ry="4" fill="#57534e"/>
    <text class="reveal-on" x="50" y="56" font-size="9" text-anchor="middle" fill="#fde68a">✶ ✶ ✶</text>`,
  safe: `
    <rect x="2" y="2" width="96" height="96" rx="6" fill="#4b5563"/>
    <rect x="10" y="10" width="80" height="80" rx="4" fill="#374151"/>
    <g class="mv"><circle cx="50" cy="50" r="20" fill="#9ca3af"/><circle cx="50" cy="50" r="12" fill="#4b5563"/>
    <line x1="50" y1="30" x2="50" y2="38" stroke="#f9fafb" stroke-width="3"/></g>
    <rect x="78" y="40" width="6" height="20" rx="2" fill="#d1d5db"/>`,
  box: `
    <rect x="6" y="30" width="88" height="68" fill="#b45309"/>
    <rect x="6" y="30" width="88" height="8" fill="#92400e"/>
    <g class="mv"><path d="M2 30 L50 18 L98 30 L50 40 Z" fill="#d97706"/></g>
    <rect x="44" y="30" width="12" height="68" fill="#fcd34d" opacity=".6"/>`,
};

export function iconSvg(icon: IconName): string {
  return ICON_SVG[icon] ?? ICON_SVG.box;
}

// ═══════════ רקעים ═══════════

function background(theme: Theme): string {
  const floorY = 44;
  if (theme === 'lab') {
    let tiles = '';
    for (let x = 0; x <= 100; x += 6) tiles += `<line x1="${x}" y1="0" x2="${x}" y2="${floorY}" stroke="#2c5a60" stroke-width=".25"/>`;
    for (let y = 0; y <= floorY; y += 6) tiles += `<line x1="0" y1="${y}" x2="100" y2="${y}" stroke="#2c5a60" stroke-width=".25"/>`;
    return `
      <rect width="100" height="${floorY}" fill="url(#wall-lab)"/>${tiles}
      <rect y="${floorY}" width="100" height="${VIEW_H - floorY}" fill="#1b2730"/>
      <path d="M0 ${floorY + 7} H100 M0 ${floorY + 14} H100" stroke="#24333e" stroke-width=".4"/>
      <rect x="45" y="40" width="40" height="3" fill="#94a3b8"/>
      <rect x="47" y="43" width="2" height="12" fill="#64748b"/><rect x="81" y="43" width="2" height="12" fill="#64748b"/>
      <g transform="translate(24 28)"><rect width="16" height="4" fill="#facc15"/>
      ${[0, 4, 8, 12].map((x) => `<path d="M${x} 4 L${x + 2} 0 L${x + 4} 0 L${x + 2} 4 Z" fill="#111827"/>`).join('')}</g>
      <circle cx="60" cy="3" r="1.4" fill="#ef4444" class="blink"/>`;
  }
  if (theme === 'vault') {
    return `
      <rect width="100" height="${floorY}" fill="url(#wall-vault)"/>
      <rect y="30" width="100" height="14" fill="#2a1418"/>
      ${[0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((x) => `<rect x="${x + 1}" y="32" width="8" height="10" fill="none" stroke="#4a2228" stroke-width=".4"/>`).join('')}
      <rect y="29" width="100" height="1.2" fill="#7c4a2d"/>
      <rect y="${floorY}" width="100" height="${VIEW_H - floorY}" fill="#2a201c"/>
      ${[0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96].map((x) => `<line x1="${x}" y1="${floorY}" x2="${x - 6}" y2="${VIEW_H}" stroke="#3a2c26" stroke-width=".3"/>`).join('')}`;
  }
  // office
  return `
    <rect width="100" height="${floorY}" fill="url(#wall-office)"/>
    <rect x="72" y="3" width="22" height="18" fill="#0f172a" stroke="#475569" stroke-width="1"/>
    <path d="M83 3 V21 M72 12 H94" stroke="#475569" stroke-width=".8"/>
    <circle cx="90" cy="7" r="1.2" fill="#f8fafc" opacity=".8"/><circle cx="76" cy="16" r=".6" fill="#f8fafc" opacity=".6"/>
    <rect y="${floorY - 1.5}" width="100" height="1.5" fill="#1e293b"/>
    <rect y="${floorY}" width="100" height="${VIEW_H - floorY}" fill="#3a281c"/>
    ${[0, 12, 24, 36, 48, 60, 72, 84, 96].map((x, i) => `<line x1="${x + (i % 2) * 4}" y1="${floorY}" x2="${x + (i % 2) * 4}" y2="${VIEW_H}" stroke="#2c1d13" stroke-width=".35"/>`).join('')}
    <path d="M0 ${floorY + 6} H100 M0 ${floorY + 13} H100" stroke="#2c1d13" stroke-width=".35"/>`;
}

function door(theme: Theme, ready: boolean): string {
  const ring = ready ? 'door-ready' : '';
  if (theme === 'vault') {
    return `<g class="door ${ring}" data-door="1" role="button" tabindex="0" aria-label="דלת הכספת">
      <circle cx="12" cy="27" r="11.5" fill="#6b7280" stroke="#374151" stroke-width="1"/>
      <circle cx="12" cy="27" r="8.5" fill="#9ca3af"/>
      <g class="vault-wheel"><circle cx="12" cy="27" r="3" fill="#4b5563"/>
      ${[0, 60, 120, 180, 240, 300].map((a) => `<line x1="12" y1="27" x2="${12 + 6.5 * Math.cos((a * Math.PI) / 180)}" y2="${27 + 6.5 * Math.sin((a * Math.PI) / 180)}" stroke="#374151" stroke-width="1.2"/>`).join('')}</g>
      <rect x="0" y="14" width="24" height="26" fill="transparent"/>
    </g>`;
  }
  const fill = theme === 'lab' ? '#64748b' : '#6b3f1f';
  const panel = theme === 'lab' ? '#475569' : '#56321a';
  return `<g class="door ${ring}" data-door="1" role="button" tabindex="0" aria-label="דלת היציאה">
    <rect x="4" y="10" width="16" height="34" fill="#111827"/>
    <rect x="5" y="11" width="14" height="33" fill="${fill}"/>
    <rect x="7" y="14" width="10" height="11" fill="${panel}"/><rect x="7" y="28" width="10" height="13" fill="${panel}"/>
    <rect x="15.5" y="25" width="2.4" height="5" rx=".6" fill="#1f2937"/>
    <circle cx="16.7" cy="26.6" r=".5" fill="#22c55e" class="${ready ? 'blink' : ''}"/>
    <circle cx="16.7" cy="28.4" r=".5" fill="#ef4444"/>
    <text x="12" y="8" font-size="2.6" text-anchor="middle" fill="#fca5a5" font-weight="bold">יציאה</text>
  </g>`;
}

// ═══════════ הרכבה ═══════════

export function sceneSvg(theme: Theme, objects: SceneObj[], doorReady: boolean, animate: Set<string> = new Set()): string {
  const spots = [
    ...objects.map((o) => ({ cx: o.x + o.w / 2, cy: o.y + o.h / 2, r: Math.max(o.w, o.h) * 0.85 + 3 })),
    { cx: 12, cy: 28, r: 17 },
  ];
  const objs = objects
    .map((o) => {
      const opened = o.opened && !animate.has(o.id) ? 'opened' : '';
      const badge = o.opened
        ? `<g class="badge"><circle cx="${o.x + o.w - 0.5}" cy="${o.y + 0.5}" r="2" fill="#16a34a" stroke="#052e16" stroke-width=".3"/>
           <path d="M${o.x + o.w - 1.5} ${o.y + 0.5} l.8 .8 l1.5 -1.6" stroke="#fff" stroke-width=".5" fill="none"/></g>`
        : '';
      return `<g class="obj ic-${o.icon} ${opened}" data-obj="${esc(o.id)}" role="button" tabindex="0" aria-label="${esc(o.label)}">
        <title>${esc(o.label)}</title>
        <g transform="translate(${o.x} ${o.y}) scale(${o.w / 100} ${o.h / 100})">${iconSvg(o.icon)}</g>
        <rect class="hit" x="${o.x - 1}" y="${o.y - 1}" width="${o.w + 2}" height="${o.h + 2}" rx="1.5"/>
        ${badge}
      </g>`;
    })
    .join('');
  return `<svg class="scene theme-${theme}" viewBox="0 0 ${VIEW_W} ${VIEW_H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="wall-office" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e2635"/><stop offset="1" stop-color="#2b3548"/></linearGradient>
      <linearGradient id="wall-lab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11282c"/><stop offset="1" stop-color="#1b3a3f"/></linearGradient>
      <linearGradient id="wall-vault" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1216"/><stop offset="1" stop-color="#3d1c22"/></linearGradient>
      <radialGradient id="spot"><stop offset="0" stop-color="#000"/><stop offset=".55" stop-color="#000" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <mask id="dark-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${VIEW_W}" height="${VIEW_H}">
        <rect width="${VIEW_W}" height="${VIEW_H}" fill="#fff"/>
        ${spots.map((s) => `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="url(#spot)"/>`).join('')}
      </mask>
    </defs>
    ${background(theme)}
    ${door(theme, doorReady)}
    ${objs}
    <rect class="darkness" width="${VIEW_W}" height="${VIEW_H}" fill="#000" mask="url(#dark-mask)" pointer-events="none"/>
  </svg>`;
}

export interface MountOpts {
  theme: Theme;
  objects: SceneObj[];
  doorReady: boolean;
  animate?: Set<string>;
  onObject(id: string): void;
  onDoor?(): void;
}

/** מצייר את הסצנה לתוך container ומחבר אירועי לחיצה */
export function mountScene(container: HTMLElement, o: MountOpts): void {
  const animate = o.animate ?? new Set<string>();
  container.innerHTML = sceneSvg(o.theme, o.objects, o.doorReady, animate);
  const svg = container.querySelector('svg')!;
  const activate = (el: Element) => {
    const id = el.getAttribute('data-obj');
    if (id) o.onObject(id);
    else if (el.hasAttribute('data-door')) o.onDoor?.();
  };
  svg.querySelectorAll('[data-obj],[data-door]').forEach((el) => {
    el.addEventListener('click', () => activate(el));
    el.addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        activate(el);
      }
    });
  });
  if (animate.size) {
    // הפעלת אנימציית הפתיחה רק לחפצים שנפתחו עכשיו
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const id of animate) svg.querySelector(`[data-obj="${CSS.escape(id)}"]`)?.classList.add('opened', 'just-opened');
      }),
    );
  }
}
