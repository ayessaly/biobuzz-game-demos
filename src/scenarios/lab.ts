/**
 * "Your code": the one scenario that is not known beforehand. It shows a pasted program's run:
 * AUTO is worked out at once and then played back; TeleOp is shown while it happens and can be played back after.
 */
import type { FieldData, RobotData } from '../data';
import type { Compiled, OpModeInfo } from '../java/compile';
import { AUTO, MATCH_END, TELEOP_START } from '../rules';
import { scoreLines, type ScoreLine } from '../scoring';
import { AFTER, Session, type Failure } from '../sim/session';
import type { PadInput } from '../sim/sdk';
import type { Caption, Pose, Scenario } from '../state';
import { Arena } from '../sim/arena';
import { cutOut } from './carry';
import { farStart, sideStart, startOf } from './tipRed';

export const STARTS = ['hive', 'far', 'side', 'open'] as const;
export type StartPlace = (typeof STARTS)[number];
const TEAM = 0;
export function startPose(place: StartPlace, field: FieldData, robot: RobotData): Pose {
  // 'open' is no place in a match: only tiles and walls, to try a drive or a turn.
  return place === 'hive' ? startOf(field, robot) : place === 'far' ? farStart(field, robot) : place === 'side' ? sideStart(field, robot) : { x: -0.5, z: 0.6, yaw: 0 };
}

/** idle: robot waits at its place. working: AUTO is being worked out. init, live: TeleOp in real time. replay: a finished run. */
export type LabPhase = 'idle' | 'working' | 'init' | 'live' | 'replay';
export interface LabResult {
  kind: OpModeInfo['kind']; /** Practice floor: nothing to score. */ bare: boolean; error: Failure | null;
  /** Match time when the program returned by itself, or when it was stopped. */
  ended: number | null;
  /** Metres moved between INIT and START. */
  movedInInit: number;
  leave: boolean; park: boolean; tips: number; shots: number; held: number; points: number;
  touches: { t: number; what: string }[];
}
export interface Tally { done: number; runs: number; leave: number; park: number; tip: number; error: number; touched: number }

export function resultOf(s: Session): LabResult {
  const { arena } = s, auto = s.input.op.kind === 'auto', facts = arena.factsAt(auto ? AUTO : arena.t).robots[0]!;
  return {
    kind: s.input.op.kind, bare: s.input.bare ?? false, error: s.error, ended: s.ended, movedInInit: s.movedInInit, leave: !facts.touchingWall, park: facts.inOwnLoadingZone,
    tips: arena.events.filter((e) => e.kind === 'tip' && e.hive === 'red').length, shots: arena.shots.length, held: arena.held.length,
    points: scoreLines(arena.events).filter((l) => l.alliance === 'red').reduce((n, l) => n + l.points, 0),
    touches: arena.robot.touches.map(({ t, what }) => ({ t, what })),
  };
}

export class Lab {
  phase: LabPhase = 'idle';
  result: LabResult | null = null;
  tally: Tally | null = null;
  lines: ScoreLine[] = [];
  /** Goes up whenever the picture at the same clip time may have changed. */
  version = 0;
  duration = 0.01;
  onPhase: () => void = () => {};
  readonly scenario: Scenario;
  private arena: Arena;
  private session: Session | null = null;
  private repeat: Session | null = null;
  private cut: ReturnType<typeof cutOut> = cutOut(0, Infinity, 0, 1);
  private seen = 0;
  private captions: Caption[] = [{ from: 0, key: 'capLab' }];

  constructor(private readonly field: FieldData, private readonly robot: RobotData, private place: StartPlace) {
    this.arena = this.fresh();
    const lab = this;
    this.scenario = {
      labelKey: 'lab', robots: [TEAM],
      get duration() { return lab.duration; }, get events() { return lab.arena.events; }, get captions() { return lab.captions; },
      matchTime: (t) => this.cut.matchTime(t), clipTime: (m) => this.cut.clipTime(m),
      factsAt: (m) => this.arena.factsAt(m), stateAt: (t) => this.arena.stateAt(this.cut.matchTime(t)),
      program: { parts: [{ team: TEAM, file: '', screen: (t) => this.screenAt(this.cut.matchTime(t)) }] },
    };
  }

  private fresh(begin = 0) { return new Arena({ field: this.field, robot: this.robot, team: TEAM, start: startPose(this.place, this.field, this.robot), begin, bare: this.place === 'open' }); }
  private screenAt(m: number) {
    const s = this.session?.screen;
    if (!s) return '';
    return (this.phase === 'init' || this.phase === 'live' ? s.at(-1) : s.filter(([t]) => t <= m + 1e-6).at(-1))?.[1] ?? '';
  }
  private go(phase: LabPhase, caption: Caption['key']) { this.phase = phase; this.captions = [{ from: 0, key: caption }]; this.version++; this.onPhase(); }

  /** Put the robot at a starting place; forgets the last run. */
  reset(place = this.place) {
    this.place = place; this.session = this.repeat = null; this.result = this.tally = null; this.lines = []; this.seen = 0; this.duration = 0.01;
    this.arena = this.fresh(); this.cut = cutOut(0, Infinity, 0, 1);
    this.go('idle', 'capLab');
  }

  /** AUTO: work everything out. TeleOp: INIT. */
  run(program: Compiled, op: OpModeInfo) {
    this.reset();
    this.session = this.make(program, op, 0);
    this.arena = this.session.arena;
    if (op.kind === 'auto') return this.go('working', 'capLabWorking');
    this.cut = cutOut(TELEOP_START, Infinity, 0, MATCH_END + AFTER);
    this.go('init', 'capLabInit');
  }
  private make(program: Compiled, op: OpModeInfo, run: number) { return new Session({ field: this.field, robot: this.robot, team: TEAM, start: startPose(this.place, this.field, this.robot), program, op, run, bare: this.place === 'open' }); }

  /** The START button. */
  start() { if (this.phase === 'init') { this.session!.press(); this.go('live', 'capLabLive'); } }
  /** The STOP button. */
  stop() {
    if (this.phase === 'working') this.reset();
    else this.session?.stop();
  }
  /** The same program again with slightly different robots. */
  again(runs: number) { if (this.phase === 'replay' && this.result?.kind === 'auto') { this.tally = { done: 0, runs, leave: 0, park: 0, tip: 0, error: 0, touched: 0 }; this.repeat = null; this.onPhase(); } }

  /** Called for every picture. `budget`: milliseconds that may be spent on working ahead. */
  tick(dt: number, pads: readonly PadInput[], budget: number) {
    const s = this.session, until = performance.now() + budget;
    if (!s) return;
    if (this.phase === 'working') {
      while (!s.done && performance.now() < until) s.advance(0.1);
      if (s.done) this.finish();
    } else if (this.phase === 'init' || this.phase === 'live') {
      if (pads[0]) s.feed(pads[0], pads[1]);
      s.advance(dt);
      if (s.error && this.phase === 'init') s.stop();
      this.version++;
      if (this.arena.events.length !== this.seen) { this.seen = this.arena.events.length; this.lines = this.place === 'open' ? [] : scoreLines(this.arena.events); }
      this.duration = Math.max(0.01, this.arena.t - this.arena.begin);
      if (s.done) this.finish();
    } else if (this.tally && this.tally.done < this.tally.runs) {
      const q = this.tally, { program, op } = s.input;
      this.repeat ??= this.make(program, op, q.done + 1);
      while (!this.repeat.done && performance.now() < until) this.repeat.advance(0.1);
      if (!this.repeat.done) return;
      const r = resultOf(this.repeat);
      q.done++; q.leave += +r.leave; q.park += +r.park; q.tip += +(r.tips > 0); q.error += +(r.error !== null); q.touched += +(r.touches.length > 0);
      this.repeat = null;
      this.onPhase();
    }
  }

  private finish() {
    const s = this.session!, r = (this.result = resultOf(s)), { arena } = this;
    this.lines = r.bare ? [] : scoreLines(arena.events);
    let captions: Caption[];
    if (r.kind === 'auto') {
      // The wait between the last movement and the end of AUTO is cut out.
      const tip = arena.events.find((e) => e.kind === 'tip')?.t ?? 0, rest = Math.max(arena.robot.stoppedAt, tip + 3, s.ended ?? 0), cutFrom = Math.ceil(Math.max(rest, 0)) + 1.5;
      this.cut = cutOut(0, cutFrom, AUTO - 3, AUTO + AFTER);
      captions = [{ from: 0, key: 'capLabReplay' }];
      if (this.cut.duration < AUTO + AFTER) captions.push({ from: cutFrom, key: 'capSkip' });
      captions.push({ from: this.cut.clipTime(AUTO), key: r.bare ? 'capLabReplay' : !r.leave ? 'capRunEndNone' : !r.park ? 'capRunEndLeave' : 'capAutoEnd' });
      this.duration = this.cut.duration;
    } else captions = [{ from: 0, key: 'capLabReplay' }];
    if (r.error) captions = [{ from: 0, key: 'capLabError' }];
    this.go('replay', 'capLabReplay');
    this.captions = captions;
  }
}
