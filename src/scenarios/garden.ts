/** An invented robot rolls its 4 POLLEN into the red GARDEN, one beside the other. */
import g from '../config/generic.json';
import type { FieldData, Vec3 } from '../data';
import { Route } from '../player/route';
import { TELEOP_START } from '../rules';
import type { Placed } from '../state';
import { buildCarry, carried, rollTo, steps, type Phase, type Step } from './carry';
import { setupBalls } from './setup';

const TEAM = 1, SPOT = 'garden:red' as const, { tray } = g;
const BEGIN = TELEOP_START + 10;
/** Height of the tray while balls roll out, metres above the tiles. */
const OUT = 0.012;

export function buildGarden(field: FieldData) {
  const r = field.balls.pollen.radius, L = tray.length;
  const { balls, preload } = setupBalls(field, ['red']);
  const ids = [...preload.keys()];
  const wallZ = field.walls.inner_z[1] - r, zone = field.zones.red.garden;
  // The zone already holds 4 POLLEN at its outer end; the new ones go beside them.
  const taken = Math.max(...balls.filter((b) => b[1] < 0.05 && b[2] + r > zone.z[0] && b[0] < 0).map((b) => b[0]));
  const goal = ids.map((_, i): Vec3 => [taken + 0.076 + 0.074 * i, r, wallZ]);
  const stop = wallZ - r - 0.045 - g.size.length / 2;

  const route = new Route({ x: -0.95, z: 0.95, yaw: Math.PI }, g.drive);
  route.wait(3.5).go({ x: goal[0]![0], z: 1.2 }).go({ z: stop });
  const low = route.now - 0.5;
  const along = ids.map((_, i) => L - r - 2 * r * i), moves = ids.map((): Step[] => []);
  /** The last ball taken in leaves first. */
  const order = [...ids.keys()].reverse(), released: number[] = [];
  order.forEach((i, n) => {
    if (n) route.go({ x: goal[n]![0] });
    const t = route.now;
    for (let k = 0; k <= i; k++) moves[k]!.push({ at: t, dur: 0.4, to: r + 2 * r * (i - k) });
    route.wait(0.45);
    released.push(route.now);
    route.wait(0.55);
  });
  route.go({ z: 1.15 }).go({ x: -0.95, z: 0.95 });
  const m = {
    team: TEAM, route, reach: () => 0,
    lift: steps(tray.carry.lift, [{ at: low, dur: 0.5, to: OUT }, { at: route.now - 2, dur: 0.5, to: tray.carry.lift }]),
    tilt: steps(tray.carry.tilt, [{ at: low, dur: 0.5, to: 0 }, { at: route.now - 2, dur: 0.5, to: tray.carry.tilt }]),
    roller: steps(0, released.map((t, n) => ({ at: t - 0.45, dur: 0.8, to: -8 * (n + 1) }))),
  };
  const script = new Map<number, Phase[]>();
  order.forEach((i, n) => {
    const inside = carried(m, steps(along[i]!, moves[i]!), r), t = released[n]!;
    script.set(ids[i]!, [{ from: 0, at: inside }, { from: t, at: rollTo(inside(t), goal[n]!, t, 0.6) }]);
  });
  const placed: Placed[] = released.map((t) => ({ t: BEGIN + t + 0.6, team: TEAM, category: 'garden', spot: SPOT }));
  const cutFrom = route.now + 2.5, full = released.at(-1)! + 0.6;
  const out = buildCarry({
    field, movers: [m], balls, script, begin: BEGIN, cutFrom, labelKey: 'demoGarden', closeUps: [SPOT, 'garden:blue'], placed,
    guide: [{ from: 0, view: 'overview' }, { from: 1.5, view: SPOT }, { from: cutFrom, view: 'overview' }],
    lit: (t) => (t < 3.5 ? [{ at: SPOT, alliance: 'red', strength: 0.6 }] : []),
    captions: [
      { from: 0, key: 'capGaStart' }, { from: released[0]! - 1.5, key: 'capGaRoll' }, { from: full, key: 'capGaFull' },
      { from: cutFrom, key: 'capSkipEnd' }, { from: cutFrom + 2, key: 'capGaEnd' },
    ],
  });
  return { ...out, released, ids, goal, cutFrom };
}
