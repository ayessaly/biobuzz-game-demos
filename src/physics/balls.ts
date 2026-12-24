/**
 * Loose balls and the two HIVES: launch, bounce in a CELL, tip, spill, roll. Fixed steps, no randomness.
 * Spheres against flat panels, posts and robot boxes. Rolling is simplified to a slope factor and a constant slowdown.
 * `World` is stepped by its owner; `runBalls` steps it for robots whose way is already known and keeps every position.
 */
import type { Alliance, BallKind, FieldData, HiveData, Vec3 } from '../data';
import { circleGap, type Obb, type Obstacle } from '../collision';
import p from '../config/starterbot.json';
import { hiveUnits } from '../rules';

const G = 9.81, DEG = Math.PI / 180;
/** A rolling hollow ball gains only 3/5 of the speed of a sliding one. */
const ROLL = 3 / 5;
export const DT = 1 / 480;
/** Positions are kept, and robots looked up, every so many steps. */
export const EVERY = 8;
const SPAN = DT * EVERY;
const SIDES: Alliance[] = ['red', 'blue'];

/** Share of a tip done, 0 → 1: starts as a slow creep, ends as a fast swing against the damper. */
export function tipProgress(u: number): number {
  const { growth, tipTime } = p.hive, T = tipTime.value, k = growth.value;
  if (u <= 0) return 0;
  if (u < T) return Math.expm1(k * u) / Math.expm1(k * T);
  const v = u - T;
  return 1 - 0.03 * Math.exp(-5 * v) * Math.abs(Math.sin(9 * v));
}
export const units = (k: BallKind) => (k === 'pollen' ? hiveUnits.pollen : hiveUnits.nectar);

export interface Launch { ball: number; t: number; from: Vec3; velocity: Vec3 }
export interface CellSpec { hive: Alliance; zSign: 1 | -1 }
export interface RobotBox { box: Obb; height: number }
interface Cell extends CellSpec { planes: { n: Vec3; d: number }[]; open: { n: Vec3; d: number } }
/** `start` = the last ball needed is in the CELL and the HIVE begins to move; `done` = it rests on the other damper. */
export interface Tip { hive: Alliance; start: number; done: number; last: number }
class Hive {
  readonly pivot: Vec3;
  readonly cells: Cell[];
  readonly tips: Tip[] = [];
  /** Which CELL is up before any tip: 1 = the one towards the audience. */
  readonly first: 1 | -1;
  private readonly tilt: number;
  constructor(readonly side: Alliance, data: HiveData) {
    this.pivot = data.pivot;
    this.first = data.cad_rotation_x_deg < 0 ? 1 : -1;
    this.tilt = Math.abs(data.cad_rotation_x_deg) * DEG;
    this.cells = data.cells.map((c) => {
      const o = c.planes.list.find((q) => q.open)!;
      return { hive: side, zSign: c.local_z_sign as 1 | -1, planes: c.planes.list.filter((q) => !q.open).map(({ n, d }) => ({ n, d })), open: { n: o.n, d: o.d } };
    });
  }
  /** rotation.x of the hive: negative while the audience CELL is up. */
  angle(t: number): number {
    const last = this.tips.filter((q) => t > q.start).at(-1);
    if (!last) return -this.first * this.tilt;
    const from = this.first * (this.tips.indexOf(last) % 2 ? -1 : 1);
    return -from * this.tilt * (1 - 2 * tipProgress(t - last.start));
  }
  /** The CELL that faces up at rest, or during a tip the one that was up before it. */
  up(t: number): 1 | -1 { return (this.first * (this.tips.filter((q) => t >= q.done).length % 2 ? -1 : 1)) as 1 | -1; }
}

export type Landing = 'tile' | 'robot' | 'other';
export interface BallEvents {
  /** When each ball crossed the opening of a CELL inwards / outwards. */
  entered: { ball: number; t: number; cell: CellSpec }[];
  left: { ball: number; t: number; cell: CellSpec }[];
  /** First contact after leaving a CELL. */
  landedOn: Map<number, { what: Landing; t: number }>;
  robotTouches: { ball: number; t: number; robot: number }[];
}
interface Body {
  i: number; r: number; m: number; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  cell: Cell | null; out: boolean; bounces: number;
  /** Balls in a FLOWER or in a robot do not move by themselves. */
  loose: boolean;
  /** Launched and still above its own robot, which it cannot touch. */
  rising: boolean;
}

export class World {
  t = 0;
  readonly hives: Record<Alliance, Hive>;
  readonly events: BallEvents = { entered: [], left: [], landedOn: new Map(), robotTouches: [] };
  readonly bodies: Body[];
  private steps = 0;
  private robots: RobotBox[] = [];
  private before: RobotBox[] = [];

  constructor(private readonly field: FieldData, readonly kinds: readonly BallKind[], start: readonly Vec3[], private readonly obstacles: readonly Obstacle[]) {
    this.hives = { red: new Hive('red', field.hives.red), blue: new Hive('blue', field.hives.blue) };
    const raised = [...field.staged_where.pollen, ...field.staged_where.nectar_red, ...field.staged_where.nectar_blue].map((w) => w === 'raised_cell');
    this.bodies = start.map((q, i) => {
      const kind = kinds[i]!, r = kind === 'pollen' ? field.balls.pollen.radius : field.balls.nectar.radius;
      const side: Alliance = kind === 'nectar_blue' ? 'blue' : 'red', hive = this.hives[side];
      const inside = raised[i] ? hive.cells.find((c) => c.zSign === hive.first)! : null;
      // Balls on the tiles can be hit from the start; those in a FLOWER, a robot or outside the wall wait to be placed.
      const floor = Math.abs(q[1] - r) < 0.005 && Math.abs(q[0]) < field.walls.inner_x[1] && Math.abs(q[2]) < field.walls.inner_z[1] && !obstacles.some((o) => circleGap(q[0], q[2], 0, o.box) < 0);
      return { i, r, m: units(kind), x: q[0], y: q[1], z: q[2], vx: 0, vy: 0, vz: 0, cell: inside, out: false, bounces: 0, loose: inside !== null || floor, rising: false };
    });
  }

  at(i: number): Vec3 { const b = this.bodies[i]!; return [b.x, b.y, b.z]; }
  isLoose(i: number): boolean { return this.bodies[i]!.loose; }
  /** Take a ball off the tiles, into a robot or a hand. */
  hold(i: number) { const b = this.bodies[i]!; b.loose = false; b.cell = null; b.out = false; b.rising = false; b.vx = b.vy = b.vz = 0; }
  /** Put a held ball somewhere, still held. */
  carry(i: number, q: Vec3) { const b = this.bodies[i]!; [b.x, b.y, b.z] = q; }
  release(i: number, from: Vec3, v: Vec3 = [0, 0, 0], launched = false) {
    const b = this.bodies[i]!;
    [b.x, b.y, b.z] = from; [b.vx, b.vy, b.vz] = v;
    b.loose = true; b.cell = null; b.out = false; b.rising = launched; b.bounces = 0;
    this.events.landedOn.delete(i);
  }
  /** Balls in the CELL that faces up now. */
  raised(side: Alliance): number[] { const h = this.hives[side], up = h.up(this.t); return this.bodies.filter((b) => b.loose && b.cell?.hive === side && b.cell.zSign === up).map((b) => b.i); }
  load(side: Alliance): number { return this.raised(side).reduce((s, i) => s + units(this.kinds[i]!), 0); }
  still(): boolean { return this.bodies.every((o) => !o.loose || (!o.cell && o.vx === 0 && o.vy === 0 && o.vz === 0)); }

  step(robotsAt: (t: number) => RobotBox[]) {
    const t = this.t;
    if (this.steps % EVERY === 0) { this.before = this.robots; this.robots = robotsAt(t); }
    const { field, robots } = this;
    const { inner_x: ix, inner_z: iz } = field.walls;
    const turn = SIDES.map((side) => {
      const h = this.hives[side], th = h.angle(t);
      return { h, w: (h.angle(t + DT) - th) / DT, c: Math.cos(th), s: Math.sin(th) };
    });
    for (const o of this.bodies) {
      if (!o.loose) continue;
      const still = o.vx === 0 && o.vy === 0 && o.vz === 0;
      if (!(still && !o.cell && o.y <= o.r + 1e-3)) o.vy -= G * DT;
      o.x += o.vx * DT; o.y += o.vy * DT; o.z += o.vz * DT;
      if (o.y > 0.6) for (const q of turn) this.hiveContact(o, q.h, q.w, q.c, q.s);
      if (o.cell) continue;
      if (o.y < o.r) this.tile(o);
      if (o.x < ix[0] + o.r) bounce(o, 1, 0, 0, ix[0] + o.r - o.x, 0.3);
      if (o.x > ix[1] - o.r) bounce(o, -1, 0, 0, o.x - ix[1] + o.r, 0.3);
      if (o.z < iz[0] + o.r) bounce(o, 0, 0, 1, iz[0] + o.r - o.z, 0.3);
      if (o.z > iz[1] - o.r) bounce(o, 0, 0, -1, o.z - iz[1] + o.r, 0.3);
      if (o.y < 0.09) for (const ob of this.obstacles) beside(o, ob.box, 0.3, 0, 0);
      if (o.rising) { if (o.vy < 0) o.rising = false; continue; }
      for (let k = 0; k < robots.length; k++) {
        const now = robots[k]!, old = this.before[k] ?? now;
        if (o.y >= now.height || Math.abs(o.x - now.box.cx) > 0.6 || Math.abs(o.z - now.box.cz) > 0.6) continue;
        const spin = (now.box.yaw - old.box.yaw) / SPAN;
        const wx = (now.box.cx - old.box.cx) / SPAN + spin * (o.z - now.box.cz), wz = (now.box.cz - old.box.cz) / SPAN - spin * (o.x - now.box.cx);
        if (!beside(o, now.box, 0.25, wx, wz)) continue;
        this.events.robotTouches.push({ ball: o.i, t, robot: k });
        if (o.out && !this.events.landedOn.has(o.i)) this.events.landedOn.set(o.i, { what: 'robot', t });
      }
    }
    this.pairs();
    for (const side of SIDES) this.tipping(side);
    this.steps++;
    this.t = this.steps * DT;
  }

  private tipping(side: Alliance) {
    const h = this.hives[side], last = h.tips.at(-1);
    if (last && this.t < last.done) return;
    const inside = this.raised(side);
    if (inside.reduce((s, i) => s + units(this.kinds[i]!), 0) < hiveUnits.tip_at) return;
    const ball = this.events.entered.filter((e) => e.cell.hive === side).at(-1)!.ball, start = this.t + p.hive.settle.value;
    h.tips.push({ hive: side, start, done: start + p.hive.tipTime.value, last: ball });
  }

  private hiveContact(o: Body, h: Hive, w: number, c: number, sn: number) {
    if (o.cell && o.cell.hive !== h.side) return;
    const [px, py, pz] = h.pivot, dy = o.y - py, dz = o.z - pz;
    if (Math.abs(o.x - px) > 0.35 || Math.hypot(dy, dz) > 0.75) return;
    // position in the turning frame of the hive
    const ly = dy * c + dz * sn, lz = -dy * sn + dz * c, lx = o.x - px;
    for (const cell of h.cells) {
      if (o.cell && o.cell !== cell) continue;
      const over = (q: { n: Vec3; d: number }) => q.n[0] * lx + q.n[1] * ly + q.n[2] * lz - q.d;
      const push = (n: Vec3, depth: number, dir: 1 | -1, e: number): [number, number, number] => {
        const nx = dir * n[0], ny = dir * (n[1] * c - n[2] * sn), nz = dir * (n[1] * sn + n[2] * c);
        bounce(o, nx, ny, nz, depth, e, 0, -w * dz, w * dy);
        return [nx, ny, nz];
      };
      const past = over(cell.open);
      if (o.cell === cell) {
        if (past > 0) { o.cell = null; o.out = true; this.events.left.push({ ball: o.i, t: this.t, cell }); return; }
        for (const q of cell.planes) {
          const deep = over(q) + o.r;
          if (deep <= 0) continue;
          const [nx, ny, nz] = push(q.n, deep, -1, p.balls.bounceCell.value);
          if (ny > 0.3) roll(o, nx, ny, nz, 0.15 + 0.2 * ((o.i * 7) % 5)); // no two balls roll quite alike
        }
        return;
      }
      // Outside: a closed box, except through the opening.
      if (past > o.r) continue;
      const walls = cell.planes.map((q) => ({ n: q.n, by: over(q) })), worst = walls.reduce((a, b) => (b.by > a.by ? b : a));
      if (worst.by <= 0) {
        if (past > 0) continue; // still in front of the opening
        // A ball that has just fallen out does not count as a shot that goes in.
        if (o.out) { push(cell.open.n, -past + 1e-4, 1, 0.1); continue; }
        o.cell = cell; o.rising = false; this.events.entered.push({ ball: o.i, t: this.t, cell }); return;
      }
      if (worst.by < o.r && past < 0) push(worst.n, o.r - worst.by, 1, p.balls.bounceCell.value);
    }
  }

  private tile(o: Body) {
    const b = p.balls, hit = o.vy < -0.4;
    bounce(o, 0, 1, 0, o.r - o.y, b.bounceTile.value);
    if (hit) {
      // The balls are full of holes and never bounce quite straight: a fixed small kick per ball and bounce.
      const kick = -b.uneven.value * o.vy, a = 2.4 * (o.i + 1) + 1.7 * o.bounces++;
      o.vx = o.vx * 0.8 + kick * Math.cos(a); o.vz = o.vz * 0.8 + kick * Math.sin(a);
    } else o.vy = 0;
    o.rising = false;
    if (o.out && !this.events.landedOn.has(o.i)) this.events.landedOn.set(o.i, { what: 'tile', t: this.t });
    if (!hit) roll(o, 0, 1, 0, b.rolling.value);
  }

  private pairs() {
    const loose = this.bodies.filter((o) => o.loose), e = p.balls.bounceBall.value;
    for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) {
      const a = loose[i]!, d = loose[j]!, R = a.r + d.r;
      const x = d.x - a.x, z = d.z - a.z;
      if (x > R || x < -R || z > R || z < -R) continue;
      const y = d.y - a.y;
      if (y > R || y < -R || a.cell !== d.cell) continue;
      const l = Math.hypot(x, y, z);
      if (l >= R || l < 1e-9) continue;
      const nx = x / l, ny = y / l, nz = z / l, M = a.m + d.m, over = R - l;
      a.x -= (nx * over * d.m) / M; a.y -= (ny * over * d.m) / M; a.z -= (nz * over * d.m) / M;
      d.x += (nx * over * a.m) / M; d.y += (ny * over * a.m) / M; d.z += (nz * over * a.m) / M;
      const vn = (d.vx - a.vx) * nx + (d.vy - a.vy) * ny + (d.vz - a.vz) * nz;
      if (vn >= 0) continue;
      const k = (vn < -0.2 ? 1 + e : 1) * vn;
      a.vx += (k * nx * d.m) / M; a.vy += (k * ny * d.m) / M; a.vz += (k * nz * d.m) / M;
      d.vx -= (k * nx * a.m) / M; d.vy -= (k * ny * a.m) / M; d.vz -= (k * nz * a.m) / M;
    }
  }
}

function bounce(o: Body, nx: number, ny: number, nz: number, depth: number, e: number, wx = 0, wy = 0, wz = 0) {
  o.x += nx * depth; o.y += ny * depth; o.z += nz * depth;
  const vn = (o.vx - wx) * nx + (o.vy - wy) * ny + (o.vz - wz) * nz;
  if (vn >= 0) return;
  const k = vn < -0.25 ? 1 + e : 1;
  o.vx -= k * vn * nx; o.vy -= k * vn * ny; o.vz -= k * vn * nz;
}
/** Slow a ball that rolls on a surface with this normal; keep only the rolling share of the slope pull. */
function roll(o: Body, nx: number, ny: number, nz: number, slow: number) {
  const back = (1 - ROLL) * G * DT; // gravity along the surface was applied in full
  o.vx += back * (0 - ny * nx); o.vy += back * (1 - ny * ny); o.vz += back * (0 - ny * nz);
  const v = Math.hypot(o.vx, o.vy, o.vz), f = v > 1e-9 ? Math.max(0, 1 - (slow * DT) / v) : 0;
  o.vx *= f; o.vy *= f; o.vz *= f;
}
/** Push a ball out of an upright box that moves with (wx, wz) at the point of contact. */
function beside(o: Body, box: Obb, e: number, wx: number, wz: number): boolean {
  const g = circleGap(o.x, o.z, o.r, box);
  if (g >= 0) return false;
  const h = 1e-4;
  let nx = circleGap(o.x + h, o.z, o.r, box) - g, nz = circleGap(o.x, o.z + h, o.r, box) - g;
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  bounce(o, nx, 0, nz, -g, e, wx, 0, wz);
  return true;
}

/** Ball positions over time, one row every 1/60 s; a ball has none while something else decides where it is. */
export class Tracks {
  private readonly rows: { from: number; xyz: number[] }[][];
  constructor(count: number) { this.rows = Array.from({ length: count }, () => []); }
  add(w: World) {
    for (const b of w.bodies) {
      const list = this.rows[b.i]!, k = Math.round(w.t / SPAN), last = list.at(-1);
      if (!b.loose) continue;
      if (last && last.from + last.xyz.length / 3 === k) last.xyz.push(b.x, b.y, b.z);
      else list.push({ from: k, xyz: [b.x, b.y, b.z] });
    }
  }
  at(ball: number, t: number): Vec3 | null {
    const u = t / SPAN + 1e-9, list = this.rows[ball]!, part = list.filter((q) => q.from <= u).at(-1);
    if (!part) return null;
    const n = part.xyz.length / 3, v = u - part.from;
    if (v > n && part !== list.at(-1)) return null;
    const w = Math.min(n - 1, v), i = Math.min(Math.max(0, n - 2), Math.floor(w)), k = w - i;
    const q = (a: number) => part.xyz[3 * i + a]! + ((part.xyz[3 * (i + 1) + a] ?? part.xyz[3 * i + a]!) - part.xyz[3 * i + a]!) * k;
    return [q(0), q(1), q(2)];
  }
}

export interface BallsInput {
  field: FieldData;
  duration: number;
  kinds: BallKind[];
  start: Vec3[];
  launches: Launch[];
  robots: (t: number) => RobotBox[];
  obstacles: Obstacle[];
  /** After this time nothing but the balls moves, so the run may stop once they lie still. */
  quietAfter: number;
}
export interface BallsRun extends BallEvents {
  at(ball: number, t: number): Vec3 | null;
  tips: Tip[];
  hiveAngle(side: Alliance, t: number): number;
  /** Balls in the CELL that faces up at this time. */
  raised(side: Alliance, t: number): number[];
}

export function runBalls(inp: BallsInput): BallsRun {
  const w = new World(inp.field, inp.kinds, inp.start, inp.obstacles), tracks = new Tracks(inp.kinds.length);
  const staged = w.bodies.filter((b) => b.cell).map((b) => ({ ball: b.i, cell: b.cell! }));
  const waiting = [...inp.launches].sort((a, c) => a.t - c.t);
  for (const l of waiting) w.hold(l.ball);
  for (let s = 0, n = Math.round(inp.duration / DT); s <= n; s++) {
    while (waiting.length && waiting[0]!.t <= w.t) { const l = waiting.shift()!; w.release(l.ball, l.from, l.velocity, true); }
    if (s % EVERY === 0) {
      tracks.add(w);
      if (w.t > inp.quietAfter && !waiting.length && w.bodies.every((o) => !o.loose || (o.vx === 0 && o.vy === 0 && o.vz === 0) || (o.cell && Math.hypot(o.vx, o.vy, o.vz) < 0.03)) && SIDES.every((a) => (w.hives[a].tips.at(-1)?.done ?? 0) < w.t - 1)) break;
    }
    w.step(inp.robots);
  }
  const { events, hives } = w;
  return {
    ...events, tips: SIDES.flatMap((a) => hives[a].tips), hiveAngle: (side, t) => hives[side].angle(t), at: (ball, t) => tracks.at(ball, t),
    raised: (side, t) => {
      const up = hives[side].up(t), inside = new Set(staged.filter((q) => q.cell.hive === side && q.cell.zSign === up).map((q) => q.ball));
      const all = [...events.entered.map((e) => ({ ...e, in: true })), ...events.left.map((e) => ({ ...e, in: false }))].filter((e) => e.cell.hive === side && e.cell.zSign === up && e.t <= t).sort((a, b) => a.t - b.t);
      for (const e of all) if (e.in) inside.add(e.ball); else inside.delete(e.ball);
      return [...inside];
    },
  };
}
