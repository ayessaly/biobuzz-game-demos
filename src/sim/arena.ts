/**
 * One simulated robot on the real field: its body, the balls it takes and launches, the HIVES and what is scored.
 * Time runs only forward, in steps; every sixtieth of a second is kept, so that a run can be looked at again.
 */
import { fieldObstacles, robotBox, robotOutline, type Outline } from '../collision';
import { teams } from '../config/teams';
import type { Alliance, BallKind, FieldData, RobotData, Vec3 } from '../data';
import { DT as BALL_DT, EVERY, World } from '../physics/balls';
import { ease } from '../player/drive';
import { hopper } from '../robots/hopper';
import { AUTO, MATCH_END, possessionLimit } from '../rules';
import { ballFacts, robotFact } from '../scenarios/facts';
import { setupBalls } from '../scenarios/setup';
import type { FieldFacts, GameEvent } from '../scoring';
import { ballKinds, toWorld, type Pose, type SimState, type StarterBotState } from '../state';
import { Params } from './params';
import { DT, Robot } from './robot';

export const TICK = BALL_DT * EVERY;
const PER_TICK = Math.round(TICK / DT), DEG = Math.PI / 180;
/** Windmill turn during which a ball moves from the hopper to the end of the launcher. */
const FEED_TURN = 40 * DEG;

export interface ArenaInput { field: FieldData; robot: RobotData; team: number; start: Pose; /** Match time at START. */ begin: number; run?: number; /** Practice floor: only walls. */ bare?: boolean }
export interface ShotRecord { t: number; speed: number; side: number; elevation: number; wheel: number }

export class Arena {
  readonly robot: Robot;
  readonly world: World;
  readonly events: GameEvent[] = [];
  readonly shots: ShotRecord[] = [];
  readonly outline: Outline;
  readonly kinds: BallKind[];
  readonly begin: number;
  /** Balls inside, the next to leave first. */
  held: { ball: number; since: number; from: Vec3 | null }[] = [];
  private started = false;
  private count = 0;
  private lastShot = -9;
  private lastOut = -9;
  private readonly side: Alliance;
  private readonly inside;
  private readonly seen = { red: 0, blue: 0 };
  private readonly frames: { balls: Float32Array; robot: StarterBotState; facts?: FieldFacts }[] = [];
  private readonly flowerBalls: Set<number>;
  /** The robot's own four: the only balls on the practice floor. */
  private readonly own: Set<number>;

  constructor(private readonly input: ArenaInput) {
    const { field, robot, team, start } = input;
    this.begin = input.begin;
    this.side = teams[team]!.alliance;
    this.outline = robotOutline(robot);
    this.inside = hopper(robot);
    this.kinds = ballKinds(field);
    this.robot = new Robot(new Params(input.run ?? 0), start, field.walls, input.bare ? [] : fieldObstacles(field, this.outline.height), this.outline);
    const { balls, preload } = setupBalls(field, [this.side], [[]]);
    this.world = new World(field, this.kinds, balls, fieldObstacles(field, 0.09));
    for (const [ball, { slot }] of [...preload].sort((a, b) => a[1].slot - b[1].slot)) { void slot; this.world.hold(ball); this.held.push({ ball, since: -9, from: null }); }
    this.own = new Set(preload.keys());
    this.flowerBalls = new Set(Object.values(field.flowers).flatMap((f) => balls.flatMap((b, i) => (Math.hypot(b[0] - f.center[0], b[2] - f.center[2]) < 0.06 ? [i] : []))));
    this.robot.onFeed = (make) => {
      const next = this.held[0];
      if (!next || this.t - next.since < 0.45) return;
      this.held.shift();
      const q = make(), dir = this.robot.yaw + q.side, flat = q.speed * Math.cos(q.elevation);
      // The launcher throws over the rear: local +z.
      this.world.release(next.ball, toWorld(this.robot.pose, robot.pollen.launcher.exitPoint), [flat * Math.sin(dir), q.speed * Math.sin(q.elevation), flat * Math.cos(dir)], true);
      this.shots.push({ t: this.t, ...q });
      this.lastShot = this.t;
    };
    this.carry();
  }

  /** Match time; before START it stands still. */
  get t() { return this.begin + (this.started ? this.world.t + (this.count % PER_TICK) * DT : 0); }
  get end() { return this.begin + this.world.t; }
  start() { this.started = true; this.count = 0; this.keep(); }

  /** One step of the robot; every 64th also moves the balls. */
  step() {
    this.robot.step(this.started ? this.t : -1);
    if (++this.count % PER_TICK) return;
    this.robot.look(this.started ? this.t : -1, TICK);
    this.gather();
    this.carry();
    if (!this.started) return;
    const box = [{ box: robotBox(this.outline, this.robot.pose), height: this.outline.height }];
    for (let i = 0; i < EVERY; i++) this.world.step(() => box);
    this.score();
    this.keep();
  }

  private score() {
    const t = this.end, passed = (at: number) => t >= at && t - TICK < at;
    if (passed(AUTO)) this.events.push({ kind: 'autoEnd', t: AUTO, facts: this.facts() });
    if (!this.input.bare) for (const side of ['red', 'blue'] as const) for (const q of this.world.hives[side].tips.slice(this.seen[side])) if (this.world.t >= q.done) { this.seen[side]++; this.events.push({ kind: 'tip', t: this.begin + q.done, hive: side, team: this.input.team }); }
    // Points of the end count when everything is at rest: a few seconds after 0:00.
    if (passed(MATCH_END + 4)) this.events.push({ kind: 'matchEnd', t: MATCH_END + 4, facts: this.facts() });
  }
  private keep() {
    const balls = new Float32Array(this.kinds.length * 3);
    this.world.bodies.forEach((b, i) => { balls[3 * i] = b.x; balls[3 * i + 1] = b.y; balls[3 * i + 2] = b.z; });
    this.frames.push({ balls, robot: this.robot.state(), facts: this.frames.length % 15 ? undefined : this.facts() });
  }

  /** The intake takes POLLEN right in front of it, or gives the last one back when it runs the other way. */
  private gather() {
    const { robot, world, outline } = this, front = outline.minZ, t = this.t;
    if (robot.intakeDuty < -0.2 && this.held.length && t - this.lastOut > 0.4) {
      const h = this.held.pop()!, r = this.input.field.balls.pollen.radius, at = toWorld(robot.pose, [0, 0, front - r - 0.012]), out = 0.5;
      world.release(h.ball, [at[0], r + 0.002, at[2]], [robot.vx - Math.sin(robot.yaw) * out, 0, robot.vz - Math.cos(robot.yaw) * out]);
      this.lastOut = t;
      return;
    }
    if (robot.intakeDuty < 0.2 || !this.started) return;
    const c = Math.cos(robot.yaw), s = Math.sin(robot.yaw);
    for (const b of world.bodies) {
      if (this.held.length >= possessionLimit) return;
      if (this.kinds[b.i] !== 'pollen' || !b.loose || b.cell || this.flowerBalls.has(b.i) || (this.input.bare && !this.own.has(b.i)) || b.y > b.r + 0.03 || Math.hypot(b.vx, b.vz) > 1.5) continue;
      const dx = b.x - robot.x, dz = b.z - robot.z, x = dx * c - dz * s, z = dx * s + dz * c;
      if (Math.abs(x) > 0.13 || z > front + 0.02 || z < front - b.r - 0.035) continue;
      const from = world.at(b.i);
      world.hold(b.i);
      this.held.push({ ball: b.i, since: t, from });
    }
  }
  private carry() {
    const { robot } = this, t = this.t, late = 1 - ease((t - this.lastShot) / 0.3), feeding = 1 - (robot.nextFeed - robot.windmill.angle) / FEED_TURN;
    this.held.forEach((h, i) => {
      let at = toWorld(robot.pose, i === 0 && feeding > 0 ? this.inside.launching(Math.min(1, feeding)) : this.inside.place(i + late));
      if (h.from && t - h.since < 0.45) { const k = ease((t - h.since) / 0.45), f = h.from; at = [f[0] + (at[0] - f[0]) * k, f[1] + (at[1] - f[1]) * k, f[2] + (at[2] - f[2]) * k]; }
      this.world.carry(h.ball, at);
    });
  }

  facts(): FieldFacts {
    const { field, team } = this.input, balls = this.kinds.map((_, i) => this.world.at(i)), kindsOf = (a: Alliance) => this.world.raised(a).map((i) => this.kinds[i]!);
    // A ball inside the robot is not in a GARDEN, even when the robot stands over it.
    for (const h of this.held) balls[h.ball] = [0, 9, 0];
    return { robots: [robotFact(field, team, this.side, robotBox(this.outline, this.robot.pose))], upwardCell: { red: kindsOf('red'), blue: kindsOf('blue') }, ...ballFacts(field, this.kinds, balls) };
  }

  // ---- looking at what has happened ----

  private frame(t: number) { return Math.min(this.frames.length - 1, Math.max(0, (t - this.begin) / TICK)); }
  factsAt(t: number): FieldFacts { const i = Math.floor(this.frame(t) + 1e-6); return i < 0 ? this.facts() : this.frames[i - (i % 15)]!.facts!; }
  stateAt(t: number): SimState {
    const s = this.sceneAt(t);
    // Balls that are not there wait under the tiles.
    return this.input.bare ? { ...s, bare: true, balls: s.balls.map((b, i) => (this.own.has(i) ? b : [0, -0.2, 0])) } : s;
  }
  private sceneAt(t: number): SimState {
    if (this.frames.length < 2) return { robots: [this.robot.state()], hives: { red: this.world.hives.red.angle(0), blue: this.world.hives.blue.angle(0) }, balls: this.kinds.map((_, i) => this.world.at(i)) };
    const u = this.frame(t), i = Math.min(this.frames.length - 2, Math.floor(u)), k = u - i, a = this.frames[i]!, b = this.frames[i + 1]!, w = Math.max(0, Math.min(t - this.begin, this.world.t));
    const mix = (p: number, q: number) => p + (q - p) * k, A = a.robot, B = b.robot;
    return {
      robots: [{
        kind: 'starterbot', armLift: 0, pose: { x: mix(A.pose.x, B.pose.x), z: mix(A.pose.z, B.pose.z), yaw: mix(A.pose.yaw, B.pose.yaw) }, travelLeft: mix(A.travelLeft, B.travelLeft), travelRight: mix(A.travelRight, B.travelRight),
        intake: mix(A.intake, B.intake), windmill: mix(A.windmill, B.windmill), launcher: mix(A.launcher, B.launcher),
      }],
      hives: { red: this.world.hives.red.angle(w), blue: this.world.hives.blue.angle(w) },
      balls: this.kinds.map((_, n): Vec3 => [mix(a.balls[3 * n]!, b.balls[3 * n]!), mix(a.balls[3 * n + 1]!, b.balls[3 * n + 1]!), mix(a.balls[3 * n + 2]!, b.balls[3 * n + 2]!)]),
    };
  }
}
