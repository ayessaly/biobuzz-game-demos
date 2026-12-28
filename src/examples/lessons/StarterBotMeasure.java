package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.IMU;
import com.qualcomm.robotcore.util.ElapsedTime;
import com.qualcomm.robotcore.util.Range;

import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/*
 * FIRST Saudi Arabia FTC training, Lesson 09.
 * StarterBot Measure: press a button, the robot makes ONE measured move. Then measure it yourself.
 *   D-pad up   = 60 cm forward     D-pad left  = turn 90 degrees left
 *   D-pad down = 60 cm back        D-pad right = turn 90 degrees right
 *   Triangle   = 60 cm square with encoders and IMU
 * ROBOT ON THE FLOOR, 1.5 m free on every side. All numbers are starting values.
 */
@TeleOp(name = "StarterBot Measure", group = "Lesson 09")
public class StarterBotMeasure extends LinearOpMode {

    // ---- CHANGE THESE: how the hub is mounted, and your distance fix ----
    static final RevHubOrientationOnRobot.LogoFacingDirection LOGO =
            RevHubOrientationOnRobot.LogoFacingDirection.RIGHT;
    static final RevHubOrientationOnRobot.UsbFacingDirection USB =
            RevHubOrientationOnRobot.UsbFacingDirection.UP;
    static final double DISTANCE_FIX = 1.00;    // asked cm / measured cm

    // ---- The same for every StarterBot ----
    static final double TICKS_PER_CM = 537.7 / (9.6 * Math.PI); // 17.8 ticks per cm
    static final double DRIVE_POWER  = 0.5;
    static final double TURN_POWER   = 0.4;     // fastest turn
    static final double TURN_MIN     = 0.20;    // slowest power that still turns the robot
    static final double STEER        = 0.02;    // power per degree, keeps a drive straight

    DcMotorEx leftDrive, rightDrive;
    IMU imu;
    double target = 0;                          // the heading we want, in degrees

    @Override
    public void runOpMode() {
        setUpDrive();
        while (opModeInInit()) show("Turn the robot by hand");
        imu.resetYaw();

        while (opModeIsActive()) {
            target = heading();                 // start from where the robot points now
            if      (gamepad1.dpad_up)    drive(60);
            else if (gamepad1.dpad_down)  drive(-60);
            else if (gamepad1.dpad_left)  turnTo(target + 90);
            else if (gamepad1.dpad_right) turnTo(target - 90);
            else if (gamepad1.triangle)   square();
            show("Ready");
        }
    }

    void square() {
        for (int side = 1; side <= 4 && opModeIsActive(); side++) {
            drive(60);
            turnTo(target - 90);
        }
    }

    void setUpDrive() {
        leftDrive  = hardwareMap.get(DcMotorEx.class, "left_drive");
        rightDrive = hardwareMap.get(DcMotorEx.class, "right_drive");
        imu        = hardwareMap.get(IMU.class, "imu");
        leftDrive.setDirection(DcMotor.Direction.FORWARD);
        rightDrive.setDirection(DcMotor.Direction.REVERSE);
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        leftDrive.setPositionPIDFCoefficients(5);    // slow down early, before the target
        rightDrive.setPositionPIDFCoefficients(5);
        leftDrive.setTargetPositionTolerance(15);    // 15 ticks is about 8 mm
        rightDrive.setTargetPositionTolerance(15);
        imu.initialize(new IMU.Parameters(new RevHubOrientationOnRobot(LOGO, USB)));
    }

    // Drive straight by encoder, and keep the heading. Minus = backwards.
    void drive(double cm) {
        int ticks = (int) (cm * TICKS_PER_CM * DISTANCE_FIX);
        leftDrive.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        rightDrive.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        leftDrive.setTargetPosition(ticks);
        rightDrive.setTargetPosition(ticks);
        leftDrive.setMode(DcMotor.RunMode.RUN_TO_POSITION);
        rightDrive.setMode(DcMotor.RunMode.RUN_TO_POSITION);
        ElapsedTime timer = new ElapsedTime();
        ElapsedTime good = new ElapsedTime();
        // Finished when both wheels have been on target for 0.2 s.
        while (opModeIsActive() && timer.seconds() < 6 && good.seconds() < 0.2) {
            double steer = Range.clip(error() * STEER, -0.2, 0.2) * Math.signum(cm);
            leftDrive.setPower(DRIVE_POWER - steer);
            rightDrive.setPower(DRIVE_POWER + steer);
            if (leftDrive.isBusy() || rightDrive.isBusy()) good.reset();
            show("Drive " + cm + " cm");
        }
        stopDriving();
    }

    // Turn on the spot until the IMU shows this heading. Left is plus, right is minus.
    void turnTo(double degrees) {
        target = degrees;
        leftDrive.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        rightDrive.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        ElapsedTime timer = new ElapsedTime();
        ElapsedTime good = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < 3 && good.seconds() < 0.2) {
            double power = 0;
            if (Math.abs(error()) > 2) {
                power = Range.clip(Math.abs(error()) * 0.01, TURN_MIN, TURN_POWER);
                if (error() < 0) power = -power;
                good.reset();
            }
            leftDrive.setPower(-power);
            rightDrive.setPower(power);
            show("Turn to " + degrees);
        }
        stopDriving();
    }

    double heading() { return imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES); }

    double error() { return AngleUnit.normalizeDegrees(target - heading()); }

    void stopDriving() {
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(200);
    }

    void show(String step) {
        telemetry.addData("Step", step);
        telemetry.addData("Heading", "%.1f", heading());
        telemetry.addData("Encoders", "left %d   right %d",
                leftDrive.getCurrentPosition(), rightDrive.getCurrentPosition());
        telemetry.update();
    }
}
