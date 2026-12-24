import { describe, expect, it } from 'vitest';
import { Clock } from '../src/player/clock';
import { driveAt } from '../src/player/drive';
import { digitBoxes, PLAQUE } from '../src/robots/plaqueLayout';

describe('tank drive', () => {
  it('rolls each side by the path length of that side, without slip', () => {
    const w = 0.4, arcs = [{ start: 0, duration: 2, distance: 0.8, turn: 1.1 }];
    let left = 0, right = 0;
    const side = (t: number, s: number) => {
      const { pose: p } = driveAt({ x: 0, z: 0, yaw: 0.3 }, arcs, w, t);
      return [p.x + s * Math.cos(p.yaw) * w / 2, p.z - s * Math.sin(p.yaw) * w / 2] as const;
    };
    for (let i = 0; i < 2000; i++) {
      const t = i / 1000, u = (i + 1) / 1000;
      left += Math.hypot(side(u, -1)[0] - side(t, -1)[0], side(u, -1)[1] - side(t, -1)[1]);
      right += Math.hypot(side(u, 1)[0] - side(t, 1)[0], side(u, 1)[1] - side(t, 1)[1]);
    }
    const end = driveAt({ x: 0, z: 0, yaw: 0.3 }, arcs, w, 2);
    expect(end.travelLeft).toBeCloseTo(left, 4);
    expect(end.travelRight).toBeCloseTo(right, 4);
  });
});

describe('clock', () => {
  it('plays at the chosen speed, stops at the end and starts again', () => {
    const c = new Clock(10);
    c.advance(1); expect(c.time).toBe(0);
    c.play(); c.setSpeed(2); c.advance(1.5); expect(c.time).toBe(3);
    c.seek(-5); expect(c.time).toBe(0);
    c.seek(9); c.advance(5); expect([c.time, c.playing]).toEqual([10, false]);
    c.play(); expect([c.time, c.playing]).toEqual([0, true]);
  });
});

describe('plaque', () => {
  it('meets the size rules asked for', () => {
    expect(PLAQUE.width).toBeGreaterThanOrEqual(165);
    expect(PLAQUE.height).toBeGreaterThanOrEqual(64);
    const b = digitBoxes(5), last = b[4]!;
    for (const d of b) { expect(d.h).toBe(57); expect(d.y).toBeGreaterThanOrEqual(6); }
    expect(b[0]!.x).toBeGreaterThanOrEqual(6);
    expect(PLAQUE.width - last.x - last.w).toBeGreaterThanOrEqual(6);
  });
});
