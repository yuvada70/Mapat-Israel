// צלילים שנוצרים בקוד (Web Audio API), בלי קבצים

let ctx: AudioContext | undefined;
let muted = localStorage.getItem('er-muted') === '1';

function ac(): AudioContext | undefined {
  if (muted) return undefined;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return undefined;
  }
}

// דפדפנים בנייד מאפשרים צליל רק אחרי מגע ראשון
document.addEventListener('pointerdown', () => ac(), { once: true });

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.18, endFreq?: number): void {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(start: number, dur: number, vol = 0.12): void {
  const c = ac();
  if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.value = vol;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1200;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(c.currentTime + start);
}

export const sfx = {
  click() {
    tone(1400, 0, 0.04, 'square', 0.05);
  },
  open() {
    tone(420, 0, 0.12, 'triangle', 0.12, 640);
    noise(0, 0.08, 0.05);
  },
  success() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.16));
  },
  wrong() {
    tone(180, 0, 0.18, 'sawtooth', 0.12, 120);
    tone(140, 0.16, 0.26, 'sawtooth', 0.12, 90);
  },
  hint() {
    tone(880, 0, 0.1, 'sine', 0.1);
    tone(1320, 0.1, 0.2, 'sine', 0.1);
  },
  lockClick() {
    noise(0, 0.03, 0.2);
    tone(2200, 0, 0.03, 'square', 0.04);
  },
  door() {
    noise(0, 0.06, 0.25);
    tone(90, 0.05, 0.9, 'sawtooth', 0.08, 50);
    [392, 523, 659, 784].forEach((f, i) => tone(f, 0.6 + i * 0.1, 0.3, 'triangle', 0.14));
  },
  fanfare() {
    const notes = [523, 523, 523, 698, 880, 784, 880, 1047];
    notes.forEach((f, i) => tone(f, i * 0.14, 0.26, 'square', 0.08));
    notes.forEach((f, i) => tone(f / 2, i * 0.14, 0.26, 'triangle', 0.1));
  },
};

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('er-muted', m ? '1' : '0');
}

/** כפתור השתקה קבוע */
export function muteButton(): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'icon-btn mute-btn';
  const paint = () => {
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', muted ? 'הפעלת צלילים' : 'השתקה');
  };
  paint();
  btn.addEventListener('click', () => {
    setMuted(!muted);
    paint();
    if (!muted) sfx.click();
  });
  return btn;
}
