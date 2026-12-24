/** Plays a game and records it. */
import type { FieldData, RobotData } from '../data';
import type { Game } from './game';
import { playMatch, type MatchKey } from './matches';
import { playFoul } from './penalties';
import type { FoulKey } from './tapeList';
import { record, type Tape } from './tape';

export function makeTape(key: MatchKey | FoulKey, field: FieldData, robot: RobotData): { game: Game; tape: Tape } {
  if (key === 'matchNew' || key === 'matchStrong') { const { game, roles } = playMatch(key, field, robot); return { game, tape: record(game, { roles, full: true, closeUps: ['hives'] }) }; }
  const { game, closeUps, realTime } = playFoul(key, field, robot);
  // The moment of the foul in slow motion.
  const slow = realTime ? [] : game.calls.map((c): [number, number] => [Math.max(game.begin, c.t - 0.9), c.t + 0.5]);
  return { game, tape: record(game, { closeUps, slow }) };
}
