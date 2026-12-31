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
 * FIRST Saudi Arabia FTC training, Lesson 09.
 * StarterBot Route, three levels:
 *   A = leave the wall     B = leave, then park     C = launch 4 POLLEN, leave, then park
 * Start: front bumper on the wall, rear to your own HIVE. RED: audience wall. BLUE: far wall.
 * The field looks the same from both starts, so red and blue use the same program.
 * All distances are starting values. Launcher numbers come from goBILDA's example code.
 */
@Autonomous(name = "StarterBot Route", group = "Lesson 09", preselectTeleOp = "StarterBot TeleOp")
public class StarterBotRoute extends LinearOpMode {

    // ---- CHANGE THESE: your level, your distances in cm ----
    static final char   LEVEL    = 'A';         // 'A', 'B' or 'C'
    static final double BACK     = 9;           // off the wall, just enough to turn
    static final double ACROSS   = 100;         // towards your own side wall
    static final double ALONG    = 200;         // along the side wall, past the FLOWER
    static final double INTO     = 5;           // into the LOADING ZONE

    // ---- COPY THESE: launcher speed from Lesson 08, the rest from StarterBotMeasure ----
    static final double LAUNCH_SPEED = 1250;    // ticks per second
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

    DcMotorEx leftDrive, rightDrive, launcher;
    CRServo windmill;
    IMU imu;
    double target = 0;                          // the heading we want, in degrees

    @Override
    public void runOpMode() {
        setUpDrive();
        if (LEVEL == 'C') setUpLauncher();
        while (opModeInInit()) show("Level " + LEVEL + ". Press PLAY.");
        imu.resetYaw();                         // the start direction is now 0

        if (LEVEL == 'C') launchAll(5.0);       // rear to the HIVE, 5 seconds
        if (LEVEL == 'A') {
            drive(-30);                         // LEAVE, then stay there
        } else {
            drive(-BACK);                       // LEAVE
            turnTo(-90);                        // right
            drive(ACROSS);
            turnTo(-180);                       // right again
            drive(ALONG);
            turnTo(-90);                        // left, front to the side wall
            drive(INTO);                        // PARK
        }
        while (opModeIsActive()) show("Done");
    }

    void setUpLauncher() {
        launcher = hardwareMap.get(DcMotorEx.class, "launcher");
        windmill = hardwareMap.get(CRServo.class, "windmill");
        windmill.setDirection(CRServo.Direction.REVERSE);
        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setPIDFCoefficients(DcMotor.RunMode.RUN_USING_ENCODER,
                new PIDFCoefficients(40, 0, 0, 12.5));
    }

    // Spin the wheel up, and feed only while it is fast enough.
    void launchAll(double seconds) {
        launcher.setVelocity(LAUNCH_SPEED);
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < seconds) {
            windmill.setPower(launcher.getVelocity() > LAUNCH_SPEED - 50 ? 1 : 0);
            show("Launch");
        }
        windmill.setPower(0);
        launcher.setVelocity(0);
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
