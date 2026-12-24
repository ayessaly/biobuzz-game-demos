package com.qualcomm.robotcore.hardware;

/** Nobody touches the gamepads in AUTO: everything stays at zero. */
public class Gamepad {
    public float left_stick_x, left_stick_y, right_stick_x, right_stick_y, left_trigger, right_trigger;
    public boolean a, b, x, y, dpad_up, dpad_down, dpad_left, dpad_right, left_bumper, right_bumper, start, back, guide, left_stick_button, right_stick_button;
}
