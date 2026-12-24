package com.qualcomm.robotcore.eventloop.opmode;

import sim.Sim;

public abstract class LinearOpMode extends OpMode {
    public abstract void runOpMode() throws InterruptedException;

    public void waitForStart() { Sim.waitForStart(); }
    public final void idle() { Sim.spend(Sim.IDLE); }
    public final void sleep(long milliseconds) { Sim.sleep(milliseconds / 1000.0); }
    public final boolean opModeIsActive() { boolean on = isStarted() && !isStopRequested(); if (on) idle(); return on; }
    public final boolean opModeInInit() { boolean on = !isStarted() && !isStopRequested(); if (on) idle(); return on; }
    public final boolean isStarted() { return Sim.started(); }
    public final boolean isStopRequested() { return Sim.stopRequested(); }

    @Override public final void init() {}
    @Override public final void init_loop() {}
    @Override public final void start() {}
    @Override public final void loop() {}
    @Override public final void stop() {}
}
