/** The recorded games: full matches and penalties. Checked against the rules and against a count of the points that does not use the scoring engine. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fieldObstacles, gap, tightest } from '../src/collision';
import type { Alliance, Vec3 } from '../src/data';
import type { Game } from '../src/match/game';
import { buildTape, stretch, type Tape } from '../src/match/tape';
import { tapeFile, TAPES } from '../src/match/tapeList';
import { makeTape } from '../src/match/tapes';
import { scoreLines, totals } from '../src/scoring';
import { teams } from '../src/config/teams';
import { ballKinds } from '../src/state';
import { text } from '../src/ui/i18n';
import { field, robot } from './data';

const games = new Map(TAPES.map((key) => [key, makeTape(key, field, robot)]));
const kinds = ballKinds(field), R = (i: number) => (kinds[i] === 'pollen' ? 0.0356 : 0.046);
const every = (game: Game, step: number, f: (t: number, s: ReturnType<Game['stateAt']>) => void) => { for (let t = game.begin; t <= game.end; t += step) f(t, game.stateAt(t)); };

describe.each([...TAPES])('%s', (key) => {
  const { game, tape } = games.get(key)!;

  it('is the game in the file', () => {
    const file = JSON.parse(readFileSync(`public/models/${tapeFile(key)}`, 'utf8')) as Tape;
    expect(file).toEqual(JSON.parse(JSON.stringify(tape)));
    const scene = buildTape(key, file, field);
    for (const t of [0, scene.duration * 0.37, scene.duration]) {
      const shown = scene.stateAt(t), real = game.stateAt(scene.matchTime(t));
      shown.robots.forEach((r, i) => { expect(r.pose.x).toBeCloseTo(real.robots[i]!.pose.x, 2); expect(r.pose.yaw).toBeCloseTo(real.robots[i]!.pose.yaw, 1); });
    }
  });

  it('keeps robots apart from each other, the walls, the HIVES and the FLOWERS', () => {
    const corner = fieldObstacles(field, 0.45);
    let between = Infinity, wall = Infinity;
    every(game, 1 / 60, (_, s) => {
      const boxes = s.robots.map((r, i) => game.bots[i]!.box(r.pose)), q = tightest(boxes, field.walls, corner);
      between = Math.min(between, q.between); wall = Math.min(wall, q.wall.gap, q.other.gap);
    });
    expect(between).toBeGreaterThan(0);
    expect(wall).toBeGreaterThan(-0.001);
  });

  it('stands still in the transition and after the match, apart from the foul that shows it', () => {
    const poses = (t: number) => game.stateAt(t).robots.map((r) => r.pose);
    for (const [a, b] of [[key === 'foulG403' ? 34 : 30.02, 37.98], [158.02, game.end]] as const) if (game.begin < a && b <= game.end && a < game.end) expect(poses(b)).toEqual(poses(a));
  });
});

/** Points counted by hand from the pictures: tips from the angle, the rest from where things lie at the end. */
function count(game: Game) {
  const points: Record<Alliance, number> = { red: 0, blue: 0 };
  for (const side of ['red', 'blue'] as const) {
    let up = Math.sign(game.stateAt(game.begin).hives[side]);
    every(game, 1 / 20, (_, s) => { const a = s.hives[side]; if (Math.abs(a) > (29.9 * Math.PI) / 180 && Math.sign(a) !== up) { up = Math.sign(a); points[side] += 20; } });
  }
  const parked = (t: number) => game.stateAt(t).robots.forEach((r, i) => {
    const side = teams[game.bots[i]!.team]!.alliance, zone = field.zones[side].loading_zone, { cx, cz, hx, hz, yaw } = game.bots[i]!.box(r.pose);
    // Any part of the robot over the zone: look at a fine grid of points of the robot.
    let inside = false;
    for (let a = -1; a <= 1; a += 0.02) for (let b = -1; b <= 1; b += 0.02) { const x = cx + Math.cos(yaw) * a * hx + Math.sin(yaw) * b * hz, z = cz - Math.sin(yaw) * a * hx + Math.cos(yaw) * b * hz; if (x > zone.x[0] && x < zone.x[1] && z > zone.z[0] && z < zone.z[1]) inside = true; }
    if (inside) points[side] += 5;
    if (t < 31) { const o = game.bots[i]!.box(r.pose), reach = Math.abs(Math.cos(o.yaw)) * o.hx + Math.abs(Math.sin(o.yaw)) * o.hz, deep = Math.abs(Math.sin(o.yaw)) * o.hx + Math.abs(Math.cos(o.yaw)) * o.hz; if (Math.abs(o.cx) + reach < 1.785 && Math.abs(o.cz) + deep < 1.785) points[side] += 3; }
  });
  parked(30); parked(game.end);
  const end = game.stateAt(game.end), held = new Set(game.bots.flatMap((b) => b.held.map((h) => h.ball)));
  for (const side of ['red', 'blue'] as const) {
    const zone = field.zones[side].garden, up = end.hives[side] < 0 ? 1 : -1, px = field.hives[side].pivot[0];
    end.balls.forEach((b, i) => {
      if (held.has(i)) return;
      if (b[1] < 0.06 && b[0] > zone.x[0] - R(i) && b[0] < zone.x[1] + R(i) && b[2] > zone.z[0] - R(i) && b[2] < zone.z[1] + R(i)) points[side]++;
      if (b[1] > 1.0 && Math.abs(b[0] - px) < 0.27 && b[2] * up > 0) points[side] += 2;
    });
  }
  for (const f of Object.values(field.flowers)) {
    const inside = end.balls.map((b, i): [Vec3, number] => [b, i]).filter(([b, i]) => Math.hypot(b[0] - f.center[0], b[2] - f.center[2]) < 0.05 && b[1] + R(i) > 0.1335).sort((a, b) => a[0][1] - b[0][1]);
    const nectar = inside.map(([, i]) => kinds[i]!).filter((k) => k !== 'pollen').map((k): Alliance => (k === 'nectar_red' ? 'red' : 'blue'));
    if (nectar.length) { points[nectar[0]!] += 5; points[nectar.at(-1)!] += 2 * inside.length; }
  }
  return points;
}

describe.each(['matchNew', 'matchStrong'] as const)('%s', (key) => {
  const { game } = games.get(key)!;
  it('has the same final score in a separate count', () => {
    const s = totals(scoreLines(game.events));
    expect(count(game)).toEqual({ red: s.red.total, blue: s.blue.total });
  });
  it('credits every TIP to the alliance of the HIVE and to one of its robots', () => {
    for (const e of game.events) if (e.kind === 'tip') expect(teams[e.team!]!.alliance).toBe(e.hive);
  });
  it('breaks no rule by accident', () => {
    expect(game.calls).toEqual([]);
    expect(game.events.some((e) => e.kind === 'foul')).toBe(false);
    for (const p of game.placed) if (p.spot.startsWith('flower')) expect(p.t).toBeGreaterThan(98); // G410
    every(game, 1 / 20, (t, s) => { if (t < 30) s.robots.forEach((r, i) => expect(r.pose.x * (game.bots[i]!.side === 'red' ? -1 : 1)).toBeGreaterThan(0)); }); // G402: nobody works on the other side in AUTO
    // G409: a robot that happens to stand under a falling ball is not meant to be penalised, but it should be rare.
    expect([...game.world.events.landedOn.values()].filter((q) => q.what === 'robot').length).toBeLessThan(4);
  });
  it('keeps every robot busy', () => {
    game.bots.forEach((b, i) => {
      let since = 38, longest = 0, last = game.stateAt(38).robots[i]!.pose;
      for (let t = 38; t < 130; t += 0.25) { const p = game.stateAt(t).robots[i]!.pose; if (Math.hypot(p.x - last.x, p.z - last.z) > 0.03) { longest = Math.max(longest, t - since); since = t; last = p; } }
      expect(longest, `robot ${b.index} until ${since}`).toBeLessThan(15);
    });
  });
});

it('the last captions say the real numbers', () => {
  for (const [key, caption] of [['matchNew', 'capNewEnd'], ['matchStrong', 'capStrongEnd']] as const) {
    const s = totals(scoreLines(games.get(key)!.game.events)), [win, lose] = [s.red, s.blue].sort((a, b) => b.total - a.total);
    for (const lang of ['en', 'ar'] as const) expect(text(lang, caption).match(/\d+/g)!.slice(0, 2).map(Number)).toEqual([win!.total, lose!.total]);
    expect(text('en', caption)).toContain(`${win!.tips} TIPS against ${lose!.tips}`);
  }
});

describe('penalties', () => {
  it.each([
    ['foulG402', 'major', { blue: 20 }], ['foulG403', 'warning', {}], ['foulG407', 'warning', {}], ['foulG408', 'warning', {}], ['foulG409', 'warning', {}],
    ['foulG410', 'major', { blue: 20 }], ['foulG421', 'major', { blue: 20 }], ['foulG426', 'minor', { blue: 5 }],
  ] as const)('%s is called once as %s', (key, severity, cost) => {
    const { game } = games.get(key)!, calls = game.calls.filter((c) => c.severity !== 'count'), s = totals(scoreLines(game.events));
    expect(calls.map((c) => [c.severity, c.rule])).toEqual([[severity, key.slice(4)]]);
    expect({ red: s.red.by.foul ?? 0, blue: s.blue.by.foul ?? 0 }).toEqual({ red: 0, blue: 0, ...cost });
  });
  it('G410: the first NECTAR goes in before 1:00 is left, the second one after', () => {
    const [a, b, ...rest] = games.get('foulG410')!.game.placed;
    expect(a!.t).toBeLessThan(98); expect(b!.t).toBeGreaterThan(98); expect(rest).toEqual([]);
  });
  it('G402: the contact is on the blue side', () => {
    const { game } = games.get('foulG402')!, t = game.calls[0]!.t, [a, , c] = game.stateAt(t).robots.map((r, i) => game.bots[i]!.box(r.pose));
    expect(gap(a!, c!)).toBeLessThan(0.005);
    expect(a!.cx).toBeGreaterThan(0.3);
  });
  it('G421: held for 3 seconds and more, then for less than 3', () => {
    const { game } = games.get('foulG421')!, times: number[] = [];
    let from: number | null = null;
    every(game, 1 / 60, (t, s) => { const [a, c] = s.robots.map((r, i) => game.bots[i]!.box(r.pose)), near = gap(a!, c!) < 0.005; if (near && from === null) from = t; if (!near && from !== null) { times.push(t - from); from = null; } });
    expect(times).toHaveLength(2);
    expect(times[0]).toBeGreaterThan(3); expect(times[0]).toBeLessThan(6); expect(times[1]).toBeLessThan(3);
  });
});

it('slow motion maps there and back', () => {
  const s = stretch(10, [[12, 13], [20, 21]]);
  for (const m of [10, 11.9, 12.4, 13, 19, 20.5, 25]) expect(s.matchTime(s.clipTime(m))).toBeCloseTo(m, 9);
});
