/** The approved rules sheet, typed. Every number used for scoring comes from here; a Team Update changes only rules.json. */
import raw from '../../rules/rules.json';

export interface Ref { doc: string; rule: string; page: number | string; version: string }
export type Category =
  | 'leave' | 'park' | 'hive_tip' | 'cell_remaining' | 'flower_bottom' | 'flower_owned' | 'garden';
export type Phase = 'auto' | 'teleop';
export type Severity = 'minor' | 'major';

export const manual = raw.meta.documents.CM;
export const possessionLimit = raw.start.possession_limit;
export const hiveUnits = raw.hive_physics.units;
export const fouls: Record<Severity, number> & { ref: Ref } = raw.fouls;

const seconds = (id: string): number => {
  const p = raw.match.periods.find((q) => q.id === id);
  if (!p) throw new Error(`rules.json has no period ${id}`);
  return p.seconds;
};
export const AUTO = seconds('auto'), TRANSITION = seconds('transition'), TELEOP = seconds('teleop');
export const TELEOP_START = AUTO + TRANSITION, MATCH_END = AUTO + TRANSITION + TELEOP;

const row = (id: Category) => {
  const r = raw.scoring.find((s) => s.id === id);
  if (!r) throw new Error(`rules.json has no scoring row ${id}`);
  return r;
};
/** Points for one scoring action. Throws when the manual gives none in that period. */
export function points(id: Category, phase: Phase): number {
  const v = row(id)[phase];
  if (v === null) throw new Error(`${id} scores nothing in ${phase}`);
  return v;
}
export const refOf = (id: Category): Ref => row(id).ref;

export const rankingPoints = Object.fromEntries(raw.ranking_points.map((r) => [r.id, r])) as unknown as Record<
  'win' | 'tie' | 'swarm' | 'pollinator1' | 'pollinator2', { rp: number; threshold?: number }>;

/** What the field timer shows and which period runs, `t` seconds after the match starts. */
export function matchClock(t: number): { period: 'auto' | 'transition' | 'teleop' | 'over'; left: number } {
  if (t < AUTO) return { period: 'auto', left: TELEOP + AUTO - t };
  if (t < TELEOP_START) return { period: 'transition', left: TELEOP_START - t };
  if (t < MATCH_END) return { period: 'teleop', left: MATCH_END - t };
  return { period: 'over', left: 0 };
}

/** Page of a game rule such as G410 in the Competition Manual. */
export function pageOf(rule: string): number {
  const p = raw.penalties.find((q) => q.rule === rule);
  if (!p) throw new Error(`rules.json has no penalty ${rule}`);
  return p.page;
}
