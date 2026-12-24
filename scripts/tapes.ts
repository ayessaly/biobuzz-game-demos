/** Plays every game and writes public/models/game-*.json. Run with: npm run tapes */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FieldData, RobotData } from '../src/data';
import { tapeFile, TAPES } from '../src/match/tapeList';
import { makeTape } from '../src/match/tapes';
import { rankingPointsOf, scoreLines, totals } from '../src/scoring';

const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
const field = read<FieldData>('public/models/field.json'), robot = read<RobotData>('public/models/robot.json');
for (const key of TAPES) {
  const { game, tape } = makeTape(key, field, robot), text = JSON.stringify(tape), s = totals(scoreLines(game.events));
  writeFileSync(`public/models/${tapeFile(key)}`, text);
  console.log(key.padEnd(12), `${(text.length / 1024).toFixed(0)} kB`, `red ${s.red.total}`, `blue ${s.blue.total}`, JSON.stringify(rankingPointsOf(s)));
}
