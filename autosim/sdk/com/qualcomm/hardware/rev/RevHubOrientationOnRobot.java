package com.qualcomm.hardware.rev;

public class RevHubOrientationOnRobot {
    public enum LogoFacingDirection { UP, DOWN, FORWARD, BACKWARD, LEFT, RIGHT }
    public enum UsbFacingDirection { UP, DOWN, FORWARD, BACKWARD, LEFT, RIGHT }
    public final LogoFacingDirection logo;
    public final UsbFacingDirection usb;
    public RevHubOrientationOnRobot(LogoFacingDirection logo, UsbFacingDirection usb) {
        if (logo.ordinal() / 2 == usb.ordinal() / 2) throw new IllegalArgumentException("The specified REV Hub orientation is physically impossible");
        this.logo = logo; this.usb = usb;
    }
}
