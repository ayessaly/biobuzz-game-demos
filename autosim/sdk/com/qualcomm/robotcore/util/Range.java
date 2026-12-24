package com.qualcomm.robotcore.util;

public class Range {
    private Range() {}
    public static double clip(double v, double min, double max) { return v < min ? min : v > max ? max : v; }
    public static float clip(float v, float min, float max) { return v < min ? min : v > max ? max : v; }
    public static int clip(int v, int min, int max) { return v < min ? min : v > max ? max : v; }
    public static double scale(double n, double x1, double x2, double y1, double y2) { return (y2 - y1) / (x2 - x1) * (n - x1) + y1; }
}
