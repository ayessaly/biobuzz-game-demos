package sim;

import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.PIDFCoefficients;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.CurrentUnit;

/** One motor port with its encoder and the speed control inside the hub. */
final class Motor implements DcMotorEx {
    final String name;
    private final int port;
    /** Turns "FORWARD" of the program into the working direction of the mechanism (+1 or -1). */
    private final int mount;
    private final double ticksPerRadian, maxTicks;
    private final Params p;

    // set by the program
    private Direction direction = Direction.FORWARD;
    private RunMode mode = RunMode.RUN_WITHOUT_ENCODER;
    private ZeroPowerBehavior zero = ZeroPowerBehavior.BRAKE;
    private double power, targetSpeed;
    private boolean bySpeed, enabled = true;
    private int target, tolerance;
    private PIDFCoefficients velocity;
    private double positionP;

    // physical, in working direction
    double angle, speed, torque, current;
    private double offset, integral, lastError, duty;
    private double nextLoop;
    private final double[] history = new double[6]; // encoder counts, one every 10 ms
    private int head;
    private double nextSample;

    Motor(String name, int port, int mount, double ticksPerTurn, double maxTicks, Params p) {
        this.name = name; this.port = port; this.mount = mount; this.p = p; this.maxTicks = maxTicks;
        ticksPerRadian = ticksPerTurn / (2 * Math.PI);
        velocity = new PIDFCoefficients(p.get("hub.velocityP"), p.get("hub.velocityI"), 0, 0);
        positionP = p.get("hub.positionP");
        tolerance = (int) p.get("hub.busyTolerance");
    }

    private void call() { Sim.spend(p.get("hub.callTime")); }
    /** +1 when positive power drives the mechanism in its working direction. */
    private int sign() { return direction == Direction.FORWARD ? mount : -mount; }
    /** Encoder counts in the working direction. */
    private double counts() { return Math.floor(angle * ticksPerRadian) - offset; }
    /** Speed over the last 50 ms in steps of 20 ticks/s, as the hub reports it. */
    private double measured() { return (history[head] - history[(head + 1) % history.length]) / 0.05; }

    /** Runs inside the hub: which share of the battery voltage the motor gets. NaN = not driven at all. */
    double control(double now) {
        if (now >= nextSample) { nextSample += 0.01; head = (head + 1) % history.length; history[head] = Math.floor(angle * ticksPerRadian); }
        if (!enabled) return Double.NaN;
        if (mode == RunMode.STOP_AND_RESET_ENCODER) return 0;
        boolean idle = bySpeed ? targetSpeed == 0 : power == 0;
        if (idle && mode != RunMode.RUN_TO_POSITION) { integral = 0; return zero == ZeroPowerBehavior.FLOAT ? Double.NaN : 0; }
        if (mode == RunMode.RUN_WITHOUT_ENCODER && !bySpeed) return power * sign();
        if (now >= nextLoop) {
            double period = p.get("hub.loop");
            nextLoop = now + period;
            double limit = bySpeed ? Math.abs(targetSpeed) : Math.abs(power) * maxTicks;
            double want = mode == RunMode.RUN_TO_POSITION
                ? Math.max(-limit, Math.min(limit, positionP * (target * sign() - counts())))
                : (bySpeed ? targetSpeed : power * maxTicks) * sign();
            double error = want - measured();
            double sum = integral + error;
            double out = velocity.f * want + velocity.p * error + velocity.i * sum + velocity.d * (error - lastError);
            if (Math.abs(out) < 32767) integral = sum; // no wind-up while the motor already gets everything
            lastError = error;
            duty = Math.max(-1, Math.min(1, out / 32767));
        }
        return duty;
    }

    @Override public void setDirection(Direction d) { direction = d; }
    @Override public Direction getDirection() { return direction; }
    @Override public void setPower(double v) {
        v = Math.max(-1, Math.min(1, v));
        if (v != power || bySpeed) call(); // the SDK does not send the same power twice
        power = v; bySpeed = false;
    }
    @Override public double getPower() { return power; }
    @Override public int getPortNumber() { return port; }
    @Override public void setZeroPowerBehavior(ZeroPowerBehavior z) { if (z != zero) call(); zero = z; }
    @Override public ZeroPowerBehavior getZeroPowerBehavior() { return zero; }
    @Override public void setTargetPosition(int position) { if (position != target || !targetSet) call(); target = position; targetSet = true; }
    private boolean targetSet;
    @Override public int getTargetPosition() { return target; }
    @Override public boolean isBusy() { call(); return mode == RunMode.RUN_TO_POSITION && Math.abs(target * sign() - counts()) > tolerance; }
    @Override public int getCurrentPosition() { call(); return (int) (counts() * sign()); }
    @Override public void setMode(RunMode m) {
        if (m == mode && m != RunMode.STOP_AND_RESET_ENCODER) return;
        call();
        if (m == RunMode.RUN_TO_POSITION && !targetSet) throw new IllegalStateException("Failed to enable motor: you must set a target position before switching to RUN_TO_POSITION mode");
        if (m == RunMode.STOP_AND_RESET_ENCODER) { offset = Math.floor(angle * ticksPerRadian); power = 0; bySpeed = false; }
        mode = m; integral = 0; lastError = 0; nextLoop = 0;
    }
    @Override public RunMode getMode() { return mode; }
    @Override public void setMotorEnable() { call(); enabled = true; }
    @Override public void setMotorDisable() { call(); enabled = false; }
    @Override public boolean isMotorEnabled() { return enabled; }
    @Override public void setVelocity(double ticksPerSecond) {
        if (mode != RunMode.RUN_USING_ENCODER && mode != RunMode.RUN_TO_POSITION) setMode(RunMode.RUN_USING_ENCODER);
        if (!bySpeed || ticksPerSecond != targetSpeed) call();
        bySpeed = true; targetSpeed = ticksPerSecond;
    }
    @Override public void setVelocity(double rate, AngleUnit unit) { setVelocity(unit.toRadians(rate) * ticksPerRadian); }
    @Override public double getVelocity() { call(); return measured() * sign(); }
    @Override public double getVelocity(AngleUnit unit) { return unit.fromRadians(getVelocity() / ticksPerRadian); }
    @Override public void setPIDFCoefficients(RunMode m, PIDFCoefficients c) {
        call();
        if (m == RunMode.RUN_USING_ENCODER) velocity = new PIDFCoefficients(c);
        else if (m == RunMode.RUN_TO_POSITION) positionP = c.p;
        else throw new IllegalArgumentException("PIDF has no meaning in " + m);
    }
    @Override public void setVelocityPIDFCoefficients(double kp, double ki, double kd, double kf) { setPIDFCoefficients(RunMode.RUN_USING_ENCODER, new PIDFCoefficients(kp, ki, kd, kf)); }
    @Override public void setPositionPIDFCoefficients(double kp) { setPIDFCoefficients(RunMode.RUN_TO_POSITION, new PIDFCoefficients(kp, 0, 0, 0)); }
    @Override public PIDFCoefficients getPIDFCoefficients(RunMode m) { call(); return m == RunMode.RUN_TO_POSITION ? new PIDFCoefficients(positionP, 0, 0, 0) : new PIDFCoefficients(velocity); }
    @Override public void setTargetPositionTolerance(int t) { tolerance = t; }
    @Override public int getTargetPositionTolerance() { return tolerance; }
    @Override public double getCurrent(CurrentUnit u) { call(); return Math.abs(current) * (u == CurrentUnit.AMPS ? 1 : 1000); }
    /** Everything off, as the hub does when AUTO ends. */
    void cut() { mode = RunMode.RUN_WITHOUT_ENCODER; power = 0; bySpeed = false; targetSpeed = 0; }
}
