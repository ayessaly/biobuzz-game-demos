package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/** The classic mistake: nobody reversed the right motor. The robot must spin on the spot. */
public class CheckForgotReverse extends LinearOpMode {
    @Override public void runOpMode() {
        DcMotor left = hardwareMap.get(DcMotor.class, "left_drive"), right = hardwareMap.get(DcMotor.class, "right_drive");
        waitForStart();
        left.setPower(0.3); right.setPower(0.3);
        sleep(1000);
        left.setPower(0); right.setPower(0);
    }
}
