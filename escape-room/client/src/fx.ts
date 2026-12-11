// אפקטים חזותיים: הבהוב אדום, דלת נפתחת, קונפטי
import { h } from './dom';

export function flashRed(): void {
  document.body.classList.remove('flash-red');
  void document.body.offsetWidth;
  document.body.classList.add('flash-red');
  navigator.vibrate?.(180);
  setTimeout(() => document.body.classList.remove('flash-red'), 700);
}

export function flashGreen(): void {
  document.body.classList.remove('flash-green');
  void document.body.offsetWidth;
  document.body.classList.add('flash-green');
  setTimeout(() => document.body.classList.remove('flash-green'), 700);
}

/** אנימציית דלת נפתחת עם כותרת */
export function doorOverlay(title: string, sub: string, ms = 2800): Promise<void> {
  return new Promise((resolve) => {
    const el = h(
      'div',
      { class: 'door-overlay' },
      h('div', { class: 'door-light' }),
      h('div', { class: 'door-leaf left' }),
      h('div', { class: 'door-leaf right' }),
      h('div', { class: 'door-text' }, h('div', { class: 'door-title', text: title }), h('div', { class: 'door-sub', text: sub })),
    );
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('go'));
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        resolve();
      }, 400);
    }, ms);
  });
}

/** קונפטי על canvas */
export function confetti(durationMs = 5000): void {
  const canvas = h('canvas', { class: 'confetti' });
  document.body.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
  };
  resize();
  const colors = ['#facc15', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#f97316', '#ec4899'];
  const parts = Array.from({ length: 180 }, () => ({
    x: Math.random() * canvas.width,
    y: -Math.random() * canvas.height,
    vx: (Math.random() - 0.5) * 3 * dpr,
    vy: (2 + Math.random() * 4) * dpr,
    r: (4 + Math.random() * 6) * dpr,
    a: Math.random() * Math.PI,
    va: (Math.random() - 0.5) * 0.3,
    c: colors[Math.floor(Math.random() * colors.length)]!,
  }));
  const start = performance.now();
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of parts) {
      p.x += p.vx;
      p.y += p.vy;
      p.a += p.va;
      if (p.y > canvas.height && t < durationMs - 1500) {
        p.y = -20;
        p.x = Math.random() * canvas.width;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    }
    if (t < durationMs) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
