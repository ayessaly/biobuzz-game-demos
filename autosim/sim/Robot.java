package sim;

import com.qualcomm.robotcore.hardware.HardwareMap;
import com.qualcomm.robotcore.hardware.VoltageSensor;
import java.util.ArrayList;
import java.util.List;

/**
 * goBILDA StarterBot as a body on six wheels.
 * World: x to the blue side, z to the audience, yaw 0 = front towards -z, positive = counter-clockwise from above.
 * Robot: x right, z to the rear, origin between the middle wheels.
 */
final class Robot {
    private static final double DT = 1.0 / 4000, G = 9.81, KGCM = 0.0980665, SAMPLE = 0.02;
    /** Sliding speed at which a wheel reaches about 70 % of its grip: the foam and the rubber give a little first. */
    private static final double CREEP = 0.02;

    final Params p;
    final Motor left, right, intake, launcher;
    final Servo360 windmill, leftCorner, rightCorner;
    double x, z, yaw, vx, vz, turnRate;
    final double startYaw, startX, startZ;
    private double time;
    private final double mass, inertia, comX, comZ, half, axle, grip, omni, rolling, turning, radius;
    private final double[] stall = new double[2];
    private final double free, friction, stallCurrent;
    private double volts;
    private final double[] load; // share of the weight on front, middle, rear axle

    // results
    static final class Shot { double t, speed, side, elevation, wheel; int slot; }
    final List<Shot> shots = new ArrayList<>();
    final List<double[]> track = new ArrayList<>();
    final List<Object[]> touches = new ArrayList<>(); // time, name, impact speed
    private final java.util.Map<String, Double> touching = new java.util.HashMap<>();
    double movedInInit, stoppedAt = -1;
    private double nextSample = Sim.INIT;

    Robot(Params p, double startX, double startZ, double startYaw) {
        this.p = p;
        double ex = p.get("placement.along"), off = p.get("placement.off");
        this.startYaw = yaw = startYaw + Math.toRadians(p.get("placement.heading"));
        // The front bumper stands on a wall: "off" is away from that wall, "along" is sideways.
        double fx = -Math.sin(startYaw), fz = -Math.cos(startYaw);
        x = startX - fx * off + fz * ex; z = startZ - fz * off - fx * ex;
        // A turned robot needs a little more room for its corners.
        double overX = 0, overZ = 0;
        for (double[] c : corners()) { overX = Math.max(overX, Math.abs(c[0]) - Field.wallX); overZ = Math.max(overZ, Math.abs(c[1]) - Field.wallZ); }
        x -= Math.signum(x) * overX; z -= Math.signum(z) * overZ;
        this.startX = x; this.startZ = z;

        mass = p.get("body.mass"); inertia = p.get("body.yawInertia"); comX = p.get("body.comRight"); comZ = p.get("body.comBehind");
        half = p.get("wheels.track") / 2; axle = p.get("wheels.axleSpacing"); radius = p.get("wheels.radius");
        grip = p.get("wheels.grip"); omni = p.get("wheels.omniSideGrip"); rolling = p.get("wheels.rollingLoss"); turning = p.get("driveMotor.turningMass");
        double ts = p.get("driveMotor.stallTorque") * KGCM;
        stallCurrent = p.get("driveMotor.stallCurrent");
        friction = ts * p.get("driveMotor.freeCurrent") / stallCurrent;
        free = p.get("driveMotor.freeSpeed") * Math.PI / 30 / (1 - p.get("driveMotor.freeCurrent") / stallCurrent);
        for (int i = 0; i < 2; i++) stall[i] = ts * (1 + p.fresh("driveMotor.difference")) * (1 - p.get("driveMotor.gearLoss"));
        load = axleLoads(p.get("wheels.tileStiffness"), p.get("wheels.frontRaise"));

        double ticks = p.get("driveMotor.ticks"), max = p.get("hub.maxTicks");
        // Directions as in goBILDA's example code, which drives and launches the right way round.
        left = new Motor("left_drive", 0, 1, ticks, max, p);
        right = new Motor("right_drive", 1, -1, ticks, max, p);
        intake = new Motor("intake", 2, 1, 1425.1, max, p);
        launcher = new Motor("launcher", 3, 1, p.get("launcher.ticks"), max, p);
        leftCorner = new Servo360(0, 1, 95, p);
        rightCorner = new Servo360(2, -1, 95, p);
        windmill = new Servo360(4, -1, p.get("windmill.speed"), p);
        volts = p.get("battery.voltage");
    }

    HardwareMap hardware() {
        HardwareMap m = new HardwareMap();
        m.put("left_drive", left); m.put("right_drive", right); m.put("intake", intake); m.put("launcher", launcher);
        m.put("left_intake_servo", leftCorner); m.put("right_intake_servo", rightCorner); m.put("windmill", windmill);
        m.put("imu", new HubImu(this, p));
        m.put("Control Hub", new VoltageSensor() { public double getVoltage() { Sim.spend(p.get("hub.callTime")); return volts; } });
        return m;
    }

    /** Weight on each axle: the foam under each wheel is a spring, the front wheels start 2 mm higher. */
    private double[] axleLoads(double k, double raise) {
        double w = mass * G, sink = w / (4 * k), tilt = 0;
        double[] f = new double[3], pos = {-axle, 0, axle}, up = {raise, 0, 0};
        for (int n = 0; n < 4000; n++) {
            double sum = 0, moment = 0;
            for (int i = 0; i < 3; i++) { f[i] = 2 * k * Math.max(0, sink + tilt * pos[i] - up[i]); sum += f[i]; moment += f[i] * pos[i]; }
            sink += 0.2 * (w - sum) / (6 * k);
            tilt += 0.2 * (w * comZ - moment) / (4 * k * axle * axle);
        }
        for (int i = 0; i < 3; i++) f[i] /= w;
        return f;
    }
    double[] axleShares() { return load; }

    void advance(double until) {
        while (time < until - 1e-9) {
            double dt = Math.min(DT, until - time);
            step(dt);
            time += dt;
            if (time < Sim.INIT) movedInInit = Math.max(movedInInit, Math.hypot(x - startX, z - startZ));
            if (time >= nextSample) { sample(); nextSample += SAMPLE; }
        }
    }

    private static double soft(double v, double scale) { return v / Math.sqrt(v * v + scale * scale); }

    private double drive(Motor m, double stallTorque, double freeSpeed, double lossTorque, double current) {
        double duty = m.control(time), t = 0;
        m.current = 0;
        if (!Double.isNaN(duty)) {
            t = stallTorque * (duty * volts / 12 - m.speed / freeSpeed);
            m.current = current * (duty * volts / 12 - m.speed / freeSpeed);
        }
        m.torque = t;
        return t - lossTorque * soft(m.speed, 0.3);
    }

    private void step(double dt) {
        double tl = drive(left, stall[0], free, friction, stallCurrent), tr = drive(right, stall[1], free, friction, stallCurrent);
        double c = Math.cos(yaw), s = Math.sin(yaw);
        // speed of the centre of mass in the robot frame
        double u = vx * c - vz * s, w = vx * s + vz * c;
        double fx = 0, fz = 0, moment = 0, weight = mass * G;
        double[] back = {0, 0};
        for (int side = 0; side < 2; side++) {
            Motor m = side == 0 ? left : right;
            double lx = (side == 0 ? -half : half) - comX;
            for (int a = 0; a < 3; a++) {
                // more weight on the side nearer to the centre of mass
                double n = weight * load[a] * (0.5 + (side == 0 ? -1 : 1) * comX / (2 * half));
                if (n <= 0) continue;
                double lz = (a - 1) * axle - comZ;
                double sx = u + turnRate * lz, sz = w - turnRate * lx; // floor speed of the contact point
                double px, pz;
                if (a == 0) { px = -omni * n * soft(sx, CREEP); pz = 0; }
                else {
                    double slipX = sx, slipZ = sz + m.speed * radius; // forward is -z
                    double g = grip * n / Math.sqrt(slipX * slipX + slipZ * slipZ + CREEP * CREEP);
                    px = -g * slipX; pz = -g * slipZ;
                    back[side] += pz * radius;
                }
                pz -= rolling * n * soft(sz, 0.03);
                fx += px; fz += pz;
                moment += lz * px - lx * pz;
            }
        }
        left.speed += (tl + back[0]) / turning * dt; right.speed += (tr + back[1]) / turning * dt;
        left.angle += left.speed * dt; right.angle += right.speed * dt;

        double wx = fx * c + fz * s, wz = -fx * s + fz * c;
        double[] hit = contacts();
        vx += (wx + hit[0]) / mass * dt; vz += (wz + hit[1]) / mass * dt; turnRate += (moment + hit[2]) / inertia * dt;
        // move the centre of mass, then put the origin back
        double gx = x + c * comX + s * comZ + vx * dt, gz = z - s * comX + c * comZ + vz * dt;
        yaw += turnRate * dt;
        c = Math.cos(yaw); s = Math.sin(yaw);
        x = gx - c * comX - s * comZ; z = gz + s * comX - c * comZ;

        launch(dt);
        double amps = 0;
        for (Motor m : new Motor[] {left, right, launcher}) amps += Math.abs(m.current);
        double sag = p.get("battery.voltage") - p.get("battery.resistance") * amps;
        volts += (sag - volts) * Math.min(1, dt / 0.005);
        leftCorner.step(dt); rightCorner.step(dt);
    }

    private double[] world(double lx, double lz) { double c = Math.cos(yaw), s = Math.sin(yaw); return new double[] {x + c * lx + s * lz, z - s * lx + c * lz}; }
    private double[][] corners() {
        return new double[][] {world(Field.minX, Field.minZ), world(Field.maxX, Field.minZ), world(Field.maxX, Field.maxZ), world(Field.minX, Field.maxZ)};
    }

    /** Pushes from walls and field elements: stiff springs with damping and some rubbing. Returns force x, z and moment. */
    private double[] contacts() {
        double[] out = new double[3];
        double[] com = world(comX, comZ);
        for (double[] q : corners()) {
            if (Math.abs(q[0]) > Field.wallX) push(out, com, q[0], q[1], -Math.signum(q[0]), 0, Math.abs(q[0]) - Field.wallX, "wall");
            if (Math.abs(q[1]) > Field.wallZ) push(out, com, q[0], q[1], 0, -Math.signum(q[1]), Math.abs(q[1]) - Field.wallZ, "wall");
        }
        double[] mid = world((Field.minX + Field.maxX) / 2, (Field.minZ + Field.maxZ) / 2);
        double hx = (Field.maxX - Field.minX) / 2, hz = (Field.maxZ - Field.minZ) / 2, reach = Math.hypot(hx, hz);
        for (Field.Box b : Field.boxes) {
            double dx = b.cx - mid[0], dz = b.cz - mid[1];
            if (Math.hypot(dx, dz) > reach + Math.hypot(b.hx, b.hz)) continue;
            double[][] n = {{Math.cos(yaw), -Math.sin(yaw)}, {Math.sin(yaw), Math.cos(yaw)}, {Math.cos(b.yaw), -Math.sin(b.yaw)}, {Math.sin(b.yaw), Math.cos(b.yaw)}};
            double best = Double.NEGATIVE_INFINITY, nx = 0, nz = 0;
            for (double[] e : n) {
                double d = e[0] * dx + e[1] * dz;
                double ra = hx * Math.abs(e[0] * n[0][0] + e[1] * n[0][1]) + hz * Math.abs(e[0] * n[1][0] + e[1] * n[1][1]);
                double rb = b.hx * Math.abs(e[0] * n[2][0] + e[1] * n[2][1]) + b.hz * Math.abs(e[0] * n[3][0] + e[1] * n[3][1]);
                double gap = Math.abs(d) - ra - rb;
                if (gap > best) { best = gap; double g = -Math.signum(d); nx = e[0] * g; nz = e[1] * g; }
            }
            if (best >= 0) continue;
            // the point of the obstacle nearest to the robot's middle, pulled to the robot's edge
            double cx = Math.max(-b.hx, Math.min(b.hx, -(dx * n[2][0] + dz * n[2][1]))), cz = Math.max(-b.hz, Math.min(b.hz, -(dx * n[3][0] + dz * n[3][1])));
            push(out, com, b.cx + cx * n[2][0] + cz * n[3][0], b.cz + cx * n[2][1] + cz * n[3][1], nx, nz, -best, b.name);
        }
        return out;
    }
    private void push(double[] out, double[] com, double px, double pz, double nx, double nz, double depth, String name) {
        double rx = px - com[0], rz = pz - com[1];
        double sx = vx + turnRate * rz, sz = vz - turnRate * rx;
        double in = sx * nx + sz * nz, along = -sx * nz + sz * nx;
        double f = Math.max(0, 40000 * depth - 500 * in), rub = -0.3 * f * soft(along, 0.02);
        double fx = f * nx - rub * nz, fz = f * nz + rub * nx;
        out[0] += fx; out[1] += fz; out[2] += rz * fx - rx * fz;
        if (time >= Sim.INIT && depth > 2e-4) {
            Double last = touching.put(name, time);
            boolean start = name.equals("wall") && Sim.match() < 0.001;
            if (!start && (last == null || time - last > 0.5)) touches.add(new Object[] {time - Sim.INIT, name, Math.max(0, -in)});
        }
    }

    private void launch(double dt) {
        double ts = p.get("launcher.stallTorque") * KGCM, f0 = p.get("launcher.freeSpeed") * Math.PI / 30 / (1 - 0.25 / 9.2), j = p.get("launcher.inertia");
        launcher.speed += drive(launcher, ts, f0, ts * 0.25 / 9.2, 9.2) / j * dt;
        launcher.angle += launcher.speed * dt;
        windmill.step(dt);
        int slot = shots.size();
        if (slot >= 4 || windmill.angle < Math.toRadians(p.get("windmill.firstTurn") + 90 * slot)) return;
        Shot q = new Shot();
        q.slot = slot; q.t = time - Sim.INIT; q.wheel = launcher.speed * p.get("launcher.ticks") / (2 * Math.PI);
        q.speed = Math.max(0, launcher.speed) * radius * p.get("launcher.speedShare") * (1 + p.fresh("launcher.speedError"));
        q.side = Math.toRadians(p.fresh("launcher.sideError"));
        q.elevation = Math.toRadians(p.get("launcher.elevation"));
        double energy = 0.5 * p.get("launcher.ballMass") * q.speed * q.speed / p.get("launcher.shotLoss");
        launcher.speed = Math.sqrt(Math.max(0, launcher.speed * launcher.speed - 2 * energy / j));
        shots.add(q);
    }

    private void sample() {
        track.add(new double[] {x, z, yaw, left.angle * radius, right.angle * radius, intake.speed, launcher.angle, windmill.angle});
        // intake only turns for the picture
        double duty = intake.control(time);
        intake.speed = Double.isNaN(duty) ? 0 : duty;
        double v = Math.hypot(vx, vz) + Math.abs(turnRate) * 0.2;
        if (v > 0.01) stoppedAt = time - Sim.INIT;
    }

    /** AUTO is over: all power off, the robot rolls out. */
    void finish(double seconds) {
        for (Motor m : new Motor[] {left, right, intake, launcher}) m.cut();
        windmill.cut(); leftCorner.cut(); rightCorner.cut();
        advance(time + seconds);
    }
}
