/**
 * Runs of real OpModes, recorded by the Java simulator in autosim/. The robot's motion and shots come from the
 * recording; balls, HIVE and points are worked out here exactly as in the scripted demos.
 */
import type { FieldData, RobotData, Vec3 } from '../data';
import { AUTO } from '../rules';
import { toWorld, type Pose, type RobotState, type Scenario } from '../state';
import { cutOut } from './carry';
import { buildPlay } from './play';

/** x, z, yaw, travel left, travel right, intake power, launcher angle, windmill angle; one row every 20 ms. */
export type Row = [number, number, number, number, number, number, number, number];
export interface Recording {
  run: number;
  error: string | null;
  /** When the program returned, seconds after START; -1 = it ran until the end of AUTO. */
  ended: number;
  /** Last time the robot moved. */
  stoppedAt: number;
  movedInInit: number;
  conditions: Record<string, number>;
  shots: { t: number; slot: number; speed: number; side: number; elevation: number; wheel: number }[];
  touches: { t: number; what: string; speed: number }[];
  /** Driver Hub text: time, lines. */
  screen: [number, string][];
  track: Row[];
}
/** In how many of the repeated runs each thing happened; LEAVE and PARK by all robots of the run. `touched` = hit the field or each other. */
export interface Summary { runs: number; tip: number; leave: number; park: number; touched: number }
/** One robot with its program. */
export interface Part { team: number; file: string; recording: Recording }
export interface RunFile { parts: Part[]; summary: Summary }

const STEP = 0.02, DEG = Math.PI / 180;

/** One recorded robot: where it is, what it launches, how its parts turn. */
function follow(rec: Recording, robot: RobotData) {
  const track = rec.track;
  const at = (t: number, k: number): number => {
    const u = Math.min(track.length - 1, Math.max(0, t / STEP)), i = Math.min(track.length - 2, Math.floor(u));
    return track[i]![k]! + (track[i + 1]![k]! - track[i]![k]!) * (u - i);
  };
  const pose = (t: number): Pose => ({ x: at(t, 0), z: at(t, 1), yaw: at(t, 2) });
  const shots = rec.shots.map((s) => {
    const here = pose(s.t), from = toWorld(here, robot.pollen.launcher.exitPoint), dir = here.yaw + s.side, flat = s.speed * Math.cos(s.elevation);
    // The launcher throws over the rear: local +z.
    const velocity: Vec3 = [flat * Math.sin(dir), s.speed * Math.sin(s.elevation), flat * Math.cos(dir)];
    return { slot: s.slot, t: s.t, from, velocity };
  });
  // The intake turns only for the picture.
  const intakeTurn = [0];
  track.forEach((r, i) => intakeTurn.push(intakeTurn[i]! + r[5] * (585 / 60) * 2 * Math.PI * STEP));
  const state = (t: number): RobotState => ({
    kind: 'starterbot', pose: pose(t), travelLeft: at(t, 3), travelRight: at(t, 4), intake: intakeTurn[Math.min(track.length, Math.max(0, Math.round(t / STEP)))]!,
    launcher: at(t, 6), windmill: 4 * DEG + at(t, 7), armLift: 0,
  });
  return { pose, shots, state, stoppedAt: rec.stoppedAt, screen: (t: number) => rec.screen.filter(([s]) => s <= t).at(-1)?.[1] ?? '' };
}

export function buildRecorded(field: FieldData, robot: RobotData, parts: readonly Part[], labelKey: Scenario['labelKey'] = 'runPark', summary?: Summary) {
  const matchLength = AUTO + 5, crew = parts.map((q) => ({ team: q.team, ...follow(q.recording, robot) }));
  const stopped = Math.max(0, ...crew.map((c) => c.stoppedAt));
  const play = buildPlay({ field, robot, crew, duration: matchLength, quietAfter: stopped + 0.1 });
  const { tipStart, tipDone, events, factsAt } = play;
  const tipped = Number.isFinite(tipDone), last = factsAt(AUTO).robots;
  const leave = last.every((q) => !q.touchingWall), park = last.every((q) => q.inOwnLoadingZone);

  const rest = Math.max(stopped, tipped ? tipDone + 3 : 0), cutFrom = Math.ceil(rest) + 1.5;
  const { duration, matchTime, clipTime } = cutOut(0, cutFrom, AUTO - 3, matchLength);

  const duo = crew.length > 1, first = crew[0]!.shots[0], second = crew[1]?.shots[0];
  const captions: Scenario['captions'] = [{ from: 0, key: duo ? 'capDuo' : labelKey === 'runSide' ? 'capSide' : 'capRun' }];
  if (first) captions.push({ from: Math.max(duo ? 2 : 0.6, first.t - 0.2), key: 'capRunLaunch' });
  if (tipped) captions.push({ from: tipStart, key: 'capEnough' }, { from: tipDone, key: 'capTipped' });
  if (second) captions.push({ from: second.t - 0.4, key: 'capDuoSecond' }, { from: crew[1]!.shots.at(-1)!.t + 3, key: 'capRunDrive' });
  else if (tipped) captions.push({ from: tipDone + 4, key: 'capRunDrive' });
  if (duration < matchLength) captions.push({ from: cutFrom, key: 'capSkip' });
  captions.push({ from: clipTime(AUTO), key: !leave ? 'capRunEndNone' : !park ? 'capRunEndLeave' : duo ? 'capDuoEnd' : 'capAutoEnd' });

  const scenario: Scenario = {
    labelKey, duration, robots: crew.map((c) => c.team), events, matchTime, clipTime, factsAt, captions,
    program: { summary, parts: parts.map((q, i) => ({ team: q.team, file: q.file, screen: (t) => crew[i]!.screen(matchTime(t)) })) },
    stateAt(clip) {
      const t = matchTime(clip);
      return { robots: crew.map((c) => c.state(t)), hives: play.hivesAt(t), balls: play.ballsAt(t) };
    },
  };
  return { ...play, scenario, tipped, leave, park };
}
