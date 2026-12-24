/**
 * The short scoring demos and the tour, checked from the outside: positions are measured with this file's own arithmetic,
 * expected points are typed from the manual (TU14: Table 10-2 p. 91, G407 p. 108, G410 p. 110, G426-G427 p. 117-118, R105 p. 123).
 */
import { describe, expect, it } from 'vitest';
import { circleGap, corners, fieldObstacles, robotBox, tightest } from '../src/collision';
import { genericOutline, inTray } from '../src/robots/genericShape';
import { buildEndgame } from '../src/scenarios/endgame';
import { buildFlower } from '../src/scenarios/flower';
import { buildGarden } from '../src/scenarios/garden';
import { buildTour } from '../src/scenarios/tour';
import { pendingLines, scoreLines, totals } from '../src/scoring';
import type { GenericState, Scenario } from '../src/state';
import { field, outline, robot } from './data';

const flower = buildFlower(field), garden = buildGarden(field), end = buildEndgame(field, robot), tour = buildTour(field, robot);
const kinds = flower.kinds, RED = 40, BLUE = 48;
const r = (i: number) => (i < RED ? 0.0356 : 0.046);
const final = (s: Scenario) => totals(scoreLines(s.events));
const ticks = (s: Scenario, hz = 30) => Array.from({ length: Math.floor(s.duration * hz) + 1 }, (_, i) => i / hz);
/** Points of one FLOWER by hand: balls from the bottom up, 2 each for the highest NECTAR, 5 for the lowest. */
const flowerByHand = (balls: readonly (readonly number[])[], x: number, z: number) => {
  const inside = balls.flatMap((b, i) => (Math.hypot(b[0]! - x, b[2]! - z) < 0.05 && b[1]! + r(i) > 0.0992 && b[1]! - r(i) < 0.5437 ? [{ i, y: b[1]! }] : [])).sort((a, b) => a.y - b.y);
  const nectar = inside.filter((q) => q.i >= RED).map((q) => (q.i < BLUE ? 'red' : 'blue')), p = { red: 0, blue: 0 };
  if (nectar.length) { p[nectar[0]!] += 5; p[nectar.at(-1)!] += 2 * inside.length; }
  return p;
};

describe('FLOWER demo', () => {
  const s = flower.scenario, balls = (t: number) => s.stateAt(t).balls;
  const at = (t: number) => flowerByHand(balls(t), 0.5942, 1.7283);
  it('goes 13:0, 5:10, 17:0, measured from the pictures', () => {
    expect(at(flower.landed[0]! - 1)).toEqual({ red: 0, blue: 0 });
    expect(flower.landed.map((t) => at(t + 0.2))).toEqual([{ red: 13, blue: 0 }, { red: 5, blue: 10 }, { red: 17, blue: 0 }]);
  });
  it('shows the same numbers on the scoreboard, and ends 27:10', () => {
    const soon = flower.landed.map((t) => { const q = totals(pendingLines(s.matchTime(t + 0.2), s.factsAt(s.matchTime(t + 0.2)))); return (['red', 'blue'] as const).map((a) => (q[a].by.flower_bottom ?? 0) + (q[a].by.flower_owned ?? 0)); });
    expect(soon).toEqual([[13, 0], [5, 10], [17, 0]]);
    const f = final(s);
    expect([f.red.total, f.blue.total]).toEqual([17 + 4 + 3 * 2, 4 + 3 * 2]);
  });
  it('puts no NECTAR on the field or into a FLOWER before 1:00 left (G410, G426)', () => {
    for (const t of ticks(s)) if (s.matchTime(t) < 98) for (const i of [40, 41, 54]) expect(Math.abs(balls(t)[i]![0])).toBeGreaterThan(1.79);
    for (const d of flower.drops) expect(s.matchTime(d.t)).toBeGreaterThan(98);
  });
  it('brings NECTAR over the wall and onto the tiles of its own LOADING ZONE first (G427)', () => {
    for (const [i, side] of [[40, -1], [41, -1], [54, 1]] as const) {
      const down = ticks(s, 120).find((t) => Math.abs(balls(t)[i]![0]) < 1.79 && balls(t)[i]![1] < 0.0465)!;
      const [x, , z] = balls(down)[i]!;
      expect(side * x).toBeGreaterThan(1.5012); expect(side * z).toBeGreaterThan(0.6072); expect(side * z).toBeLessThan(1.1836);
      for (const t of ticks(s, 120)) if (Math.abs(Math.abs(balls(t)[i]![0]) - 1.795) < 0.046 && t < down) expect(balls(t)[i]![1]).toBeGreaterThan(0.2957 + 0.046);
    }
  });
});

describe('GARDEN demo', () => {
  const s = garden.scenario;
  const inRed = (t: number) => s.stateAt(t).balls.filter((b, i) => b[1] < 0.1 && b[0] + r(i) > -1.7806 && b[0] - r(i) < -1.2042 && b[2] + r(i) > 1.7298).length;
  it('fills the red GARDEN from 4 to 8, one by one', () => {
    expect([0, ...garden.released.map((t) => t + 0.7)].map(inRed)).toEqual([4, 5, 6, 7, 8]);
    const f = final(s);
    expect([f.red.total, f.blue.total]).toEqual([8 + 6, 4 + 6]);
    expect([f.red.by.garden, f.blue.by.garden]).toEqual([8, 4]);
  });
});

describe('last 16 seconds', () => {
  const s = end.scenario;
  it('ends 19:10 without a tip: 5 balls in the CELL, PARK, GARDEN', () => {
    const b = s.stateAt(16).balls;
    const high = (from: number, to: number) => b.slice(from, to).filter((q) => q[1] > 1.1).length;
    expect([high(0, 40), high(40, 48), high(48, 56)]).toEqual([2, 3, 3]);
    expect((s.stateAt(16).hives.red * 180) / Math.PI).toBeCloseTo(-30, 1);
    expect(corners(robotBox(outline, s.stateAt(16).robots[0]!.pose)).some(([x, z]) => x < -1.5012 && z > -1.1836 && z < -0.6072)).toBe(true);
    const f = final(s);
    expect(f.red.by).toEqual({ cell_remaining: 10, park: 5, garden: 4 });
    expect(f.blue.by).toEqual({ cell_remaining: 6, garden: 4 });
  });
  it('stands still when the match is over (G404)', () => {
    expect(end.parked).toBeLessThan(16);
    expect(s.stateAt(16).robots[0]!.pose).toEqual(s.stateAt(22).robots[0]!.pose);
  });
});

describe('tour', () => {
  it('shows a legal start (G304) and no points', () => {
    const f = tour.scenario.factsAt(0);
    expect(f.robots.map((q) => [q.touchingWall, q.inOwnLoadingZone])).toEqual([[true, false], [true, false]]);
    expect(tightest(tour.boxes, field.walls, fieldObstacles(field, 0.46)).other.gap).toBeGreaterThan(0.05);
    expect(Math.max(...corners(tour.boxes[0]!).map((c) => c[0]))).toBeLessThan(0);
    expect(Math.min(...corners(tour.boxes[1]!).map((c) => c[0]))).toBeGreaterThan(0);
    expect(tour.preload.size).toBe(8);
    expect(pendingLines(0, f)).toEqual([]);
  });
});

describe.each([['FLOWER', flower.scenario], ['GARDEN', garden.scenario]] as const)('invented robots in the %s demo', (_, s) => {
  const obstacles = fieldObstacles(field, 0.74);
  it('touch no wall, FLOWER, frame or each other', () => {
    for (const t of ticks(s)) {
      const g = tightest(s.stateAt(t).robots.map((q) => robotBox(genericOutline, q.pose)), field.walls, obstacles);
      expect(g.wall.gap, `${g.wall.what} at ${t}`).toBeGreaterThan(0.01);
      expect(g.other.gap, `${g.other.what} at ${t}`).toBeGreaterThan(0.015);
    }
  });
  it('stay inside 18 x 24 x 29 in with the tray out (R105), and clear of the FLOWER top', () => {
    for (const t of ticks(s)) for (const q of s.stateAt(t).robots as GenericState[]) {
      const low = inTray(q.tray, 0, 0), high = inTray(q.tray, 0.3, 0.1);
      expect(Math.max(low[1], high[1], inTray(q.tray, 0.03, 0.14)[1])).toBeLessThan(0.7366);
      expect(0.2 - low[2]).toBeLessThan(0.6096);
      expect(low[1]).toBeGreaterThan(0.004);
      if (-low[2] > 0.2) expect(low[1]).toBeGreaterThan(0.5437);
    }
  });
  it('keep to the speed we gave them and never control more than 4 balls (G407)', () => {
    for (const t of ticks(s)) {
      const a = s.stateAt(t), b = s.stateAt(Math.min(s.duration, t + 0.01));
      a.robots.forEach((q, i) => {
        if (s.matchTime(t + 0.01) - s.matchTime(t) < 0.02) expect(Math.hypot(b.robots[i]!.pose.x - q.pose.x, b.robots[i]!.pose.z - q.pose.z) / 0.01).toBeLessThan(1.31);
        expect(a.balls.filter((p) => circleGap(p[0], p[2], 0, robotBox(genericOutline, q.pose)) < 0).length).toBeLessThanOrEqual(4);
      });
    }
  });
  it('let no ball sink into another one or jump', () => {
    const first = s.stateAt(0).balls;
    let before = first;
    for (const t of ticks(s, 60)) {
      const b = s.stateAt(t).balls;
      const moving = b.map((_, i) => i).filter((i) => b[i]!.some((v, k) => Math.abs(v - first[i]![k]!) > 1e-6) || i >= RED);
      for (const i of moving) {
        expect(b[i]![1]).toBeGreaterThan(Math.min(r(i), 0.0338) - 1e-3);
        expect(Math.hypot(...b[i]!.map((v, k) => v - before[i]![k]!)), `ball ${i} at ${t}`).toBeLessThan(0.09);
        let gap = Infinity, other = -1;
        b.forEach((q, j) => { const g = j === i ? Infinity : Math.hypot(q[0] - b[i]![0], q[1] - b[i]![1], q[2] - b[i]![2]) - r(i) - r(j); if (g < gap) { gap = g; other = j; } });
        expect(gap, `${kinds[i]} ${i} / ${other} at ${t}`).toBeGreaterThan(-0.008);
      }
      before = b;
    }
  });
});
