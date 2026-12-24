/** Tank-drive motion in closed form: arcs with a smooth start and stop, evaluated directly at any time. */
import type { Pose } from '../state';

/** Drive an arc: signed distance in metres (negative = reverse), turn in radians (positive = left). */
export interface Arc { start: number; duration: number; distance: number; turn: number }

export const ease = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

export function along(p: Pose, distance: number, turn: number): Pose {
  const yaw = p.yaw + turn;
  if (Math.abs(turn) < 1e-9)
    return { x: p.x - Math.sin(p.yaw) * distance, z: p.z - Math.cos(p.yaw) * distance, yaw };
  const r = distance / turn;
  return { x: p.x + r * (Math.cos(yaw) - Math.cos(p.yaw)), z: p.z - r * (Math.sin(yaw) - Math.sin(p.yaw)), yaw };
}

export interface DriveSample { pose: Pose; travelLeft: number; travelRight: number }

export function driveAt(start: Pose, arcs: readonly Arc[], track: number, t: number): DriveSample {
  let pose = start, travelLeft = 0, travelRight = 0;
  for (const a of arcs) {
    const k = ease((t - a.start) / a.duration);
    if (k === 0) break;
    const d = a.distance * k, th = a.turn * k;
    pose = along(pose, d, th);
    travelLeft += d - (th * track) / 2;
    travelRight += d + (th * track) / 2;
  }
  return { pose, travelLeft, travelRight };
}

/** The same way back in reverse gear. */
export function thereAndBack(out: readonly Omit<Arc, 'start'>[], begin: number, pause: number): Arc[] {
  const arcs: Arc[] = [];
  let t = begin;
  for (const a of out) { arcs.push({ ...a, start: t }); t += a.duration; }
  t += pause;
  for (const a of [...out].reverse()) {
    arcs.push({ start: t, duration: a.duration, distance: -a.distance, turn: -a.turn });
    t += a.duration;
  }
  return arcs;
}
