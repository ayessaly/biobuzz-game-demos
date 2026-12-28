package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.Servo;

/*
 * FIRST Saudi Arabia FTC training, Lesson 07.
 * Servo Angle: the spare kit servo, still in S (angle) mode, on SERVO port 5.
 * Configuration: type "Servo", name "test_servo".
 */
@TeleOp(name = "Servo Angle", group = "Lesson 07")
public class StarterBotServoAngle extends LinearOpMode {

    @Override
    public void runOpMode() {
        Servo testServo = hardwareMap.get(Servo.class, "test_servo");
        waitForStart();

        while (opModeIsActive()) {
            if (gamepad1.square)   testServo.setPosition(0.0);  // one end
            if (gamepad1.triangle) testServo.setPosition(0.5);  // middle
            if (gamepad1.circle)   testServo.setPosition(1.0);  // other end

            telemetry.addData("Position asked", "%.2f", testServo.getPosition());
            telemetry.update();
        }
    }
}
