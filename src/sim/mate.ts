/** The other robot of the alliance: it plays a recorded run of its own program and is not worked out again. */
import type { RobotData, Vec3 } from '../data';
import { toWorld, type Pose, type StarterBotState } from '../state';
import type { Arena } from './arena';

export interface MateShot { slot: number; t: number; from: Vec3; velocity: Vec3 }
export interface Mate { team: number; state(t: number): StarterBotState; pose(t: number): Pose; shots: readonly MateShot[] }

/** The launches of a finished run, as the balls felt them. Slot 0 leaves first. */
export function shotsOf(arena: Arena, robot: RobotData): MateShot[] {
  return arena.shots.map((q, slot) => {
    const dir = q.pose.yaw + q.side, flat = q.speed * Math.cos(q.elevation);
    return { slot, t: q.t, from: toWorld(q.pose, robot.pollen.launcher.exitPoint), velocity: [flat * Math.sin(dir), q.speed * Math.sin(q.elevation), flat * Math.cos(dir)] };
  });
}
/** A finished run as the partner of another one. */
export function mateOf(arena: Arena, robot: RobotData, team: number): Mate {
  const state = (t: number) => arena.stateAt(t).robots[0] as StarterBotState;
  return { team, state, pose: (t) => state(t).pose, shots: shotsOf(arena, robot) };
}
