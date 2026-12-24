/**
 * What follows from StarterBots that launch POLLEN at a HIVE: where the balls go, when a HIVE tips, what is assessed.
 * Used by the scripted demo and by recorded runs of real autonomous code, so both obey the same physics and scoring.
 */
import { fieldObstacles, robotBox, robotOutline } from '../collision';
import { teams } from '../config/teams';
import type { Alliance, FieldData, RobotData, Vec3 } from '../data';
import { FEED, hopper } from '../robots/hopper';
import { runBalls, type Launch } from '../physics/balls';
import { ease } from '../player/drive';
import { AUTO } from '../rules';
import type { FieldFacts, GameEvent } from '../scoring';
import { ballKinds, toWorld, type Pose } from '../state';
import { ballFacts, robotFact } from './facts';
import { setupBalls } from './setup';


/** Stands for a ball that is inside a robot. */
const OFF: Vec3 = [0, 9, 0];

/** One shot: where the ball leaves the robot and how fast. Slot 0 leaves first. */
export interface Shot { slot: number; t: number; from: Vec3; velocity: Vec3 }
export interface Player {
  team: number;
  pose: (t: number) => Pose;
  shots: Shot[];
  /** Where preload POLLEN lies that the robot no longer has: the last slots are empty. */
  loose?: Vec3[];
}
export interface PlayInput { field: FieldData; robot: RobotData; crew: Player[]; duration: number; quietAfter: number }

export function buildPlay({ field, robot, crew, duration, quietAfter }: PlayInput) {
  const outline = robotOutline(robot), kinds = ballKinds(field), sides = crew.map((c) => teams[c.team]!.alliance);
  const { balls: staged, preload } = setupBalls(field, sides, crew.map((c) => c.loose ?? []));
  const shotTimes = crew.map((c) => c.shots.map((q) => q.t));
  const ballIn = (i: number, slot: number) => [...preload].find(([, q]) => q.robot === i && q.slot === slot)![0];
  const launches: Launch[] = crew.flatMap((c, i) => c.shots.map((q) => ({ ball: ballIn(i, q.slot), t: q.t, from: q.from, velocity: q.velocity })));
  const boxAt = (t: number, i = 0) => robotBox(outline, crew[i]!.pose(t));

  const run = runBalls({
    field, kinds, start: staged, launches, duration, quietAfter, obstacles: fieldObstacles(field, 0.09),
    robots: (t) => crew.map((_, i) => ({ box: boxAt(t, i), height: outline.height })),
  });
  /** First TIP of the red HIVE; Infinity when there is none. */
  const first = run.tips.find((q) => q.hive === 'red'), tipStart = first?.start ?? Infinity, tipDone = first?.done ?? Infinity;

  const facts = (t: number) => crew.map((c, i) => robotFact(field, c.team, sides[i]!, boxAt(t, i)));
  const shooter = (ball: number) => crew[preload.get(ball)?.robot ?? 0]!.team;
  const events: GameEvent[] = [
    ...run.tips.map((q): GameEvent => ({ kind: 'tip', t: q.done, hive: q.hive, team: shooter(q.last) })),
    { kind: 'autoEnd', t: AUTO, facts: { robots: facts(AUTO) } },
  ];
  const ballKindsIn = (side: Alliance, t: number) => run.raised(side, t).map((i) => kinds[i]!);
  const factsAt = (t: number): FieldFacts => ({
    robots: facts(t), upwardCell: { red: ballKindsIn('red', t), blue: ballKindsIn('blue', t) },
    ...ballFacts(field, kinds, staged.map((q, i) => run.at(i, t) ?? (preload.has(i) ? OFF : q))),
  });

  // Mechanisms
  const inside = hopper(robot);
  /** Ball places moved up by the windmill: whole number = that many balls already gone. */
  const fed = (t: number, i = 0) => shotTimes[i]!.reduce((n, s) => n + ease((t - s + FEED) / 0.3), 0);
  const inHopper = (robotIndex: number, slot: number, t: number): Vec3 => {
    const t0 = (shotTimes[robotIndex]![slot] ?? Infinity) - FEED;
    return t >= t0 ? inside.launching((t - t0) / FEED) : inside.place(slot - fed(t, robotIndex));
  };

  const ballsAt = (t: number): Vec3[] => staged.map((q, i) => {
    const mine = preload.get(i);
    return run.at(i, t) ?? (mine ? toWorld(crew[mine.robot]!.pose(t), inHopper(mine.robot, mine.slot, t)) : q);
  });
  const hivesAt = (t: number) => ({ red: run.hiveAngle('red', t), blue: run.hiveAngle('blue', t) });

  return { run, tipStart, tipDone, hivesAt, events, factsAt, ballsAt, fed, boxAt, preload, launches, kinds, outline };
}
