package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/** A name that is not in the configuration. */
public class CheckWrongName extends LinearOpMode {
    @Override public void runOpMode() {
        DcMotor left = hardwareMap.get(DcMotor.class, "left_drive"), right = hardwareMap.get(DcMotor.class, "right_drive");
        hardwareMap.get(DcMotor.class, "leftDrive");
    }
}
