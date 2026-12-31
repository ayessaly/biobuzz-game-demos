/** Motor ports with the speed control inside the hub, and continuous rotation servos. Same model as autosim/sim/Motor.java. */
import type { Params } from './params';

export type Mode = 'RUN_WITHOUT_ENCODER' | 'RUN_USING_ENCODER' | 'RUN_TO_POSITION' | 'STOP_AND_RESET_ENCODER';

export class Motor {
  // set by the program
  reversed = false;
  mode: Mode = 'RUN_WITHOUT_ENCODER';
  float = false;
  power = 0;
  targetSpeed = 0;
  bySpeed = false;
  enabled = true;
  target: number | null = null;
  tolerance: number;
  velocity: { p: number; i: number; d: number; f: number };
  positionP: number;
  // physical, in working direction
  angle = 0;
  speed = 0;
  current = 0;
  private offset = 0;
  private integral = 0;
  private lastError = 0;
  private duty = 0;
  private nextLoop = 0;
  private nextSample = 0;
  /** Encoder counts, one every 10 ms. */
  private readonly history = [0, 0, 0, 0, 0, 0];
  private head = 0;
  readonly ticksPerRadian: number;
  private readonly period: number;
  private readonly first: { velocity: { p: number; i: number; d: number; f: number }; positionP: number; tolerance: number };

  /** `mount` turns FORWARD of the program into the working direction of the mechanism (+1 or -1). */
  constructor(readonly name: string, readonly port: number, private readonly mount: number, ticksPerTurn: number, readonly maxTicks: number, p: Params) {
    this.ticksPerRadian = ticksPerTurn / (2 * Math.PI);
    this.velocity = { p: p.get('hub.velocityP'), i: p.get('hub.velocityI'), d: 0, f: 0 };
    this.positionP = p.get('hub.positionP');
    this.tolerance = p.get('hub.busyTolerance');
    this.period = p.get('hub.loop');
    this.first = { velocity: { ...this.velocity }, positionP: this.positionP, tolerance: this.tolerance };
  }
  private sign() { return this.reversed ? -this.mount : this.mount; }
  /** Encoder counts in the working direction. */
  private counts() { return Math.floor(this.angle * this.ticksPerRadian) - this.offset; }
  /** Speed over the last 50 ms in steps of 20 ticks/s, as the hub reports it. */
  private measured() { return (this.history[this.head]! - this.history[(this.head + 1) % 6]!) / 0.05; }

  /** Runs inside the hub: which share of the battery voltage the motor gets. NaN = not driven at all. */
  control(now: number): number {
    if (now >= this.nextSample) { this.nextSample += 0.01; this.head = (this.head + 1) % 6; this.history[this.head] = Math.floor(this.angle * this.ticksPerRadian); }
    if (!this.enabled) return NaN;
    if (this.mode === 'STOP_AND_RESET_ENCODER') return 0;
    const toTarget = this.mode === 'RUN_TO_POSITION';
    if (!toTarget && (this.bySpeed ? this.targetSpeed === 0 : this.power === 0)) { this.integral = 0; return this.float ? NaN : 0; }
    if (this.mode === 'RUN_WITHOUT_ENCODER' && !this.bySpeed) return this.power * this.sign();
    if (now >= this.nextLoop) {
      this.nextLoop = now + this.period;
      const limit = this.bySpeed ? Math.abs(this.targetSpeed) : Math.abs(this.power) * this.maxTicks;
      const want = toTarget ? Math.max(-limit, Math.min(limit, this.positionP * (this.target! * this.sign() - this.counts()))) : (this.bySpeed ? this.targetSpeed : this.power * this.maxTicks) * this.sign();
      const v = this.velocity, error = want - this.measured(), sum = this.integral + error;
      const out = v.f * want + v.p * error + v.i * sum + v.d * (error - this.lastError);
      if (Math.abs(out) < 32767) this.integral = sum; // no wind-up while the motor already gets everything
      this.lastError = error;
      this.duty = Math.max(-1, Math.min(1, out / 32767));
    }
    return this.duty;
  }
  get position() { return Math.trunc(this.counts() * this.sign()); }
  get rate() { return this.measured() * this.sign(); }
  get busy() { return this.mode === 'RUN_TO_POSITION' && Math.abs(this.target! * this.sign() - this.counts()) > this.tolerance; }
  setMode(m: Mode) {
    if (m === 'STOP_AND_RESET_ENCODER') { this.offset = Math.floor(this.angle * this.ticksPerRadian); this.power = 0; this.bySpeed = false; }
    this.mode = m; this.integral = 0; this.lastError = 0; this.nextLoop = 0;
  }
  /** Everything off, as the hub does when a program ends. */
  cut() { this.mode = 'RUN_WITHOUT_ENCODER'; this.power = 0; this.bySpeed = false; this.targetSpeed = 0; }
  /** Settings of the last program go when the next one starts; the encoder keeps counting. */
  renew() { this.cut(); this.reversed = false; this.float = false; this.enabled = true; this.target = null; this.integral = this.lastError = 0; this.velocity = { ...this.first.velocity }; this.positionP = this.first.positionP; this.tolerance = this.first.tolerance; }
}

/** Continuous rotation servo: speed follows power. */
export class Servo360 {
  reversed = false;
  power = 0;
  angle = 0;
  speed = 0;
  private readonly full: number;
  constructor(readonly name: string, readonly port: number, private readonly mount: number, rpm: number, private readonly response: number) { this.full = (rpm * Math.PI) / 30; }
  step(dt: number) {
    this.speed += (this.power * this.full * (this.reversed ? -this.mount : this.mount) - this.speed) * Math.min(1, dt / this.response);
    this.angle += this.speed * dt;
  }
  cut() { this.power = 0; }
  renew() { this.power = 0; this.reversed = false; }
}
