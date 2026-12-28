package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

/*
 * FIRST Saudi Arabia FTC training, Lesson 07.
 * StarterBot Test: hold ONE button, ONE part moves. Release it, the part stops.
 *   D-pad left   = left_drive          Square   = left_intake_servo
 *   D-pad right  = right_drive         Circle   = right_intake_servo
 *   D-pad up     = intake              Triangle = windmill
 *   Right bumper = launcher
 * WHEELS OFF THE TABLE. The powers are low starting values, not tuned values.
 * Names, ports and directions follow goBILDA's StarterBot example code.
 */
@TeleOp(name = "StarterBot Test", group = "Lesson 07")
public class StarterBotTest extends LinearOpMode {

    static final double DRIVE_POWER    = 0.3;
    static final double INTAKE_POWER   = 0.4;
    static final double LAUNCHER_POWER = 0.2;
    static final double SERVO_POWER    = 0.5;

    @Override
    public void runOpMode() {
        // 1. Find the 4 motors and 3 servos by their configuration names.
        DcMotor leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        DcMotor intake     = hardwareMap.get(DcMotor.class, "intake");
        DcMotor launcher   = hardwareMap.get(DcMotor.class, "launcher");
        CRServo leftIntakeServo  = hardwareMap.get(CRServo.class, "left_intake_servo");
        CRServo rightIntakeServo = hardwareMap.get(CRServo.class, "right_intake_servo");
        CRServo windmill         = hardwareMap.get(CRServo.class, "windmill");

        // 2. These three parts are mounted the other way round.
        rightDrive.setDirection(DcMotorSimple.Direction.REVERSE);
        rightIntakeServo.setDirection(DcMotorSimple.Direction.REVERSE);
        windmill.setDirection(DcMotorSimple.Direction.REVERSE);

        telemetry.addData("Status", "Wheels off the table? Press PLAY.");
        telemetry.update();
        waitForStart();

        while (opModeIsActive()) {
            // 3. Which button is held? Only the first match counts.
            String part = "none";
            if      (gamepad1.dpad_left)    part = "left_drive";
            else if (gamepad1.dpad_right)   part = "right_drive";
            else if (gamepad1.dpad_up)      part = "intake";
            else if (gamepad1.right_bumper) part = "launcher";
            else if (gamepad1.square)       part = "left_intake_servo";
            else if (gamepad1.circle)       part = "right_intake_servo";
            else if (gamepad1.triangle)     part = "windmill";

            // 4. Power for the chosen part, 0 for all the others.
            leftDrive.setPower(part.equals("left_drive") ? DRIVE_POWER : 0);
            rightDrive.setPower(part.equals("right_drive") ? DRIVE_POWER : 0);
            intake.setPower(part.equals("intake") ? INTAKE_POWER : 0);
            launcher.setPower(part.equals("launcher") ? LAUNCHER_POWER : 0);
            leftIntakeServo.setPower(part.equals("left_intake_servo") ? SERVO_POWER : 0);
            rightIntakeServo.setPower(part.equals("right_intake_servo") ? SERVO_POWER : 0);
            windmill.setPower(part.equals("windmill") ? SERVO_POWER : 0);

            // 5. Show the part and the encoder counts.
            telemetry.addData("Moving", part);
            telemetry.addData("Drive encoders", "left %d   right %d",
                leftDrive.getCurrentPosition(), rightDrive.getCurrentPosition());
            telemetry.addData("Other encoders", "intake %d   launcher %d",
                intake.getCurrentPosition(), launcher.getCurrentPosition());
            telemetry.update();
        }
    }
}
