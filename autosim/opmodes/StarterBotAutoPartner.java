package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.IMU;
import com.qualcomm.robotcore.hardware.PIDFCoefficients;
import com.qualcomm.robotcore.util.ElapsedTime;
import com.qualcomm.robotcore.util.Range;

import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/*
 * FIRST Saudi Arabia FTC training, DRAFT for Lesson 09. Tested only in our simulator, not on a robot.
 * StarterBot Auto Partner (red): the second robot, for a partner that runs StarterBot Auto Park.
 * It waits until the partner has tipped the HIVE, launches 4 POLLEN into the other CELL and parks beside the partner.
 * Start: front bumper on the FAR wall (away from the audience), rear to the red HIVE, 5 cm clear of the FLOWER.
 * Launcher numbers and motor directions come from goBILDA's example code.
 */
@Autonomous(name = "StarterBot Auto Partner", group = "Lesson 09")
public class StarterBotAutoPartner extends LinearOpMode {

    static final double TICKS_PER_CM  = 537.7 / (9.6 * Math.PI); // 312 RPM motor, 96 mm wheel
    static final double DRIVE_POWER   = 0.5;
    static final double TURN_POWER    = 0.4;    // fastest turn
    static final double TURN_MIN      = 0.18;   // slowest power that still turns the robot
    static final double STEER         = 0.02;   // power per degree, keeps a drive straight
    static final double LAUNCH_SPEED  = 1250;   // ticks per second
    static final double LAUNCH_READY  = 1200;

    DcMotorEx leftDrive, rightDrive, launcher;
    CRServo windmill;
    IMU imu;
    double target = 0; // heading we want, degrees

    @Override
    public void runOpMode() {
        leftDrive  = hardwareMap.get(DcMotorEx.class, "left_drive");
        rightDrive = hardwareMap.get(DcMotorEx.class, "right_drive");
        launcher   = hardwareMap.get(DcMotorEx.class, "launcher");
        windmill   = hardwareMap.get(CRServo.class, "windmill");
        imu        = hardwareMap.get(IMU.class, "imu");

        rightDrive.setDirection(DcMotor.Direction.REVERSE);
        windmill.setDirection(CRServo.Direction.REVERSE);
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        leftDrive.setPositionPIDFCoefficients(5);   // slow down earlier than the default 10
        rightDrive.setPositionPIDFCoefficients(5);
        leftDrive.setTargetPositionTolerance(15);   // about 8 mm
        rightDrive.setTargetPositionTolerance(15);
        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setPIDFCoefficients(DcMotor.RunMode.RUN_USING_ENCODER, new PIDFCoefficients(40, 0, 0, 12.5));

        // The hub stands on the outside of the right tower: logo to the right, USB ports up.
        imu.initialize(new IMU.Parameters(new RevHubOrientationOnRobot(
                RevHubOrientationOnRobot.LogoFacingDirection.RIGHT,
                RevHubOrientationOnRobot.UsbFacingDirection.UP)));

        telemetry.addData("Status", "Ready. Press PLAY.");
        telemetry.update();
        waitForStart();
        imu.resetYaw();

        waitForPartner(8.0); // the far CELL is up only after the partner's TIP
        launchAll(5.0);
        drive(-25);         // back off the wall
        turnTo(90);         // left, towards the red wall
        drive(102);         // front into the far end of the LOADING ZONE
        show("Done");
    }

    // The wheel speeds up while we wait, so the first POLLEN can go at once.
    void waitForPartner(double seconds) {
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < seconds) {
            if (timer.seconds() > seconds - 2) launcher.setVelocity(LAUNCH_SPEED);
            show("Wait for the partner's TIP");
        }
    }

    // Feed only while the wheel is fast enough.
    void launchAll(double seconds) {
        launcher.setVelocity(LAUNCH_SPEED);
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < seconds) {
            windmill.setPower(launcher.getVelocity() > LAUNCH_READY ? 1 : 0);
            show("Launch");
        }
        windmill.setPower(0);
        launcher.setVelocity(0);
    }

    // Drive straight by encoder and keep the heading of the last turn. Positive = forward.
    void drive(double cm) {
        leftDrive.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        rightDrive.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        leftDrive.setTargetPosition((int) (cm * TICKS_PER_CM));
        rightDrive.setTargetPosition((int) (cm * TICKS_PER_CM));
        leftDrive.setMode(DcMotor.RunMode.RUN_TO_POSITION);
        rightDrive.setMode(DcMotor.RunMode.RUN_TO_POSITION);
        ElapsedTime timer = new ElapsedTime();
        do {
            // One side a little faster when the robot points the wrong way.
            double steer = Range.clip(error() * STEER, -0.2, 0.2) * Math.signum(cm);
            leftDrive.setPower(DRIVE_POWER - steer);
            rightDrive.setPower(DRIVE_POWER + steer);
            show("Drive " + cm + " cm");
        } while (opModeIsActive() && timer.seconds() < 6 && leftDrive.isBusy() && rightDrive.isBusy());
        stopDriving();
    }

    // Turn on the spot to a heading measured from the start. Left is positive.
    void turnTo(double degrees) {
        target = degrees;
        leftDrive.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        rightDrive.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        ElapsedTime timer = new ElapsedTime();
        ElapsedTime good = new ElapsedTime();
        // Finished when the heading has been right for 0.2 s, so rolling past the target does not count.
        while (opModeIsActive() && timer.seconds() < 3 && good.seconds() < 0.2) {
            double error = error();
            double power = 0;
            if (Math.abs(error) > 2) {
                power = Range.clip(Math.abs(error) * 0.01, TURN_MIN, TURN_POWER) * Math.signum(error);
                good.reset();
            }
            leftDrive.setPower(-power);
            rightDrive.setPower(power);
            show("Turn to " + degrees);
        }
        stopDriving();
    }

    double error() {
        return AngleUnit.normalizeDegrees(target - heading());
    }

    void stopDriving() {
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(200);
    }

    double heading() {
        return imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
    }

    void show(String step) {
        telemetry.addData("Step", step);
        telemetry.addData("Heading", "%.1f", heading());
        telemetry.update();
    }
}
