/** Starting layout of the balls (Competition Manual 10.3.1), for any set of robots that is present. */
import type { Alliance, FieldData, Vec3 } from '../data';

export interface Setup {
  balls: Vec3[];
  /** Preload POLLEN: ball number → robot (index in the given list) and hopper slot. */
  preload: Map<number, { robot: number; slot: number }>;
}
const PER_ROBOT = 4, ROBOTS_PER_ALLIANCE = 2;

/** `loose[i]`: places on the tiles of POLLEN that robot i has already used; that many of its last slots are empty. */
export function setupBalls(f: FieldData, robots: readonly Alliance[], loose: readonly Vec3[][] = []): Setup {
  const balls: Vec3[] = [...f.staged.pollen, ...f.staged.nectar_red, ...f.staged.nectar_blue].map((p) => [...p]);
  const preload: Setup['preload'] = new Map();
  for (const side of ['red', 'blue'] as const) {
    // The CAD parks all preload POLLEN outside the walls, eight on each side.
    const ids = f.staged.pollen.flatMap((p, i) => (f.staged_where.pollen[i] === 'off_field' && (p[0] < 0) === (side === 'red') ? [i] : []));
    robots.forEach((a, robot) => {
      if (a !== side) return;
      const used = loose[robot] ?? [], kept = PER_ROBOT - used.length;
      for (let slot = 0; slot < PER_ROBOT; slot++) {
        const id = ids.shift()!;
        if (slot < kept) preload.set(id, { robot, slot }); else balls[id] = [...used[slot - kept]!];
      }
    });
    // A robot that is not there: its POLLEN waits at the centre of the LOADING ZONE against the wall (10.3.1 A).
    const r = f.balls.pollen.radius, zone = f.zones[side].loading_zone, mid = (zone.z[0] + zone.z[1]) / 2;
    const x = side === 'red' ? f.walls.inner_x[0] + r : f.walls.inner_x[1] - r, gap = 2 * r + 0.001;
    if (ids.length !== PER_ROBOT * (ROBOTS_PER_ALLIANCE - robots.filter((a) => a === side).length)) throw new Error('unexpected number of preload POLLEN');
    ids.forEach((id, k) => { balls[id] = [x, r, mid + (k - (ids.length - 1) / 2) * gap]; });
  }
  return { balls, preload };
}
