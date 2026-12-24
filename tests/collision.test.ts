import { describe, expect, it } from 'vitest';
import { circleGap, corners, fieldObstacles, gap, robotBox, tightest, wallGap, type Obb } from '../src/collision';
import { startOf } from '../src/scenarios/tipRed';
import { field, outline, robot } from './data';

const box = (cx: number, cz: number, yaw = 0): Obb => ({ cx, cz, hx: 0.5, hz: 0.25, yaw });

describe('oriented boxes', () => {
  it('measures overlap and distance', () => {
    expect(gap(box(0, 0), box(1.2, 0))).toBeCloseTo(0.2);
    expect(gap(box(0, 0), box(0.9, 0))).toBeCloseTo(-0.1);
    // a quarter turn makes the long side point along z
    expect(gap(box(0, 0), box(0.9, 0, Math.PI / 2))).toBeCloseTo(0.15);
    expect(gap(box(0, 0), box(0, 0.7, Math.PI / 2))).toBeCloseTo(-0.05);
  });
  it('sees that a turned box fits where its bounding box does not', () => {
    const a = box(0, 0, Math.PI / 4), b: Obb = { cx: 0.5, cz: 0.5, hx: 0.1, hz: 0.1, yaw: 0 };
    expect(gap(a, b)).toBeGreaterThan(0);
  });
  it('uses the same turning direction as three.js rotation.y', () => {
    // robot at yaw +90 degrees has its front (-Z) towards -X
    const b = robotBox(outline, { x: 0, z: 0, yaw: Math.PI / 2 });
    expect(Math.min(...corners(b).map((c) => c[0]))).toBeCloseTo(outline.minZ);
    expect(Math.max(...corners(b).map((c) => c[0]))).toBeCloseTo(outline.maxZ);
  });
  it('checks walls and circles', () => {
    expect(wallGap(box(1.2, 0), field.walls)).toBeCloseTo(1.7929 - 1.7);
    expect(wallGap(box(1.5, 0), field.walls)).toBeLessThan(0);
    expect(circleGap(0.8, 0.65, 0.1, box(0, 0))).toBeCloseTo(0.4);
    expect(circleGap(0.45, 0, 0.1, box(0, 0))).toBeCloseTo(-0.15);
  });
});

describe('field obstacles', () => {
  const obs = fieldObstacles(field, outline.height);
  it('has four flowers, two foot bars and four legs, and nothing the robot passes under', () => {
    const count = (n: string) => obs.filter((o) => o.name.startsWith(n)).length;
    expect([count('flower_'), count('foot_bar'), count('a_frame_leg'), obs.length]).toEqual([4, 2, 4, 10]);
  });
  it('detects a robot on a foot bar, on a leg and on a flower, and a free one', () => {
    const hits = (x: number, z: number, yaw = 0) => {
      const b = robotBox(outline, { x, z, yaw });
      return obs.filter((o) => gap(b, o.box) < 0).map((o) => o.name);
    };
    expect(hits(0.7, 0)).toContain('foot_bar');
    expect(hits(0.4, 0.5)).toContain('a_frame_leg');
    expect(hits(-0.5942, -1.5)).toEqual(['flower_far_wall']);
    expect(hits(0, 0)).toEqual([]);
  });
});

describe('starting places', () => {
  const boxes = [robotBox(outline, startOf(field, robot))];
  it('fits the starting cube without the power switch', () => {
    const c = robot.dimensions.startingCube;
    expect(Math.max(2 * boxes[0]!.hx, 2 * boxes[0]!.hz, outline.height)).toBeLessThanOrEqual(c);
  });
  it('touches the wall, stays on its own side and hits nothing', () => {
    boxes.forEach((b) => {
      expect(Math.abs(wallGap(b, field.walls))).toBeLessThan(1e-3);
      const xs = corners(b).map((c) => c[0]);
      expect(Math.max(...xs)).toBeLessThan(0);
    });
    expect(tightest(boxes, field.walls, fieldObstacles(field, outline.height)).other.gap).toBeGreaterThan(0.05);
  });
  it('is clear of the loading zones and gardens', () => {
    for (const a of ['red', 'blue'] as const) for (const k of ['loading_zone', 'garden'] as const) {
      const { x, z } = field.zones[a][k];
      const zone: Obb = { cx: (x[0] + x[1]) / 2, cz: (z[0] + z[1]) / 2, hx: (x[1] - x[0]) / 2, hz: (z[1] - z[0]) / 2, yaw: 0 };
      for (const b of boxes) expect(gap(b, zone)).toBeGreaterThan(0);
    }
  });
});
