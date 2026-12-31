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
 * FIRST Saudi Arabia FTC training, Lesson 10.
 * StarterBot Partner: AUTO for the SECOND robot of an alliance. The first robot runs StarterBot Route, level C.
 *   A = leave the wall     B = leave, then park
 *   C = wait for the partner's TIP, launch 4 POLLEN into the CELL that is now up, leave, then park
 *   D = like C, but collect 4 more POLLEN from the FLOWER beside you, launch them for a second TIP, then park
 *       Use D only if your robot empties a real FLOWER in 5 seconds, 5 times out of 5. We could not test that.
 * Start: the wall OPPOSITE the first robot, front bumper on the wall, rear to your own HIVE, not touching the FLOWER.
 * Red and blue use the same program. All distances are starting values, tested only in our simulator.
 */
@Autonomous(name = "StarterBot Partner", group = "Lesson 10", preselectTeleOp = "StarterBot TeleOp")
public class StarterBotPartner extends LinearOpMode {

    // ---- CHANGE THESE: your level, your distances in cm ----
    static final char   LEVEL    = 'A';         // 'A', 'B', 'C' or 'D'
    static final double WAIT     = 8;           // seconds until the first robot has tipped the HIVE
    static final double BACK     = 25;          // off the wall, in line with the LOADING ZONE
    static final double ACROSS   = 112;         // to the side wall, into the LOADING ZONE

    // ---- Level D only ----
    static final double WAIT_D       = 5.5;     // a shorter wait: the first robot must be quick
    static final double TO_FLOWER    = 33;      // sideways, until the FLOWER is straight ahead
    static final double PICK         = 4;       // seconds for 4 POLLEN
    static final double AIM          = 10;      // degrees: rear to the HIVE again
    static final double FASTER       = 50;      // more launcher speed from that spot, ticks per second
    static final double ACROSS_D     = 80;      // to the side wall from there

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
    DcMotor intake;
    CRServo windmill, leftCorner, rightCorner;
    IMU imu;
    double target = 0;                          // the heading we want, in degrees
    double drivePower = DRIVE_POWER;

    @Override
    public void runOpMode() {
        setUpDrive();
        if (LEVEL >= 'C') setUpLauncher();
        while (opModeInInit()) show("Level " + LEVEL + ". Press PLAY.");
        imu.resetYaw();                         // the start direction is now 0

        if (LEVEL == 'C') {
            waitForTip(WAIT);                   // the CELL on our side comes up after the TIP
            launchAll(LAUNCH_SPEED, 5.0);       // rear to the HIVE, 5 seconds
        }
        if (LEVEL == 'D') {
            drivePower = 0.7;
            waitForTip(WAIT_D);
            launchAll(LAUNCH_SPEED, 2.4);
            collectFromFlower();
            launchAll(LAUNCH_SPEED + FASTER, 2.4);            // POLLEN 5 to 8: the second TIP
        }
        drive(-BACK, 6);                        // LEAVE
        if (LEVEL != 'A') {
            turnTo(90);                         // left, front to the side wall
            drive(LEVEL == 'D' ? ACROSS_D : ACROSS, 6);   // PARK
        }
        while (opModeIsActive()) show("Done");
    }

    void setUpLauncher() {
        launcher = hardwareMap.get(DcMotorEx.class, "launcher");
        windmill = hardwareMap.get(CRServo.class, "windmill");
        windmill.setDirection(CRServo.Direction.REVERSE);
        if (LEVEL == 'D') {
            intake      = hardwareMap.get(DcMotor.class, "intake");
            leftCorner  = hardwareMap.get(CRServo.class, "left_intake_servo");
            rightCorner = hardwareMap.get(CRServo.class, "right_intake_servo");
            rightCorner.setDirection(CRServo.Direction.REVERSE);
        }
        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setPIDFCoefficients(DcMotor.RunMode.RUN_USING_ENCODER,
                new PIDFCoefficients(40, 0, 0, 12.5));
    }

    // From the launch spot to the FLOWER beside it, 4 POLLEN out of the bottom, rear to the HIVE again.
    void collectFromFlower() {
        drive(-30, 6);
        turnTo(90);
        drive(TO_FLOWER, 6);
        turnTo(0);                              // front to the FLOWER
        setIntake(1);
        drive(22, 1.5);                         // until it touches, 1.5 seconds at most
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < PICK) show("Collect");
        setIntake(0);                           // never more than 4 POLLEN: G407
        launcher.setVelocity(LAUNCH_SPEED + FASTER); // spin up while we turn
        turnTo(AIM);
    }

    void setIntake(double power) {
        intake.setPower(power);
        leftCorner.setPower(power);
        rightCorner.setPower(power);
    }

    // No sensor sees the TIP: we only count seconds. The wheel starts 2 s early.
    void waitForTip(double wait) {
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < wait) {
            if (timer.seconds() > wait - 2) launcher.setVelocity(LAUNCH_SPEED);
            show("Wait for the TIP");
        }
    }

    // Spin the wheel up, and feed only while it is fast enough.
    void launchAll(double speed, double seconds) {
        launcher.setVelocity(speed);
        ElapsedTime timer = new ElapsedTime();
        while (opModeIsActive() && timer.seconds() < seconds) {
            windmill.setPower(launcher.getVelocity() > speed - 50 ? 1 : 0);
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

    // Drive straight by encoder, and keep the heading. Minus = backwards. Gives up after some seconds.
    void drive(double cm, double seconds) {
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
        while (opModeIsActive() && timer.seconds() < seconds && good.seconds() < 0.2) {
            double steer = Range.clip(error() * STEER, -0.2, 0.2) * Math.signum(cm);
            leftDrive.setPower(drivePower - steer);
            rightDrive.setPower(drivePower + steer);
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
