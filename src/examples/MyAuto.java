package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "My Auto")
public class MyAuto extends LinearOpMode {

    @Override
    public void runOpMode() {
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        rightDrive.setDirection(DcMotor.Direction.REVERSE);
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        telemetry.addData("Status", "Ready");
        telemetry.update();
        waitForStart();

        // The front bumper starts on the wall: drive backwards first.
        leftDrive.setPower(-0.5);
        rightDrive.setPower(-0.5);
        sleep(700);

        // Turn right for half a second.
        leftDrive.setPower(0.4);
        rightDrive.setPower(-0.4);
        sleep(500);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
        telemetry.addData("Status", "Done");
        telemetry.update();
        sleep(1000);
    }
}
