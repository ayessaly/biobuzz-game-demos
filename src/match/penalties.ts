/**
 * Common penalties: how each one happens, what the referee shows, and the same play done right.
 * Which rules are shown is our choice; FIRST publishes no list of the most common fouls.
 * Calls follow the Competition Manual and FIRST's Referee Training. None of these cases is STRATEGIC.
 */
import type { FieldData, RobotData, Vec3 } from '../data';
import { AUTO, MATCH_END, possessionLimit, TELEOP_START } from '../rules';
import { farStart, startOf } from '../scenarios/tipRed';
import type { Pose, ViewId } from '../state';
import { bringIn, Game, type Bot, type CrewMember, type Script } from './game';
import { blueSide, rearToWall } from './matches';
import type { FoulKey } from './tapeList';

interface Case { crew: CrewMember[]; begin: number; length: number; closeUps: ViewId[]; /** Not slowed down, because seconds are being counted. */ realTime?: true; scripts(game: Game, bots: Bot[]): Script[] }

const RED = 0, RED2 = 1, BLUE = 2, BLUE2 = 3;
/** Places on the tiles of POLLEN that the invented robots have already used. */
const SPENT: Vec3[] = [[-1.1, 0.0356, 0.9], [-1.05, 0.0356, 0.2], [-1.2, 0.0356, -0.3], [-0.95, 0.0356, -0.95]];

/** Launch the preload into the own HIVE and wait until it has tipped. */
function* tip(b: Bot): Script {
  const { world } = b.game, hive = world.hives[b.side], n = hive.tips.length;
  yield* b.launch();
  yield* b.when(() => hive.tips.length > n && world.t > hive.tips[n]!.done, 8);
}
const isNectar = (game: Game, side: 'red' | 'blue') => (i: number) => game.kinds[i] === `nectar_${side}`;
const isPollen = (game: Game) => (i: number) => game.kinds[i] === 'pollen';

function cases(field: FieldData, robot: RobotData): Record<FoulKey, Case> {
  const front = startOf(field, robot), launchRed: Pose = { ...front, z: 1.44 };
  const starter = (team: number, start: Pose): CrewMember => ({ team, kind: 'starterbot', start, skill: 'strong' });
  const invented = (team: number, start: Pose, spent = true): CrewMember =>
    ({ team, kind: 'generic', start, skill: 'strong', loose: spent ? SPENT.map(([x, y, z]): Vec3 => (team < BLUE ? [x, y, z] : [-x, y, -z])) : [] });

  return {
    // In AUTO a program takes the wrong way, over to the blue side, into a blue robot.
    foulG402: {
      begin: 0, length: AUTO + 3, closeUps: ['loading:red', 'loading:blue'],
      crew: [invented(RED, rearToWall(field, front), false), starter(RED2, farStart(field, robot)), invented(BLUE, rearToWall(field, blueSide(front)), false)],
      scripts: (game, bots) => {
        const [a, b, c] = bots as [Bot, Bot, Bot];
        return [
          (function* () {
            game.say('capG402Start'); game.look('overview');
            yield* tip(a);
            yield* a.until(11);
            a.careless = true;
            const target = c.pose, x = target.x - 0.2 - 0.2 - 0.002;
            game.look('loading:blue');
            yield* a.slide(-0.2, target.z, a.pose.yaw);
            yield* a.slide(x, target.z, a.pose.yaw);
            game.call(a.team, 'major', 'G402'); game.say('capG402Wrong');
            yield* a.until(20);
            game.look('overview'); game.say('capG402Right');
          })(),
          // Its partner stays on the red side the whole time.
          (function* () { yield* b.when(() => game.world.hives.red.tips.some((q) => game.world.t > q.done + 0.5)); yield* b.launch(); yield* b.until(20.2); yield* b.park(0, 9); })(),
          (function* () { yield* tip(c); yield* c.park(1, 6); })(),
        ];
      },
    },
    // A program is still driving when AUTO ends.
    foulG403: {
      begin: 24, length: 20, closeUps: ['loading:red'],
      crew: [starter(RED, { x: -1.0, z: 1.25, yaw: 0 }), starter(RED2, { x: -0.95, z: -1.15, yaw: Math.PI / 2 })],
      scripts: (game, bots) => {
        const [a, b] = bots as [Bot, Bot];
        return [
          (function* () {
            game.say('capG403Start'); game.look('overview');
            a.careless = true;
            // 0.2 m/s for longer than AUTO lasts.
            const late = (function* () { yield* a.wait(AUTO - game.begin + 0.8); game.call(a.team, 'warning', 'G403'); game.say('capG403Wrong'); })();
            const drive = a.slide(-1.0, -0.45, 0, 0.2);
            for (let going = true; going;) { late.next(); going = !drive.next().done; yield; }
            a.careless = false;
            yield* a.until(TELEOP_START - 3.2);
            game.say('capG403Right');
            yield* a.until(TELEOP_START + 0.4);
            yield* a.slide(-1.0, 0.6, 0);
          })(),
          (function* () { yield* b.slide(-1.36, -1.15, Math.PI / 2, 0.4); yield* b.until(TELEOP_START + 0.4); yield* b.slide(-0.95, -1.15, Math.PI / 2); })(),
        ];
      },
    },
    // The intake keeps running with 4 balls inside.
    foulG407: {
      begin: 60, length: 40, closeUps: ['hive:red'],
      crew: [invented(RED, { x: -1.1, z: 1.35, yaw: 0 })],
      scripts: (game, bots) => {
        const a = bots[0]!;
        return [(function* () {
          game.say('capG407Start'); game.look(`beside:${RED}`) /* the leg of the HIVE hides the other side */;
          a.careless = true;
          yield* a.collect(possessionLimit + 1, isPollen(game), game.t + 25);
          game.call(a.team, 'warning', 'G407'); game.say('capG407Wrong');
          yield* a.wait(4);
          game.say('capG407Fix');
          a.careless = false;
          yield* a.spit();
          yield* a.wait(1.5);
          game.look('overview'); game.say('capG407Right');
          yield* a.go(a.launchPose());
          yield* tip(a);
        })()];
      },
    },
    // Red NECTAR lies in the way after a TIP, and a blue robot takes it.
    foulG408: {
      begin: 45, length: 38, closeUps: ['hive:red'],
      crew: [starter(RED, launchRed), invented(BLUE2, { x: 0.95, z: 1.2, yaw: Math.PI / 2 })],
      scripts: (game, bots) => {
        const [a, d] = bots as [Bot, Bot];
        return [(function* () {
          game.say('capG408Start'); game.look('hive:red');
          yield* tip(a);
          yield* a.wait(1.2);
          game.look(`robot:${BLUE2}`);
          d.careless = true;
          yield* d.collect(1, isNectar(game, 'red'), game.t + 12);
          game.call(d.team, 'warning', 'G408'); game.say('capG408Wrong');
          yield* d.wait(4);
          game.say('capG408Fix');
          d.careless = false;
          yield* d.spit();
          yield* d.slide(d.pose.x + Math.sin(d.pose.yaw) * 0.3, d.pose.z + Math.cos(d.pose.yaw) * 0.3);
          yield* d.wait(1);
          game.look('overview'); game.say('capG408Right');
          yield* d.collect(3, isPollen(game), game.t + 14);
        })()];
      },
    },
    // A robot waits under the HIVE and gets the balls before they touch the tiles.
    foulG409: {
      begin: 45, length: 36, closeUps: ['hive:red', 'hive:blue'],
      crew: [starter(RED, { ...launchRed, x: launchRed.x - 0.42, yaw: Math.atan2(-0.42, launchRed.z) + Math.PI }), invented(RED2, { x: -0.32, z: 0.86, yaw: 0 }), starter(BLUE, blueSide(launchRed)), invented(BLUE2, { x: 1.1, z: -0.75, yaw: Math.PI / 2 })],
      scripts: (game, bots) => {
        const [a, b, c, d] = bots as [Bot, Bot, Bot, Bot], hive = game.world.hives.red;
        return [(function* () {
          game.say('capG409Start'); game.look(`robot:${RED2}`);
          const shooting = a.launch();
          let caught = false;
          for (let on = true; on || !hive.tips.length || game.world.t < hive.tips[0]!.done + 1.5; yield) {
            if (on) on = !shooting.next().done;
            if (caught) continue;
            const ball = game.world.bodies.find((q) => q.loose && !q.cell && q.y > 0.16 && q.y < 0.6 && Math.abs(q.x - b.pose.x) < 0.2 && q.z > b.pose.z - 0.3 && q.z < b.pose.z + 0.2 && hive.tips.length && game.world.t > hive.tips[0]!.start);
            if (ball) { caught = true; b.take(ball.i); game.call(b.team, 'warning', 'G409'); game.say('capG409Wrong'); }
          }
          yield* b.wait(3);
          yield* b.slide(-1.15, 0.86);
          game.say('capG409Next'); game.look('hive:blue');
          yield* tip(c);
          game.look(`robot:${BLUE2}`);
          yield* d.wait(1.2);
          game.say('capG409Right');
          yield* d.collect(2, isNectar(game, 'blue'), game.t + 12);
        })()];
      },
    },
    // NECTAR into a FLOWER a few seconds too early.
    foulG410: {
      begin: MATCH_END - 85, length: 47, closeUps: ['flower:red_wall', 'hive:red'],
      crew: [starter(RED, launchRed), invented(RED2, { x: -1.1, z: 0.75, yaw: 0 })],
      scripts: (game, bots) => {
        const [a, b] = bots as [Bot, Bot];
        return [(function* () {
          game.say('capG410Start'); game.look('hive:red');
          yield* tip(a);
          yield* b.wait(1.2);
          game.look('overview'); game.say('capG410Way');
          yield* b.collect(2, isNectar(game, 'red'), game.t + 12);
          game.look('flower:red_wall');
          const n = game.placed.length, drop = b.dropInto('red_wall');
          for (let going = true, called = false; going; yield) {
            if (!called && game.placed.length > n) { called = true; game.call(b.team, 'major', 'G410'); game.say('capG410Wrong'); }
            going = !drop.next().done;
          }
          yield* b.wait(2);
          game.say('capG410Wait');
          yield* b.until(MATCH_END - 59.5);
          game.say('capG410Right');
          yield* b.dropInto('red_wall');
        })()];
      },
    },
    // Blue stands with its rear on the wall and red blocks its only way out.
    foulG421: {
      begin: 70, length: 30, closeUps: [], realTime: true,
      crew: [invented(RED, { x: 0.95, z: -0.35, yaw: 0 }), starter(BLUE, { ...blueSide(front), x: 0.95 })],
      scripts: (game, bots) => {
        const [a, c] = bots as [Bot, Bot];
        // The StarterBot launches backwards and has its rear to the HIVE when it starts; here it stands the other way round.
        c.pose = { x: 0.95, z: field.walls.inner_z[0] + c.outline.maxZ + 0.01, yaw: Math.PI };
        const nose = c.pose.z - c.outline.minZ, contact = nose + 0.2 + 0.002, away = contact + 0.75;
        return [(function* () {
          game.say('capG421Start'); game.look(`robot:${BLUE}`);
          a.careless = true;
          yield* a.wait(1.5);
          yield* a.slide(0.95, contact);
          game.call(a.team, 'count', 'G421', 3); game.say('capG421Count');
          yield* a.wait(3);
          game.call(a.team, 'major', 'G421'); game.say('capG421Wrong');
          yield* a.wait(1.2);
          yield* a.slide(0.95, away);
          yield* a.wait(1);
          game.say('capG421Off');
          yield* a.wait(4.5);
          game.say('capG421Right');
          yield* a.slide(0.95, contact);
          game.call(a.team, 'count', 'G421', 2);
          yield* a.wait(2);
          yield* a.slide(0.95, away);
          game.say('capG421End');
          yield* a.slide(0.3, away + 0.1);
          yield* c.slide(0.95, -0.75);
        })()];
      },
    },
    // The drive team brings in NECTAR before its HIVE has tipped.
    foulG426: {
      begin: 45, length: 30, closeUps: ['loading:red', 'loading:blue'],
      crew: [starter(RED, launchRed), starter(BLUE, blueSide(launchRed))],
      scripts: (game, bots) => {
        const [a, c] = bots as [Bot, Bot];
        return [(function* () {
          game.say('capG426Start'); game.look('loading:red');
          yield* a.wait(2);
          yield* bringIn(game, 'red');
          game.call(a.team, 'minor', 'G426'); game.say('capG426Wrong');
          yield* a.wait(6);
          game.say('capG426Tip'); game.look('hive:blue');
          yield* tip(c);
          yield* c.wait(1.2);
          game.look('loading:blue'); game.say('capG426Right');
          yield* bringIn(game, 'blue');
        })()];
      },
    },
  };
}
export function playFoul(key: FoulKey, field: FieldData, robot: RobotData): { game: Game; closeUps: ViewId[]; realTime: boolean } {
  const q = cases(field, robot)[key], game = new Game({ field, robot, crew: q.crew, begin: q.begin, end: q.begin + q.length });
  for (const s of q.scripts(game, game.bots)) game.add(s);
  game.play();
  return { game, closeUps: q.closeUps, realTime: !!q.realTime };
}
