package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/** Drives before START. */
public class CheckMovesInInit extends LinearOpMode {
    @Override public void runOpMode() {
        DcMotor left = hardwareMap.get(DcMotor.class, "left_drive"), right = hardwareMap.get(DcMotor.class, "right_drive");
        right.setDirection(DcMotor.Direction.REVERSE);
        left.setPower(0.3); right.setPower(0.3);
        waitForStart();
    }
}
