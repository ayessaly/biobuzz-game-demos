package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.util.Range;

/*
 * FIRST Saudi Arabia FTC training, Lesson 06.
 * StarterBot Drive: drive the goBILDA StarterBot base with gamepad 1.
 *   Left stick up / down     = drive forward / backward
 *   Right stick left / right = turn
 * Configuration "StarterBot" (Lesson 05 / 06):
 *   left_drive  = Control Hub MOTOR 0 (+ ENCODER 0), goBILDA 5202/3/4 series
 *   right_drive = Control Hub MOTOR 1 (+ ENCODER 1), goBILDA 5202/3/4 series
 */
@TeleOp(name = "StarterBot Drive", group = "Lesson 06")
public class StarterBotDrive extends LinearOpMode {

    // Top speed: 0.6 for first practice, 1.0 when drivers are confident.
    static final double MAX_POWER = 0.6;

    @Override
    public void runOpMode() {
        // 1. Find the motors by their configuration names (case sensitive).
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");

        // 2. The motors are mirrored, so one side is reversed.
        //    Robot spins? Change one line. Drives backwards? Change both.
        leftDrive.setDirection(DcMotor.Direction.FORWARD);
        rightDrive.setDirection(DcMotor.Direction.REVERSE);

        // 3. Stop quickly when the stick is released.
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        telemetry.addData("Status", "Ready. Press PLAY.");
        telemetry.update();

        // 4. Wait for the driver to press PLAY on the Driver Hub.
        waitForStart();

        // 5. Repeat until STOP is pressed.
        while (opModeIsActive()) {
            double drive = -gamepad1.left_stick_y;  // stick up is negative
            double turn  =  gamepad1.right_stick_x; // right stick turns

            double leftPower  = Range.clip(drive + turn, -1.0, 1.0) * MAX_POWER;
            double rightPower = Range.clip(drive - turn, -1.0, 1.0) * MAX_POWER;

            leftDrive.setPower(leftPower);
            rightDrive.setPower(rightPower);

            telemetry.addData("Left power",  "%.2f", leftPower);
            telemetry.addData("Right power", "%.2f", rightPower);
            telemetry.addData("Encoders", "left %d   right %d",
                leftDrive.getCurrentPosition(), rightDrive.getCurrentPosition());
            telemetry.update();
        }
    }
}
