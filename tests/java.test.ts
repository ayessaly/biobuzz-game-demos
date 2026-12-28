/**
 * Java in the page against the real thing. Written down once with a JDK (javac --release 8 and the jars of FTC SDK 12.0):
 * errors.json: small programs, each with what javac says; Language.txt: what Language.java prints on a real JVM;
 * runs.json: where our Java simulator (autosim/) ends with the same programs.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compile, Session } from '../src/sim/session';
import { sideStart, startOf } from '../src/scenarios/tipRed';
import errors from './java/errors.json';
import runs from './java/runs.json';
import { field, robot } from './data';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const play = (source: string, start = startOf(field, robot)) => {
  const program = compile(source);
  expect(program.problems.filter((p) => !p.warning)).toEqual([]);
  const s = new Session({ field, robot, team: 0, start, program, op: program.opModes[0]! });
  while (!s.done) s.advance(1);
  return s;
};

describe('Java compiler in the page', () => {
  it('says yes or no to the same programs as javac, at the same lines', () => {
    const other = (errors as { source: string; javac: [number, string][] }[]).filter(({ source, javac }) => {
      const mine = compile(source).problems.filter((p) => !p.warning), lines = new Set(mine.map((p) => p.line));
      return (mine.length > 0) !== (javac.length > 0) || javac.some(([line]) => !lines.has(line));
    });
    expect(errors.length).toBeGreaterThan(200);
    expect(other).toEqual([]);
  });
  it('calculates and prints like a JVM', () => {
    const s = play(read('./java/Language.java'));
    expect(s.error).toBeNull();
    expect(s.screen.at(-1)![1].trim()).toBe(read('./java/Language.txt').trim());
  });
});

describe('robot simulator in the page', () => {
  for (const [file, want] of Object.entries(runs)) {
    it(`${file} ends where the Java simulator ends`, () => {
      const s = play(read(`../autosim/opmodes/${file}.java`), file.endsWith('Side') ? sideStart(field, robot) : undefined), r = s.arena.robot;
      expect(s.error).toBeNull();
      expect(Math.hypot(r.x - want.end[0]!, r.z - want.end[1]!)).toBeLessThan(0.02);
      expect(Math.abs(r.yaw - want.end[2]!)).toBeLessThan(0.03);
      expect(s.arena.shots.length).toBe(want.shots.length);
      s.arena.shots.forEach((q, i) => { expect(Math.abs(q.t - want.shots[i]![0]!)).toBeLessThan(0.1); expect(Math.abs(q.speed - want.shots[i]![1]!)).toBeLessThan(0.05); });
    });
  }
});
