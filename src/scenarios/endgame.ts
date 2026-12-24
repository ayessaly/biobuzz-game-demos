/** The last 16 seconds: a StarterBot leaves its last 2 POLLEN in the raised CELL and parks. */
import type { FieldData, RobotData, Vec3 } from '../data';
import { MATCH_END } from '../rules';
import type { GameEvent } from '../scoring';
import type { Placed, Scenario } from '../state';
import { buildPlay } from './play';
import { autoMoves } from './tipRed';

const BEGIN = MATCH_END - 16, AFTER = 6, TEAM = 0;

export function buildEndgame(field: FieldData, robot: RobotData) {
  const r = field.balls.pollen.radius, loose: Vec3[] = [[-0.25, r, -0.3], [0.05, r, 0.25]];
  const move = autoMoves(field, robot, 2), duration = MATCH_END - BEGIN + AFTER;
  const play = buildPlay({ field, robot, crew: [{ team: TEAM, pose: (t) => move.drive(t).pose, shots: move.shots, loose }], duration, quietAfter: move.parked });
  const matchTime = (t: number) => BEGIN + t, clipTime = (m: number) => m - BEGIN;
  const factsAt = (m: number) => play.factsAt(clipTime(m));
  const events: GameEvent[] = [{ kind: 'matchEnd', t: MATCH_END, facts: factsAt(MATCH_END) }];
  const placed: Placed[] = play.run.entered.map((e) => ({ t: matchTime(e.t + 0.3), team: TEAM, category: 'cell_remaining', spot: 'hive:red' }));
  const scenario: Scenario = {
    labelKey: 'demoEnd', robots: [TEAM], duration, matchTime, clipTime, events, factsAt, placed, closeUps: ['hive:red', 'loading:red'],
    guide: [{ from: 0, view: 'overview' }, { from: 1.2, view: 'hive:red' }, { from: move.shotTimes.at(-1)! + 3, view: 'overview' }],
    captions: [
      { from: 0, key: 'capEnStart' }, { from: move.shotTimes[0]! - 0.2, key: 'capEnShoot' }, { from: move.parked - 3.5, key: 'capEnPark' }, { from: clipTime(MATCH_END), key: 'capEnEnd' },
    ],
    stateAt: (t) => {
      const d = move.drive(t);
      return { robots: [move.state(d, t, play.fed(t))], hives: play.hivesAt(t), balls: play.ballsAt(t) };
    },
  };
  return { ...play, scenario, parked: move.parked };
}
