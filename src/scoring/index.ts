/**
 * Scoring engine. Input: what happened (events) and what lies where (facts). Output: points, never typed by hand.
 * Knows nothing about 3D or about how the events were made.
 */
import type { Alliance, BallKind } from '../data';
import { AUTO, fouls, MATCH_END, pageOf, points, rankingPoints, refOf, TELEOP_START, type Category, type Phase, type Ref, type Severity } from '../rules';

/** Where one robot is when it is assessed. `team` is the index in the team list. */
export interface RobotFact { team: number; alliance: Alliance; touchingWall: boolean; inOwnLoadingZone: boolean }
/** What lies on the field, all at rest. */
export interface FieldFacts {
  robots: RobotFact[];
  /** Balls in the upward-facing CELL of each HIVE. */
  upwardCell: Record<Alliance, BallKind[]>;
  /** Balls at least partly in the scoring volume of each FLOWER, lowest first. */
  flowers: BallKind[][];
  /** Balls at least partly in each GARDEN. */
  garden: Record<Alliance, BallKind[]>;
}
export type GameEvent =
  | { kind: 'tip'; t: number; hive: Alliance; team?: number }
  | { kind: 'foul'; t: number; by: Alliance; team?: number; severity: Severity; rule: string }
  | { kind: 'autoEnd'; t: number; facts: Pick<FieldFacts, 'robots'> }
  | { kind: 'matchEnd'; t: number; facts: FieldFacts };

export interface ScoreLine {
  t: number;
  alliance: Alliance;
  category: Category | 'foul';
  phase: Phase;
  points: number;
  /** How many balls (or 1) the line stands for. */
  count: number;
  team?: number;
  /** FLOWER index, for flower lines. */
  flower?: number;
  ref: Ref;
}
export interface Totals { total: number; by: Partial<Record<ScoreLine['category'], number>>; tips: number }

export const other = (a: Alliance): Alliance => (a === 'red' ? 'blue' : 'red');
const nectarOf = (k: BallKind): Alliance | null => (k === 'nectar_red' ? 'red' : k === 'nectar_blue' ? 'blue' : null);
const ALLIANCES: Alliance[] = ['red', 'blue'];

function line(t: number, alliance: Alliance, category: Category, phase: Phase, count = 1, extra: Partial<ScoreLine> = {}): ScoreLine {
  return { t, alliance, category, phase, count, points: count * points(category, phase), ref: refOf(category), ...extra };
}

/** LEAVE and PARK, as assessed when AUTO ends. */
export function autoEndLines(t: number, robots: readonly RobotFact[]): ScoreLine[] {
  return robots.flatMap((r) => [
    ...(r.touchingWall ? [] : [line(t, r.alliance, 'leave', 'auto', 1, { team: r.team })]),
    ...(r.inOwnLoadingZone ? [line(t, r.alliance, 'park', 'auto', 1, { team: r.team })] : []),
  ]);
}

/** Owner = highest NECTAR in the scoring volume; bonus = lowest NECTAR. POLLEN never decides either. */
export function flowerResult(balls: readonly BallKind[]): { owner: Alliance | null; bottom: Alliance | null; count: number } {
  const nectar = balls.map(nectarOf).filter((a) => a !== null);
  return { owner: nectar.at(-1) ?? null, bottom: nectar[0] ?? null, count: balls.length };
}

/** Everything assessed after the match, when all is at rest. */
export function matchEndLines(t: number, f: FieldFacts): ScoreLine[] {
  const out: ScoreLine[] = [];
  for (const r of f.robots) if (r.inOwnLoadingZone) out.push(line(t, r.alliance, 'park', 'teleop', 1, { team: r.team }));
  for (const a of ALLIANCES) if (f.upwardCell[a].length) out.push(line(t, a, 'cell_remaining', 'teleop', f.upwardCell[a].length));
  f.flowers.forEach((balls, flower) => {
    const r = flowerResult(balls);
    if (r.bottom) out.push(line(t, r.bottom, 'flower_bottom', 'teleop', 1, { flower }));
    if (r.owner) out.push(line(t, r.owner, 'flower_owned', 'teleop', r.count, { flower }));
  });
  for (const a of ALLIANCES) if (f.garden[a].length) out.push(line(t, a, 'garden', 'teleop', f.garden[a].length));
  return out;
}

/** All points settled by these events, in time order. */
export function scoreLines(events: readonly GameEvent[]): ScoreLine[] {
  return [...events].sort((a, b) => a.t - b.t).flatMap((e): ScoreLine[] => {
    switch (e.kind) {
      // The robot that caused a tip is information only: any cause scores for the HIVE's alliance.
      case 'tip': return [line(e.t, e.hive, 'hive_tip', e.t < TELEOP_START ? 'auto' : 'teleop', 1, { team: e.team })];
      case 'foul': return [{
        t: e.t, alliance: other(e.by), category: 'foul', phase: e.t < TELEOP_START ? 'auto' : 'teleop',
        points: fouls[e.severity], count: 1, team: e.team, ref: { ...fouls.ref, rule: e.rule, page: pageOf(e.rule) },
      }];
      case 'autoEnd': return autoEndLines(e.t, e.facts.robots);
      case 'matchEnd': return matchEndLines(Math.max(e.t, MATCH_END), e.facts);
    }
  });
}

/** Provisional points: what the running period would add if it ended now. Nothing is provisional once a period is over. */
export function pendingLines(t: number, facts: FieldFacts): ScoreLine[] {
  if (t < AUTO) return autoEndLines(t, facts.robots);
  if (t < TELEOP_START || t >= MATCH_END) return [];
  return matchEndLines(t, facts);
}

export function totals(lines: readonly ScoreLine[]): Record<Alliance, Totals> {
  const make = (): Totals => ({ total: 0, by: {}, tips: 0 });
  const out = { red: make(), blue: make() };
  for (const l of lines) {
    const s = out[l.alliance];
    s.total += l.points;
    s.by[l.category] = (s.by[l.category] ?? 0) + l.points;
    if (l.category === 'hive_tip') s.tips += l.count;
  }
  return out;
}

/** Ranking points of a Qualification Match. */
export function rankingPointsOf(final: Record<Alliance, Totals>): Record<Alliance, number> {
  const one = (a: Alliance) => {
    const me = final[a], you = final[other(a)];
    let rp = me.total > you.total ? rankingPoints.win.rp : me.total === you.total ? rankingPoints.tie.rp : 0;
    if ((me.by.leave ?? 0) + (me.by.park ?? 0) >= rankingPoints.swarm.threshold!) rp += rankingPoints.swarm.rp;
    for (const p of [rankingPoints.pollinator1, rankingPoints.pollinator2]) if (me.tips >= p.threshold!) rp += p.rp;
    return rp;
  };
  return { red: one('red'), blue: one('blue') };
}
