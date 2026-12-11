// חיבור WebSocket עם התחברות מחדש אוטומטית
import type { ClientMsg, ServerMsg } from '../../shared/types';

export class Net {
  private ws?: WebSocket;
  private retry = 0;
  private pingTimer?: number;
  private queue: ClientMsg[] = [];
  connected = false;

  constructor(
    private onMessage: (m: ServerMsg) => void,
    private onOpen: () => void,
    private onStatus: (connected: boolean) => void = () => {},
  ) {
    this.connect();
    document.addEventListener('visibilitychange', () => {
      // טלפון שחזר מהרקע: אם החיבור מת, מתחברים מיד
      if (document.visibilityState === 'visible' && !this.connected) this.connect();
    });
  }

  private connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.addEventListener('open', () => {
      this.retry = 0;
      this.connected = true;
      this.onStatus(true);
      this.onOpen();
      const q = this.queue;
      this.queue = [];
      for (const m of q) this.send(m);
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping' }), 20_000);
    });
    ws.addEventListener('message', (e) => {
      try {
        this.onMessage(JSON.parse(String(e.data)));
      } catch (err) {
        console.error(err);
      }
    });
    ws.addEventListener('close', () => {
      this.connected = false;
      this.onStatus(false);
      window.clearInterval(this.pingTimer);
      const delay = Math.min(8000, 500 * 2 ** this.retry++);
      window.setTimeout(() => this.connect(), delay);
    });
  }

  send(m: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
    else if (m.t !== 'ping') this.queue.push(m);
  }
}

/** שעון מקומי שמתעדכן מהשרת: השרת שולח זמן שעבר, ואנחנו ממשיכים לספור */
export class GameClock {
  private base = 0;
  private at = 0;
  private running = false;

  set(elapsedMs: number, running: boolean): void {
    this.base = elapsedMs;
    this.at = performance.now();
    this.running = running;
  }

  get(): number {
    return this.running ? this.base + (performance.now() - this.at) : this.base;
  }
}
