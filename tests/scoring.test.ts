/** Expected values are typed from the manual tables (TU14 p. 86-92), not read from rules.json. */
import { describe, expect, it } from 'vitest';
import type { BallKind } from '../src/data';
import { hiveUnits, matchClock } from '../src/rules';
import { flowerResult, matchEndLines, rankingPointsOf, scoreLines, totals, type FieldFacts, type GameEvent, type RobotFact } from '../src/scoring';

const P: BallKind = 'pollen', R: BallKind = 'nectar_red', B: BallKind = 'nectar_blue';
const empty = (): FieldFacts => ({ robots: [], upwardCell: { red: [], blue: [] }, flowers: [], garden: { red: [], blue: [] } });
const robot = (o: Partial<RobotFact> = {}): RobotFact => ({ team: 0, alliance: 'red', touchingWall: true, inOwnLoadingZone: false, ...o });
const score = (...e: GameEvent[]) => { const t = totals(scoreLines(e)); return [t.red.total, t.blue.total]; };
const end = (f: Partial<FieldFacts>) => score({ kind: 'matchEnd', t: 158, facts: { ...empty(), ...f } });
const autoEnd = (...robots: RobotFact[]) => score({ kind: 'autoEnd', t: 30, facts: { robots } });

describe('LEAVE and PARK', () => {
  it('LEAVE 3 only when off the wall at the end of AUTO', () => {
    expect(autoEnd(robot())).toEqual([0, 0]);
    expect(autoEnd(robot({ touchingWall: false }))).toEqual([3, 0]);
  });
  it('PARK 5 in AUTO, with or without LEAVE', () => {
    expect(autoEnd(robot({ inOwnLoadingZone: true }))).toEqual([5, 0]);
    expect(autoEnd(robot({ inOwnLoadingZone: true, touchingWall: false }))).toEqual([8, 0]);
  });
  it('PARK 5 again at the end, and no LEAVE then', () => {
    expect(end({ robots: [robot({ touchingWall: false, inOwnLoadingZone: true })] })).toEqual([5, 0]);
    expect(end({ robots: [robot({ touchingWall: false })] })).toEqual([0, 0]);
  });
  it('at most 6 + 10 per alliance in AUTO', () => {
    const both = (alliance: 'red' | 'blue') => [0, 1].map((team) => robot({ team, alliance, touchingWall: false, inOwnLoadingZone: true }));
    expect(autoEnd(...both('red'), ...both('blue'))).toEqual([16, 16]);
  });
});

describe('HIVE TIP', () => {
  it('20 in both periods for the alliance of the HIVE, whoever caused it', () => {
    expect(score({ kind: 'tip', t: 5, hive: 'red' })).toEqual([20, 0]);
    expect(score({ kind: 'tip', t: 100, hive: 'blue', team: 0 })).toEqual([0, 20]);
  });
  it('counts as AUTO until TELEOP starts (38 s)', () => {
    const phase = (t: number) => scoreLines([{ kind: 'tip', t, hive: 'red' }])[0]!.phase;
    expect([29.9, 30, 37.99, 38, 158.4].map(phase)).toEqual(['auto', 'auto', 'auto', 'teleop', 'teleop']);
  });
});

describe('end of the match', () => {
  it('2 per ball in the upward CELL, either kind', () => {
    expect(end({ upwardCell: { red: [P, P, R], blue: [B] } })).toEqual([6, 2]);
  });
  it('1 per ball in a GARDEN for its colour, also the other colour of NECTAR', () => {
    expect(end({ garden: { red: [P, P, P, P, B], blue: [R] } })).toEqual([5, 1]);
  });
});

describe('FLOWER', () => {
  it('no NECTAR: nobody scores', () => expect(end({ flowers: [[P, P, P, P]] })).toEqual([0, 0]));
  it('one red NECTAR on three POLLEN: 5 + 2 × 4 = 13', () => expect(end({ flowers: [[P, P, P, R]] })).toEqual([13, 0]));
  it('lowest NECTAR takes the 5, highest NECTAR owns all balls', () => {
    expect(end({ flowers: [[P, R, P, B]] })).toEqual([5, 8]);
    expect(end({ flowers: [[P, B, P, R]] })).toEqual([8, 5]);
  });
  it('POLLEN on top does not change the owner', () => expect(flowerResult([R, B, P, P]).owner).toBe('blue'));
  it('NECTAR colour alone decides: swapping red and blue swaps the points', () => {
    const f: BallKind[] = [P, R, B, R, P];
    const swap = f.map((k) => (k === R ? B : k === B ? R : k));
    expect(end({ flowers: [f] })).toEqual([15, 0]);
    expect(end({ flowers: [swap] })).toEqual([0, 15]);
  });
  it('each FLOWER on its own', () => expect(end({ flowers: [[R], [B], [P], [R, B]] })).toEqual([7 + 5, 7 + 4]));
});

describe("FIRST's own examples in the official Game Animation (3:52)", () => {
  it('scores the four FLOWERS as shown there', () => {
    expect(end({ flowers: [[R, P, P]] })).toEqual([3 * 2 + 5, 0]);
    expect(end({ flowers: [[P, P, P, P, P, P, B]] })).toEqual([0, 7 * 2 + 5]);
    expect(end({ flowers: [[P, P, P]] })).toEqual([0, 0]);
    expect(end({ flowers: [[B, P, P, P, P, R]] })).toEqual([6 * 2, 5]);
  });
});

describe('how much tips a HIVE (assumed units, checked against everything official)', () => {
  const tips = (pollen: number, nectar: number) => pollen * hiveUnits.pollen + nectar * hiveUnits.nectar >= hiveUnits.tip_at;
  it('fits the Field Acceptance Checklist', () => expect([tips(8, 0), tips(7, 0), tips(3, 3), tips(2, 3)]).toEqual([true, false, true, false]));
  it('fits the Game Animation (2:00): 5 NECTAR tip, and so do 8 POLLEN', () => expect([tips(0, 5), tips(8, 0)]).toEqual([true, true]));
});

describe('fouls', () => {
  it('MINOR 5 and MAJOR 20 go to the opponent', () => {
    expect(score({ kind: 'foul', t: 50, by: 'red', severity: 'minor', rule: 'G426' })).toEqual([0, 5]);
    expect(score({ kind: 'foul', t: 50, by: 'blue', severity: 'major', rule: 'G410' })).toEqual([20, 0]);
  });
});

describe('ranking points', () => {
  const tips = (n: number, hive: 'red' | 'blue'): GameEvent[] => Array.from({ length: n }, (_, i) => ({ kind: 'tip', t: 40 + i, hive }));
  const rp = (...e: GameEvent[]) => { const r = rankingPointsOf(totals(scoreLines(e))); return [r.red, r.blue]; };
  it('win 3, tie 1 each', () => {
    expect(rp(...tips(1, 'red'))).toEqual([3, 0]);
    expect(rp()).toEqual([1, 1]);
  });
  it('4 and 7 tips', () => {
    expect(rp(...tips(3, 'red'))).toEqual([3, 0]);
    expect(rp(...tips(4, 'red'))).toEqual([4, 0]);
    expect(rp(...tips(6, 'red'))).toEqual([4, 0]);
    expect(rp(...tips(7, 'red'))).toEqual([5, 0]);
  });
  it('LEAVE + PARK 16, not 13', () => {
    const r = (n: number, leave = true) => Array.from({ length: n }, (_, team) => robot({ team, touchingWall: !leave, inOwnLoadingZone: true }));
    expect(rp({ kind: 'autoEnd', t: 30, facts: { robots: r(2) } })).toEqual([4, 0]);
    expect(rp({ kind: 'autoEnd', t: 30, facts: { robots: [...r(1), robot({ touchingWall: true, inOwnLoadingZone: true })] } })).toEqual([3, 0]);
  });
});

describe('a real scoreboard', () => {
  it("agrees with goBILDA's StarterBot match video: 23 after LEAVE and a tip in AUTO, 83 with four tips", () => {
    const auto: GameEvent[] = [{ kind: 'tip', t: 10, hive: 'blue' }, { kind: 'autoEnd', t: 30, facts: { robots: [robot({ alliance: 'blue', touchingWall: false })] } }];
    expect(score(...auto)).toEqual([0, 23]);
    expect(score(...auto, ...[60, 90, 120].map((t): GameEvent => ({ kind: 'tip', t, hive: 'blue' })))).toEqual([0, 83]);
  });
});

describe('field timer', () => {
  it('2:30 to 2:00, 0:08 to 0:01, 2:00 to 0:00', () => {
    expect([0, 29, 30, 37, 38, 98, 158].map((t) => matchClock(t).left)).toEqual([150, 121, 8, 1, 120, 60, 0]);
    expect([0, 30, 38, 158].map((t) => matchClock(t).period)).toEqual(['auto', 'transition', 'teleop', 'over']);
  });
  it('a line made at the end is never dated before the end', () => expect(matchEndLines(158, empty())).toEqual([]));
});
