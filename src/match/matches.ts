/** Two full matches: what each of the four robots tries to do. Everything else follows from the game. */
import g from '../config/generic.json';
import type { Alliance, FieldData, RobotData } from '../data';
import { startOf, farStart, sideStart } from '../scenarios/tipRed';
import { AUTO, MATCH_END, TELEOP_START } from '../rules';
import type { CaptionKey, Pose, RoleKey, SceneKey } from '../state';
import { driveTeam, Game, type Bot, type CrewMember, type Script } from './game';

/** The field looks the same after half a turn: a red pose becomes the blue one. */
export const blueSide = (p: Pose): Pose => ({ x: -p.x, z: -p.z, yaw: p.yaw + Math.PI });
/** The invented robot launches forwards: it starts with its rear on the wall. */
export const rearToWall = (field: FieldData, p: Pose): Pose => ({ x: p.x, z: Math.sign(p.z) * (field.walls.inner_z[1] - g.size.length / 2), yaw: p.yaw + Math.PI });
const own = (b: Bot) => (b.side === 'red' ? -1 : 1);
/** Sideways places at the HIVE, so that partners can stand next to each other. */
const LANES = [0, 0.75, 0.4];
const lane = (b: Bot, k: number) => own(b) * LANES[k]!;

function* ready(b: Bot): Script {
  yield* b.until(TELEOP_START + 0.2 + b.level.pause / 2 + b.index * 0.1);
}
/** Take POLLEN and launch it at the raised CELL, again and again. */
function* cycle(b: Bot, k: number, until: number, enough = 4): Script {
  const { game } = b;
  while (game.t < until) {
    const pollen = (i: number) => game.kinds[i] === 'pollen';
    // First the own half and a little of the other one; everything when nothing is left there.
    const near = (i: number) => pollen(i) && own(b) * game.world.at(i)[0] > -0.35;
    yield* b.collect(enough, game.onTiles().filter(near).length >= 2 ? near : pollen, Math.min(until, game.t + 14));
    if (b.held.length) yield* deliver(b, k, until + 4);
    yield* b.wait(b.level.pause);
  }
}
function* deliver(b: Bot, k: number, until: number): Script {
  const { game } = b, { world } = game;
  while (b.held.length && game.t < until) {
    const hive = world.hives[b.side], tipping = () => { const last = hive.tips.at(-1); return !!last && world.t < last.done; };
    yield* b.when(() => !tipping(), 4);
    const side = hive.up(world.t);
    const order = [k, 1 - k, 2].map((q) => b.launchPose(lane(b, q))), open = order.filter((p) => b.clearAt(p));
    if (!open.length || !(yield* b.go(open[0]!, 5))) { yield* b.wait(0.3); continue; }
    if (hive.up(world.t) !== side || tipping()) continue;
    // Stop as soon as the HIVE begins to tip: the rest is for the other CELL.
    yield* b.launch(() => !tipping() && game.t < MATCH_END - 0.5);
  }
}

// ---- new teams: four StarterBots, simple programs, slow and careful, some shots miss ----

function* newLauncher(b: Bot, parks: boolean): Script {
  yield* b.wait(0.8);
  yield* b.launch();
  yield* b.slide(b.pose.x, b.pose.z + 0.15 * own(b), b.pose.yaw);
  if (parks) yield* b.park(1, 8);
  yield* ready(b);
  yield* cycle(b, 0, MATCH_END - 26);
  yield* b.park(1);
}
function* newDriver(b: Bot, moves: boolean): Script {
  yield* b.wait(1.5);
  // Its whole program: back off the wall. That is LEAVE.
  if (moves) yield* b.slide(b.pose.x - own(b) * 0.3, b.pose.z, b.pose.yaw);
  yield* ready(b);
  yield* deliver(b, 1, MATCH_END - 60);
  yield* cycle(b, 1, MATCH_END - 34, 3);
  yield* b.park(0);
}

// ---- strong teams: one robot per alliance works for the HIVE, the other one for NECTAR and FLOWERS ----

function* hiveRobot(b: Bot): Script {
  yield* b.launch();
  yield* b.park(1, 8);
  yield* ready(b);
  yield* cycle(b, 0, MATCH_END - 13);
  yield* b.park(1);
}
function* flowerRobot(b: Bot, order: string[]): Script {
  const { game } = b, hive = game.world.hives[b.side];
  // The far CELL is up only after the partner's TIP.
  yield* b.when(() => hive.tips.length > 0 && game.world.t > hive.tips[0]!.done + 0.3, 10);
  yield* b.launch(() => game.t < 20);
  yield* b.park(0, 10);
  yield* ready(b);
  yield* cycle(b, 1, MATCH_END - 72);
  const mine = (i: number) => game.kinds[i] === (b.side === 'red' ? 'nectar_red' : 'nectar_blue');
  let next = 0;
  while (game.t < MATCH_END - 18) {
    yield* b.collect(3, mine, game.t < MATCH_END - 58 ? MATCH_END - 57 : game.t + 6);
    yield* b.until(MATCH_END - 59.8);
    if (!b.held.length) { if (!game.waiting[b.side].length && !game.onTiles().some(mine)) break; continue; }
    for (let tries = 0; b.held.length && game.t < MATCH_END - 13 && tries < 6; tries++) yield* b.dropInto(order[next++ % order.length]!);
  }
  yield* b.park(0);
}

export type MatchKey = Extract<SceneKey, 'matchNew' | 'matchStrong'>;

/** Chosen among many games, so that the match shows what it should: TIPS in both periods, busy robots, a close score. */
const SEED: Record<MatchKey, number> = { matchNew: 18, matchStrong: 21 };

export function playMatch(key: MatchKey, field: FieldData, robot: RobotData, seed = SEED[key]): { game: Game; roles: RoleKey[] } {
  const fresh = key === 'matchNew', front = startOf(field, robot), far = farStart(field, robot), side = sideStart(field, robot);
  const rear = (p: Pose) => rearToWall(field, p);
  const crew: CrewMember[] = fresh
    ? [front, side, blueSide(front), blueSide(side)].map((start, team) => ({ team, kind: 'starterbot', start, skill: 'new' }))
    : [
      { team: 0, kind: 'starterbot', start: front, skill: 'strong' }, { team: 1, kind: 'generic', start: rear(far), skill: 'strong' },
      { team: 2, kind: 'generic', start: rear(blueSide(front)), skill: 'strong' }, { team: 3, kind: 'generic', start: rear(blueSide(far)), skill: 'strong' },
    ];
  const game = new Game({ field, robot, crew, seed }), [a, b, c, d] = game.bots as [Bot, Bot, Bot, Bot];
  if (fresh) {
    game.add(newLauncher(a, true)); game.add(newDriver(b, true)); game.add(newLauncher(c, false)); game.add(newDriver(d, false));
  } else {
    game.add(hiveRobot(a)); game.add(flowerRobot(b, ['red_wall', 'far_wall', 'audience_wall', 'blue_wall']));
    game.add(hiveRobot(c)); game.add(flowerRobot(d, ['blue_wall', 'audience_wall', 'far_wall', 'red_wall']));
    for (const s of ['red', 'blue'] as Alliance[]) game.add(driveTeam(game, s));
  }
  const says: [number, CaptionKey][] = [
    [0, fresh ? 'capNewStart' : 'capStrongStart'], [12, fresh ? 'capNewAuto' : 'capStrongAuto'], [AUTO, 'capTransition'], [TELEOP_START, fresh ? 'capNewTeleop' : 'capStrongTeleop'],
    [MATCH_END - 60, fresh ? 'capNewMinute' : 'capStrongMinute'], [MATCH_END - 20, 'capWhistle'], [MATCH_END, 'capRest'], [MATCH_END + 4, fresh ? 'capNewEnd' : 'capStrongEnd'],
  ];
  game.captions.push(...says.map(([from, key]) => ({ from, key })));
  game.play();
  return { game, roles: fresh ? ['roleHive', 'roleHelp', 'roleHive', 'roleHelp'] : ['roleHive', 'roleFlower', 'roleHive', 'roleFlower'] };
}
