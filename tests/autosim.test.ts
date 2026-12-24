/** Checks the Java simulator against things that are known without it. Needs a JDK; skipped where there is none. */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import params from '../autosim/params.json';
import type { Recording, RunFile } from '../src/scenarios/recorded';
import { buildRecorded } from '../src/scenarios/recorded';
import { rankingPointsOf, scoreLines, totals } from '../src/scoring';
import { corners, gap, robotBox } from '../src/collision';
import { field, outline, robot } from './data';

const java = spawnSync('javac', ['-version']).status === 0 && existsSync('autosim/out/field.json');
const run = (id: string) => (JSON.parse(readFileSync(`autosim/out/check-${id}.json`, 'utf8')) as Recording[])[0]!;

describe.skipIf(!java)('robot model', () => {
  beforeAll(() => { execFileSync('node', ['scripts/autosim.mjs', '--check', '--runs=1']); }, 60_000);

  it('reaches the top speed seen in goBILDA\'s match video (1.4 to 1.6 m/s) and stays below the motor limit', () => {
    const t = run('speed').track, v = (t[99]![3] - t[74]![3]) / 0.5;
    expect(v).toBeGreaterThan(1.4);
    // 312 rpm at 12 V, a little more with a fuller battery
    expect(v).toBeLessThan(((312 / 60) * Math.PI * 0.096 * params.battery.voltage.value) / 12);
    expect(t[99]![1]).toBeLessThan(-1.5); // forward is -z
    expect(Math.abs(t[99]![0])).toBeLessThan(0.05);
  });
  it('spins on the spot when the right motor is not reversed', () => {
    const e = run('spin').track.at(-1)!;
    expect(Math.hypot(e[0], e[1])).toBeLessThan(0.15);
    expect(e[2]).toBeLessThan(-1); // left side forward: clockwise
  });
  it('reads the heading only with the true hub mounting', () => {
    const r = run('heading'), [good, wrong] = r.screen.at(-1)![1].split('\n').map((s) => Number(s.split(':')[1]));
    const real = (r.track.at(-1)![2] * 180) / Math.PI;
    expect(real).toBeGreaterThan(79);
    expect(good!).toBeCloseTo(real, 0);
    expect(Math.abs(wrong! - real)).toBeGreaterThan(30);
  });
  it('reports a wrong device name like the real hub', () => { expect(run('name').error).toContain('leftDrive'); });
  it('notices a robot that moves before START', () => { expect(run('init').movedInInit).toBeGreaterThan(0.1); });
});

describe('recorded runs shown on the page', () => {
  const load = (id: string) => JSON.parse(readFileSync(`public/models/run-${id}.json`, 'utf8')) as RunFile;
  it.each([['gobilda', 23, false], ['park', 28, true], ['side', 28, true]] as const)('%s scores %i, measured from the drawn positions', (id, points, park) => {
    const b = buildRecorded(field, robot, load(id).parts), sc = b.scenario, at30 = sc.stateAt(sc.clipTime(30));
    const c = corners(robotBox(outline, at30.robots[0]!.pose));
    const tip = (at30.hives.red * 180) / Math.PI > 29 ? 20 : 0;
    const leave = c.every(([x, z]) => Math.abs(x) < 1.79 && Math.abs(z) < 1.79) ? 3 : 0;
    const inZone = c.some(([x, z]) => x < -1.5012 && z > -1.1836 && z < -0.6072);
    expect(inZone).toBe(park);
    expect(tip + leave + (inZone ? 5 : 0)).toBe(points);
    expect(totals(scoreLines(sc.events)).red.total).toBe(points);
    for (let t = 0; t < sc.duration; t += 0.1) {
      for (const [x, z] of corners(robotBox(outline, sc.stateAt(t).robots[0]!.pose))) { expect(Math.abs(x)).toBeLessThan(1.794); expect(Math.abs(z)).toBeLessThan(1.794); expect(x).toBeLessThan(0); }
    }
  });
  it('keeps the shot rhythm of goBILDA\'s video: about half a second between balls', () => {
    const s = load('gobilda').parts[0]!.recording.shots;
    expect(s).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(s[i]!.t - s[i - 1]!.t).toBeCloseTo(0.47, 1);
  });
  it('two robots of one alliance score 36 and keep apart', () => {
    const b = buildRecorded(field, robot, load('duo').parts), sc = b.scenario, end = sc.stateAt(sc.clipTime(30));
    const ends = end.robots.map((q) => corners(robotBox(outline, q.pose)));
    expect(ends.map((c) => c.some(([x, z]) => x < -1.5012 && z > -1.1836 && z < -0.6072))).toEqual([true, true]);
    expect(ends.flat().every(([x, z]) => Math.abs(x) < 1.79 && Math.abs(z) < 1.79)).toBe(true);
    // The second robot launches only into the CELL that is up.
    expect(b.run.entered.filter((e) => e.t > 7).map((e) => e.cell.zSign)).toEqual([-1, -1, -1, -1]);
    expect(end.balls.slice(0, 40).filter((q) => q[1] > 1.1 && q[2] < 0)).toHaveLength(4);
    const t = totals(scoreLines(sc.events));
    expect([t.red.total, t.blue.total]).toEqual([20 + 2 * 3 + 2 * 5, 0]);
    expect(rankingPointsOf(t).red).toBe(4); // win 3, Swarm 1
    for (let q = 0; q < 30; q += 0.05) expect(gap(b.boxAt(q, 0), b.boxAt(q, 1))).toBeGreaterThan(0.03);
  });
});
