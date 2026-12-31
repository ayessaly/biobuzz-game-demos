/** Runs StarterBot Route and StarterBot Partner together and writes public/models/game-code*.json. Run with: npm run codes [repeats] */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FieldData, RobotData } from '../src/data';
import { pairResult, pairTape, playPair } from '../src/match/codes';
import { tapeFile } from '../src/match/tapeList';

const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T, java = (f: string) => readFileSync(`src/examples/lessons/${f}.java`, 'utf8');
const field = read<FieldData>('public/models/field.json'), robot = read<RobotData>('public/models/robot.json'), runs = Number(process.argv[2] ?? 100);
for (const [key, level, tips, points] of [['codeRoute', 'C', 1, 36], ['codeTwoTips', 'D', 2, 56]] as const) {
  const n = { runs, tip: 0, leave: 0, park: 0, touched: 0 };
  let all = 0, near = Infinity, landed = 0;
  const first = playPair(level, 0, java('StarterBotRoute'), java('StarterBotPartner'), field, robot);
  for (let i = 0; i < runs; i++) {
    const pair = i ? playPair(level, i, java('StarterBotRoute'), java('StarterBotPartner'), field, robot) : first, r = pairResult(pair, field, robot);
    if (r.error) throw new Error(`${key} run ${i}: ${r.error.text}`);
    n.tip += +(r.tips.length >= tips); n.leave += +r.leave; n.park += +r.park; n.touched += +(r.touched > 0); all += +(r.points === points); near = Math.min(near, r.between); landed += r.landed;
    if (!i || r.points !== points) console.log(i, JSON.stringify(r));
  }
  const text = JSON.stringify(pairTape(level, first, n, robot));
  writeFileSync(`public/models/${tapeFile(key)}`, text);
  console.log(key, `${(text.length / 1024).toFixed(0)} kB`, JSON.stringify(n), `${points} points: ${all}/${runs}`, `POLLEN in ${landed / runs}`, `smallest gap ${near.toFixed(3)} m`);
}
