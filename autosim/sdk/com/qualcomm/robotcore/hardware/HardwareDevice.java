package com.qualcomm.robotcore.hardware;

public interface HardwareDevice {
    default String getDeviceName() { return "simulated"; }
    default void close() {}
}
