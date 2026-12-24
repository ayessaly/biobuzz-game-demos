package org.firstinspires.ftc.robotcore.external.navigation;

public enum DistanceUnit {
    METER(1000), CM(10), MM(1), INCH(25.4);
    public static final double mmPerInch = 25.4;
    private final double mm;
    DistanceUnit(double mm) { this.mm = mm; }
    public double toMm(double v) { return v * mm; }
    public double toCm(double v) { return v * mm / 10; }
    public double toMeters(double v) { return v * mm / 1000; }
    public double toInches(double v) { return v * mm / 25.4; }
    public double fromUnit(DistanceUnit them, double v) { return v * them.mm / mm; }
}
