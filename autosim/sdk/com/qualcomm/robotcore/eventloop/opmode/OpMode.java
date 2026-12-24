package com.qualcomm.robotcore.eventloop.opmode;

import com.qualcomm.robotcore.hardware.Gamepad;
import com.qualcomm.robotcore.hardware.HardwareMap;
import org.firstinspires.ftc.robotcore.external.Telemetry;
import sim.Sim;

/** Stand-in for the FTC SDK class: same methods, but time and hardware come from the simulator. */
public abstract class OpMode {
    public HardwareMap hardwareMap;
    public Telemetry telemetry;
    public Gamepad gamepad1 = new Gamepad(), gamepad2 = new Gamepad();
    public volatile double time;
    private double zero = Sim.now();

    public abstract void init();
    public void init_loop() {}
    public void start() {}
    public abstract void loop();
    public void stop() {}
    public final void requestOpModeStop() { throw new Sim.Stopped(); }
    public final void terminateOpModeNow() { throw new Sim.Stopped(); }
    public double getRuntime() { return Sim.now() - zero; }
    public void resetRuntime() { zero = Sim.now(); }
    public void updateTelemetry(Telemetry t) { t.update(); }
}
