package org.firstinspires.ftc.robotcore.external.navigation;

public enum AngleUnit {
    DEGREES, RADIANS;
    public double toDegrees(double a) { return this == DEGREES ? a : Math.toDegrees(a); }
    public double toRadians(double a) { return this == RADIANS ? a : Math.toRadians(a); }
    public double fromDegrees(double a) { return this == DEGREES ? a : Math.toRadians(a); }
    public double fromRadians(double a) { return this == RADIANS ? a : Math.toDegrees(a); }
    public double fromUnit(AngleUnit them, double a) { return this == DEGREES ? them.toDegrees(a) : them.toRadians(a); }
    public static double normalizeDegrees(double d) { while (d >= 180) d -= 360; while (d < -180) d += 360; return d; }
    public static double normalizeRadians(double r) { while (r >= Math.PI) r -= 2 * Math.PI; while (r < -Math.PI) r += 2 * Math.PI; return r; }
}
