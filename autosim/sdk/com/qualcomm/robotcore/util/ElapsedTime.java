package com.qualcomm.robotcore.util;

import sim.Sim;

public class ElapsedTime {
    public enum Resolution { SECONDS, MILLISECONDS }
    private double start;
    private final Resolution resolution;
    public ElapsedTime() { this(Resolution.SECONDS); }
    public ElapsedTime(Resolution resolution) { this.resolution = resolution; reset(); }
    public void reset() { start = Sim.now(); }
    /** Looking at the clock takes a moment, so a loop that only waits for time still ends. */
    public double seconds() { Sim.spend(Sim.LOOK); return Sim.now() - start; }
    public double milliseconds() { return seconds() * 1000; }
    public long nanoseconds() { return (long) (seconds() * 1e9); }
    public double time() { return resolution == Resolution.SECONDS ? seconds() : milliseconds(); }
    public double startTime() { return resolution == Resolution.SECONDS ? start : start * 1000; }
    public Resolution getResolution() { return resolution; }
    @Override public String toString() { return String.format("%1.4f %s", time(), resolution == Resolution.SECONDS ? "seconds" : "milliseconds"); }
}
