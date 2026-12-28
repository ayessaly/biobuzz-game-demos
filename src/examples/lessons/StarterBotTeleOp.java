package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.PIDFCoefficients;
import com.qualcomm.robotcore.util.Range;

/*
 * FIRST Saudi Arabia FTC training, Lesson 08. Gamepad 1:
 *   Left stick up / down  = drive      Right trigger = intake in
 *   Right stick left / right = turn    Left trigger  = intake out
 *   Right bumper, HELD = launch (the windmill feeds by itself)
 * Shortened from goBILDA's StarterBot example (licence at the end).
 */
@TeleOp(name = "StarterBot TeleOp", group = "Lesson 08")
public class StarterBotTeleOp extends LinearOpMode {

    // Starting values. Tune LAUNCH_SPEED first, 50 at a time.
    static final double LAUNCH_SPEED = 1250; // encoder ticks per second
    static final double FEED_MARGIN  = 50;   // feed above 1250 - 50 = 1200
    static final double DRIVE_POWER  = 0.6;  // 1.0 = full speed

    @Override
    public void runOpMode() {
        // PART 1: NAMES. The same 7 names as in the configuration.
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        DcMotor intake     = hardwareMap.get(DcMotor.class, "intake");
        DcMotorEx launcher = hardwareMap.get(DcMotorEx.class, "launcher");
        CRServo leftCorner  = hardwareMap.get(CRServo.class, "left_intake_servo");
        CRServo rightCorner = hardwareMap.get(CRServo.class, "right_intake_servo");
        CRServo windmill    = hardwareMap.get(CRServo.class, "windmill");

        // These parts are mounted the other way round (Lesson 07).
        rightDrive.setDirection(DcMotorSimple.Direction.REVERSE);
        rightCorner.setDirection(DcMotorSimple.Direction.REVERSE);
        windmill.setDirection(DcMotorSimple.Direction.REVERSE);

        // Stop quickly when the driver lets go.
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        intake.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        // The launcher holds a SPEED. The four numbers are goBILDA's.
        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setPIDFCoefficients(DcMotor.RunMode.RUN_USING_ENCODER,
            new PIDFCoefficients(40, 0, 0, 12.5));

        telemetry.addData("Status", "Ready. Nobody behind the robot?");
        telemetry.update();
        waitForStart();

        while (opModeIsActive()) {
            // PART 2: DRIVE. Left stick drives, right stick turns.
            double drive = -gamepad1.left_stick_y;  // stick up is negative
            double turn  =  gamepad1.right_stick_x;
            leftDrive.setPower(Range.clip(drive + turn, -1, 1) * DRIVE_POWER);
            rightDrive.setPower(Range.clip(drive - turn, -1, 1) * DRIVE_POWER);

            // PART 3: INTAKE. Right trigger in, left trigger out.
            double collect = gamepad1.right_trigger - gamepad1.left_trigger;

            // PART 4: LAUNCHER. Hold the bumper. Feed only at full speed.
            boolean launch = gamepad1.right_bumper;
            double speed = launcher.getVelocity();
            boolean feed = launch && speed > LAUNCH_SPEED - FEED_MARGIN;

            launcher.setVelocity(launch ? LAUNCH_SPEED : 0);
            windmill.setPower(feed ? 1 : 0);
            if (feed) collect += 0.5;   // helps a stuck POLLEN move on

            collect = Range.clip(collect, -1, 1);
            intake.setPower(collect);
            leftCorner.setPower(collect);
            rightCorner.setPower(collect);

            telemetry.addData("Launcher", "%.0f of %.0f", speed, LAUNCH_SPEED);
            telemetry.addData("Feeding", feed ? "YES" : "no");
            telemetry.addData("Intake", "%.2f", collect);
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
