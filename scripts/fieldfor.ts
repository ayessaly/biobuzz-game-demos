/** Writes what the Java simulator needs to know about the field: walls, obstacles, robot outline, start places. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fieldObstacles, robotOutline } from '../src/collision';
import type { FieldData, RobotData } from '../src/data';
import { farStart, sideStart, startOf } from '../src/scenarios/tipRed';

const load = (f: string) => JSON.parse(readFileSync(`public/models/${f}`, 'utf8'));
const field = load('field.json') as FieldData, robot = load('robot.json') as RobotData;
const o = robotOutline(robot);
mkdirSync('autosim/out', { recursive: true });
writeFileSync('autosim/out/field.json', JSON.stringify({
  walls: [field.walls.inner_x[1], field.walls.inner_z[1]],
  outline: [o.minX, o.maxX, o.minZ, o.maxZ],
  boxes: fieldObstacles(field, o.height).map((b) => ({ name: b.name.replaceAll(' ', '_'), ...b.box })),
  starts: { hive: startOf(field, robot), far: farStart(field, robot), side: sideStart(field, robot), open: { x: 0, z: 0, yaw: 0 } },
}));
