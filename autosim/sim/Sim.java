package sim;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The simulated match clock. The program runs on one thread; every call to the hub costs a little time,
 * and the robot moves on by exactly that much. So a run is the same every time.
 */
public final class Sim {
    /** Ends a program at the end of AUTO, like the interrupt on the real hub. An Error, so catch (Exception) cannot swallow it. */
    public static final class Stopped extends Error { public Stopped() { super(null, null, false, false); } }

    public static final double LOOK = 2e-5, IDLE = 2e-4;
    static final double INIT = 2.0, AUTO = 30.0;

    static double now;          // seconds since INIT was pressed
    static Robot robot;
    static boolean atEnd;
    static final List<Object[]> lines = new ArrayList<>(); // time in AUTO, Driver Hub text

    private Sim() {}

    static void reset(Robot r) { now = 0; robot = r; atEnd = false; lines.clear(); }

    public static double now() { return now; }
    /** Seconds since START; negative before it. */
    static double match() { return now - INIT; }
    public static boolean started() { return now >= INIT; }
    public static boolean stopRequested() { return now >= INIT + AUTO; }

    /** Let time pass while the program is busy. */
    public static void spend(double seconds) {
        if (stopRequested()) throw new Stopped();
        double until = Math.min(now + seconds, INIT + AUTO);
        robot.advance(until);
        now = until;
    }
    public static void sleep(double seconds) { spend(seconds); }
    public static void waitForStart() { while (!started()) spend(Math.max(IDLE, INIT - now)); }

    /** What the Driver Hub shows. */
    static final class Screen implements org.firstinspires.ftc.robotcore.external.Telemetry {
        private final Map<String, String> items = new LinkedHashMap<>();
        private int free;
        private String shown = "";
        private double sent = -1;
        private boolean autoClear = true;
        private static final Line LINE = new Line() {};

        private final Item item = new Item() {
            public Item setValue(Object v) { return this; }
            public Item addData(String c, Object v) { return Screen.this.addData(c, v); }
        };
        public Item addData(String caption, Object value) { items.put(caption, caption + " : " + value); return item; }
        public Item addData(String caption, String format, Object... args) { return addData(caption, String.format(format, args)); }
        public Line addLine() { return addLine(""); }
        public Line addLine(String line) { items.put("\0" + free++, line); return LINE; }
        public boolean update() {
            String text = String.join("\n", items.values());
            if (autoClear) clearAll();
            if (now - sent < 0.25 && !shown.isEmpty()) return false; // the real one also sends only four times a second
            sent = now;
            if (!text.equals(shown)) { shown = text; lines.add(new Object[] { match(), text }); }
            return true;
        }
        public void clear() { items.clear(); }
        public void clearAll() { items.clear(); free = 0; }
        public boolean isAutoClear() { return autoClear; }
        public void setAutoClear(boolean on) { autoClear = on; }
        public void setMsTransmissionInterval(int ms) {}
    }
}
