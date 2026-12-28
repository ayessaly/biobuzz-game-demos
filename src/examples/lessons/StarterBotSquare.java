package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

/*
 * FIRST Saudi Arabia FTC training, Lesson 06.
 * StarterBot Square: drive a square on its own, by TIME (a good guess, no sensors).
 * Same configuration "StarterBot": left_drive (MOTOR 0), right_drive (MOTOR 1).
 */
@Autonomous(name = "StarterBot Square", group = "Lesson 06")
public class StarterBotSquare extends LinearOpMode {

    static final double POWER    = 0.5;   // half power: slow and safe
    static final double SIDE_CM  = 60;    // length of one side of the square
    static final double TRACK_CM = 40.2;  // left to right wheel centre (goBILDA)

    // Our guess: 312 RPM motor, 96 mm wheel = 30.2 cm per turn,
    // so about 157 cm/s at full power. Under load we get roughly 80 % of that.
    static final double SPEED_CM_S = 157 * POWER * 0.8;

    DcMotor leftDrive, rightDrive;

    @Override
    public void runOpMode() {
        leftDrive  = hardwareMap.get(DcMotor.class, "left_drive");
        rightDrive = hardwareMap.get(DcMotor.class, "right_drive");
        leftDrive.setDirection(DcMotor.Direction.FORWARD);   // same as TeleOp
        rightDrive.setDirection(DcMotor.Direction.REVERSE);
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        // Time for one side, and for a 90 degree turn on the spot
        // (each wheel rolls a quarter of a circle with diameter TRACK_CM).
        long sideMs = (long) (SIDE_CM / SPEED_CM_S * 1000);
        long turnMs = (long) (Math.PI * TRACK_CM / 4 / SPEED_CM_S * 1000);

        telemetry.addData("Status", "Robot on the floor. Press PLAY.");
        telemetry.addData("Side / turn", "%d ms / %d ms", sideMs, turnMs);
        telemetry.update();
        waitForStart();

        for (int side = 1; side <= 4 && opModeIsActive(); side++) {
            telemetry.addData("Side", side);
            telemetry.update();
            drive(POWER, POWER, sideMs);      // forward along one side
            drive(POWER, -POWER, turnMs);     // turn right on the spot
        }
    }

    // Run both motors for some time, then stop and pause briefly.
    void drive(double left, double right, long ms) {
        leftDrive.setPower(left);
        rightDrive.setPower(right);
        sleep(ms);
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(300);
    }
}
