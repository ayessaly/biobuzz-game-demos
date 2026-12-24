package sim;

import com.qualcomm.robotcore.hardware.CRServo;

/** Continuous rotation servo: speed follows power. */
final class Servo360 implements CRServo {
    private final int port, mount;
    private final double full; // rad/s
    private final Params p;
    private Direction direction = Direction.FORWARD;
    private double power;
    double angle, speed;

    Servo360(int port, int mount, double rpm, Params p) { this.port = port; this.mount = mount; this.p = p; full = rpm * Math.PI / 30; }

    void step(double dt) {
        double want = power * full * (direction == Direction.FORWARD ? mount : -mount);
        speed += (want - speed) * Math.min(1, dt / p.get("windmill.response"));
        angle += speed * dt;
    }
    @Override public void setDirection(Direction d) { direction = d; }
    @Override public Direction getDirection() { return direction; }
    @Override public void setPower(double v) { v = Math.max(-1, Math.min(1, v)); if (v != power) Sim.spend(p.get("hub.callTime")); power = v; }
    @Override public double getPower() { return power; }
    @Override public int getPortNumber() { return port; }
    void cut() { power = 0; }
}
