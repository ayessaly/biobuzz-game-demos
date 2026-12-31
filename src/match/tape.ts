/**
 * A played game as a file. The page plays the file instead of working the game out again: phones do not have to wait,
 * and every browser shows exactly the game that the tests have checked.
 */
import type { FieldData, Vec3 } from '../data';
import type { FieldFacts, GameEvent } from '../scoring';
import type { Call, Caption, CaptionKey, Placed, RobotKind, RobotState, RoleKey, Scenario, SceneKey, SimState, ViewId } from '../state';
import type { MateShot } from '../sim/mate';
import type { Summary } from '../scenarios/recorded';

/** Whole numbers in the file are tenths of a millimetre or 1/10000 rad. */
const UNIT = 1e-4, RATE = 30;
export interface Tape {
  begin: number; count: number; kinds: RobotKind[]; teams: number[]; roles?: RoleKey[]; full?: boolean;
  /** One row per moving number: changes from moment to moment, packed. */
  data: string;
  events: GameEvent[]; placed: Placed[]; calls: Call[]; captions: { from: number; key: CaptionKey }[]; guide: { from: number; view: ViewId }[];
  /** What would be assessed, whenever it changes. */
  facts: [number, FieldFacts][];
  closeUps: ViewId[];
  /** Match times shown in slow motion. */
  slow: [number, number][];
  /** Runs of real code: file and Driver Hub text of each robot, its launches, results of the repeats. */
  program?: { summary: Summary; parts: { team: number; file: string; screen: [number, string][]; shots: MateShot[] }[] };
  /** An assumption that stays on the picture. */
  note?: CaptionKey;
}
/** Anything that can be filmed: a played game or a run of real code. */
export interface Film extends Pick<Tape, 'events' | 'placed' | 'calls' | 'captions' | 'guide'> { begin: number; end: number; bots: { kind: RobotKind; team: number }[]; stateAt(t: number): SimState; factsAt(t: number): FieldFacts }

const flat = (r: RobotState): number[] => (r.kind === 'generic'
  ? [r.pose.x, r.pose.z, r.pose.yaw, ...r.rolled, r.tray.lift, r.tray.reach, r.tray.tilt, r.roller]
  : [r.pose.x, r.pose.z, r.pose.yaw, r.travelLeft, r.travelRight, r.intake, r.windmill, r.launcher]);
const WIDTH: Record<RobotKind, number> = { generic: 11, starterbot: 8 };
const unflat = (kind: RobotKind, v: readonly number[]): RobotState => {
  const pose = { x: v[0]!, z: v[1]!, yaw: v[2]! };
  return kind === 'generic'
    ? { kind, pose, rolled: [v[3]!, v[4]!, v[5]!, v[6]!], tray: { lift: v[7]!, reach: v[8]!, tilt: v[9]! }, roller: v[10]! }
    : { kind, pose, travelLeft: v[3]!, travelRight: v[4]!, intake: v[5]!, windmill: v[6]!, launcher: v[7]!, armLift: 0 };
};

/** Bytes: a change as a zigzag number of 7-bit groups; 0 is followed by how many moments in a row do not change. */
export function pack(rows: readonly (readonly number[])[]): Uint8Array {
  const out: number[] = [], put = (n: number) => { while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); };
  for (const row of rows) {
    let last = 0, still = 0;
    const flush = () => { if (still) { put(0); put(still); still = 0; } };
    for (const v of row) { const d = v - last; last = v; if (!d) still++; else { flush(); put(d > 0 ? 2 * d : -2 * d - 1); } }
    flush();
  }
  return Uint8Array.from(out);
}
export function unpack(bytes: Uint8Array, rows: number, count: number): Int32Array[] {
  let p = 0;
  const get = () => { let n = 0, f = 1; for (;;) { const b = bytes[p++]!; n += (b & 127) * f; if (b < 128) return n; f *= 128; } };
  return Array.from({ length: rows }, () => {
    const row = new Int32Array(count);
    for (let i = 0, v = 0; i < count;) { const n = get(); if (n) { v += n % 2 ? -(n + 1) / 2 : n / 2; row[i++] = v; } else for (let k = get(); k > 0; k--) row[i++] = v; }
    return row;
  });
}

export function record(game: Film, extra: Pick<Tape, 'roles' | 'full' | 'closeUps' | 'program' | 'note'> & { slow?: [number, number][] }): Tape {
  const count = Math.round((game.end - game.begin) * RATE) + 1, rows: number[][] = [];
  for (let k = 0; k < count; k++) {
    const s = game.stateAt(game.begin + k / RATE), all = [...s.robots.flatMap(flat), s.hives.red, s.hives.blue, ...s.balls.flat()];
    all.forEach((v, i) => { (rows[i] ??= []).push(Math.round(v / UNIT)); });
  }
  const facts: Tape['facts'] = [];
  for (let t = game.begin; t <= game.end; t += 0.25) { const f = game.factsAt(t); if (JSON.stringify(f) !== JSON.stringify(facts.at(-1)?.[1])) facts.push([t, f]); }
  return {
    begin: game.begin, count, kinds: game.bots.map((b) => b.kind), teams: game.bots.map((b) => b.team), roles: extra.roles, full: extra.full, data: btoa(Array.from(pack(rows), (b) => String.fromCharCode(b)).join('')),
    events: game.events, placed: game.placed, calls: game.calls, captions: game.captions, guide: game.guide, facts, closeUps: extra.closeUps, slow: extra.slow ?? [], program: extra.program, note: extra.note,
  };
}

/** Clip time ↔ match time when some parts run slower. */
const SLOW = 0.35;
export function stretch(begin: number, slow: readonly (readonly [number, number])[]) {
  return {
    clipTime: (m: number) => slow.reduce((t, [a, b]) => t + Math.max(0, Math.min(m, b) - a) * (1 / SLOW - 1), m - begin),
    matchTime: (t: number) => {
      let m = begin + t;
      for (const [a, b] of slow) if (m > a) { const inside = m - a, all = (b - a) / SLOW; m = inside < all ? a + inside * SLOW : m - all + (b - a); }
      return m;
    },
  };
}

export function buildTape(labelKey: SceneKey, tape: Tape, field: FieldData): Scenario {
  const balls = Object.values(field.staged).reduce((n, q) => n + q.length, 0), width = tape.kinds.reduce((n, k) => n + WIDTH[k], 0);
  const rows = unpack(Uint8Array.from(atob(tape.data), (c) => c.charCodeAt(0)), width + 2 + 3 * balls, tape.count);
  const { clipTime, matchTime } = stretch(tape.begin, tape.slow), end = tape.begin + (tape.count - 1) / RATE;
  const clip = (list: { from: number }[]) => list.map((q) => ({ ...q, from: Math.max(0, clipTime(q.from)) }));
  return {
    labelKey, note: tape.note,
    program: tape.program && { summary: tape.program.summary, parts: tape.program.parts.map((q) => ({ team: q.team, file: q.file, screen: (t) => q.screen.filter(([at]) => at <= matchTime(t) + 1e-6).at(-1)?.[1] ?? '' })) },
    robots: tape.teams, kinds: tape.kinds, roles: tape.roles, full: tape.full, duration: clipTime(end), matchTime, clipTime,
    events: tape.events, placed: tape.placed, calls: tape.calls, closeUps: tape.closeUps, slow: (t) => tape.slow.some(([a, b]) => matchTime(t) >= a && matchTime(t) < b),
    captions: clip(tape.captions) as Caption[], guide: tape.guide.length ? (clip(tape.guide) as Scenario['guide']) : undefined,
    factsAt: (m) => (tape.facts.filter(([t]) => t <= m + 1e-6).at(-1) ?? tape.facts[0]!)[1],
    stateAt: (t) => {
      const u = Math.min(tape.count - 1, Math.max(0, (matchTime(t) - tape.begin) * RATE)), i = Math.min(tape.count - 2, Math.floor(u)), k = u - i;
      const v = rows.map((r) => (r[i]! + (r[i + 1]! - r[i]!) * k) * UNIT);
      let at = 0;
      const robots = tape.kinds.map((kind) => unflat(kind, v.slice(at, (at += WIDTH[kind]))));
      return { robots, hives: { red: v[at]!, blue: v[at + 1]! }, balls: Array.from({ length: balls }, (_, n): Vec3 => [v[at + 2 + 3 * n]!, v[at + 3 + 3 * n]!, v[at + 4 + 3 * n]!]) };
    },
  };
}
