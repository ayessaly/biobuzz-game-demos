/** Two real programs of one alliance on one field: StarterBot Route tips the HIVE, StarterBot Partner comes after it. */
import { fieldObstacles, robotBox, robotOutline, tightest } from '../collision';
import type { FieldData, RobotData } from '../data';
import { AUTO } from '../rules';
import { startPose, type StartPlace } from '../scenarios/lab';
import { scoreLines, totals } from '../scoring';
import { mateOf, shotsOf, type Mate } from '../sim/mate';
import { AFTER, compile, Session } from '../sim/session';
import type { Caption, SimState } from '../state';
import { edit, FLOWER_SECONDS } from './edit';
import { record, type Tape } from './tape';

const ROUTE = 0, PARTNER = 1;

export function runAuto(source: string, place: StartPlace, team: number, field: FieldData, robot: RobotData, more: { run?: number; mate?: Mate; flower?: number } = {}): Session {
  const program = compile(source), s = new Session({ field, robot, team, start: startPose(place, field, robot), program, op: program.opModes[0]!, ...more });
  while (!s.done) s.advance(0.5);
  return s;
}

export interface Pair { route: Session; partner: Session }
export function playPair(level: 'C' | 'D', run: number, routeFile: string, partnerFile: string, field: FieldData, robot: RobotData, changes: Record<string, string> = {}): Pair {
  const route = runAuto(edit(routeFile, { LEVEL: "'C'" }), 'hive', ROUTE, field, robot, { run: run * 7 });
  const partner = runAuto(edit(partnerFile, { LEVEL: `'${level}'`, ...changes }), 'far', PARTNER, field, robot, { run, mate: mateOf(route.arena, robot, ROUTE), flower: level === 'D' ? FLOWER_SECONDS : undefined });
  return { route, partner };
}
export function pairResult({ route, partner }: Pair, field: FieldData, robot: RobotData) {
  const { arena } = partner, outline = robotOutline(robot), corner = fieldObstacles(field, outline.height), facts = arena.factsAt(AUTO).robots;
  let between = Infinity;
  for (let t = 0; t < AUTO; t += 0.05) between = Math.min(between, tightest(arena.stateAt(t).robots.map((r) => robotBox(outline, r.pose)), field.walls, corner).between);
  return {
    error: route.error ?? partner.error, points: totals(scoreLines(arena.events)).red.total, tips: arena.events.flatMap((e) => (e.kind === 'tip' && e.hive === 'red' ? [e.t] : [])), leave: facts.every((q) => !q.touchingWall), park: facts.every((q) => q.inOwnLoadingZone),
    landed: arena.landed, shots: arena.shots.length, between, touched: [...route.arena.robot.touches, ...arena.robot.touches].filter((q) => q.what === 'wall' || q.what === 'partner').length,
  };
}

export function pairTape(level: 'C' | 'D', pair: Pair, summary: { runs: number; tip: number; leave: number; park: number; touched: number }, robot: RobotData): Tape {
  const { route, partner } = pair, { arena } = partner, tips = arena.events.flatMap((e) => (e.kind === 'tip' ? [e.t] : [])), shots = arena.shots, end = AUTO + AFTER;
  const captions: Caption[] = [{ from: 0, key: 'capPairStart' }, { from: route.arena.shots[0]!.t - 0.2, key: 'capRunLaunch' }, { from: tips[0]!, key: 'capPairWait' }, { from: shots[0]!.t - 0.4, key: level === 'C' ? 'capPairFill' : 'capTwoFill' }];
  if (level === 'C') captions.push({ from: shots[3]!.t + 2.5, key: 'capRunDrive' }, { from: AUTO, key: 'capPairEnd' });
  else captions.push({ from: shots[3]!.t + 1.6, key: 'capTwoPick' }, { from: shots[4]!.t - 0.4, key: 'capTwoAgain' }, { from: tips[1]!, key: 'capTwoTip' }, { from: AUTO, key: 'capTwoEnd' });
  const swap = (s: SimState): SimState => ({ ...s, robots: [s.robots[1]!, s.robots[0]!] });
  const film = {
    begin: 0, end, bots: [ROUTE, PARTNER].map((team) => ({ kind: 'starterbot' as const, team })), events: arena.events.filter((e) => e.kind !== 'matchEnd'), placed: [], calls: [], captions, guide: [],
    stateAt: (t: number) => swap(arena.stateAt(t)), factsAt: (t: number) => arena.factsAt(t),
  };
  const part = (s: Session, team: number, file: string) => ({ team, file, screen: s.screen.filter(([t]) => t >= 0), shots: shotsOf(s.arena, robot) });
  return record(film, { closeUps: ['hive:red', 'loading:red', ...(level === 'D' ? ['flower:far_wall' as const] : [])], note: level === 'D' ? 'noteFlower' : undefined,
    program: { summary, parts: [part(route, ROUTE, "StarterBotRoute.java, LEVEL 'C'"), part(partner, PARTNER, `StarterBotPartner.java, LEVEL '${level}'`)] } });
}
