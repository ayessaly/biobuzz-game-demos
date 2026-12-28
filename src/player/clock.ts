/** Playback clock. It only knows time; what is shown at a time is the scenario's business. */
export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export class Clock {
  private t = 0;
  private running = false;
  private rate: Speed = 1;
  private listeners = new Set<() => void>();
  constructor(private length: number) {}

  get duration() { return this.length; }
  /** Another clip, or a longer one: go to this time in it. */
  setDuration(length: number, at: number) { this.length = length; this.t = Math.min(length, at); this.emit(); }

  get time() { return this.t; }
  get playing() { return this.running; }
  get speed() { return this.rate; }

  onChange(f: () => void) { this.listeners.add(f); }
  private emit() { for (const f of this.listeners) f(); }

  play() { if (this.t >= this.duration) this.t = 0; this.running = true; this.emit(); }
  pause() { this.running = false; this.emit(); }
  toggle() { if (this.running) this.pause(); else this.play(); }
  restart() { this.t = 0; this.emit(); }
  setSpeed(s: Speed) { this.rate = s; this.emit(); }
  seek(t: number) { this.t = Math.min(this.duration, Math.max(0, t)); this.emit(); }

  /** Advance by real seconds; stops at the end. */
  advance(dt: number) {
    if (!this.running || dt <= 0) return;
    this.t = Math.min(this.duration, this.t + dt * this.rate);
    if (this.t >= this.duration) this.running = false;
    this.emit();
  }
}
