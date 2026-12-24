// usage: node scripts/autosim.mjs [program id] [--runs=100] [--check]
// Compiles the simulator with the OpMode files in autosim/opmodes and runs each program of autosim/programs.json.
// --check runs the small programs in autosim/checks instead, used by tests/autosim.test.ts.
// Raw results go to autosim/out/<id>.json. scripts/report.ts turns them into scores.
import { execFileSync } from 'node:child_process';
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname, sim = `${root}autosim`, out = `${sim}/out`;
const json = (f) => JSON.parse(readFileSync(`${root}${f}`));
const only = process.argv.slice(2).find((a) => !a.startsWith('--'));
const runs = Number(process.argv.find((a) => a.startsWith('--runs='))?.slice(7) ?? 100);
const env = { ...process.env, JAVA_TOOL_OPTIONS: '', _JAVA_OPTIONS: '' };
const quiet = (cmd, args) => { try { execFileSync(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { console.error(String(e.stderr).replace(/^Picked up.*\n/gm, '')); process.exit(1); } };

mkdirSync(out, { recursive: true });
if (!process.argv.includes('--compiled')) quiet('javac', ['-nowarn', '-d', `${out}/classes`, ...globSync(`${sim}/{sdk,sim,opmodes,checks}/**/*.java`)]);

if (process.argv.includes('--compile')) process.exit(0);

const setup = [];
const add = (prefix, node) => {
  for (const [k, v] of Object.entries(node)) {
    if (typeof v !== 'object') continue;
    if ('value' in v) setup.push(`param ${prefix}${k} ${v.value} ${v.range ? v.range.join(' ') : 'NaN NaN'}`);
    else add(`${prefix}${k}.`, v);
  }
};
add('', json('autosim/params.json'));
const { walls, outline, boxes, starts } = json('autosim/out/field.json'); // written by scripts/fieldfor.ts
setup.push(`outline ${outline.join(' ')}`);
const real = [`walls ${walls.join(' ')}`, ...boxes.map((b) => ['box', b.name, b.cx, b.cz, b.hx, b.hz, b.yaw].join(' '))];
const open = ['walls 100 100']; // plain tiles: a program that only practises driving

const list = process.argv.includes('--check') ? 'autosim/checks/programs.json' : 'autosim/programs.json';
for (const p of json(list)) {
  if (only && p.id !== only) continue;
  const s = starts[p.start];
  writeFileSync(`${out}/${p.id}.txt`, [...setup, ...(p.field === false ? open : real), `start ${s.x} ${s.z} ${s.yaw}`, `runs ${runs}`, `program org.firstinspires.ftc.teamcode.${p.file}`].join('\n'));
  quiet('java', ['-cp', `${out}/classes`, 'sim.Main', `${out}/${p.id}.txt`, `${out}/${p.id}.json`]);
  console.log(p.id, runs, 'runs');
}
