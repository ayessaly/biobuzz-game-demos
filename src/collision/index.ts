/** Flat (top view) oriented-box checks. Pure maths: no three.js, usable from tests and from scenario code. */
import type { FieldData, RobotData } from '../data';
import type { Pose } from '../state';

export interface Obb { cx: number; cz: number; hx: number; hz: number; yaw: number }
export interface Obstacle { name: string; box: Obb }
/** Robot rectangle relative to its origin. */
export interface Outline { minX: number; maxX: number; minZ: number; maxZ: number; height: number }

/** Outer radius of the flower base plate, measured from node am_5859_Flower_Layer_X in field.glb. */
export const FLOWER_HALF = 0.0755;

/** Measured outline without the power switch, which the viewer hides. */
export function robotOutline(r: RobotData): Outline {
  const { min, max } = r.dimensions.bounds;
  const { length, height } = r.dimensions.withoutPowerSwitch;
  return { minX: min[0], maxX: max[0], minZ: min[2], maxZ: min[2] + length, height };
}

const axes = (yaw: number): [[number, number], [number, number]] => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [[c, -s], [s, c]]; // world (x, z) of local +X and local +Z after rotation.y = yaw
};

export function robotBox(o: Outline, p: Pose): Obb {
  const [ax, az] = axes(p.yaw);
  const mx = (o.minX + o.maxX) / 2, mz = (o.minZ + o.maxZ) / 2;
  return {
    cx: p.x + ax[0] * mx + az[0] * mz,
    cz: p.z + ax[1] * mx + az[1] * mz,
    hx: (o.maxX - o.minX) / 2, hz: (o.maxZ - o.minZ) / 2, yaw: p.yaw,
  };
}

export function corners(b: Obb): [number, number][] {
  const [ax, az] = axes(b.yaw);
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([i, j]) => [
    b.cx + i * b.hx * ax[0] + j * b.hz * az[0],
    b.cz + i * b.hx * ax[1] + j * b.hz * az[1],
  ]);
}

/**
 * Signed gap along the best separating axis: negative = overlap depth, positive = a lower bound of the distance.
 */
export function gap(a: Obb, b: Obb): number {
  let best = -Infinity;
  const A = axes(a.yaw), B = axes(b.yaw);
  for (const n of [...A, ...B]) {
    const reach = (o: Obb, x: [[number, number], [number, number]]) =>
      o.hx * Math.abs(n[0] * x[0][0] + n[1] * x[0][1]) + o.hz * Math.abs(n[0] * x[1][0] + n[1] * x[1][1]);
    const d = Math.abs(n[0] * (b.cx - a.cx) + n[1] * (b.cz - a.cz));
    best = Math.max(best, d - reach(a, A) - reach(b, B));
  }
  return best;
}

/** Exact distance from a circle to a box; negative when they overlap. */
export function circleGap(x: number, z: number, r: number, b: Obb): number {
  const [ax, az] = axes(b.yaw);
  const dx = x - b.cx, dz = z - b.cz;
  const u = Math.abs(dx * ax[0] + dz * ax[1]) - b.hx, v = Math.abs(dx * az[0] + dz * az[1]) - b.hz;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - r;
}

/** Smallest distance from any corner to the inside of the perimeter; negative = through the wall. */
export function wallGap(b: Obb, walls: FieldData['walls']): number {
  let g = Infinity;
  for (const [x, z] of corners(b))
    g = Math.min(g, x - walls.inner_x[0], walls.inner_x[1] - x, z - walls.inner_z[0], walls.inner_z[1] - z);
  return g;
}

/** Fixed things a robot of this height can hit inside the walls: flowers and the low part of the hive frame. */
export function fieldObstacles(f: FieldData, robotHeight: number): Obstacle[] {
  const out: Obstacle[] = Object.entries(f.flowers).map(([name, fl]) => ({
    name: `flower_${name}`,
    box: { cx: fl.center[0], cz: fl.center[2], hx: FLOWER_HALF, hz: FLOWER_HALF, yaw: 0 },
  }));
  for (const s of f.frame.segments) {
    const [lo, hi] = s.a[1] <= s.b[1] ? [s.a, s.b] : [s.b, s.a];
    if (lo[1] - s.radius > robotHeight) continue; // the robot passes below it
    const rise = hi[1] - lo[1];
    const k = rise > 1e-6 ? Math.min(1, Math.max(0, (robotHeight + s.radius - lo[1]) / rise)) : 1;
    const ex = lo[0] + (hi[0] - lo[0]) * k, ez = lo[2] + (hi[2] - lo[2]) * k;
    const dx = ex - lo[0], dz = ez - lo[2];
    out.push({
      name: s.name,
      box: {
        cx: (lo[0] + ex) / 2, cz: (lo[2] + ez) / 2,
        hx: s.radius, hz: Math.hypot(dx, dz) / 2 + s.radius,
        yaw: Math.atan2(dx, dz),
      },
    });
  }
  return out;
}

export interface Clearance { gap: number; what: string }

/** The tightest gap for a set of robots at one instant; `between` = only between two robots. */
export function tightest(boxes: Obb[], walls: FieldData['walls'], obstacles: Obstacle[]): { wall: Clearance; other: Clearance; between: number } {
  const wall: Clearance = { gap: Infinity, what: '' }, other: Clearance = { gap: Infinity, what: '' };
  let between = Infinity;
  const note = (c: Clearance, g: number, what: string) => { if (g < c.gap) { c.gap = g; c.what = what; } };
  boxes.forEach((b, i) => {
    note(wall, wallGap(b, walls), `robot ${i} / wall`);
    for (const o of obstacles) note(other, gap(b, o.box), `robot ${i} / ${o.name}`);
    for (let j = i + 1; j < boxes.length; j++) { const g = gap(b, boxes[j]!); between = Math.min(between, g); note(other, g, `robot ${i} / robot ${j}`); }
  });
  return { wall, other, between };
}
