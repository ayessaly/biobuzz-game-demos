/** What would be assessed for a given picture of the field: measured from positions, never from the script. */
import { wallGap, type Obb } from '../collision';
import type { Alliance, BallKind, FieldData, Rect, Vec3 } from '../data';
import type { FieldFacts, RobotFact } from '../scoring';

/** Is any part of the box inside the zone? */
export function overlapsRect(box: Obb, zone: Rect): boolean {
  const [x0, x1] = zone.x, [z0, z1] = zone.z;
  const c = Math.abs(Math.cos(box.yaw)), s = Math.abs(Math.sin(box.yaw));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  if (Math.abs(box.cx - cx) >= hx + c * box.hx + s * box.hz || Math.abs(box.cz - cz) >= hz + s * box.hx + c * box.hz) return false;
  const dx = cx - box.cx, dz = cz - box.cz, C = Math.cos(box.yaw), S = Math.sin(box.yaw);
  return Math.abs(dx * C - dz * S) < box.hx + c * hx + s * hz && Math.abs(dx * S + dz * C) < box.hz + s * hx + c * hz;
}

export const robotFact = (field: FieldData, team: number, alliance: Alliance, box: Obb): RobotFact =>
  ({ team, alliance, touchingWall: wallGap(box, field.walls) < 1e-3, inOwnLoadingZone: overlapsRect(box, field.zones[alliance].loading_zone) });

const radius = (field: FieldData, k: BallKind) => field.balls[k === 'pollen' ? 'pollen' : 'nectar'].radius;

/** Balls at least partly in the scoring volume of each FLOWER, lowest first, and in each GARDEN. */
export function ballFacts(field: FieldData, kinds: readonly BallKind[], balls: readonly Vec3[]): Pick<FieldFacts, 'flowers' | 'garden'> {
  const inGarden = (side: Alliance) => {
    const z = field.zones[side].garden;
    return kinds.filter((k, i) => {
      const r = radius(field, k), [x, y, zz] = balls[i]!;
      return y < 0.2 && x + r > z.x[0] && x - r < z.x[1] && zz + r > z.z[0] && zz - r < z.z[1];
    });
  };
  const flowers = Object.values(field.flowers).map((f) => kinds.flatMap((k, i) => {
    const [x, y, z] = balls[i]!, r = radius(field, k);
    return Math.hypot(x - f.center[0], z - f.center[2]) < 0.06 && y + r > f.rings.middle.y_bottom && y - r < f.rings.top.y_top ? [{ k, y }] : [];
  }).sort((a, b) => a.y - b.y).map((q) => q.k));
  return { flowers, garden: { red: inGarden('red'), blue: inGarden('blue') } };
}

/** NECTAR in the raised CELLS before anyone has launched anything. */
export function stagedCells(field: FieldData): Record<Alliance, BallKind[]> {
  const of = (k: 'nectar_red' | 'nectar_blue') => field.staged_where[k].filter((w) => w === 'raised_cell').map(() => k);
  return { red: of('nectar_red'), blue: of('nectar_blue') };
}
