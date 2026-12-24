package org.firstinspires.ftc.robotcore.external.navigation;

public class YawPitchRollAngles {
    private final AngleUnit unit; private final double yaw, pitch, roll;
    public YawPitchRollAngles(AngleUnit unit, double yaw, double pitch, double roll, long acquisitionTime) { this.unit = unit; this.yaw = yaw; this.pitch = pitch; this.roll = roll; }
    public double getYaw(AngleUnit u) { return u.fromUnit(unit, yaw); }
    public double getPitch(AngleUnit u) { return u.fromUnit(unit, pitch); }
    public double getRoll(AngleUnit u) { return u.fromUnit(unit, roll); }
    public double getYaw() { return getYaw(AngleUnit.DEGREES); }
    public double getPitch() { return getPitch(AngleUnit.DEGREES); }
    public double getRoll() { return getRoll(AngleUnit.DEGREES); }
}
