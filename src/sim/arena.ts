/**
 * One simulated robot on the real field: its body, the balls it takes and launches, the HIVES and what is scored.
 * Time runs only forward, in steps; every sixtieth of a second is kept, so that a run can be looked at again.
 */
import { fieldObstacles, gap, robotBox, robotOutline, type Outline, FLOWER_HALF } from '../collision';
import { teams } from '../config/teams';
import type { Alliance, BallKind, FieldData, RobotData, Vec3 } from '../data';
import { DT as BALL_DT, EVERY, World } from '../physics/balls';
import { ease } from '../player/drive';
import { FEED, hopper } from '../robots/hopper';
import { AUTO, MATCH_END, possessionLimit } from '../rules';
import { ballFacts, robotFact } from '../scenarios/facts';
import { setupBalls } from '../scenarios/setup';
import type { FieldFacts, GameEvent } from '../scoring';
import { ballKinds, toWorld, type Pose, type SimState, type StarterBotState } from '../state';
import type { Mate } from './mate';
import { Params } from './params';
import { DT, Robot } from './robot';

export const TICK = BALL_DT * EVERY;
const PER_TICK = Math.round(TICK / DT), DEG = Math.PI / 180;
/** Windmill turn during which a ball moves from the hopper to the end of the launcher. */
const FEED_TURN = 40 * DEG;

export interface ArenaInput { field: FieldData; robot: RobotData; team: number; start: Pose; /** Match time at START. */ begin: number; run?: number; /** Practice floor: only walls. */ bare?: boolean; /** The partner robot. */ mate?: Mate; /** Seconds per POLLEN out of the bottom of a FLOWER; left out = the robot takes none there. */ flower?: number }
export interface ShotRecord { t: number; ball: number; pose: Pose; speed: number; side: number; elevation: number; wheel: number }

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
  /** POLLEN taken out of FLOWERS. */
  fromFlowers = 0;
  private started = false;
  /** Preload of the partner, by hopper place. */
  private readonly mateBalls: number[] = [];
  /** Balls that slide down in a FLOWER after the lowest one has gone. */
  private sliding: { ball: number; from: Vec3; to: number; t: number }[] = [];
  private atFlower = 0;
  private touchedMate = -9;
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
    const { balls, preload } = setupBalls(field, input.mate ? [this.side, this.side] : [this.side], [[], []]);
    this.world = new World(field, this.kinds, balls, fieldObstacles(field, 0.09));
    for (const [ball, { slot }] of [...preload].sort((a, b) => a[1].slot - b[1].slot)) { this.world.hold(ball); if (preload.get(ball)!.robot === 0) this.held.push({ ball, since: -9, from: null }); else this.mateBalls[slot] = ball; }
    this.own = new Set(this.held.map((h) => h.ball));
    this.flowerBalls = new Set(Object.values(field.flowers).flatMap((f) => balls.flatMap((b, i) => (Math.hypot(b[0] - f.center[0], b[2] - f.center[2]) < 0.06 ? [i] : []))));
    this.robot.onFeed = (make) => {
      const next = this.held[0];
      if (!next || this.t - next.since < 0.45) return;
      this.held.shift();
      const q = make(), dir = this.robot.yaw + q.side, flat = q.speed * Math.cos(q.elevation);
      // The launcher throws over the rear: local +z.
      this.world.release(next.ball, toWorld(this.robot.pose, robot.pollen.launcher.exitPoint), [flat * Math.sin(dir), q.speed * Math.sin(q.elevation), flat * Math.cos(dir)], true);
      this.shots.push({ t: this.t, ball: next.ball, pose: this.robot.pose, ...q });
      this.lastShot = this.t;
    };
    this.carry();
  }

  /** Match time; before START it stands still. */
  get t() { return this.begin + (this.started ? this.world.t + (this.count % PER_TICK) * DT : 0); }
  get end() { return this.begin + this.world.t; }
  get running() { return this.started; }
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
    const { mate } = this.input;
    if (mate) {
      box.push({ box: robotBox(this.outline, mate.pose(this.t)), height: this.outline.height });
      for (const q of mate.shots) if (this.t >= q.t && this.t - TICK < q.t) this.world.release(this.mateBalls[q.slot]!, q.from, q.velocity, true);
      if (gap(box[0]!.box, box[1]!.box) < 0) { if (this.t - this.touchedMate > 0.5) this.robot.touches.push({ t: this.t, what: 'partner', speed: 0 }); this.touchedMate = this.t; }
    }
    for (let i = 0; i < EVERY; i++) this.world.step(() => box);
    this.score();
    this.was = this.end;
    this.keep();
  }

  /** Compared with the time of the tick before, not with t - TICK: sums of ticks are not exact, and a moment that falls on a tick has to count once. */
  private was = -1;
  private passed(at: number) { return this.end >= at && this.was < at; }
  private score() {
    const passed = (at: number) => this.passed(at);
    if (passed(AUTO)) this.events.push({ kind: 'autoEnd', t: AUTO, facts: this.facts() });
    if (!this.input.bare) for (const side of ['red', 'blue'] as const) for (const q of this.world.hives[side].tips.slice(this.seen[side])) if (this.world.t >= q.done) { this.seen[side]++; this.events.push({ kind: 'tip', t: this.begin + q.done, hive: side, team: this.input.mate && this.mateBalls.includes(q.last) ? this.input.mate.team : this.input.team }); }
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
    this.pick(c, s);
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
  /** The corner wheels pull POLLEN out of the bottom of a FLOWER while the robot stands right in front of it. The time it takes is an assumption. */
  private pick(c: number, s: number) {
    const { robot, world, outline } = this, { flower, field } = this.input;
    if (!flower || this.input.bare || Math.hypot(robot.vx, robot.vz) > 0.05) { this.atFlower = 0; return; }
    const here = Object.values(field.flowers).find(({ center }) => { const dx = center[0] - robot.x, dz = center[2] - robot.z; return Math.abs(dx * c - dz * s) < 0.045 && dx * s + dz * c > outline.minZ - FLOWER_HALF - 0.03 && dx * s + dz * c < 0; });
    if (!here) { this.atFlower = 0; return; }
    this.atFlower += TICK;
    if (this.atFlower <= flower || this.held.length >= possessionLimit) return;
    this.atFlower = 0;
    const stack = [...this.flowerBalls].filter((i) => Math.hypot(world.at(i)[0] - here.center[0], world.at(i)[2] - here.center[2]) < 0.06).sort((i, j) => world.at(i)[1] - world.at(j)[1]);
    // Only POLLEN fits through the bottom.
    if (!stack.length || this.kinds[stack[0]!] !== 'pollen') return;
    const [low, ...rest] = stack as [number, ...number[]], from = world.at(low);
    this.sliding = rest.map((ball, k) => ({ ball, from: world.at(ball), to: world.at(stack[k]!)[1], t: this.t }));
    world.hold(low);
    this.flowerBalls.delete(low);
    this.held.push({ ball: low, since: this.t, from });
    this.fromFlowers++;
  }
  private carry() {
    for (const q of this.sliding) this.world.carry(q.ball, [q.from[0], q.from[1] + (q.to - q.from[1]) * ease((this.t - q.t) / 0.25), q.from[2]]);
    this.sliding = this.sliding.filter((q) => this.t - q.t < 0.3);
    const { mate } = this.input;
    if (mate) {
      const pose = mate.pose(this.t), gone = mate.shots.reduce((n, q) => n + ease((this.t - q.t + FEED) / 0.3), 0);
      this.mateBalls.forEach((ball, slot) => {
        const off = (mate.shots[slot]?.t ?? Infinity) - FEED;
        if (off + FEED < this.begin) this.world.carry(ball, [0, -0.2, 0]); // gone before this run began
        else if (this.t < off + FEED) this.world.carry(ball, toWorld(pose, this.t >= off ? this.inside.launching((this.t - off) / FEED) : this.inside.place(slot - gone)));
      });
    }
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
    const { mate } = this.input, t = this.end;
    if (mate) this.mateBalls.forEach((ball, slot) => { if (t < (mate.shots[slot]?.t ?? Infinity)) balls[ball] = [0, 9, 0]; });
    return { robots: [robotFact(field, team, this.side, robotBox(this.outline, this.robot.pose)), ...(mate ? [robotFact(field, mate.team, this.side, robotBox(this.outline, mate.pose(t)))] : [])], upwardCell: { red: kindsOf('red'), blue: kindsOf('blue') }, ...ballFacts(field, this.kinds, balls) };
  }

  /** How many of the launches of this robot landed in a CELL. */
  get landed() { return this.shots.filter((q, i) => this.world.events.entered.some((e) => e.ball === q.ball && this.begin + e.t > q.t && !this.shots.slice(i + 1).some((n) => n.ball === q.ball && this.begin + e.t > n.t))).length; }

  // ---- looking at what has happened ----

  private frame(t: number) { return Math.min(this.frames.length - 1, Math.max(0, (t - this.begin) / TICK)); }
  factsAt(t: number): FieldFacts { const i = Math.floor(this.frame(t) + 1e-6); return i < 0 ? this.facts() : this.frames[i - (i % 15)]!.facts!; }
  stateAt(t: number): SimState {
    const s = this.sceneAt(t);
    // Balls that are not there wait under the tiles.
    return this.input.bare ? { ...s, bare: true, balls: s.balls.map((b, i) => (this.own.has(i) ? b : [0, -0.2, 0])) } : s;
  }
  private sceneAt(t: number): SimState {
    const mate = this.input.mate ? [this.input.mate.state(t)] : [];
    if (this.frames.length < 2) return { robots: [this.robot.state(), ...mate], hives: { red: this.world.hives.red.angle(0), blue: this.world.hives.blue.angle(0) }, balls: this.kinds.map((_, i) => this.world.at(i)) };
    const u = this.frame(t), i = Math.min(this.frames.length - 2, Math.floor(u)), k = u - i, a = this.frames[i]!, b = this.frames[i + 1]!, w = Math.max(0, Math.min(t - this.begin, this.world.t));
    const mix = (p: number, q: number) => p + (q - p) * k, A = a.robot, B = b.robot;
    return {
      robots: [{
        kind: 'starterbot', armLift: 0, pose: { x: mix(A.pose.x, B.pose.x), z: mix(A.pose.z, B.pose.z), yaw: mix(A.pose.yaw, B.pose.yaw) }, travelLeft: mix(A.travelLeft, B.travelLeft), travelRight: mix(A.travelRight, B.travelRight),
        intake: mix(A.intake, B.intake), windmill: mix(A.windmill, B.windmill), launcher: mix(A.launcher, B.launcher),
      }, ...mate],
      hives: { red: this.world.hives.red.angle(w), blue: this.world.hives.blue.angle(w) },
      balls: this.kinds.map((_, n): Vec3 => [mix(a.balls[3 * n]!, b.balls[3 * n]!), mix(a.balls[3 * n + 1]!, b.balls[3 * n + 1]!), mix(a.balls[3 * n + 2]!, b.balls[3 * n + 2]!)]),
    };
  }
}
