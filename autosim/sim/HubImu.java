package sim;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.AngularVelocity;
import org.firstinspires.ftc.robotcore.external.navigation.YawPitchRollAngles;

/**
 * The heading sensor in the Control Hub. The hub stands on the outside of the right tower: logo to the RIGHT, USB ports UP.
 * If the program states another mounting, the heading comes out wrong here too.
 */
final class HubImu implements IMU {
    static final RevHubOrientationOnRobot REAL = new RevHubOrientationOnRobot(
        RevHubOrientationOnRobot.LogoFacingDirection.RIGHT, RevHubOrientationOnRobot.UsbFacingDirection.UP);
    private final Params p;
    private final Robot robot;
    private RevHubOrientationOnRobot stated = new RevHubOrientationOnRobot(
        RevHubOrientationOnRobot.LogoFacingDirection.UP, RevHubOrientationOnRobot.UsbFacingDirection.FORWARD);
    private double zero;

    HubImu(Robot robot, Params p) { this.robot = robot; this.p = p; }

    // Robot frame of the SDK: x right, y front, z up.
    private static double[] vector(String d) {
        switch (d) {
            case "UP": return new double[] {0, 0, 1};
            case "DOWN": return new double[] {0, 0, -1};
            case "FORWARD": return new double[] {0, 1, 0};
            case "BACKWARD": return new double[] {0, -1, 0};
            case "RIGHT": return new double[] {1, 0, 0};
            default: return new double[] {-1, 0, 0};
        }
    }
    /** Columns: hub axes (x to the I2C side, y to the USB side, z out of the logo) in the robot frame. */
    private static double[][] axes(RevHubOrientationOnRobot o) {
        double[] z = vector(o.logo.name()), y = vector(o.usb.name());
        double[] x = {y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]};
        return new double[][] {{x[0], y[0], z[0]}, {x[1], y[1], z[1]}, {x[2], y[2], z[2]}};
    }
    private static double[][] times(double[][] a, double[][] b, boolean turnB) {
        double[][] r = new double[3][3];
        for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) for (int k = 0; k < 3; k++) r[i][j] += a[i][k] * (turnB ? b[j][k] : b[k][j]);
        return r;
    }
    /** Yaw, pitch, roll in radians as worked out from the stated mounting (order Z, X, Y). */
    private double[] angles() {
        double turned = robot.yaw - robot.startYaw;
        double a = turned * (1 + p.get("hub.imuScale")) + Math.toRadians(p.get("hub.imuDrift")) * Sim.now();
        double c = Math.cos(a), s = Math.sin(a);
        double[][] hub = times(new double[][] {{c, -s, 0}, {s, c, 0}, {0, 0, 1}}, axes(REAL), false);
        double[][] r = times(hub, axes(stated), true);
        return new double[] {Math.atan2(-r[0][1], r[1][1]), Math.asin(Math.max(-1, Math.min(1, r[2][1]))), Math.atan2(-r[2][0], r[2][2])};
    }
    @Override public boolean initialize(Parameters parameters) { Sim.spend(0.1); stated = parameters.orientation; zero = 0; return true; }
    @Override public void resetYaw() { Sim.spend(p.get("hub.imuTime")); zero = angles()[0]; }
    @Override public YawPitchRollAngles getRobotYawPitchRollAngles() {
        Sim.spend(p.get("hub.imuTime"));
        double[] a = angles();
        double yaw = AngleUnit.normalizeRadians(a[0] - zero);
        return new YawPitchRollAngles(AngleUnit.RADIANS, yaw, a[1], a[2], (long) (Sim.now() * 1e9));
    }
    @Override public AngularVelocity getRobotAngularVelocity(AngleUnit u) {
        Sim.spend(p.get("hub.imuTime"));
        double[][] m = axes(REAL), s = axes(stated);
        double[] v = new double[3];
        for (int i = 0; i < 3; i++) for (int k = 0; k < 3; k++) v[i] += s[i][k] * m[2][k] * robot.turnRate;
        return new AngularVelocity(u, (float) u.fromRadians(v[0]), (float) u.fromRadians(v[1]), (float) u.fromRadians(v[2]), (long) (Sim.now() * 1e9));
    }
}
