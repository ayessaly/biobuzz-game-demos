/**
 * Scenes with the invented robot: it takes balls from the tiles, carries them in a tray and lets them go.
 * A scene is a list of what each robot and each ball does; where everything is at a time follows from that.
 */
import { robotBox } from '../collision';
import g from '../config/generic.json';
import { teams } from '../config/teams';
import type { FieldData, Vec3 } from '../data';
import { ease } from '../player/drive';
import type { Route } from '../player/route';
import { genericOutline, inTray, type Tray } from '../robots/genericShape';
import { MATCH_END } from '../rules';
import type { FieldFacts, GameEvent } from '../scoring';
import { ballKinds, toWorld, type GenericState, type Scenario, type SimState } from '../state';
import { ballFacts, robotFact, stagedCells } from './facts';

const DEG = Math.PI / 180, G = 9.81;

/** A value that moves smoothly from one target to the next. */
export interface Step { at: number; dur: number; to: number }
export const steps = (first: number, list: readonly Step[]) => (t: number): number =>
  list.reduce((v, s) => (t <= s.at ? v : v + (s.to - v) * ease((t - s.at) / s.dur)), first);

export interface Mover { team: number; route: Route; lift: (t: number) => number; reach: (t: number) => number; tilt: (t: number) => number; roller: (t: number) => number }
export type Place = (t: number) => Vec3;
/** What one ball does from a clip time on. */
export interface Phase { from: number; at: Place }

export const trayAt = (m: Mover, t: number): Tray => ({ lift: m.lift(t), reach: m.reach(t), tilt: m.tilt(t) * DEG });
/** The ball lies in the tray, `s` metres from its mouth. */
export const carried = (m: Mover, s: (t: number) => number, radius: number): Place => (t) => toWorld(m.route.pose(t), inTray(trayAt(m, t), s(t), radius));
export const resting = (p: Vec3): Place => () => p;
/** Slide from one place to another, both may move. */
export const blend = (a: Place, b: Place, from: number, dur: number): Place => (t) => {
  const k = ease((t - from) / dur), p = a(t), q = b(t);
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
};
/** A person lifts a ball over the wall and puts it on the tiles (G427: by hand, first contact in the LOADING ZONE). */
export const byHand = (a: Vec3, b: Vec3, from: number, dur: number): Place => (t) => {
  const k = ease((t - from) / dur);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + 4 * 0.5 * k * (1 - k), a[2] + (b[2] - a[2]) * k];
};
/** Rolls out of the tray over the opening of a FLOWER and falls down the pipes until it lies at height `rest`. */
export const intoFlower = (a: Vec3, centre: Vec3, rest: number, from: number): Place => (t) => {
  const roll = 0.3, u = Math.min(1, Math.max(0, (t - from) / roll)), k = u * u * (3 - 2 * u), fall = Math.max(0, t - from - 0.8 * roll);
  return [a[0] + (centre[0] - a[0]) * k, Math.max(rest, a[1] - (G * fall * fall) / 2), a[2] + (centre[2] - a[2]) * k];
};
/** Rolls along the tiles and comes to rest. */
export const rollTo = (a: Vec3, b: Vec3, from: number, dur: number): Place => (t) => {
  const u = Math.min(1, Math.max(0, (t - from) / dur)), k = u * (2 - u), down = Math.min(1, u * 3);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * down, a[2] + (b[2] - a[2]) * k];
};

export interface CarryInput extends Pick<Scenario, 'labelKey' | 'captions' | 'closeUps' | 'guide' | 'placed' | 'lit' | 'pins'> {
  field: FieldData;
  movers: Mover[];
  balls: Vec3[];
  script: Map<number, Phase[]>;
  /** Match time at the start of the clip. */
  begin: number;
  /** Clip time at which the wait until the last seconds is cut out; all movement is over by then. */
  cutFrom: number;
}
/** After the cut the clip shows this much of the match and of the time after it. */
const BEFORE_END = 2, AFTER_END = 6;

/** Clip time and match time when everything between two moments is left out. */
export function cutOut(begin: number, cutFrom: number, resume: number, end: number) {
  const gap = Math.max(0, resume - begin - cutFrom);
  return {
    duration: end - begin - gap,
    matchTime: (t: number) => begin + t + (t < cutFrom ? 0 : gap),
    clipTime: (m: number) => (m - begin < cutFrom ? m - begin : Math.max(cutFrom, m - begin - gap)),
  };
}

export function buildCarry(inp: CarryInput) {
  const { field, movers, script } = inp, kinds = ballKinds(field);
  const { duration, matchTime, clipTime } = cutOut(inp.begin, inp.cutFrom, MATCH_END - BEFORE_END, MATCH_END + AFTER_END);
  const arm = (g.size.width + g.size.length) / 2 - 0.06;
  const ballsAt = (t: number): Vec3[] => inp.balls.map((p, i) => script.get(i)?.filter((q) => q.from <= t).at(-1)?.at(t) ?? p);
  const factsAt = (match: number): FieldFacts => {
    const t = clipTime(match);
    return {
      robots: movers.map((m) => robotFact(field, m.team, teams[m.team]!.alliance, robotBox(genericOutline, m.route.pose(t)))),
      upwardCell: stagedCells(field), ...ballFacts(field, kinds, ballsAt(t)),
    };
  };
  const events: GameEvent[] = [{ kind: 'matchEnd', t: MATCH_END, facts: factsAt(MATCH_END) }];
  const hives = { red: field.hives.red.cad_rotation_x_deg * DEG, blue: field.hives.blue.cad_rotation_x_deg * DEG };
  const scenario: Scenario = {
    labelKey: inp.labelKey, captions: inp.captions, closeUps: inp.closeUps, guide: inp.guide, placed: inp.placed, lit: inp.lit, pins: inp.pins,
    robots: movers.map((m) => m.team), kinds: movers.map(() => 'generic'), duration, matchTime, clipTime, events, factsAt,
    stateAt: (t): SimState => ({
      robots: movers.map((m): GenericState => ({ kind: 'generic', pose: m.route.pose(t), rolled: m.route.rolled(t, arm), tray: trayAt(m, t), roller: m.roller(t) })),
      hives, balls: ballsAt(t),
    }),
  };
  return { scenario, kinds, movers };
}
