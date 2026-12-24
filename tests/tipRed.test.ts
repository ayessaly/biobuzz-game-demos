/**
 * Demo 1 checked from the outside: the positions the viewer draws are measured here with this file's own arithmetic,
 * and the expected points are typed from the manual (TU14: tables on p. 86 and 91, G304 p. 104, G407 p. 108, G409 p. 109).
 */
import { describe, expect, it } from 'vitest';
import { fieldObstacles, robotBox, tightest, circleGap, corners } from '../src/collision';
import p from '../src/config/starterbot.json';
import { buildTipRed } from '../src/scenarios/tipRed';
import { pendingLines, scoreLines, totals } from '../src/scoring';
import { field, outline, robot } from './data';

const d = buildTipRed(field, robot), sc = d.scenario;
const times = Array.from({ length: Math.floor(sc.duration * 60) + 1 }, (_, i) => i / 60);
const at = (match: number) => sc.stateAt(sc.clipTime(match));
const boxOf = (t: number) => robotBox(outline, sc.stateAt(t).robots[0]!.pose);
const RED_NECTAR = [48, 49, 50, 51, 52, 53, 54, 55].map((i) => i - 8), POLLEN = [...d.preload.keys()];

describe('score of demo 1', () => {
  it('is 28 to 0: one tip 20, LEAVE 3, PARK 5, measured from the pictures', () => {
    // tips: count how often the red hive reaches the other end stop
    let tips = 0, side = -1;
    for (const t of times) { const deg = (sc.stateAt(t).hives.red * 180) / Math.PI; if (side < 0 ? deg > 29.9 : deg < -29.9) { tips++; side = -side; } }
    const c = corners(robotBox(outline, at(30).robots[0]!.pose));
    const offWall = c.every(([x, z]) => Math.abs(x) < 1.79 && Math.abs(z) < 1.79);
    const inZone = c.some(([x, z]) => x < -1.5012 && z > -1.1836 && z < -0.6072);
    expect([tips, offWall, inZone]).toEqual([1, true, true]);
    const byHand = tips * 20 + (offWall ? 3 : 0) + (inZone ? 5 : 0);
    const engine = totals(scoreLines(sc.events));
    expect(byHand).toBe(28);
    expect([engine.red.total, engine.blue.total]).toEqual([byHand, 0]);
    expect(engine.red.by).toEqual({ hive_tip: 20, leave: 3, park: 5 });
  });
  it('shows LEAVE and PARK as provisional until AUTO ends, and only when true', () => {
    const soon = (t: number) => pendingLines(t, sc.factsAt(t)).map((l) => l.category);
    expect(soon(1)).toEqual([]);
    expect(soon(8)).toEqual(['leave']);
    expect(soon(29)).toEqual(['leave', 'park']);
    expect(soon(31)).toEqual([]);
  });
  it('credits the tip after the deciding ball, when the other damper touches', () => {
    const tip = sc.events.find((e) => e.kind === 'tip')!;
    expect(d.run.entered[2]!.t).toBeLessThan(tip.t);
    expect((at(tip.t).hives.red * 180) / Math.PI).toBeCloseTo(30, 0);
    expect((at(tip.t - 0.1).hives.red * 180) / Math.PI).toBeLessThan(25);
  });
});

describe('rules during demo 1', () => {
  it('starts legally (G304): touches the wall, own half, clear of FLOWERS and LOADING ZONE, 4 POLLEN in the robot', () => {
    const b = boxOf(0), c = corners(b);
    expect(Math.max(...c.map((q) => q[1]))).toBeCloseTo(field.walls.inner_z[1], 4);
    expect(Math.max(...c.map((q) => q[0]))).toBeLessThan(0);
    expect(tightest([b], field.walls, fieldObstacles(field, outline.height)).other.gap).toBeGreaterThan(0.05);
    expect(sc.factsAt(0).robots[0]).toMatchObject({ touchingWall: true, inOwnLoadingZone: false });
    const s = sc.stateAt(0);
    expect(POLLEN).toHaveLength(4);
    for (const i of POLLEN) expect(circleGap(s.balls[i]![0], s.balls[i]![2], 0, b)).toBeLessThan(0);
  });
  it('sets up the other balls as in 10.3.1: absent robots give 4 POLLEN each to their LOADING ZONE', () => {
    const s = sc.stateAt(0).balls.slice(0, 40);
    const inside = (x0: number, x1: number, z0: number, z1: number) => s.filter((q) => q[1] < 0.1 && q[0] > x0 && q[0] < x1 && q[2] > z0 && q[2] < z1).length;
    expect(inside(-1.793, -1.5, -1.19, -0.6)).toBe(4);
    expect(inside(1.5, 1.793, 0.6, 1.19)).toBe(8);
    expect(s).toHaveLength(40);
  });
  it('uses the right colours: 3 red NECTAR in the red CELL, 3 blue in the blue one', () => {
    const f = sc.factsAt(0.5);
    expect(f.upwardCell).toEqual({ red: Array(3).fill('nectar_red'), blue: Array(3).fill('nectar_blue') });
    expect(RED_NECTAR.map((i) => d.kinds[i])).toEqual(Array(8).fill('nectar_red'));
    expect(d.kinds.slice(48)).toEqual(Array(8).fill('nectar_blue'));
  });
  it('never touches the wall, a FLOWER or the frame while driving', () => {
    const obs = fieldObstacles(field, outline.height);
    for (const t of times) {
      const r = tightest([boxOf(t)], field.walls, obs);
      expect(r.wall.gap).toBeGreaterThan(-1e-3);
      expect(r.other.gap, `${r.other.what} at ${t}`).toBeGreaterThan(0.04);
    }
  });
  it('stays on the red half (G402)', () => {
    for (const t of times) expect(Math.max(...corners(boxOf(t)).map((q) => q[0]))).toBeLessThan(0);
  });
  it('does not catch spilled balls (G409): each one meets the tile first', () => {
    expect(d.run.landedOn.size).toBe(7);
    for (const l of d.run.landedOn.values()) expect(l.what).toBe('tile');
  });
  it('is still from the end of AUTO on (G403)', () => {
    expect(at(30.01).robots[0]).toEqual(at(34).robots[0]);
  });
  it('leaves POLLEN and NECTAR inside the walls', () => {
    const s = sc.stateAt(sc.duration).balls;
    for (const i of [...POLLEN, 45, 46, 47]) { expect(Math.abs(s[i]![0])).toBeLessThan(1.79); expect(Math.abs(s[i]![2])).toBeLessThan(1.79); expect(s[i]![1]).toBeLessThan(0.05); }
  });
});

describe('believable motion', () => {
  it('keeps to the speed, acceleration and turn limits in starterbot.json', () => {
    const h = 1 / 120, pose = (t: number) => d.boxAt(t);
    let v0 = 0;
    for (let t = 0; t < d.parked; t += h) {
      const a = pose(t), b = pose(t + h);
      const v = Math.hypot(b.cx - a.cx, b.cz - a.cz) / h, w = Math.abs(b.yaw - a.yaw) / h;
      if (w < 1e-6) { expect(v).toBeLessThanOrEqual(p.drive.demoSpeed.value + 1e-6); expect(Math.abs(v - v0) / h).toBeLessThan(p.drive.maxAcceleration.value + 0.05); }
      expect((w * 180) / Math.PI).toBeLessThanOrEqual(p.drive.maxTurnRate.value);
      v0 = w < 1e-6 ? v : 0;
    }
  });
  it('launches slower than the wheel surface runs', () => {
    const surface = (p.launcher.wheelSpeed.value / 28) * 2 * Math.PI * 0.048;
    for (const l of d.launches) expect(Math.hypot(...l.velocity)).toBeLessThan(surface / 2);
  });
  it('has no jumps, and is the same in any order', () => {
    const forward = times.map((t) => sc.stateAt(t));
    for (let i = 1; i < forward.length; i++) forward[i]!.balls.forEach((q, k) => {
      const o = forward[i - 1]!.balls[k]!;
      expect(Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]), `ball ${k} at ${times[i]}`).toBeLessThan(0.12);
    });
    for (const i of [900, 30, 400, 0]) expect(sc.stateAt(times[i]!)).toEqual(forward[i]);
  });
  it('lets no ball sink into another, the tile or the robot', () => {
    const r = (i: number) => (d.kinds[i] === 'pollen' ? 0.0356 : 0.046), loose = [...POLLEN, 45, 46, 47];
    for (const t of times.filter((_, i) => i % 6 === 0)) {
      const b = sc.stateAt(t).balls;
      loose.forEach((i, n) => loose.slice(n + 1).forEach((j) => {
        const gap = Math.hypot(b[i]![0] - b[j]![0], b[i]![1] - b[j]![1], b[i]![2] - b[j]![2]) - r(i) - r(j);
        if (t > 4.3) expect(gap, `${i}/${j} at ${t}`).toBeGreaterThan(-0.012);
      }));
      for (const i of loose) expect(b[i]![1]).toBeGreaterThan(r(i) - 0.002);
    }
  });
});
