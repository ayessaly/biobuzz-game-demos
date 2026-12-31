/** Counting a practice match by hand, for one robot with an open box in place of the HIVE. Points come from the rules sheet. */
import { points, rankingPoints } from '../rules';

export interface Count { /** POLLEN that went in. */ autoIn: number; leave: boolean; park: boolean; teleIn: number; /** POLLEN pushed into the GARDEN, for robots without a launcher. */ garden: number; endPark: boolean }
export const EMPTY: Count = { autoIn: 0, leave: false, park: false, teleIn: 0, garden: 0, endPark: false };
/** With the 3 NECTAR that start in the CELL, 3 POLLEN are enough for the first TIP; an empty CELL needs 8. */
export const FIRST_TIP = 3, NEXT_TIP = 8;
/** The 4th launch of AUTO comes right behind the 3rd: it falls out with the TIP. */
const PRELOAD = 4;

export interface Score { autoTips: number; teleTips: number; /** POLLEN in the raised CELL at the end. */ left: number; auto: number; teleop: number; total: number; /** LEAVE and PARK, for the SWARM ranking point. */ swarm: number }
export function scoreOf(c: Count): Score {
  const tipped = c.autoIn >= FIRST_TIP, over = Math.max(0, c.autoIn - PRELOAD), autoTips = tipped ? 1 + Math.floor(over / NEXT_TIP) : 0;
  let teleTips: number, left: number;
  if (tipped) { const all = (over % NEXT_TIP) + c.teleIn; teleTips = Math.floor(all / NEXT_TIP); left = all % NEXT_TIP; }
  else { const more = c.autoIn + c.teleIn - FIRST_TIP; teleTips = more < 0 ? 0 : 1 + Math.floor(more / NEXT_TIP); left = more < 0 ? c.autoIn + c.teleIn : more % NEXT_TIP; }
  const leave = c.leave ? points('leave', 'auto') : 0, park = c.park ? points('park', 'auto') : 0, endPark = c.endPark ? points('park', 'teleop') : 0;
  const auto = autoTips * points('hive_tip', 'auto') + leave + park;
  const teleop = teleTips * points('hive_tip', 'teleop') + left * points('cell_remaining', 'teleop') + c.garden * points('garden', 'teleop') + endPark;
  return { autoTips, teleTips, left, auto, teleop, total: auto + teleop, swarm: leave + park + endPark };
}

export const ROUNDS = 3, MAX_TEAMS = 12;
export interface Cell { points: number; /** Unknown when the points were typed in. */ swarm: number | null }
export interface Row { name: string; /** Teams with the same letter play together in rounds 2 and 3. */ ally: string; cells: (Cell | null)[] }
export const newRow = (name = ''): Row => ({ name, ally: '', cells: Array.from({ length: ROUNDS }, () => null) });

export interface Alliance { letter: string; round: number; teams: string[]; points: number; swarm: boolean | null }
/** Sums of the teams that share a letter. Round 1 is played alone. */
export function alliances(rows: readonly Row[]): Alliance[] {
  const letters = [...new Set(rows.map((r) => r.ally).filter(Boolean))].sort();
  return letters.flatMap((letter) => [1, 2].flatMap((round) => {
    const played = rows.filter((r) => r.ally === letter && r.cells[round]);
    if (!played.length) return [];
    const cells = played.map((r) => r.cells[round]!), known = cells.every((c) => c.swarm !== null);
    return [{ letter, round, teams: played.map((r) => r.name), points: cells.reduce((n, c) => n + c.points, 0), swarm: known ? cells.reduce((n, c) => n + c.swarm!, 0) >= rankingPoints.swarm.threshold! : null }];
  }));
}
