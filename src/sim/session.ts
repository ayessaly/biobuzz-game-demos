/**
 * One run of a pasted program: the program, its clock and the simulated robot, in step.
 * AUTO is worked out as fast as the browser can; TeleOp follows real time and the gamepad.
 */
import type { FieldData, RobotData } from '../data';
import { compile as compileJava, type Compiled, type OpModeInfo } from '../java/compile';
import { describe, JavaError, offerOf, Runtime, Stopped, type Gen } from '../java/runtime';
import { AUTO, MATCH_END, TELEOP_START } from '../rules';
import type { Pose } from '../state';
import { Arena } from './arena';
import type { Mate } from './mate';
import { DT } from './robot';
import { IDLE, Pad, sdk, type Host, type PadInput } from './sdk';

export interface SessionInput { field: FieldData; robot: RobotData; team: number; start: Pose; program: Compiled; op: OpModeInfo; run?: number; bare?: boolean; mate?: Mate; flower?: number;
  /** A whole match in real time: the program waits so many seconds for START, or, with an arena, goes on where AUTO ended. */
  match?: { wait: number } | { arena: Arena } }
export interface Failure { text: string; line: number }
/** Seconds between INIT and START when nobody presses the button. */
const INIT = 2;
/** The clip goes on this long after the robot is switched off. */
export const AFTER = 5;

const offer = offerOf(sdk({} as Host));
export const compile = (source: string): Compiled => compileJava(source, offer);

type User = { [k: string]: (...a: unknown[]) => Gen<void> } & { time: number; telemetry: { update(): void } };

export class Session implements Host {
  now = 0;
  started = false;
  over = false;
  /** Everything is worked out: the robot is off and has rolled out. */
  done = false;
  error: Failure | null = null;
  /** Match time when the program returned by itself; null = it was stopped. */
  ended: number | null = null;
  movedInInit = 0;
  readonly arena: Arena;
  readonly pads: [Pad, Pad] = [new Pad(), new Pad()];
  /** Driver Hub text: match time, lines. Before START the time is negative. */
  readonly screen: [number, string][] = [];
  readonly stopAt: number;
  private startAt: number;
  private offAt: number | null = null;
  private limit = Infinity;
  /** Where the clock should be. */
  private wanted = 0;
  private program: Gen<void> | null;
  private readonly rt: Runtime;
  private readonly step: number;

  constructor(readonly input: SessionInput) {
    const teleop = input.op.kind === 'teleop', { match } = input;
    if (match && 'arena' in match) {
      this.arena = match.arena;
      this.arena.robot.renew();
      this.wanted = this.now = this.arena.robot.time;
      this.startAt = this.now + TELEOP_START - this.arena.t;
    } else {
      this.arena = new Arena({ ...input, begin: teleop ? TELEOP_START : 0 });
      this.startAt = teleop ? Infinity : match ? match.wait : INIT;
    }
    this.stopAt = teleop ? MATCH_END : AUTO;
    /** In a match the page has to come back between two pictures, also while the program waits for START. */
    this.step = match ? 0.02 : Infinity;
    this.rt = new Runtime(sdk(this));
    this.rt.load(input.program.code, input.program.parents);
    this.program = this.main();
  }

  private *main(): Gen<void> {
    const { rt } = this, { cls, linear } = this.input.op, C = rt.user[cls]!;
    const m = (yield* rt.make(C, `init$${cls}$`, [])) as User;
    if (linear) { yield* m.runOpMode$!(); return; }
    const turn = function* (): Gen<void> { m.telemetry.update(); if (rt.due) yield; };
    yield* m.init$!(); yield* turn();
    while (!this.started) { yield* m.init_loop$!(); yield* turn(); this.spend(0.001); }
    yield* m.start$!();
    for (;;) { m.time = this.now - this.startAt; yield* m.loop$!(); yield* turn(); this.spend(0.001); }
  }

  // ---- Host ----

  spend(seconds: number) {
    if (this.over) throw new Stopped();
    this.move(this.now + seconds);
    if (this.over) throw new Stopped();
    this.rt.refuel();
    if (this.now >= this.limit) this.rt.due = true;
  }
  *sleep(seconds: number): Gen<void> {
    const until = this.now + seconds;
    while (this.now < until - 1e-9) { this.spend(Math.min(0.02, until - this.now)); if (this.rt.due) yield; }
    this.spend(0);
  }
  *waitForStart(): Gen<void> { while (!this.started) { this.spend(this.startAt < Infinity ? Math.max(IDLE, Math.min(this.step, this.startAt - this.now)) : 0.005); if (this.rt.due) yield; } }
  quit(): never { this.over = true; throw new Stopped(); }
  show(text: string) { const last = this.screen.at(-1); if (last?.[1] !== text) this.screen.push([this.started || this.arena.t > 0 && this.arena.begin === 0 ? this.arena.t : this.now - (this.startAt < Infinity ? this.startAt : 1e6), text]); }

  /** The robot moves on to this time. */
  private move(until: number) {
    const { arena } = this, { robot } = arena;
    this.now = until;
    while (robot.time + DT <= until + 1e-9) {
      if (!this.started && robot.time >= this.startAt - 1e-9) { this.started = true; if (!arena.running) arena.start(); }
      if (this.started && !this.over && arena.t >= this.stopAt - 1e-9) { this.over = true; this.now = robot.time; return; }
      arena.step();
      if (!arena.running) this.movedInInit = Math.max(this.movedInInit, Math.hypot(robot.x - robot.startX, robot.z - robot.startZ));
    }
  }

  // ---- from outside ----

  /** The START button. */
  press() { if (!this.started && this.startAt === Infinity) this.startAt = this.arena.robot.time; }
  /** The STOP button. */
  stop() { this.over = true; }
  feed(first: PadInput, second?: PadInput) { this.pads[0].feed(first); if (second) this.pads[1].feed(second); }
  get running() { return this.program !== null; }

  /** Work on by this many seconds. */
  advance(seconds: number) {
    if (this.done) return;
    // A program can only pause between two of its steps and so goes a little too far: the next picture waits for it.
    this.wanted = Math.max(this.wanted, this.now - 0.5) + seconds;
    const goal = this.wanted;
    if (goal <= this.now) return;
    if (this.program) {
      this.limit = goal; this.rt.due = false; this.rt.refuel();
      try {
        const r = this.program.next();
        if (r.done) { this.ended = this.started ? this.arena.t : -1; this.program = null; }
      } catch (e) {
        this.program = null;
        const q = this.rt.caught(e);
        if (q instanceof JavaError) this.error = { text: describe(q), line: q.line };
        else if (!(q instanceof Stopped)) this.error = { text: q instanceof Error ? `${q.name}: ${q.message}` : String(q), line: this.rt.l };
      }
    }
    if (this.program || this.now >= goal) return;
    // The program is over: all power off, the robot rolls out.
    if (this.offAt === null) { this.arena.robot.cut(); this.over = this.started || this.over; if (!this.started && this.startAt === Infinity) { this.done = true; return; } }
    this.offAt ??= this.arena.t;
    // AUTO always runs to its end, so that LEAVE and PARK are assessed; a stopped TeleOp ends here.
    const last = this.stopAt === AUTO || this.arena.t >= this.stopAt - 0.1 ? this.stopAt + AFTER : this.offAt + AFTER;
    while (this.now < goal && !this.done) {
      this.over = true;
      this.move(Math.min(goal, this.now + 0.05));
      if (this.started && this.arena.t >= last - 1e-6) this.done = true;
    }
  }
}
