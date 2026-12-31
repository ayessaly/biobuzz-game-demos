/**
 * goBILDA StarterBot as a body on six wheels: the same model as autosim/sim/Robot.java, for programs that run in the page.
 * World: x to the blue side, z to the audience, yaw 0 = front towards -z, positive = counter-clockwise from above.
 * Robot: x right, z to the rear, origin between the middle wheels.
 */
import type { Obstacle, Outline } from '../collision';
import type { FieldData } from '../data';
import type { Pose, StarterBotState } from '../state';
import { Motor, Servo360 } from './motor';
import type { Params } from './params';

const G = 9.81, KGCM = 0.0980665, DEG = Math.PI / 180;
/** 64 steps make one step of the balls' clock (1/60 s). */
export const DT = 1 / 3840;
/** Sliding speed at which a wheel reaches about 70 % of its grip: the foam and the rubber give a little first. */
const CREEP = 0.02;
const soft = (v: number, scale: number) => v / Math.sqrt(v * v + scale * scale);

export interface Throw { speed: number; side: number; elevation: number; wheel: number }
export interface Touch { t: number; what: string; speed: number }

export class Robot {
  readonly left: Motor; readonly right: Motor; readonly intake: Motor; readonly launcher: Motor;
  readonly windmill: Servo360; readonly leftCorner: Servo360; readonly rightCorner: Servo360;
  x: number; z: number; yaw: number; vx = 0; vz = 0; turnRate = 0;
  readonly startX: number; readonly startZ: number; readonly startYaw: number;
  /** Seconds since INIT. */
  time = 0;
  volts: number;
  intakeAngle = 0; intakeDuty = 0;
  readonly touches: Touch[] = [];
  /** Match time of the last movement; -1 = never. */
  stoppedAt = -1;
  /** Called when a quarter turn of the windmill presents the next place of the hopper to the launcher. Returns true if a ball was there. */
  onFeed: (make: () => Throw) => void = () => {};
  /** Windmill angle at which the next ball meets the launcher wheel. */
  nextFeed: number;
  private readonly touching = new Map<string, number>();
  private readonly m; private readonly load: number[]; private readonly stall: number[];
  private readonly free: number; private readonly friction: number; private readonly current: number;
  private readonly fly;
  /** Force x, z and moment from walls and field elements. */
  private readonly hit = [0, 0, 0];

  constructor(readonly p: Params, start: Pose, private readonly walls: FieldData['walls'], private readonly boxes: readonly Obstacle[], private readonly o: Outline) {
    const along = p.get('placement.along'), off = p.get('placement.off');
    this.startYaw = this.yaw = start.yaw + p.get('placement.heading') * DEG;
    // The front bumper stands on a wall: "off" is away from that wall, "along" is sideways.
    const fx = -Math.sin(start.yaw), fz = -Math.cos(start.yaw);
    this.x = start.x - fx * off + fz * along; this.z = start.z - fz * off - fx * along;
    // A turned robot needs a little more room for its corners.
    let overX = 0, overZ = 0;
    for (const [x, z] of this.corners()) { overX = Math.max(overX, Math.abs(x!) - walls.inner_x[1]); overZ = Math.max(overZ, Math.abs(z!) - walls.inner_z[1]); }
    this.x -= Math.sign(this.x) * overX; this.z -= Math.sign(this.z) * overZ;
    this.startX = this.x; this.startZ = this.z;

    this.m = {
      mass: p.get('body.mass'), inertia: p.get('body.yawInertia'), comX: p.get('body.comRight'), comZ: p.get('body.comBehind'), half: p.get('wheels.track') / 2, axle: p.get('wheels.axleSpacing'), radius: p.get('wheels.radius'),
      grip: p.get('wheels.grip'), omni: p.get('wheels.omniSideGrip'), rolling: p.get('wheels.rollingLoss'), turning: p.get('driveMotor.turningMass'), battery: p.get('battery.voltage'), resistance: p.get('battery.resistance'),
    };
    const ts = p.get('driveMotor.stallTorque') * KGCM;
    this.current = p.get('driveMotor.stallCurrent');
    this.friction = (ts * p.get('driveMotor.freeCurrent')) / this.current;
    this.free = (p.get('driveMotor.freeSpeed') * Math.PI) / 30 / (1 - p.get('driveMotor.freeCurrent') / this.current);
    this.stall = [0, 1].map(() => ts * (1 + p.fresh('driveMotor.difference')) * (1 - p.get('driveMotor.gearLoss')));
    this.load = this.axleLoads(p.get('wheels.tileStiffness'), p.get('wheels.frontRaise'));
    const flyStall = p.get('launcher.stallTorque') * KGCM;
    this.fly = { stall: flyStall, free: (p.get('launcher.freeSpeed') * Math.PI) / 30 / (1 - 0.25 / 9.2), loss: (flyStall * 0.25) / 9.2, inertia: p.get('launcher.inertia'), ticks: p.get('launcher.ticks') };

    const ticks = p.get('driveMotor.ticks'), max = p.get('hub.maxTicks'), response = p.get('windmill.response');
    // Directions as in goBILDA's example code, which drives and launches the right way round.
    this.left = new Motor('left_drive', 0, 1, ticks, max, p);
    this.right = new Motor('right_drive', 1, -1, ticks, max, p);
    this.intake = new Motor('intake', 2, 1, 1425.1, max, p);
    this.launcher = new Motor('launcher', 3, 1, this.fly.ticks, max, p);
    this.leftCorner = new Servo360('left_intake_servo', 0, 1, 95, response);
    this.rightCorner = new Servo360('right_intake_servo', 2, -1, 95, response);
    this.windmill = new Servo360('windmill', 4, -1, p.get('windmill.speed'), response);
    this.nextFeed = p.get('windmill.firstTurn') * DEG;
    this.volts = this.m.battery;
  }

  /** Weight on each axle: the foam under each wheel is a spring, the front wheels start 2 mm higher. */
  private axleLoads(k: number, raise: number): number[] {
    const { mass, axle, comZ } = this.m, w = mass * G, f = [0, 0, 0], pos = [-axle, 0, axle], up = [raise, 0, 0];
    let sink = w / (4 * k), tilt = 0;
    for (let n = 0; n < 4000; n++) {
      let sum = 0, moment = 0;
      for (let i = 0; i < 3; i++) { f[i] = 2 * k * Math.max(0, sink + tilt * pos[i]! - up[i]!); sum += f[i]!; moment += f[i]! * pos[i]!; }
      sink += (0.2 * (w - sum)) / (6 * k);
      tilt += (0.2 * (w * comZ - moment)) / (4 * k * axle * axle);
    }
    return f.map((v) => v / w);
  }

  get pose(): Pose { return { x: this.x, z: this.z, yaw: this.yaw }; }
  state(): StarterBotState {
    const r = this.m.radius;
    return { kind: 'starterbot', pose: this.pose, travelLeft: this.left.angle * r, travelRight: this.right.angle * r, intake: this.intakeAngle, windmill: 4 * DEG + this.windmill.angle, launcher: this.launcher.angle, armLift: 0 };
  }

  private drive(m: Motor, stall: number, free: number, loss: number, current: number): number {
    const duty = m.control(this.time);
    let t = 0;
    m.current = 0;
    if (duty === duty) { const share = (duty * this.volts) / 12 - m.speed / free; t = stall * share; m.current = current * share; }
    return t - loss * soft(m.speed, 0.3);
  }

  /** One step of DT. `match` = match time, negative before START. */
  step(match: number) {
    const { mass, inertia, comX, comZ, half, axle, radius, grip, omni, rolling, turning } = this.m, { left, right, launcher } = this, dt = DT;
    const tl = this.drive(left, this.stall[0]!, this.free, this.friction, this.current), tr = this.drive(right, this.stall[1]!, this.free, this.friction, this.current);
    let c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    // speed of the centre of mass in the robot frame
    const u = this.vx * c - this.vz * s, w = this.vx * s + this.vz * c, weight = mass * G;
    let fx = 0, fz = 0, moment = 0, backL = 0, backR = 0;
    for (let side = 0; side < 2; side++) {
      const spin = (side === 0 ? left : right).speed * radius, lx = (side === 0 ? -half : half) - comX;
      for (let a = 0; a < 3; a++) {
        // more weight on the side nearer to the centre of mass
        const n = weight * this.load[a]! * (0.5 + ((side === 0 ? -1 : 1) * comX) / (2 * half));
        if (n <= 0) continue;
        const lz = (a - 1) * axle - comZ, sx = u + this.turnRate * lz, sz = w - this.turnRate * lx; // floor speed of the contact point
        let px: number, pz = 0;
        if (a === 0) px = -omni * n * soft(sx, CREEP);
        else {
          const slip = sz + spin, g = (grip * n) / Math.sqrt(sx * sx + slip * slip + CREEP * CREEP); // forward is -z
          px = -g * sx; pz = -g * slip;
          if (side === 0) backL += pz * radius; else backR += pz * radius;
        }
        pz -= rolling * n * soft(sz, 0.03);
        fx += px; fz += pz;
        moment += lz * px - lx * pz;
      }
    }
    left.speed += ((tl + backL) / turning) * dt; right.speed += ((tr + backR) / turning) * dt;
    left.angle += left.speed * dt; right.angle += right.speed * dt;

    const hit = this.hit;
    hit[0] = hit[1] = hit[2] = 0;
    this.contacts(match);
    this.vx += ((fx * c + fz * s + hit[0]!) / mass) * dt; this.vz += ((-fx * s + fz * c + hit[1]!) / mass) * dt; this.turnRate += ((moment + hit[2]!) / inertia) * dt;
    // move the centre of mass, then put the origin back
    const gx = this.x + c * comX + s * comZ + this.vx * dt, gz = this.z - s * comX + c * comZ + this.vz * dt;
    this.yaw += this.turnRate * dt;
    c = Math.cos(this.yaw); s = Math.sin(this.yaw);
    this.x = gx - c * comX - s * comZ; this.z = gz + s * comX - c * comZ;

    this.launch(match);
    const sag = this.m.battery - this.m.resistance * (Math.abs(left.current) + Math.abs(right.current) + Math.abs(launcher.current));
    this.volts += (sag - this.volts) * Math.min(1, dt / 0.005);
    this.leftCorner.step(dt); this.rightCorner.step(dt);
    this.time += dt;
  }
  /** Sixty times a second: what only matters for the picture and the results. */
  look(match: number, seconds: number) {
    const duty = this.intake.control(this.time);
    this.intakeDuty = duty === duty ? duty : 0;
    this.intake.angle += this.intakeDuty * ((117 * Math.PI) / 30) * seconds;
    this.intakeAngle += this.intakeDuty * (585 / 60) * 2 * Math.PI * seconds;
    if (Math.hypot(this.vx, this.vz) + Math.abs(this.turnRate) * 0.2 > 0.01) this.stoppedAt = match;
  }

  private world(lx: number, lz: number): [number, number] { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [this.x + c * lx + s * lz, this.z - s * lx + c * lz]; }
  private corners() { const o = this.o; return [this.world(o.minX, o.minZ), this.world(o.maxX, o.minZ), this.world(o.maxX, o.maxZ), this.world(o.minX, o.maxZ)]; }

  /** Pushes from walls and field elements: stiff springs with damping and some rubbing. */
  private contacts(match: number) {
    const { o } = this, wx = this.walls.inner_x[1], wz = this.walls.inner_z[1], reachAll = 0.36;
    if (Math.abs(this.x) > wx - reachAll || Math.abs(this.z) > wz - reachAll) for (const [x, z] of this.corners()) {
      if (Math.abs(x) > wx) this.push(x, z, -Math.sign(x), 0, Math.abs(x) - wx, 'wall', match);
      if (Math.abs(z) > wz) this.push(x, z, 0, -Math.sign(z), Math.abs(z) - wz, 'wall', match);
    }
    const [mx, mz] = this.world((o.minX + o.maxX) / 2, (o.minZ + o.maxZ) / 2), hx = (o.maxX - o.minX) / 2, hz = (o.maxZ - o.minZ) / 2, reach = Math.hypot(hx, hz);
    for (const { name, box: b } of this.boxes) {
      const dx = b.cx - mx, dz = b.cz - mz;
      if (Math.hypot(dx, dz) > reach + Math.hypot(b.hx, b.hz)) continue;
      const n = [[Math.cos(this.yaw), -Math.sin(this.yaw)], [Math.sin(this.yaw), Math.cos(this.yaw)], [Math.cos(b.yaw), -Math.sin(b.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)]] as const;
      let best = -Infinity, nx = 0, nz = 0;
      for (const e of n) {
        const d = e[0] * dx + e[1] * dz, along = (i: 0 | 1 | 2 | 3) => Math.abs(e[0] * n[i][0] + e[1] * n[i][1]);
        const gap = Math.abs(d) - hx * along(0) - hz * along(1) - b.hx * along(2) - b.hz * along(3);
        if (gap > best) { best = gap; nx = -e[0] * Math.sign(d); nz = -e[1] * Math.sign(d); }
      }
      if (best >= 0) continue;
      // the point of the obstacle nearest to the robot's middle
      const cx = Math.max(-b.hx, Math.min(b.hx, -(dx * n[2][0] + dz * n[2][1]))), cz = Math.max(-b.hz, Math.min(b.hz, -(dx * n[3][0] + dz * n[3][1])));
      this.push(b.cx + cx * n[2][0] + cz * n[3][0], b.cz + cx * n[2][1] + cz * n[3][1], nx, nz, -best, name, match);
    }
  }
  private push(px: number, pz: number, nx: number, nz: number, depth: number, name: string, match: number) {
    const [cx, cz] = this.world(this.m.comX, this.m.comZ), rx = px - cx, rz = pz - cz;
    const sx = this.vx + this.turnRate * rz, sz = this.vz - this.turnRate * rx, into = sx * nx + sz * nz, along = -sx * nz + sz * nx;
    const f = Math.max(0, 40000 * depth - 500 * into), rub = -0.3 * f * soft(along, 0.02), fx = f * nx - rub * nz, fz = f * nz + rub * nx;
    this.hit[0]! += fx; this.hit[1]! += fz; this.hit[2]! += rz * fx - rx * fz;
    if (match < 0 || depth <= 2e-4) return;
    const last = this.touching.get(name);
    this.touching.set(name, match);
    // It starts at the wall: that is no bump.
    if (name === 'wall' && match < 0.001) return;
    if (last === undefined || match - last > 0.5) this.touches.push({ t: match, what: name, speed: Math.max(0, -into) });
  }

  private launch(match: number) {
    const { fly, launcher, windmill } = this;
    launcher.speed += (this.drive(launcher, fly.stall, fly.free, fly.loss, 9.2) / fly.inertia) * DT;
    launcher.angle += launcher.speed * DT;
    windmill.step(DT);
    if (match < 0 || windmill.angle < this.nextFeed) return;
    this.nextFeed += Math.PI / 2;
    this.onFeed(() => {
      const { p } = this, speed = Math.max(0, launcher.speed) * this.m.radius * p.get('launcher.speedShare') * (1 + p.fresh('launcher.speedError'));
      const q = { speed, side: p.fresh('launcher.sideError') * DEG, elevation: p.get('launcher.elevation') * DEG, wheel: (launcher.speed * fly.ticks) / (2 * Math.PI) };
      const energy = (0.5 * p.get('launcher.ballMass') * speed * speed) / p.get('launcher.shotLoss');
      launcher.speed = Math.sqrt(Math.max(0, launcher.speed ** 2 - (2 * energy) / fly.inertia));
      return q;
    });
  }
  /** All power off. */
  cut() { for (const m of [this.left, this.right, this.intake, this.launcher, this.windmill, this.leftCorner, this.rightCorner]) m.cut(); }
  /** Ready for the next program. */
  renew() { for (const m of [this.left, this.right, this.intake, this.launcher, this.windmill, this.leftCorner, this.rightCorner]) m.renew(); }
}
