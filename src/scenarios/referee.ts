/** "You are the referee": the penalty demos again, without their names. The picture stops, the viewer calls, then the answer opens. */
import type { FieldData } from '../data';
import { buildTape, type Tape } from '../match/tape';
import type { FoulKey } from '../match/tapeList';
import type { Caption, CaptionKey, Scenario } from '../state';

export type Vote = 'ok' | 'warning' | 'foul';
export interface RefCase { key: FoulKey; /** The second half of a demo shows the same play done right. It starts with this caption. */ right?: CaptionKey }
/** Number 1 is `#referee-1`. Slides link to these numbers: add new ones only at the end. */
export const REF_CASES: readonly RefCase[] = [
  { key: 'foulG403' }, { key: 'foulG407' }, { key: 'foulG409' }, { key: 'foulG402' }, { key: 'foulG421' }, { key: 'foulG410' },
  { key: 'foulG421', right: 'capG421Right' }, { key: 'foulG408' }, { key: 'foulG410', right: 'capG410Wait' }, { key: 'foulG426' }, { key: 'foulG409', right: 'capG409Next' }, { key: 'foulG426', right: 'capG426Tip' },
];
export const refNumber = (hash: string): number => { const n = Number(/^referee-(\d+)$/.exec(hash)?.[1] ?? 1); return n >= 1 && n <= REF_CASES.length ? n : 1; };
/** The picture goes on for a moment, so that everybody has seen it. */
const AFTER_CALL = 0.25;

export interface RefScene { scenario: Scenario; answer: Vote; severity: 'warning' | 'minor' | 'major' | null; rule: string; /** Clip time at which the picture waits for the call. */ stop: number; why: CaptionKey; open: boolean }

export function buildReferee(n: number, tape: Tape, field: FieldData): RefScene {
  const { key, right } = REF_CASES[n - 1]!, base = buildTape('referee', tape, field), call = tape.calls.find((c) => c.severity !== 'count')!;
  const from = right ? base.captions.find((c) => c.key === right)!.from : 0;
  const shift = <T extends { from: number }>(list: readonly T[]): T[] => { const before = list.filter((q) => q.from <= from).at(-1); return [...(before ? [{ ...before, from: 0 }] : []), ...list.filter((q) => q.from > from).map((q) => ({ ...q, from: q.from - from }))]; };
  const captions = shift(base.captions), duration = base.duration - from, stop = right ? duration - 0.05 : base.clipTime(call.t) + AFTER_CALL - from;
  const scene: RefScene = {
    answer: right ? 'ok' : call.severity === 'warning' ? 'warning' : 'foul', severity: right ? null : (call.severity as 'warning' | 'minor' | 'major'), rule: key.slice(4), stop,
    why: right ? 'capRefOk' : tape.captions.find((c) => c.key.endsWith('Wrong'))!.key, open: false,
    scenario: {
      ...base, referee: true, duration, matchTime: (t) => base.matchTime(t + from), clipTime: (m) => base.clipTime(m) - from,
      slow: (t) => base.slow!(t + from), stateAt: (t) => base.stateAt(t + from), guide: base.guide && shift(base.guide), placed: [],
      get calls() { return scene.open ? base.calls : []; },
      get captions(): Caption[] { return scene.open ? captions : [{ from: 0, key: 'capRefWatch' }, { from: stop, key: 'capRefVote' }]; },
    },
  };
  return scene;
}
