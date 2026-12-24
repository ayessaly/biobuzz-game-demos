/** A walk round the field: one stop per element, with names in the picture. Nothing moves but the camera. */
import { robotBox, robotOutline } from '../collision';
import g from '../config/generic.json';
import { teams } from '../config/teams';
import type { Alliance, FieldData, RobotData, Vec3 } from '../data';
import { inTray, genericOutline, type Tray } from '../robots/genericShape';
import { ballKinds, toWorld, type CaptionKey, type Pin, type PinKey, type Pose, type RobotState, type Scenario, type Spot, type ViewId } from '../state';
import { ballFacts, robotFact, stagedCells } from './facts';
import { setupBalls } from './setup';
import { startOf } from './tipRed';

const DEG = Math.PI / 180, STAY = 9;
const RED = 0, BLUE = 3;

export function buildTour(field: FieldData, robot: RobotData) {
  const kinds = ballKinds(field), r = field.balls.pollen.radius;
  const { balls, preload } = setupBalls(field, ['red', 'blue']);
  const tray: Tray = { lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG };
  const poses: Pose[] = [startOf(field, robot), { x: -field.hives.red.pivot[0] + 0.3, z: field.walls.inner_z[0] + g.size.length / 2, yaw: Math.PI }];
  for (const [ball, { robot: i, slot }] of preload)
    balls[ball] = toWorld(poses[i]!, i === 0 ? robot.pollen.storage[slot]!.p : inTray(tray, g.tray.length - r - 2 * r * slot, r));

  const h = field.hives, fl = field.flowers.audience_wall!, [fx, , fz] = fl.center;
  const mid = (q: [number, number]) => (q[0] + q[1]) / 2;
  const zone = field.zones.red.loading_zone, garden = field.zones.red.garden, out = field.walls.inner_x[0];
  const both = (what: 'hive' | 'loading' | 'garden'): Spot[] => [`${what}:red`, `${what}:blue`];
  const stops: { view: ViewId; caption: CaptionKey; lit?: Spot[]; pins: [PinKey, Vec3][] }[] = [
    { view: 'overview', caption: 'capToField', pins: [['red', [-2.0, 0.35, 0]], ['blue', [2.0, 0.35, 0]], ['pinFar', [0, 0.32, field.walls.inner_z[0]]], ['pinAudience', [0, 0.02, field.walls.inner_z[1] + 0.1]]] },
    { view: 'hives', caption: 'capToHives', lit: both('hive'), pins: [['hiveRed', [h.red.pivot[0] - 0.1, 1.78, 0.35]], ['hiveBlue', [h.blue.pivot[0] + 0.1, 1.78, -0.35]]] },
    { view: 'hive:red', caption: 'capToCells', pins: [['pinCellUp', [h.red.pivot[0], 1.72, 0.32]], ['pinCellDown', [h.red.pivot[0], 0.9, -0.55]]] },
    { view: 'balls', caption: 'capToBalls', pins: [['pollen', [out, 0.14, mid(zone.z)]], ['nectarRed', [-1.9, 0.17, 0]]] },
    { view: 'flower:audience_wall', caption: 'capToFlower', lit: ['flower:audience_wall'], pins: [['pinTop', [fx, 0.68, fz]], ['pinVolume', [fx + 0.2, 0.34, fz]], ['pinBottom', [fx, 0.0, fz + 0.12]]] },
    { view: 'garden:red', caption: 'capToGarden', lit: both('garden'), pins: [['garden', [mid(garden.x), 0.18, garden.z[0]]]] },
    { view: 'loading:red', caption: 'capToLoading', lit: both('loading'), pins: [['pinLoading', [zone.x[1] + 0.05, 0.16, mid(zone.z)]], ['pinArea', [-2.3, 0.1, -0.5]]] },
    { view: 'overview', caption: 'capToRobots', pins: [['pinStarter', [poses[0]!.x, 0.66, poses[0]!.z]], ['pinGeneric', [poses[1]!.x, 0.8, poses[1]!.z]]] },
  ];
  const boxes = [robotBox(robotOutline(robot), poses[0]!), robotBox(genericOutline, poses[1]!)];
  const facts = {
    robots: [RED, BLUE].map((t, i) => robotFact(field, t, teams[t]!.alliance, boxes[i]!)), upwardCell: stagedCells(field), ...ballFacts(field, kinds, balls),
  };
  const robots: RobotState[] = [
    { kind: 'starterbot', pose: poses[0]!, travelLeft: 0, travelRight: 0, intake: 0, windmill: 4 * DEG, launcher: 0, armLift: 0 },
    { kind: 'generic', pose: poses[1]!, rolled: [0, 0, 0, 0], tray, roller: 0 },
  ];
  const state = { robots, hives: { red: h.red.cad_rotation_x_deg * DEG, blue: h.blue.cad_rotation_x_deg * DEG }, balls };
  const at = (t: number) => stops[Math.min(stops.length - 1, Math.floor(t / STAY))]!;
  const scenario: Scenario = {
    labelKey: 'tour', robots: [RED, BLUE], kinds: ['starterbot', 'generic'], duration: stops.length * STAY, events: [],
    // The match has not started: the field timer stands.
    matchTime: () => 0, clipTime: () => 0, factsAt: () => facts, stateAt: () => state,
    closeUps: ['hives', 'flower:audience_wall', 'garden:red', 'loading:red'],
    guide: stops.map((s, i) => ({ from: i * STAY, view: s.view })),
    captions: stops.map((s, i) => ({ from: i * STAY, key: s.caption })),
    pins: stops.flatMap((s, i) => s.pins.map(([key, place]): Pin => ({ from: i * STAY, to: (i + 1) * STAY, key, at: place }))),
    lit: (t) => (at(t).lit ?? []).map((spot) => ({ at: spot, alliance: (spot.endsWith('blue') ? 'blue' : 'red') as Alliance, strength: 0.55 + 0.25 * Math.sin(t * 3) })),
  };
  return { scenario, stops, boxes, preload };
}
