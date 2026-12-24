/** Way of a robot that can drive in any direction (mecanum): stops joined by smooth moves, times worked out from the speed limits. */
import type { Pose } from '../state';
import { ease } from './drive';

export interface Limits { maxSpeed: number; maxAcceleration: number; maxTurnRate: number }
interface Leg { from: Pose; to: Pose; start: number; duration: number }
/** Highest speed and acceleration of `ease`, for a move of length 1 in time 1. */
const PEAK_V = 1.875, PEAK_A = 5.7736;
/** Travel is added up in steps this long. */
const STEP = 0.02;

export class Route {
  private readonly legs: Leg[] = [];
  private here: Pose;
  private wheels: number[][] | null = null;
  constructor(readonly start: Pose, private readonly limits: Limits, private clock = 0) { this.here = start; }

  /** Time at which the last planned thing is done. */
  get now() { return this.clock; }

  go(to: Partial<Pose>): this {
    const end = { ...this.here, ...to }, { maxSpeed, maxAcceleration, maxTurnRate } = this.limits;
    const d = Math.hypot(end.x - this.here.x, end.z - this.here.z), turn = Math.abs(end.yaw - this.here.yaw);
    const duration = Math.max((PEAK_V * d) / maxSpeed, Math.sqrt((PEAK_A * d) / maxAcceleration), (PEAK_V * turn) / ((maxTurnRate * Math.PI) / 180));
    this.legs.push({ from: this.here, to: end, start: this.clock, duration });
    this.here = end;
    this.clock += duration;
    return this;
  }
  wait(seconds: number): this { this.clock += seconds; return this; }
  until(t: number): this { this.clock = Math.max(this.clock, t); return this; }

  pose(t: number): Pose {
    const leg = this.legs.filter((l) => l.start <= t).at(-1);
    if (!leg) return this.start;
    const k = ease((t - leg.start) / leg.duration), { from: a, to: b } = leg;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (b.yaw - a.yaw) * k };
  }

  /** Metres rolled by the front left, front right, rear left and rear right mecanum wheel; `arm` = half length + half width between them. */
  rolled(t: number, arm: number): [number, number, number, number] {
    this.wheels ??= this.addUp(arm);
    const w = this.wheels, u = Math.min(w.length - 1, Math.max(0, t / STEP)), i = Math.min(Math.max(0, w.length - 2), Math.floor(u));
    return w[i]!.map((v, k) => v + ((w[i + 1]?.[k] ?? v) - v) * (u - i)) as [number, number, number, number];
  }

  private addUp(arm: number): number[][] {
    const out = [[0, 0, 0, 0]];
    for (let i = 0; i * STEP < this.clock; i++) {
      const a = this.pose(i * STEP), b = this.pose((i + 1) * STEP), yaw = (a.yaw + b.yaw) / 2, dx = b.x - a.x, dz = b.z - a.z;
      const front = -Math.sin(yaw) * dx - Math.cos(yaw) * dz, right = Math.cos(yaw) * dx - Math.sin(yaw) * dz, spin = (b.yaw - a.yaw) * arm;
      out.push([front + right - spin, front - right + spin, front - right - spin, front + right + spin].map((v, k) => out[i]![k]! + v));
    }
    return out;
  }
}
