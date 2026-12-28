package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.util.Range;

/* Left stick up / down = drive, right stick left / right = turn, right trigger = intake. */
@TeleOp(name = "My TeleOp")
public class MyTeleOp extends LinearOpMode {

    static final double DRIVE_POWER = 0.6;

    @Override
    public void runOpMode() {
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        DcMotor intake     = hardwareMap.get(DcMotor.class, "intake");
        rightDrive.setDirection(DcMotor.Direction.REVERSE);
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        telemetry.addData("Status", "Ready");
        telemetry.update();
        waitForStart();

        while (opModeIsActive()) {
            double drive = -gamepad1.left_stick_y; // stick up is negative
            double turn  =  gamepad1.right_stick_x;
            leftDrive.setPower(Range.clip(drive + turn, -1, 1) * DRIVE_POWER);
            rightDrive.setPower(Range.clip(drive - turn, -1, 1) * DRIVE_POWER);
            intake.setPower(gamepad1.right_trigger);

            telemetry.addData("Drive", "%.2f", drive);
            telemetry.addData("Turn", "%.2f", turn);
            telemetry.update();
        }
    }
}
