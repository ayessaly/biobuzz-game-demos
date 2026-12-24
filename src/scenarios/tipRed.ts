/**
 * Demo 1: in AUTO one red StarterBot launches its four POLLEN, tips the red HIVE, leaves the wall and parks.
 * This file says what the robot does. Where the balls go is worked out, and points come from the scoring engine.
 */
import { robotOutline } from '../collision';
import p from '../config/starterbot.json';
import type { FieldData, RobotData, Vec3 } from '../data';
import { driveAt, type Arc, type DriveSample } from '../player/drive';
import { AUTO } from '../rules';
import { toWorld, type Pose, type Scenario, type StarterBotState } from '../state';
import { buildPlay } from './play';

const DEG = Math.PI / 180, G = 9.81;

function sequence(begin: number, moves: Omit<Arc, 'start'>[]): Arc[] {
  let start = begin;
  return moves.map((m) => { const a = { ...m, start }; start += m.duration; return a; });
}

/** Launch velocity that passes through `to`, at the fixed launcher angle. */
export function aim(from: Vec3, to: Vec3, elevation: number): Vec3 {
  const dx = to[0] - from[0], dz = to[2] - from[2], d = Math.hypot(dx, dz), h = to[1] - from[1];
  const drop = d * Math.tan(elevation) - h;
  if (drop <= 0) throw new Error('target is out of reach at this angle');
  const v = Math.sqrt((G * d * d) / (2 * Math.cos(elevation) ** 2 * drop)), flat = v * Math.cos(elevation);
  return [(flat * dx) / d, v * Math.sin(elevation), (flat * dz) / d];
}

export function startOf(field: FieldData, robot: RobotData): Pose {
  // Front bumper on the audience wall, rear to the red HIVE, because this robot launches backwards.
  return { x: field.hives.red.pivot[0], z: field.walls.inner_z[1] + robotOutline(robot).minZ, yaw: Math.PI };
}

/** Launch the first `count` POLLEN from the wall, then drive to the LOADING ZONE and stop. Times count from the first moment. */
export function autoMoves(field: FieldData, robot: RobotData, count = 4) {
  const start = startOf(field, robot), track = robot.drive.trackWidth.middle;
  const shotTimes = p.launcher.gaps.value.slice(0, count - 1).reduce<number[]>((a, g) => [...a, a.at(-1)! + g], [p.launcher.spinUp.value]);
  const from = toWorld(start, robot.pollen.launcher.exitPoint);
  const shots = shotTimes.map((t, i) => ({
    slot: i, t, from,
    velocity: aim(from, [field.hives.red.pivot[0] + p.launcher.spread.value[i]!, 1.5, 0.33], p.launcher.elevation.value * DEG),
  }));

  // Drive like a simple program: back, turn, forward, turn, forward. It is gone before the spilled balls roll in.
  const leave = shotTimes.at(-1)! + 0.25;
  const arcs = sequence(leave, [
    { duration: 0.6, distance: -0.085, turn: 0 },
    { duration: 1.0, distance: 0, turn: -90 * DEG },
    { duration: 1.9, distance: 1.0, turn: 0 },
    { duration: 1.0, distance: 0, turn: -90 * DEG },
    { duration: 4.0, distance: 2.3, turn: 0 },
  ]);
  const drive = (t: number) => driveAt(start, arcs, track, t);
  const parked = arcs.at(-1)!.start + arcs.at(-1)!.duration;

  const wheelRate = (p.launcher.wheelSpeed.value / 28) * 2 * Math.PI, lastShot = shotTimes.at(-1)!;
  const spin = (t: number): number => {
    const up = p.launcher.spinUp.value, off = lastShot + 0.6, down = 1.5;
    const rise = (x: number) => (x <= 0 ? 0 : x < up ? (x * x) / (2 * up) : x - up / 2);
    return wheelRate * (rise(Math.min(t, off)) + (t > off ? Math.min(t - off, down) - Math.min(t - off, down) ** 2 / (2 * down) : 0));
  };
  const state = (d: DriveSample, t: number, fed: number): StarterBotState =>
    ({ kind: 'starterbot', ...d, intake: 0, launcher: spin(t), windmill: (4 + 90 * fed) * DEG, armLift: 0 });
  return { start, shotTimes, shots, arcs, drive, parked, state };
}

/** Same, on the far wall: a little towards the middle, because a FLOWER stands beside the HIVE there. */
export function farStart(field: FieldData, robot: RobotData): Pose {
  return { x: -0.26, z: field.walls.inner_z[0] - robotOutline(robot).minZ, yaw: 0 };
}
/** Front bumper on the red wall, between the FLOWER and the GARDEN. */
export function sideStart(field: FieldData, robot: RobotData): Pose {
  return { x: field.walls.inner_x[0] - robotOutline(robot).minZ, z: 1.34, yaw: Math.PI / 2 };
}

export function buildTipRed(field: FieldData, robot: RobotData, team = 0) {
  const matchLength = AUTO + 5;
  const { start, shotTimes, shots, arcs, drive, parked, state } = autoMoves(field, robot);
  const play = buildPlay({ field, robot, crew: [{ team, pose: (t) => drive(t).pose, shots }], duration: matchLength, quietAfter: parked });
  const { events, factsAt, tipStart, tipDone, fed } = play;

  // The robot has parked and only waits for AUTO to end: that wait is cut out.
  const cutFrom = Math.ceil(parked) + 1.5, cutTo = AUTO - 3, cut = cutTo - cutFrom;
  const matchTime = (t: number) => (t < cutFrom ? t : t + cut);
  const clipTime = (m: number) => (m < cutFrom ? m : Math.max(cutFrom, m - cut));

  const scenario: Scenario = {
    labelKey: 'demoTip', duration: matchLength - cut, robots: [team], events, matchTime, clipTime, factsAt,
    captions: [
      { from: 0, key: 'capStart' }, { from: shotTimes[0]! - 0.2, key: 'capLaunch' }, { from: tipStart, key: 'capEnough' },
      { from: tipDone, key: 'capTipped' }, { from: tipDone + 4, key: 'capDrive' }, { from: cutFrom, key: 'capSkip' }, { from: clipTime(AUTO), key: 'capAutoEnd' },
    ],
    stateAt(clip) {
      const t = matchTime(clip);
      const d = drive(t);
      return {
        robots: [state(d, t, fed(t))],
        hives: play.hivesAt(t), balls: play.ballsAt(t),
      };
    },
  };
  return { ...play, scenario, parked, cutFrom, cutTo, arcs, start };
}
