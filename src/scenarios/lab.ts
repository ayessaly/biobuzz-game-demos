/**
 * "Your code": the one scenario that is not known beforehand. It shows a pasted program's run:
 * AUTO is worked out at once and then played back; TeleOp is shown while it happens and can be played back after.
 */
import type { FieldData, RobotData } from '../data';
import type { Compiled, OpModeInfo } from '../java/compile';
import { AUTO, MATCH_END, TELEOP_START } from '../rules';
import { scoreLines, type RobotFact, type ScoreLine } from '../scoring';
import { buildTape, type Tape } from '../match/tape';
import type { Mate } from '../sim/mate';
import { AFTER, Session, type Failure } from '../sim/session';
import { REST, type PadInput } from '../sim/sdk';
import type { Caption, Pose, Scenario, StarterBotState } from '../state';
import { Arena } from '../sim/arena';
import { cutOut } from './carry';
import { farStart, sideStart, startOf } from './tipRed';

export const STARTS = ['hive', 'far', 'side', 'open'] as const;
export type StartPlace = (typeof STARTS)[number];
const TEAM = 0, PARTNER = 1;
/** Seconds the drive team counts down before a practice match. */
const COUNTDOWN = 3;
export type Mates = Record<'route' | 'partner', Mate>;
/** Both programs of the two-robot demo, to stand in as the partner: Route at the audience wall, Partner at the far wall. */
export function matesFrom(tape: Tape, field: FieldData): Mates {
  const film = buildTape('codeRoute', tape, field);
  const one = (i: number): Mate => { const state = (t: number) => film.stateAt(t).robots[i] as StarterBotState; return { team: PARTNER, state, pose: (t) => state(t).pose, shots: tape.program!.parts[i]!.shots }; };
  return { route: one(0), partner: one(1) };
}
export interface LabOptions { /** The partner robot is on the field. */ mate: boolean; /** Seconds per POLLEN out of a FLOWER; 0 = the robot takes none there. */ flower: number }
export interface Chosen { program: Compiled; op: OpModeInfo; /** Is it the program in the editor? Then an error can point to its line. */ own: boolean }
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
  leave: boolean; park: boolean;
  /** The partner robot at the end of AUTO, if there is one. */
  mate: { leave: boolean; park: boolean } | null;
  /** A whole match. parkEnd: null = it was stopped before the end. own: `error` is about the program in the editor. */
  match: { parkEnd: boolean | null; auto: number; own: boolean } | null;
  tips: number; shots: number; held: number; points: number;
  /** Launches that landed in a CELL. */
  landed: number;
  /** POLLEN out of FLOWERS. */
  picked: number;
  touches: { t: number; what: string }[];
}
export interface Tally { done: number; runs: number; leave: number; park: number; tip: number; error: number; touched: number }

/** `first`: the AUTO part of a practice match. */
export function resultOf(s: Session, first?: Session, own = true): LabResult {
  const { arena } = s, auto = s.input.op.kind === 'auto', lines = scoreLines(arena.events).filter((l) => l.alliance === 'red');
  const [facts, mate] = arena.factsAt(auto || first ? AUTO : arena.t).robots as [RobotFact, RobotFact?], ended = arena.events.find((e) => e.kind === 'matchEnd');
  return {
    kind: s.input.op.kind, bare: s.input.bare ?? false, error: s.error, ended: s.ended, movedInInit: (first ?? s).movedInInit, leave: !facts.touchingWall, park: facts.inOwnLoadingZone,
    tips: arena.events.filter((e) => e.kind === 'tip' && e.hive === 'red').length, shots: arena.shots.length, held: arena.held.length,
    landed: arena.landed, picked: arena.fromFlowers, mate: mate ? { leave: !mate.touchingWall, park: mate.inOwnLoadingZone } : null,
    match: first ? { parkEnd: ended ? ended.facts.robots[0]!.inOwnLoadingZone : null, auto: lines.filter((l) => l.phase === 'auto').reduce((n, l) => n + l.points, 0), own } : null,
    points: lines.reduce((n, l) => n + l.points, 0),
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
  /** Practice match: both programs, and the AUTO part once it is over. */
  private next: { auto: Chosen; teleop: Chosen } | null = null;
  private first: Session | null = null;
  private mates: Mates | null = null;
  private captions: Caption[] = [{ from: 0, key: 'capLab' }];

  constructor(private readonly field: FieldData, private readonly robot: RobotData, private place: StartPlace, private readonly options: LabOptions = { mate: false, flower: 0 }) {
    this.arena = this.fresh();
    const lab = this;
    this.scenario = {
      labelKey: 'lab', robots: [TEAM, PARTNER],
      get duration() { return lab.duration; }, get events() { return lab.arena.events; }, get captions() { return lab.captions; },
      matchTime: (t) => this.cut.matchTime(t), clipTime: (m) => this.cut.clipTime(m),
      factsAt: (m) => this.arena.factsAt(m), stateAt: (t) => this.arena.stateAt(this.cut.matchTime(t)),
      program: { parts: [{ team: TEAM, file: '', screen: (t) => this.screenAt(this.cut.matchTime(t)) }] },
    };
  }

  /** What every run has in common. */
  private get setting() {
    const { place, options } = this;
    return { field: this.field, robot: this.robot, team: TEAM, start: startPose(place, this.field, this.robot), bare: place === 'open', mate: this.partner ?? undefined, flower: options.flower || undefined };
  }
  /** The partner starts at the wall where this robot does not; on the practice floor there is none. */
  get partner(): Mate | null { return this.options.mate && this.mates && this.place !== 'open' ? (this.place === 'far' ? this.mates.route : this.mates.partner) : null; }
  setMates(mates: Mates) { this.mates = mates; if (this.phase === 'idle') this.reset(); }
  setOptions(o: Partial<LabOptions>) { Object.assign(this.options, o); this.reset(); }
  /** Match time of the run, minus the seconds before its start. */
  get now() { return this.next && !this.arena.running ? this.arena.robot.time - COUNTDOWN : this.arena.t; }
  get inMatch() { return this.next !== null; }
  private fresh(begin = 0) { return new Arena({ ...this.setting, begin }); }
  private screenAt(m: number) {
    const s = [...(this.first?.screen ?? []), ...(this.session?.screen ?? [])];
    return (this.phase === 'init' || this.phase === 'live' ? s.at(-1) : s.filter(([t]) => t <= m + 1e-6).at(-1))?.[1] ?? '';
  }
  private go(phase: LabPhase, caption: Caption['key']) { this.phase = phase; this.captions = [{ from: 0, key: caption }]; this.version++; this.onPhase(); }

  /** Put the robot at a starting place; forgets the last run. */
  reset(place = this.place) {
    this.place = place; this.session = this.repeat = this.first = null; this.next = null; this.result = this.tally = null; this.lines = []; this.seen = 0; this.duration = 0.01;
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
  /** A whole match on one field: AUTO, 8 seconds, TeleOp. The page presses INIT and START. */
  play(auto: Chosen, teleop: Chosen) {
    this.reset();
    this.next = { auto, teleop };
    this.session = new Session({ ...this.setting, program: auto.program, op: auto.op, match: { wait: COUNTDOWN } });
    this.arena = this.session.arena;
    this.cut = cutOut(0, Infinity, 0, MATCH_END + AFTER);
    this.go('live', 'capMatchReady');
  }
  private make(program: Compiled, op: OpModeInfo, run: number) { return new Session({ ...this.setting, program, op, run }); }

  /** The START button. */
  start() { if (this.phase === 'init') { this.session!.press(); this.go('live', 'capLabLive'); } }
  /** The STOP button. */
  stop() {
    if (this.phase === 'working') this.reset();
    else if (this.next && !this.first && this.phase === 'live') { if (!this.arena.running) this.reset(); else { this.arena.robot.cut(); this.finish(); } }
    else this.session?.stop();
  }
  /** The same program again with slightly different robots. */
  again(runs: number) { if (this.phase === 'replay' && this.result?.kind === 'auto' && !this.result.match) { this.tally = { done: 0, runs, leave: 0, park: 0, tip: 0, error: 0, touched: 0 }; this.repeat = null; this.onPhase(); } }

  /** Called for every picture. `budget`: milliseconds that may be spent on working ahead. */
  tick(dt: number, pads: readonly PadInput[], budget: number) {
    const s = this.session, until = performance.now() + budget;
    if (!s) return;
    if (this.phase === 'working') {
      while (!s.done && performance.now() < until) s.advance(0.1);
      if (s.done) this.finish();
    } else if (this.phase === 'init' || this.phase === 'live') {
      // In AUTO and in the 8 seconds after it nobody touches the gamepad.
      const hands = !this.next || (this.first !== null && s.started);
      if (pads[0]) s.feed(hands ? pads[0] : REST, hands ? pads[1] : REST);
      s.advance(dt);
      if (this.next) this.follow(s);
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

  /** Practice match: from AUTO to TeleOp, and the sentence under the picture. */
  private follow(s: Session) {
    const { arena, first } = this, t = arena.t;
    if (!first && t >= AUTO) {
      this.first = s;
      const { program, op } = this.next!.teleop;
      this.session = new Session({ ...this.setting, program, op, match: { arena } });
      return;
    }
    const key = !arena.running ? 'capMatchReady' : t < AUTO ? 'capMatchAuto' : !s.started ? 'capMatchWait' : 'capMatchDrive';
    if (this.captions[0]!.key !== key) this.captions = [{ from: 0, key }];
  }

  private finish() {
    const { next, first, arena } = this, s = this.session!, r = (this.result = resultOf(s, next ? first ?? s : undefined, !next || (first && !first.error ? next.teleop : next.auto).own));
    if (first?.error) r.error = first.error;
    this.lines = r.bare ? [] : scoreLines(arena.events);
    let captions: Caption[];
    if (r.kind === 'auto' && !r.match) {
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
