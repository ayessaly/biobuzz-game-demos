/** Where POLLEN lies inside the StarterBot, from its four places in the hopper to the end of the launcher. Robot space. */
import type { RobotData, Vec3 } from '../data';

/** Time a POLLEN needs from the hopper to the end of the curved plate. */
export const FEED = 0.16;

export function hopper(robot: RobotData) {
  const slots = robot.pollen.storage;
  const path = robot.pollen.path.slice(robot.pollen.path.findIndex((q) => q.what.startsWith('windmill cell'))).map((q) => q.p);
  const lengths = path.map((q, i) => (i ? Math.hypot(...q.map((v, k) => v - path[i - 1]![k]!)) : 0));
  const total = lengths.reduce((a, b) => a + b, 0);
  return {
    /** Place number `at`, 0 = leaves next; between two whole numbers the ball is moving up. */
    place(at: number): Vec3 {
      const u = Math.max(0, at), i = Math.min(slots.length - 2, Math.floor(u)), k = u - i;
      return slots[i]!.p.map((v, a) => v + (slots[i + 1]!.p[a]! - v) * k) as Vec3;
    },
    /** On the way through the launcher, 0 → 1. */
    launching(u: number): Vec3 {
      let s = u * u * total; // the wheel speeds the ball up
      for (let i = 1; i < path.length; i++) {
        if (s <= lengths[i]! || i === path.length - 1) { const k = Math.min(1, s / lengths[i]!); return path[i]!.map((v, a) => path[i - 1]![a]! + (v - path[i - 1]![a]!) * k) as Vec3; }
        s -= lengths[i]!;
      }
      return path[0]!;
    },
  };
}
