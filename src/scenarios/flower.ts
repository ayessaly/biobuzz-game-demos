/** Two invented robots take turns at one FLOWER in the last minute: who owns it, and who has the lowest NECTAR. */
import g from '../config/generic.json';
import type { FieldData, Vec3 } from '../data';
import { Route } from '../player/route';
import { TRAY_DOWN } from '../robots/genericShape';
import { MATCH_END } from '../rules';
import { flowerResult } from '../scoring';
import type { Placed } from '../state';
import { ballFacts } from './facts';
import { blend, buildCarry, byHand, carried, intoFlower, resting, steps, trayAt, type Mover, type Phase, type Step } from './carry';
import { setupBalls } from './setup';

const FLOWER = 'audience_wall', RED = 1, BLUE = 3;
const { tray } = g, UP = tray.drop, LOW = tray.carry;
/** From 1:00 left NECTAR may go into FLOWERS and all of it may enter; the clip starts 2 s earlier. */
const OPEN = MATCH_END - 60, BEGIN = OPEN - 2;
/** Seconds for a ball to be pulled into the tray, and for the tray to slide out and tip. */
const PULL = 0.5, REACH = 0.5, TIP = 0.35;

export function buildFlower(field: FieldData) {
  const R = field.balls.nectar.radius, r = field.balls.pollen.radius, L = tray.length;
  const fl = field.flowers[FLOWER]!, spot = `flower:${FLOWER}` as const;
  const nRed = field.staged.pollen.length, nBlue = nRed + field.staged.nectar_red.length;
  // The 4 POLLEN each robot started with were launched and missed: they lie under the HIVES.
  const { balls } = setupBalls(field, ['red', 'blue'], [
    [[-0.32, r, -0.25], [-0.1, r, 0.3], [-0.42, r, 0.12], [-0.2, r, -0.05]], [[0.32, r, 0.25], [0.1, r, -0.3], [0.42, r, -0.12], [0.2, r, 0.05]]]);

  /** Everything one robot does with its NECTAR. `ids` in the order it takes them. */
  const play = (team: number, side: 1 | -1, ids: number[], drops: number[]) => {
    const z = side * 0.68, script = new Map<number, Phase[]>();
    const ballX = ids.map((_, i) => side * (1.56 + 0.1 * i));
    const stopX = (i: number) => ballX[i]! - side * (-tray.mouthZ + R + 0.002);
    const route = new Route({ x: side * 1.0, z, yaw: (-side * Math.PI) / 2 }, g.drive);
    const hand = ids.map((_, i) => 2 + 0.7 * i), pulls: number[] = [];
    route.until(hand.at(-1)! + 0.9);
    ids.forEach((_, i) => { route.go({ x: stopX(i) }); pulls.push(route.now); route.wait(PULL); });
    const lift: Step[] = [{ at: route.now, dur: 0.4, to: LOW.lift }], tilt: Step[] = [{ at: route.now, dur: 0.4, to: LOW.tilt }], reach: Step[] = [];
    /** Lowest first: where along the tray ball i lies. */
    const along = ids.map((_, i) => [{ at: pulls[i]!, dur: PULL, to: L - R - 2 * R * i }] as Step[]);
    route.wait(0.4);
    const [x, , zf] = fl.center, near = zf - field.balls.nectar.radius - 0.255 - 0.02, gate = near - 0.32;
    const done: number[] = [];
    [...ids.keys()].reverse().forEach((i, n) => {
      if (n === 0) route.go({ x: side * 1.2, z: 1.0, yaw: Math.PI });
      route.go({ x: side < 0 ? 0 : 1.2, z: gate, yaw: Math.PI });
      route.until(drops[n]! - 4.4);
      const up = route.now;
      lift.push({ at: up, dur: tray.liftTime, to: UP.lift });
      route.go({ x, z: gate }).go({ z: near }).until(up + tray.liftTime);
      const out = route.now, tip = out + REACH, let_go = tip + TIP;
      reach.push({ at: out, dur: REACH, to: tray.reach });
      tilt.push({ at: tip, dur: TIP, to: UP.tilt });
      for (let k = 0; k <= i; k++) along[k]!.push({ at: tip, dur: TIP, to: R + 2 * R * (i - k) });
      done.push(let_go);
      const back = let_go + 0.8;
      tilt.push({ at: back, dur: TIP, to: LOW.tilt });
      for (let k = 0; k < i; k++) along[k]!.push({ at: back, dur: TIP, to: L - R - 2 * R * k });
      reach.push({ at: back, dur: REACH, to: 0 });
      route.until(back + REACH).go({ z: gate });
      lift.push({ at: route.now - 0.6, dur: tray.liftTime, to: LOW.lift });
      route.go({ x: side < 0 ? -0.25 : 1.2 });
    });
    const spin: Step[] = [{ at: pulls[0]! - 0.6, dur: 1.6 + (pulls.at(-1)! - pulls[0]!), to: 30 }];
    let angle = 30;
    for (const t of done) spin.push({ at: t - 0.05, dur: 0.6, to: (angle -= 9) });
    const m: Mover = { team, route, lift: steps(TRAY_DOWN.lift, lift), reach: steps(0, reach), tilt: steps(0, tilt), roller: steps(0, spin) };
    ids.forEach((id, i) => {
      const from = balls[id]!, floor: Vec3 = [ballX[i]!, R, z], inside = carried(m, steps(0, along[i]!), R);
      script.set(id, [
        { from: hand[i]!, at: byHand(from, floor, hand[i]!, 1.4) },
        { from: hand[i]! + 1.4, at: resting(floor) },
        { from: pulls[i]!, at: blend(resting(floor), inside, pulls[i]!, PULL) },
      ]);
    });
    return { m, script, drops: [...ids.keys()].reverse().map((i, n) => ({ id: ids[i]!, t: done[n]!, team, tray: carried(m, steps(0, along[i]!), R) })) };
  };

  const red = play(RED, -1, [nRed, nRed + 1], [16, 34]), blue = play(BLUE, 1, [nBlue + 6], [25]);
  const script = new Map([...red.script, ...blue.script]);
  const drops = [...red.drops, ...blue.drops].sort((a, b) => a.t - b.t);
  // The NECTAR stack up on the 4 POLLEN that every FLOWER starts with.
  const top = Math.max(...balls.filter((b) => Math.hypot(b[0] - fl.center[0], b[2] - fl.center[2]) < 0.06).map((b) => b[1])) + r;
  drops.forEach((d, i) => script.get(d.id)!.push({ from: d.t, at: intoFlower(d.tray(d.t), fl.center, top + R * (2 * i + 1), d.t) }));

  const landed = drops.map((d) => d.t + 0.55);
  const placed: Placed[] = drops.map((d, i) => ({ t: BEGIN + landed[i]!, team: d.team, category: 'flower_owned', spot }));
  const cutFrom = Math.max(red.m.route.now, blue.m.route.now) + 2;
  const index = Object.keys(field.flowers).indexOf(FLOWER);
  const out = buildCarry({
    field, movers: [red.m, blue.m], balls, script, begin: BEGIN, cutFrom, labelKey: 'demoFlower',
    closeUps: [spot, 'loading:red', 'loading:blue'], placed,
    guide: [{ from: 0, view: 'overview' }, { from: landed[0]! - 5.5, view: spot }, { from: cutFrom, view: 'overview' }],
    captions: [
      { from: 0, key: 'capFlStart' }, { from: 5, key: 'capFlPick' }, { from: landed[0]! - 5.5, key: 'capFlVolume' }, { from: landed[0]!, key: 'capFlRed' },
      { from: landed[1]!, key: 'capFlBlue' }, { from: landed[2]!, key: 'capFlRed2' }, { from: cutFrom, key: 'capSkipEnd' }, { from: cutFrom + 2, key: 'capFlEnd' },
    ],
    lit: (t) => {
      const owner = flowerResult(ballFacts(field, out.kinds, out.scenario.stateAt(t).balls).flowers[index]!).owner;
      return owner ? [{ at: spot, alliance: owner, strength: 0.6 }] : [];
    },
  });
  return { ...out, drops, landed, cutFrom, trayAt: (i: number, t: number) => trayAt(out.movers[i]!, t) };
}
