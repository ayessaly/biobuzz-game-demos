/**
 * A game played by scripts. Every robot runs its own script, step by step, against the same balls and HIVES;
 * what happens (which ball goes in, when a HIVE tips) comes out of the physics, and the points come from the scoring engine.
 * No chance: the same scripts give the same game every time.
 */
import { circleGap, fieldObstacles, gap, robotBox, robotOutline, wallGap, type Obb, type Obstacle, type Outline } from '../collision';
import g from '../config/generic.json';
import skill from '../config/skills.json';
import s from '../config/starterbot.json';
import { teams } from '../config/teams';
import type { Alliance, BallKind, FieldData, RobotData, Vec3 } from '../data';
import { DT, EVERY, World } from '../physics/balls';
import { ease } from '../player/drive';
import { genericOutline, inTray, TRAY_DOWN, type Tray } from '../robots/genericShape';
import { FEED, hopper } from '../robots/hopper';
import { AUTO, MATCH_END, possessionLimit, TELEOP_START } from '../rules';
import type { FieldFacts, GameEvent } from '../scoring';
import { ballKinds, toWorld, type Call, type CaptionKey, type Placed, type Pose, type RobotKind, type RobotState, type SimState, type Spot, type ViewId } from '../state';
import { ballFacts, robotFact } from '../scenarios/facts';
import { setupBalls } from '../scenarios/setup';
import { Ways, profile, type Point } from './path';

const DEG = Math.PI / 180, TICK = DT * EVERY, GRAVITY = 9.81;
/** A script: gives control back once per tick (1/60 s). */
export type Script = Generator<void, void, void>;
type Task<T = void> = Generator<void, T, void>;

export interface CrewMember { team: number; kind: RobotKind; start: Pose; skill: keyof typeof skill.levels; loose?: Vec3[] }
export interface GameInput { field: FieldData; robot: RobotData; crew: CrewMember[]; begin?: number; end?: number; /** Start of the made-up chances (aim), so that every game is repeatable. */ seed?: number }
/** Ball moving on a fixed way, not by the physics: hand of a person, tray, FLOWER. */
interface Guided { at: (t: number) => Vec3; until: number; then: () => void }
interface Leg { start: number; end: number; pose: (t: number) => Pose; rolled: (t: number) => number[] }

const turnBy = (from: number, to: number) => { const d = (to - from) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
/** Heading in which the front points along (x, z). */
export const facing = (x: number, z: number) => Math.atan2(-x, -z);

export class Game {
  readonly world: World;
  readonly bots: Bot[];
  readonly events: GameEvent[] = [];
  readonly placed: Placed[] = [];
  readonly calls: Call[] = [];
  readonly captions: { from: number; key: CaptionKey }[] = [];
  readonly guide: { from: number; view: ViewId }[] = [];
  readonly kinds: BallKind[];
  readonly obstacles: Obstacle[];
  readonly low: Obstacle[];
  readonly ways: Ways;
  readonly guided = new Map<number, Guided>();
  /** Who had each ball last. */
  readonly lastTeam = new Map<number, number>();
  /** Balls of each FLOWER from the bottom up. */
  readonly flowers = new Map<string, number[]>();
  /** NECTAR waiting with the drive team. */
  readonly waiting: Record<Alliance, number[]> = { red: [], blue: [] };
  readonly begin: number;
  readonly end: number;
  private readonly scripts: Script[] = [];
  readonly frames: { balls: Float32Array; robots: RobotState[]; facts?: FieldFacts }[] = [];
  private seed: number;

  constructor(readonly input: GameInput) {
    const { field, crew } = input;
    this.seed = input.seed ?? 7;
    this.begin = input.begin ?? 0; this.end = input.end ?? MATCH_END + 8;
    this.kinds = ballKinds(field);
    this.obstacles = fieldObstacles(field, 0.45);
    this.low = fieldObstacles(field, 0.09);
    this.ways = new Ways(field.walls, this.obstacles);
    const { balls, preload } = setupBalls(field, crew.map((c) => teams[c.team]!.alliance), crew.map((c) => c.loose ?? []));
    this.world = new World(field, this.kinds, balls, this.low);
    this.bots = crew.map((c, i) => new Bot(this, c, i));
    for (const [ball, { robot }] of preload) { this.world.hold(ball); this.bots[robot]!.held.push({ ball, since: -9, from: null }); this.lastTeam.set(ball, crew[robot]!.team); }
    const first = field.staged.pollen.length, reds = field.staged.nectar_red.length;
    field.staged_where.nectar_red.forEach((w, i) => { if (w === 'off_field') this.waiting.red.push(first + i); });
    field.staged_where.nectar_blue.forEach((w, i) => { if (w === 'off_field') this.waiting.blue.push(first + reds + i); });
    for (const [name, f] of Object.entries(field.flowers))
      this.flowers.set(name, balls.flatMap((b, i) => (Math.hypot(b[0] - f.center[0], b[2] - f.center[2]) < 0.06 ? [i] : [])).sort((a, b) => balls[a]![1] - balls[b]![1]));
  }

  /** Match time. */
  get t() { return this.begin + this.world.t; }
  random(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 2 ** 32; }
  /** About normal, spread 1. */
  luck(): number { return (this.random() + this.random() + this.random() + this.random() - 2) * Math.sqrt(3); }
  radius(ball: number) { return this.input.field.balls[this.kinds[ball] === 'pollen' ? 'pollen' : 'nectar'].radius; }
  /** Balls that lie or roll on the tiles, free for a robot to take. */
  onTiles(): number[] {
    const inFlower = new Set([...this.flowers.values()].flat());
    return this.world.bodies.flatMap((b) => (b.loose && !b.cell && !inFlower.has(b.i) && b.y < b.r + 0.03 && Math.hypot(b.vx, b.vz) < 0.5 ? [b.i] : []));
  }
  boxes(except?: Bot): Obb[] { return this.bots.filter((b) => b !== except).map((b) => b.box()); }
  add(script: Script) { this.scripts.push(script); }
  /** A referee signal; a foul also gives points to the other alliance. */
  call(team: number, severity: Call['severity'], rule: string, seconds = 6) {
    this.calls.push({ t: this.t, until: this.t + seconds, team, severity, rule });
    if (severity === 'minor' || severity === 'major') this.events.push({ kind: 'foul', t: this.t, by: teams[team]!.alliance, team, severity, rule });
  }
  say(key: CaptionKey) { this.captions.push({ from: this.t, key }); }
  look(view: ViewId) { this.guide.push({ from: this.t, view }); }

  facts(): FieldFacts {
    const { field } = this.input, balls = this.kinds.map((_, i) => this.world.at(i)), kindsOf = (a: Alliance) => this.world.raised(a).map((i) => this.kinds[i]!);
    // A ball inside a robot is not in a GARDEN, even when the robot stands over it.
    for (const b of this.bots) for (const h of b.held) balls[h.ball] = [0, 9, 0];
    return { robots: this.bots.map((b) => robotFact(field, b.team, b.side, b.box())), upwardCell: { red: kindsOf('red'), blue: kindsOf('blue') }, ...ballFacts(field, this.kinds, balls) };
  }

  play() {
    const n = Math.round((this.end - this.begin) / TICK), seen = { red: 0, blue: 0 };
    let auto = this.begin >= AUTO, over = false;
    for (let k = 0; k <= n; k++) {
      for (const q of this.scripts) q.next();
      for (const b of this.bots) b.tick();
      for (const [ball, q] of this.guided) {
        this.world.carry(ball, q.at(this.t));
        if (this.t >= q.until) { this.guided.delete(ball); q.then(); }
      }
      if (!auto && this.t >= AUTO) { auto = true; this.events.push({ kind: 'autoEnd', t: AUTO, facts: this.facts() }); }
      for (const side of ['red', 'blue'] as const) {
        const tips = this.world.hives[side].tips;
        for (const q of tips.slice(seen[side])) if (this.world.t >= q.done) { seen[side]++; this.events.push({ kind: 'tip', t: this.begin + q.done, hive: side, team: this.lastTeam.get(q.last) }); }
      }
      // Points of the end count when everything is at rest: a few seconds after 0:00.
      if (!over && this.t >= MATCH_END + 4) { over = true; this.events.push({ kind: 'matchEnd', t: MATCH_END + 4, facts: this.facts() }); }
      const balls = new Float32Array(this.kinds.length * 3);
      this.world.bodies.forEach((b, i) => { balls[3 * i] = b.x; balls[3 * i + 1] = b.y; balls[3 * i + 2] = b.z; });
      // What would be assessed now, four times a second: enough for the provisional points.
      this.frames.push({ balls, robots: this.bots.map((b) => b.state()), facts: k % 15 === 0 ? this.facts() : undefined });
      const boxes = this.bots.map((b) => ({ box: b.box(), height: b.outline.height }));
      for (let i = 0; i < EVERY; i++) this.world.step(() => boxes);
    }
    return this;
  }

  factsAt(t: number): FieldFacts {
    const i = Math.min(this.frames.length - 1, Math.max(0, Math.floor((t - this.begin) / TICK + 1e-6)));
    return this.frames[i - (i % 15)]!.facts!;
  }

  /** The picture at a match time. */
  stateAt(t: number): SimState {
    const u = Math.min(this.frames.length - 1, Math.max(0, (t - this.begin) / TICK)), i = Math.min(this.frames.length - 2, Math.floor(u)), k = u - i;
    const a = this.frames[i]!, b = this.frames[i + 1]!, w = t - this.begin;
    const balls = this.kinds.map((_, n): Vec3 => {
      const at = (q: number) => a.balls[3 * n + q]! + (b.balls[3 * n + q]! - a.balls[3 * n + q]!) * k;
      return [at(0), at(1), at(2)];
    });
    return { robots: a.robots.map((q, n) => mix(q, b.robots[n]!, k)), hives: { red: this.world.hives.red.angle(w), blue: this.world.hives.blue.angle(w) }, balls };
  }
}

function mix<T>(a: T, b: T, k: number): T {
  if (typeof a === 'number') return (a + ((b as number) - a) * k) as T;
  if (Array.isArray(a)) return a.map((v, i) => mix(v, (b as unknown[])[i], k)) as T;
  if (a && typeof a === 'object') return Object.fromEntries(Object.entries(a).map(([q, v]) => [q, mix(v, (b as Record<string, unknown>)[q], k)])) as T;
  return a;
}

export class Bot {
  readonly team: number;
  readonly side: Alliance;
  readonly kind: RobotKind;
  readonly outline: Outline;
  readonly level: (typeof skill.levels)[keyof typeof skill.levels];
  pose: Pose;
  /** Balls inside, in the order they leave. `from` = where each one came from, for the short way in. */
  held: { ball: number; since: number; from: Vec3 | null }[] = [];
  intake = false;
  /** Ball this robot is on its way to. */
  claim: number | null = null;
  leg: Leg | null = null;
  /** May take the other alliance's NECTAR or more than 4 balls: only for the penalty demos. */
  careless = false;
  private rolled = [0, 0, 0, 0];
  private tray: Tray = { lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG };
  private trayMove: { from: Tray; to: Tray; start: number; dur: number } | null = null;
  private spin = { intake: 0, launcher: 0, windmill: 4 * DEG, roller: 0 };
  private wheel = 0;
  wheelOn = false;
  private feeding: { ball: number; start: number; dur: number } | null = null;
  /** Places the balls still have to move up. */
  private shift = { by: 0, start: -9 };
  private readonly body: ReturnType<typeof hopper>;
  /** What stopped the last drive. */
  private why = 'no way';

  constructor(readonly game: Game, readonly me: CrewMember, readonly index: number) {
    this.team = me.team; this.side = teams[me.team]!.alliance; this.kind = me.kind; this.pose = me.start;
    this.outline = me.kind === 'generic' ? genericOutline : robotOutline(game.input.robot);
    this.level = skill.levels[me.skill];
    this.body = hopper(game.input.robot);
  }

  get reach() { const o = this.outline; return Math.hypot(Math.max(-o.minX, o.maxX), Math.max(-o.minZ, o.maxZ)) + 0.015; }
  box(p: Pose = this.pose): Obb { return robotBox(this.outline, p); }
  poseAt(t: number): Pose { return this.leg ? this.leg.pose(Math.min(t, this.leg.end)) : this.pose; }
  private world() { return this.game.world; }

  // ---- what the robot is made of ----

  private slot(i: number, radius: number, t: number): Vec3 {
    const late = this.shift.by * (1 - ease((t - this.shift.start) / 0.3));
    if (this.kind === 'starterbot') return toWorld(this.pose, this.body.place(i + late));
    // The first to leave lies nearest to the mouth, but the whole row rests at the lower end of the tray.
    const n = this.held.length, back = g.tray.length - radius - 2 * radius * (n - 1 - i);
    return toWorld(this.pose, inTray(this.tray, back, radius));
  }

  tick() {
    const { game } = this, t = game.t;
    if (this.leg) {
      this.pose = this.leg.pose(t);
      if (t >= this.leg.end) { this.rolled = this.rolled.map((v, i) => v + this.leg!.rolled(this.leg!.end)[i]!); this.leg = null; }
    }
    if (this.trayMove) {
      const { from, to, start, dur } = this.trayMove, k = ease((t - start) / dur);
      this.tray = { lift: from.lift + (to.lift - from.lift) * k, reach: from.reach + (to.reach - from.reach) * k, tilt: from.tilt + (to.tilt - from.tilt) * k };
      if (k >= 1) this.trayMove = null;
    }
    if (this.intake) { this.swallow(); this.spin.intake += 40 * TICK; this.spin.roller += 25 * TICK; }
    const target = (s.launcher.wheelSpeed.value / 28) * 2 * Math.PI;
    this.wheel += Math.max(-target * TICK, Math.min((target / s.launcher.spinUp.value) * TICK, (this.wheelOn ? target : 0) - this.wheel));
    this.spin.launcher += this.wheel * TICK;
    this.held.forEach((h, i) => {
      const r = game.radius(h.ball);
      let at = this.slot(i, r, t);
      if (this.feeding?.ball === h.ball) at = this.feedAt(Math.min(1, (t - this.feeding.start) / this.feeding.dur), r);
      else if (h.from && t - h.since < 0.45) { const k = ease((t - h.since) / 0.45), f = h.from; at = [f[0] + (at[0] - f[0]) * k, f[1] + (at[1] - f[1]) * k, f[2] + (at[2] - f[2]) * k]; }
      this.world().carry(h.ball, at);
    });
  }
  private feedAt(u: number, r: number): Vec3 {
    if (this.kind === 'starterbot') return toWorld(this.pose, this.body.launching(u));
    const from = g.tray.length - r - 2 * r * (this.held.length - 1);
    return toWorld(this.pose, inTray(this.tray, from * (1 - u * u), r));
  }

  /** Take every allowed ball that is right in front of the intake. */
  private swallow() {
    const { game } = this, front = this.outline.minZ, wide = this.kind === 'generic' ? 0.055 : 0.13;
    const limit = this.careless ? possessionLimit + 1 : possessionLimit;
    for (const i of game.onTiles()) {
      if (this.held.length >= limit) return;
      const kind = game.kinds[i]!;
      if (!this.careless && (this.kind === 'starterbot' ? kind !== 'pollen' : kind === (this.side === 'red' ? 'nectar_blue' : 'nectar_red'))) continue;
      // The tray holds 3 NECTAR in a row; mixed loads would jam.
      if (this.kind === 'generic' && this.held.length && (kind === 'pollen') !== (game.kinds[this.held[0]!.ball] === 'pollen')) continue;
      if (this.kind === 'generic' && kind !== 'pollen' && this.held.length >= 3) continue;
      const b = game.world.at(i), dx = b[0] - this.pose.x, dz = b[2] - this.pose.z, c = Math.cos(this.pose.yaw), n = Math.sin(this.pose.yaw);
      const x = dx * c - dz * n, z = dx * n + dz * c, r = game.radius(i);
      if (Math.abs(x) > wide || z > front + 0.02 || z < front - r - 0.035) continue;
      this.take(i);
    }
  }
  take(ball: number) {
    const { game } = this, entry = { ball, since: game.t, from: game.world.at(ball) };
    game.world.hold(ball);
    // The tray gives back the last ball first, the hopper the first one.
    if (this.kind === 'generic') this.held.unshift(entry); else this.held.push(entry);
    game.lastTeam.set(ball, this.team);
    if (this.claim === ball) this.claim = null;
  }

  state(): RobotState {
    const rolled = this.rolled.map((v, i) => v + (this.leg ? this.leg.rolled(this.game.t)[i]! : 0));
    if (this.kind === 'generic') return { kind: 'generic', pose: this.pose, rolled: rolled as [number, number, number, number], tray: this.tray, roller: this.spin.roller };
    return { kind: 'starterbot', pose: this.pose, travelLeft: rolled[0]!, travelRight: rolled[1]!, intake: this.spin.intake, windmill: this.spin.windmill, launcher: this.spin.launcher, armLift: 0 };
  }

  // ---- what a script can ask for ----

  *wait(seconds: number): Task { const until = this.game.t + seconds; while (this.game.t < until - 1e-6) yield; }
  *until(t: number): Task { while (this.game.t < t - 1e-6) yield; }
  *when(ready: () => boolean, patience = Infinity): Task<boolean> { const from = this.game.t; while (!ready()) { if (this.game.t - from > patience) return false; yield; } return true; }

  /** Would this move touch something, or another robot on its present way? */
  private blocked(leg: Leg): boolean {
    const { game } = this, others = game.bots.filter((b) => b !== this);
    // Robots that already stand close may move apart.
    const room = others.map((o) => Math.min(this.careless ? 0.001 : 0.05, gap(this.box(), o.box()) - 0.003));
    // Also as long as the others are still driving: they must not run into this robot where it stops.
    const { walls } = game.input.field, fixed = (b: Obb) => Math.min(wallGap(b, walls), ...game.obstacles.map((o) => gap(b, o.box))), space = Math.min(0.004, fixed(this.box()) - 0.002);
    for (let t = leg.start; t < leg.end + 0.05; t += 0.05) if (fixed(this.box(leg.pose(Math.min(t, leg.end)))) < space) { this.why = 'no way'; return true; }
    const until = Math.max(leg.end, ...others.map((o) => o.leg?.end ?? 0)) + 0.35;
    for (let t = leg.start; t < until; t += 0.05) {
      const box = this.box(leg.pose(Math.min(t, leg.end)));
      if (others.some((q, i) => gap(box, q.box(q.poseAt(t))) < room[i]!)) { this.why = 'robot'; return true; }
    }
    return false;
  }
  /** Drive a leg once the way is free. False when it stays blocked. */
  private *drive(make: (start: number) => Leg, patience: number): Task<boolean> {
    const from = this.game.t;
    for (;;) {
      const leg = make(this.game.t);
      // No drive may run past the end of AUTO or of the match (G403, G404).
      if (leg.end > (from < AUTO ? AUTO : MATCH_END) - 0.05 && !this.careless) { this.why = 'late'; return false; }
      if (!this.blocked(leg)) { this.leg = leg; while (this.leg) yield; return true; }
      if (this.game.t - from >= patience) return false;
      yield* this.wait(0.15);
    }
  }
  private line(points: readonly Point[], yaw: number, speed: number) {
    const from = this.pose.yaw, turn = turnBy(from, yaw), at: number[] = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
    const total = at.at(-1)!, p = profile(total, speed, this.level.acceleration), spin = (Math.abs(turn) * 1.875) / (this.level.turnRate * DEG), time = Math.max(p.time, spin, 0.01);
    const pose = (u: number): Pose => {
      const d = p.done(u * (p.time / time)), i = Math.max(1, at.findIndex((a) => a >= d - 1e-9)), k = at[i]! > at[i - 1]! ? (d - at[i - 1]!) / (at[i]! - at[i - 1]!) : 1;
      const a = points[i - 1]!, b = points[i]!;
      return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: from + turn * ease(u / time) };
    };
    return (start: number): Leg => {
      const steps = Math.ceil(time / 0.02), sums: number[][] = [[0, 0, 0, 0]], arm = 0.34;
      return {
        start, end: start + time, pose: (t) => pose(Math.max(0, t - start)),
        rolled: (t) => {
          const want = Math.min(steps, Math.max(0, Math.round((t - start) / 0.02)));
          while (sums.length <= want) {
            const u = (sums.length - 1) * 0.02, a = pose(u), b = pose(Math.min(time, u + 0.02)), y = (a.yaw + b.yaw) / 2, dx = b.x - a.x, dz = b.z - a.z, l = sums.at(-1)!;
            const f = -Math.sin(y) * dx - Math.cos(y) * dz, r = Math.cos(y) * dx - Math.sin(y) * dz, w = b.yaw - a.yaw;
            sums.push((this.kind === 'generic' ? [f + r - w * arm, f - r + w * arm, f - r - w * arm, f + r + w * arm] : [f - w * 0.201, f + w * 0.201, 0, 0]).map((v, k) => l[k]! + v));
          }
          return sums[want]!;
        },
      };
    };
  }
  /** Straight to a pose, turning on the way (mecanum) or without turning (tank). */
  *slide(x: number, z: number, yaw = this.pose.yaw, speed = this.level.speed, patience = 6): Task<boolean> {
    return yield* this.drive(this.line([[this.pose.x, this.pose.z], [x, z]], yaw, speed), patience);
  }
  *turn(yaw: number, patience = 6): Task<boolean> {
    if (Math.abs(turnBy(this.pose.yaw, yaw)) < 0.01) return true;
    return yield* this.drive(this.line([[this.pose.x, this.pose.z], [this.pose.x, this.pose.z]], yaw, 1), patience);
  }

  /** Go to a pose round everything that stands in the way. The last bit is driven straight, without turning. */
  *go(goal: Pose, patience = 8): Task<boolean> {
    const { game } = this, { ways } = game, R = this.reach, from = game.t;
    let tries = 0;
    const front: Point = [-Math.sin(goal.yaw), -Math.cos(goal.yaw)];
    for (;;) {
      const others = game.bots.filter((b) => b !== this).map((b) => b.box(b.leg ? b.leg.pose(b.leg.end) : b.pose));
      this.why = 'no way';
      const here: Point = [this.pose.x, this.pose.z], ahead: Point = [-Math.sin(this.pose.yaw), -Math.cos(this.pose.yaw)];
      // Turn where no other robot is in reach, if there is such a place.
      const gate = this.gate([goal.x, goal.z], front, ways, R, others) ?? this.gate([goal.x, goal.z], front, ways, R), away = this.gate(here, ahead, ways, R, others) ?? this.gate(here, ahead, ways, R);
      if (gate && away) {
        const path = ways.find(away, gate, R, others.filter((o) => circleGap(away[0], away[1], R, o) > 0 && circleGap(gate[0], gate[1], R, o) > 0));
        if (path && (yield* this.follow(path, goal, away, gate, ways, R))) return true;
      }
      if (game.t - from >= patience) return false;
      // Two robots that wait for each other would wait for ever: one makes room.
      if (++tries > 1 + (this.index % 2) && this.why === 'robot') yield* this.makeRoom();
      yield* this.wait(0.2);
    }
  }
  /** Drive a little way off, to where the other robots are farthest. */
  private *makeRoom(): Task {
    const { game, pose } = this, { ways } = game, R = this.reach - 0.02, boxes = game.boxes(this), c = Math.cos(pose.yaw), n = Math.sin(pose.yaw);
    const ways4: Point[] = this.kind === 'generic' ? [[-n, -c], [n, c], [c, -n], [-c, n]] : [[-n, -c], [n, c]];
    const room = (x: number, z: number) => Math.min(...boxes.map((o) => circleGap(x, z, 0.2, o)));
    const spots = ways4.flatMap(([dx, dz]) => [0.35, 0.55].map((d): Point => [pose.x + dx * d, pose.z + dz * d])).filter(([x, z]) => ways.free(x, z, R));
    const best = spots.sort((p, q) => room(q[0], q[1]) - room(p[0], p[1]))[0];
    if (best && room(best[0], best[1]) > room(pose.x, pose.z)) yield* this.slide(best[0], best[1], pose.yaw, this.level.speed, 0.3);
  }
  /** Nearest place on the robot's own line where it can turn freely. */
  private gate(p: Point, front: Point, ways: Ways, R: number, others: readonly Obb[] = []): Point | null {
    for (let d = 0; d < 0.7; d += 0.02) for (const k of [-1, 1]) { const q: Point = [p[0] + k * d * front[0], p[1] + k * d * front[1]]; if (ways.free(q[0], q[1], R, others)) return q; }
    return null;
  }
  private *follow(path: Point[], goal: Pose, away: Point, gate: Point, ways: Ways, R: number): Task<boolean> {
    const patience = 1.2;
    if (Math.hypot(away[0] - this.pose.x, away[1] - this.pose.z) > 0.005 && !(yield* this.slide(away[0], away[1], this.pose.yaw, this.level.speed, patience))) return false;
    if (this.kind === 'generic') {
      if (!(yield* this.drive(this.line(ways.round(path, R), goal.yaw, this.level.speed), patience))) return false;
    } else {
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!], dx = b[0] - a[0], dz = b[1] - a[1];
        if (Math.hypot(dx, dz) < 0.005) continue;
        // Drive backwards when that means less turning, except for a long way.
        const ahead = facing(dx, dz), back = ahead + Math.PI, next = i === path.length - 1 ? goal.yaw : ahead;
        const cost = (y: number) => Math.abs(turnBy(this.pose.yaw, y)) + (i === path.length - 1 ? Math.abs(turnBy(y, next)) : 0);
        if (!(yield* this.turn(cost(back) + 0.5 < cost(ahead) ? back : ahead, patience))) return false;
        if (!(yield* this.slide(b[0], b[1], this.pose.yaw, this.level.speed, patience))) return false;
      }
      if (!(yield* this.turn(goal.yaw, patience))) return false;
    }
    if (Math.hypot(gate[0] - goal.x, gate[1] - goal.z) < 0.005) return true;
    return yield* this.slide(goal.x, goal.z, goal.yaw, this.level.speed, patience);
  }

  /** Is this place free of other robots, now and where they are going? */
  clearAt(p: Pose, space = 0.08): boolean { return this.game.bots.every((o) => o === this || gap(this.box(p), o.box(o.leg ? o.leg.pose(o.leg.end) : o.pose)) > space); }

  // ---- balls ----

  /** Pose with the front edge `past` metres beyond the middle of a ball, coming from this heading. */
  private poseAtBall(b: Vec3, yaw: number, past: number): Pose { const d = -this.outline.minZ - past; return { x: b[0] + Math.sin(yaw) * d, z: b[2] + Math.cos(yaw) * d, yaw }; }
  private fits(p: Pose): boolean {
    const box = this.box(p);
    return wallGap(box, this.game.input.field.walls) > 0.008 && this.game.obstacles.every((o) => gap(box, o.box) > 0.015);
  }
  /** Take balls from the tiles until `n` are inside or the time is up. `where` limits the search. */
  *collect(n: number, want: (ball: number) => boolean, until: number): Task {
    const { game } = this;
    if (this.kind === 'generic') yield* this.moveTray(TRAY_DOWN, 0.35);
    this.intake = true;
    const avoid = new Set<number>();
    let empty = 0;
    while (this.held.length < n && game.t < until) {
      const taken = new Set(game.bots.filter((b) => b !== this).map((b) => b.claim));
      const options = game.onTiles().filter((i) => want(i) && !avoid.has(i) && !taken.has(i)).map((i) => ({ i, b: game.world.at(i) }))
        .sort((p, q) => Math.hypot(p.b[0] - this.pose.x, p.b[2] - this.pose.z) - Math.hypot(q.b[0] - this.pose.x, q.b[2] - this.pose.z));
      let done = false;
      for (const { i, b } of options) {
        const straight = facing(b[0] - this.pose.x, b[2] - this.pose.z), poses = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => this.poseAtBall(b, straight + (k * Math.PI) / 4, -game.radius(i) * 0.6));
        // Square to the walls, also a little to the side: that way balls beside a FLOWER or near a corner can be reached.
        for (const aside of this.kind === 'generic' ? [0, 0.045, -0.045] : [0, 0.06, -0.06, 0.12, -0.12]) for (const sq of [0, 1, 2, 3]) {
          const yaw = (sq * Math.PI) / 2, p = this.poseAtBall(b, yaw, -game.radius(i) * 0.6);
          poses.push({ x: p.x + Math.cos(yaw) * aside, z: p.z - Math.sin(yaw) * aside, yaw });
        }
        const reachable = (p: Pose) => !!this.gate([p.x, p.z], [-Math.sin(p.yaw), -Math.cos(p.yaw)], game.ways, this.reach);
        const goal = poses.find((p) => this.fits(p) && reachable(p) && this.clearAt(p, 0.06));
        if (!goal) { avoid.add(i); continue; }
        this.claim = i;
        const before = this.held.length;
        done = yield* this.go(goal, 1.5);
        if (this.held.length === before) avoid.add(i);
        this.claim = null;
        break;
      }
      if (!done) yield* this.wait(0.2);
      if (!done && !options.some(({ i }) => !avoid.has(i))) {
        // Nothing within reach now. With something inside, better use it than wait.
        if (this.held.length && ++empty > 3) break;
        avoid.clear();
        yield* this.wait(0.4);
      }
    }
    this.intake = false;
    if (this.kind === 'generic') yield* this.moveTray({ lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, 0.35);
  }
  /** Roll the last ball taken back out over the intake (invented robot). */
  *spit(): Task {
    const { game } = this, h = this.held[0];
    if (!h) return;
    yield* this.moveTray({ ...TRAY_DOWN, tilt: 6 * DEG }, 0.35);
    this.feeding = { ball: h.ball, start: game.t, dur: 0.3 };
    yield* this.wait(0.3);
    this.feeding = null; this.held.shift(); this.shift = { by: 1, start: game.t };
    const r = game.radius(h.ball), front = this.outline.minZ - r - 0.012, at = toWorld(this.pose, [0, 0, front]);
    game.world.release(h.ball, [at[0], r + 0.002, at[2]], [-Math.sin(this.pose.yaw) * 0.5, 0, -Math.cos(this.pose.yaw) * 0.5]);
    yield* this.moveTray({ lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, 0.4);
  }
  *moveTray(to: Tray, dur: number): Task { this.trayMove = { from: this.tray, to, start: this.game.t, dur }; while (this.trayMove) yield; }

  /** Speed with which the ball must leave to pass through the middle of the raised CELL opening. */
  private aim(from: Vec3, to: Vec3, elevation: number): Vec3 | null {
    const dx = to[0] - from[0], dz = to[2] - from[2], d = Math.hypot(dx, dz), drop = d * Math.tan(elevation) - (to[1] - from[1]);
    if (drop <= 0) return null;
    const v = Math.sqrt((GRAVITY * d * d) / (2 * Math.cos(elevation) ** 2 * drop)) * (1 + this.game.luck() * this.level.speedError), side = this.game.luck() * this.level.sideError * DEG;
    const yaw = Math.atan2(dx, dz) + side, flat = v * Math.cos(elevation);
    return [flat * Math.sin(yaw), v * Math.sin(elevation), flat * Math.cos(yaw)];
  }
  /** Where to stand to launch at the CELL that is up; `x` = distance to the side of the HIVE. */
  launchPose(x = 0): Pose {
    const { hives } = this.game.input.field, up = this.game.world.hives[this.side].up(this.game.world.t), hx = hives[this.side].pivot[0];
    const px = hx + x;
    // As near to the wall as the FLOWERS allow: from closer to the HIVE the balls fly past it.
    for (let far = 1.45; ; far -= 0.005) {
      const z = up * far, toHive = facing(hx - px, -z), pose = { x: px, z, yaw: this.kind === 'generic' ? toHive : toHive + Math.PI };
      if (this.fits(pose) || far < 1.36) return pose;
    }
  }
  /** Launch everything inside, as long as `more` agrees. The robot must stand in a launch pose. */
  *launch(more: () => boolean = () => true): Task {
    const { game } = this, elevation = s.launcher.elevation.value * DEG, generic = this.kind === 'generic';
    this.wheelOn = true;
    if (generic) yield* this.moveTray({ lift: 0.27, reach: 0, tilt: -elevation }, 0.5);
    while (this.wheel < (s.launcher.wheelSpeed.value / 28) * 2 * Math.PI * 0.95) yield;
    while (this.held.length && more()) {
      const h = this.held[0]!, up = game.world.hives[this.side].up(game.world.t), r = game.radius(h.ball);
      const exit = generic ? toWorld(this.pose, inTray(this.tray, 0, r)) : toWorld(this.pose, game.input.robot.pollen.launcher.exitPoint);
      const v = this.aim(exit, [game.input.field.hives[this.side].pivot[0], 1.5, up * 0.33], elevation);
      if (!v) break;
      this.feeding = { ball: h.ball, start: game.t, dur: FEED };
      yield* this.wait(FEED);
      this.feeding = null;
      this.held.shift();
      this.shift = { by: 1, start: game.t };
      this.spin.windmill += 90 * DEG;
      game.world.release(h.ball, exit, v, true);
      game.lastTeam.set(h.ball, this.team);
      yield* this.wait(this.level.shotGap - FEED);
    }
    this.wheelOn = false;
    if (generic) yield* this.moveTray({ lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, 0.5);
  }

  /** Put the next `n` balls into the top of a FLOWER (invented robot only). */
  *dropInto(name: string, n = 1): Task<boolean> {
    const { game } = this, f = game.input.field.flowers[name]!, [cx, , cz] = f.center, [ix, , iz] = f.inward, yaw = facing(-ix, -iz);
    const near = -this.outline.minZ + 0.0755 + 0.025, spot = `flower:${name}` as Spot;
    if (!(yield* this.go({ x: cx + ix * (near + 0.3), z: cz + iz * (near + 0.3), yaw }))) return false;
    yield* this.moveTray({ lift: g.tray.drop.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, g.tray.liftTime);
    if (!(yield* this.slide(cx + ix * near, cz + iz * near, yaw, 0.6))) return false;
    yield* this.moveTray({ lift: g.tray.drop.lift, reach: g.tray.reach, tilt: g.tray.drop.tilt * DEG }, 0.5);
    for (let k = 0; k < n && this.held.length; k++) {
      const h = this.held[0]!, r = game.radius(h.ball), stack = game.flowers.get(name)!, last = stack.at(-1);
      const rest = last === undefined ? r : this.restIn(name) + r;
      if (rest - r > f.rings.top.y_top - 0.02) break; // full
      this.feeding = { ball: h.ball, start: game.t, dur: 0.3 };
      yield* this.wait(0.3);
      this.feeding = null; this.held.shift(); this.shift = { by: 1, start: game.t };
      const from = game.world.at(h.ball), t0 = game.t;
      stack.push(h.ball);
      const at = (t: number): Vec3 => { const u = Math.min(1, (t - t0) / 0.12), fall = Math.max(0, t - t0 - 0.09); return [from[0] + (cx - from[0]) * u, Math.max(rest, from[1] - (GRAVITY * fall * fall) / 2), from[2] + (cz - from[2]) * u]; };
      game.guided.set(h.ball, { at, until: t0 + 0.6, then: () => game.placed.push({ t: game.t, team: this.team, category: 'flower_owned', spot }) });
      yield* this.wait(0.7);
    }
    yield* this.moveTray({ lift: g.tray.drop.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, 0.4);
    yield* this.slide(cx + ix * (near + 0.3), cz + iz * (near + 0.3), yaw, 0.9);
    yield* this.moveTray({ lift: g.tray.carry.lift, reach: 0, tilt: g.tray.carry.tilt * DEG }, 0.9);
    return true;
  }
  /** Top of the stack in a FLOWER. */
  private restIn(name: string): number {
    const { game } = this;
    // A ball still falling counts with the place it will have.
    return game.flowers.get(name)!.reduce((top, i, k) => (k === 0 ? game.world.at(i)[1] + game.radius(i) : Math.max(top + 2 * game.radius(i), game.guided.has(i) ? 0 : game.world.at(i)[1] + game.radius(i))), 0);
  }

  /** Drive into the own LOADING ZONE, front first; `row` 0 or 1 leaves room for the partner. */
  *park(row = 0, patience = 20): Task<boolean> {
    const zone = this.game.input.field.zones[this.side].loading_zone, dir = this.side === 'red' ? -1 : 1, mid = (zone.z[0] + zone.z[1]) / 2;
    const x = dir * (Math.min(Math.abs(zone.x[0]), Math.abs(zone.x[1])) + 0.12) - dir * -this.outline.minZ, z = mid + (row ? 0.25 : -0.25) * 1.0;
    return yield* this.go({ x, z, yaw: facing(dir, 0) }, patience);
  }
}

/** The drive team brings NECTAR in by hand: one for every TIP of its own HIVE, all that is left from 1:00 on (G426, G427). */
export function* driveTeam(game: Game, side: Alliance): Script {
  let entered = 0;
  for (;;) {
    const allowed = game.t >= MATCH_END - 60 ? 5 : game.events.filter((e) => e.kind === 'tip' && e.hive === side).length;
    if (game.t >= TELEOP_START && game.t <= MATCH_END - 8 && entered < allowed && game.waiting[side].length && (yield* bringIn(game, side))) entered++;
    else yield;
  }
}
/** One NECTAR by hand into the LOADING ZONE. False when there is no free place now. */
export function* bringIn(game: Game, side: Alliance): Task<boolean> {
  const zone = game.input.field.zones[side].loading_zone, out = side === 'red' ? -1 : 1, R = game.input.field.balls.nectar.radius;
  const x = out * (Math.min(Math.abs(zone.x[0]), Math.abs(zone.x[1])) + R + 0.02), spots = [0, -0.1, 0.1, -0.2, 0.2].map((d) => (zone.z[0] + zone.z[1]) / 2 + d);
  // Hands stay out while a robot is near, and the place must be empty.
  const z = spots.find((q) => game.boxes().every((b) => circleGap(x, q, R + 0.12, b) > 0) && game.world.bodies.every((b) => Math.hypot(b.x - x, b.z - q) > R + b.r + 0.01));
  if (z === undefined) return false;
  // Dropped from just above the tile: a hand on a ball that touches the tile would break G425.
  const ball = game.waiting[side].shift()!, a = game.world.at(ball), t0 = game.t, dur = 1.4, y = R + 0.04;
  game.guided.set(ball, {
    at: (t) => { const k = ease((t - t0) / dur); return [a[0] + (x - a[0]) * k, a[1] + (y - a[1]) * k + 2 * k * (1 - k), a[2] + (z - a[2]) * k]; },
    until: t0 + dur, then: () => game.world.release(ball, [x, y, z]),
  });
  while (game.t < t0 + 2) yield;
  return true;
}
