package org.firstinspires.ftc.robotcore.external;

public interface Telemetry {
    interface Item { Item setValue(Object value); Item addData(String caption, Object value); }
    interface Line {}
    Item addData(String caption, Object value);
    Item addData(String caption, String format, Object... args);
    Line addLine();
    Line addLine(String line);
    boolean update();
    void clear();
    void clearAll();
    boolean isAutoClear();
    void setAutoClear(boolean autoClear);
    void setMsTransmissionInterval(int ms);
}
