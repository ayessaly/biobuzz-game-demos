package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.PIDFCoefficients;
import com.qualcomm.robotcore.util.ElapsedTime;
import com.qualcomm.robotcore.util.Range;

/*
 * FIRST Saudi Arabia FTC training, Lesson 08, second program.
 * Everything from StarterBot TeleOp, plus small automations:
 *   Left bumper = slow mode on / off
 *   Square      = swap front and rear for driving, on / off
 *   Triangle    = launch sequence; press again or drive to cancel
 *   Circle      = clear a jam: intake out, then in
 *   By itself   = the gamepad shakes 20 seconds before the end: PARK
 * Shortened from goBILDA's StarterBot example (licence at the end).
 */
@TeleOp(name = "StarterBot TeleOp Plus", group = "Lesson 08")
public class StarterBotTeleOpPlus extends LinearOpMode {

    // MY BUTTONS. Want another button? Change it here only.
    boolean slowPressed()   { return gamepad1.leftBumperWasPressed(); }
    boolean swapPressed()   { return gamepad1.squareWasPressed(); }
    boolean launchPressed() { return gamepad1.triangleWasPressed(); }
    boolean unjamPressed()  { return gamepad1.circleWasPressed(); }

    // MY NUMBERS. Starting values, tune them on your robot.
    static final double LAUNCH_SPEED = 1250; // copy your tuned value
    static final double FEED_MARGIN  = 50;
    static final double DRIVE_POWER  = 0.6;
    static final double SLOW_POWER   = 0.3;
    static final double SPIN_LIMIT   = 3.0;  // seconds, then give up
    static final double FEED_TIME    = 4.0;  // seconds for 4 POLLEN
    static final double PARK_ALERT   = 100;  // seconds after PLAY

    // MY MEMORY. What the program remembers between two presses.
    enum Step { WAIT, SPIN_UP, FEED }
    Step step = Step.WAIT;
    boolean slow = false;
    boolean swapped = false;
    ElapsedTime timer = new ElapsedTime();   // time in this step
    ElapsedTime match = new ElapsedTime();   // time since PLAY
    double jamStart = -10;
    boolean warned = false;

    @Override
    public void runOpMode() {
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        DcMotor intake     = hardwareMap.get(DcMotor.class, "intake");
        DcMotorEx launcher = hardwareMap.get(DcMotorEx.class, "launcher");
        CRServo leftCorner  = hardwareMap.get(CRServo.class, "left_intake_servo");
        CRServo rightCorner = hardwareMap.get(CRServo.class, "right_intake_servo");
        CRServo windmill    = hardwareMap.get(CRServo.class, "windmill");

        rightDrive.setDirection(DcMotorSimple.Direction.REVERSE);
        rightCorner.setDirection(DcMotorSimple.Direction.REVERSE);
        windmill.setDirection(DcMotorSimple.Direction.REVERSE);

        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        intake.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setPIDFCoefficients(DcMotor.RunMode.RUN_USING_ENCODER,
            new PIDFCoefficients(40, 0, 0, 12.5));

        telemetry.addData("Status", "Ready. Nobody behind the robot?");
        telemetry.update();
        waitForStart();
        gamepad1.resetEdgeDetection();   // forget presses made before PLAY
        match.reset();

        while (opModeIsActive()) {
            // TOGGLES. One press on, next press off.
            if (slowPressed()) slow = !slow;
            if (swapPressed()) swapped = !swapped;

            // DRIVE.
            double drive = -gamepad1.left_stick_y;
            double turn  =  gamepad1.right_stick_x;
            boolean moving = Math.abs(drive) > 0.2 || Math.abs(turn) > 0.2;
            if (swapped) drive = -drive;
            double power = slow ? SLOW_POWER : DRIVE_POWER;
            leftDrive.setPower(Range.clip(drive + turn, -1, 1) * power);
            rightDrive.setPower(Range.clip(drive - turn, -1, 1) * power);

            // SEQUENCE. One press starts it, conditions move it on.
            double speed = launcher.getVelocity();
            boolean ready = speed > LAUNCH_SPEED - FEED_MARGIN;

            if (launchPressed()) {
                step = (step == Step.WAIT) ? Step.SPIN_UP : Step.WAIT;
                timer.reset();
            }
            if (moving || gamepad1.right_bumper) step = Step.WAIT;

            if (step == Step.SPIN_UP && ready) {
                step = Step.FEED;
                timer.reset();
            }
            if (step == Step.SPIN_UP && timer.seconds() > SPIN_LIMIT) step = Step.WAIT;
            if (step == Step.FEED && timer.seconds() > FEED_TIME) step = Step.WAIT;

            // LAUNCHER. Bumper held OR sequence running.
            boolean launch = gamepad1.right_bumper || step != Step.WAIT;
            boolean feed = launch && ready;
            launcher.setVelocity(launch ? LAUNCH_SPEED : 0);
            windmill.setPower(feed ? 1 : 0);

            // INTAKE.
            double collect = gamepad1.right_trigger - gamepad1.left_trigger;
            if (feed) collect += 0.5;

            // UNJAM. One press: 0.3 s out, then 0.5 s in.
            if (unjamPressed()) jamStart = match.seconds();
            double jam = match.seconds() - jamStart;
            if (jam < 0.3) collect = -1;
            else if (jam < 0.8) collect = 1;

            // PARK ALERT. No button: the clock starts it, once.
            if (match.seconds() > PARK_ALERT && !warned) {
                gamepad1.rumble(1000);
                warned = true;
            }

            collect = Range.clip(collect, -1, 1);
            intake.setPower(collect);
            leftCorner.setPower(collect);
            rightCorner.setPower(collect);

            if (warned) telemetry.addData("TIME", "PARK NOW");
            telemetry.addData("Slow mode", slow ? "ON" : "off");
            telemetry.addData("Front and rear", swapped ? "SWAPPED" : "normal");
            telemetry.addData("Sequence", step);
            telemetry.addData("Launcher", "%.0f of %.0f", speed, LAUNCH_SPEED);
            telemetry.update();
        }
    }
}

/* The goBILDA example this program is based on has this licence:
 *   MIT License
 *   Copyright (c) [2026] [Base 10 Assets, LLC]
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:

 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.

 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 */
