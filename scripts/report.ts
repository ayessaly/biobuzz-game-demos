/** Scores every recorded run of autosim/out and writes public/models/run-*.json (what the page plays) and autosim/out/*-results.json. */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FieldData, RobotData } from '../src/data';
import { fieldObstacles, robotOutline, tightest } from '../src/collision';
import { buildRecorded, type Part, type Recording, type RunFile, type Summary } from '../src/scenarios/recorded';
import { scoreLines, totals } from '../src/scoring';

const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
const field = read<FieldData>('public/models/field.json'), robot = read<RobotData>('public/models/robot.json');
const programs = read<{ id: string; file: string; field?: boolean }[]>('autosim/programs.json');
const only = process.argv[2];
const save = (id: string, rows: unknown) => writeFileSync(`autosim/out/${id}-results.json`, JSON.stringify(rows));


const RED = 0, RED_PARTNER = 1;
const outline = robotOutline(robot), corner = fieldObstacles(field, outline.height);

/** Scores runs of one or more robots together, run by run, and keeps the first one for the page. */
function score(id: string, crews: Part[][]) {
  const rows = crews.map((parts) => {
    const b = buildRecorded(field, robot, parts), s = totals(scoreLines(b.scenario.events)).red;
    let gap = Infinity;
    if (parts.length > 1) for (let t = 0; t < 30; t += 0.05) gap = Math.min(gap, tightest(parts.map((_, i) => b.boxAt(t, i)), field.walls, corner).between);
    return { run: parts[0]!.recording.run, errors: parts.map((q) => q.recording.error), entered: b.run.entered.length, tip: b.tipped, tipAt: b.tipDone, leave: b.leave, park: b.park, score: s.total, gap,
      shots: parts.map((q) => q.recording.shots.map((k) => [+k.t.toFixed(2), +k.speed.toFixed(2)])), stoppedAt: parts.map((q) => q.recording.stoppedAt), touches: parts.flatMap((q) => q.recording.touches),
      ballTouches: new Set(b.run.robotTouches.map((q) => q.ball)).size, end: parts.map((q) => q.recording.track[1499]!.slice(0, 3)), conditions: parts.map((q) => q.recording.conditions) };
  });
  save(id, rows);
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  const summary: Summary = { runs: rows.length, tip: n((r) => r.tip), leave: n((r) => r.leave), park: n((r) => r.park), touched: n((r) => r.touches.length > 0 || r.gap < 0) };
  const file: RunFile = { parts: crews[0]!, summary };
  writeFileSync(`public/models/run-${id}.json`, JSON.stringify(file));
  const { conditions: _, ...first } = rows[0]!;
  console.log(id, JSON.stringify(summary), 'smallest gap between robots', Math.min(...rows.map((r) => r.gap)).toFixed(3), 'latest stop', Math.max(...rows.flatMap((r) => r.stoppedAt)), 'nominal', JSON.stringify(first));
}

for (const prog of programs) {
  if (only !== prog.id && only) continue;
  const runs = read<Recording[]>(`autosim/out/${prog.id}.json`);
  if (prog.field === false) save(prog.id, runs.map((r) => { const e = r.track.at(-1)!; return { run: r.run, error: r.error, off: Math.hypot(e[0], e[1]), turned: (-e[2] * 180) / Math.PI, conditions: r.conditions }; }));
  // The partner program waits for a TIP by the other robot: alone it means nothing.
  else if (prog.id !== 'partner') score(prog.id, runs.map((recording) => [{ team: RED, file: `${prog.file}.java`, recording }]));
}
if (!only || only === 'duo') {
  const a = read<Recording[]>('autosim/out/park.json'), b = read<Recording[]>('autosim/out/partner.json');
  // Different conditions for the two robots: run i of one with another run of the other; run 0 has the best numbers for both.
  score('duo', a.map((recording, i) => [
    { team: RED, file: 'StarterBotAutoPark.java', recording }, { team: RED_PARTNER, file: 'StarterBotAutoPartner.java', recording: b[(i * 7) % b.length]! }]));
}
