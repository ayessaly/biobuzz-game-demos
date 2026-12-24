/** Way finding on the field: a grid search for a round robot, smoothed, and speed along the way. */
import { circleGap, type Obb, type Obstacle } from '../collision';
import type { FieldData } from '../data';

export type Point = [number, number];
export const CELL = 0.06;

export class Ways {
  private readonly n: number;
  private readonly x0: number;
  constructor(private readonly walls: FieldData['walls'], private readonly obstacles: readonly Obstacle[]) {
    this.x0 = walls.inner_x[0];
    this.n = Math.ceil((walls.inner_x[1] - this.x0) / CELL) + 1;
  }
  free(x: number, z: number, radius: number, others: readonly Obb[] = []): boolean {
    const { inner_x: ix, inner_z: iz } = this.walls;
    return x - radius > ix[0] && x + radius < ix[1] && z - radius > iz[0] && z + radius < iz[1]
      && this.obstacles.every((o) => circleGap(x, z, radius, o.box) > 0) && others.every((o) => circleGap(x, z, radius, o) > 0);
  }
  private clear(a: Point, b: Point, radius: number, others: readonly Obb[]): boolean {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.03);
    for (let i = 0; i <= n; i++) { const k = n ? i / n : 0; if (!this.free(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, radius, others)) return false; }
    return true;
  }
  /** Corner points from a to b, or null when there is no way. Both ends must be free. */
  find(a: Point, b: Point, radius: number, others: readonly Obb[] = []): Point[] | null {
    if (this.clear(a, b, radius, others)) return [a, b];
    const { n, x0 } = this, at = (i: number): Point => [x0 + (i % n) * CELL, x0 + Math.floor(i / n) * CELL];
    const near = (p: Point) => Math.round((p[0] - x0) / CELL) + n * Math.round((p[1] - x0) / CELL);
    const start = near(a), goal = near(b), cost = new Map<number, number>([[start, 0]]), from = new Map<number, number>(), closed = new Set<number>();
    const guess = (i: number) => { const p = at(i); return Math.hypot(p[0] - b[0], p[1] - b[1]); };
    const heap: [number, number][] = [[guess(start), start]]; // small enough for a plain sorted insert
    const known = new Map<number, boolean>();
    const open = (i: number) => { let f = known.get(i); if (f === undefined) { const p = at(i); known.set(i, (f = this.free(p[0], p[1], radius, others))); } return f; };
    while (heap.length) {
      const i = heap.pop()![1];
      if (i === goal) break;
      if (closed.has(i)) continue;
      closed.add(i);
      const cx = i % n, cz = Math.floor(i / n);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const x = cx + dx, z = cz + dz, j = x + n * z;
        if ((!dx && !dz) || x < 0 || z < 0 || x >= n || z >= n || closed.has(j) || (j !== goal && !open(j))) continue;
        const c = cost.get(i)! + Math.hypot(dx, dz) * CELL;
        if (c >= (cost.get(j) ?? Infinity)) continue;
        cost.set(j, c); from.set(j, i);
        const f = c + guess(j);
        let lo = 0, hi = heap.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (heap[m]![0] > f) lo = m + 1; else hi = m; }
        heap.splice(lo, 0, [f, j]);
      }
    }
    if (!from.has(goal)) return null;
    const raw: Point[] = [b];
    for (let i = from.get(goal)!; i !== start; i = from.get(i)!) raw.unshift(at(i));
    raw.unshift(a);
    // Pull the string tight.
    const out: Point[] = [a];
    for (let i = 0; i < raw.length - 1;) { let j = raw.length - 1; while (j > i + 1 && !this.clear(raw[i]!, raw[j]!, radius, others)) j--; out.push(raw[j]!); i = j; }
    return out;
  }
  /** Round the corners, for robots that need not stop there. */
  round(points: readonly Point[], radius: number, others: readonly Obb[] = []): Point[] {
    let line = [...points];
    for (let k = 0; k < 3; k++) {
      const next: Point[] = [line[0]!];
      for (let i = 0; i < line.length - 1; i++) {
        const [p, q] = [line[i]!, line[i + 1]!], mix = (u: number): Point => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
        if (i > 0) next.push(mix(0.25));
        if (i < line.length - 2) next.push(mix(0.75));
      }
      next.push(line.at(-1)!);
      if (next.some((p, i) => i && !this.clear(next[i - 1]!, p, radius - 0.02, others))) break;
      line = next;
    }
    return line;
  }
}

/** Speed up, hold, slow down: time needed for a distance, and the distance done after a time. */
export function profile(distance: number, speed: number, acceleration: number): { time: number; done(t: number): number } {
  const ramp = Math.min(speed / acceleration, Math.sqrt(distance / acceleration)), top = ramp * acceleration;
  const hold = top > 1e-9 ? Math.max(0, (distance - top * ramp) / top) : 0, time = 2 * ramp + hold;
  return {
    time,
    done: (t) => (t <= 0 ? 0 : t >= time ? distance : t < ramp ? (acceleration * t * t) / 2 : t < ramp + hold ? (acceleration * ramp * ramp) / 2 + top * (t - ramp) : distance - (acceleration * (time - t) ** 2) / 2),
  };
}
