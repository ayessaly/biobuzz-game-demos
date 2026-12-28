package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import com.qualcomm.robotcore.util.ElapsedTime;
import com.qualcomm.robotcore.util.Range;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/** Everything Java does that a robot program may lean on. Real Java and the page must write the same lines. */
@Autonomous(name = "Language", group = Language.GROUP + " all")
public class Language extends LinearOpMode {
    static final String GROUP = "Check";
    static final int A = 7, B = A * 2 + 1;
    private static int made;
    enum State { START, DRIVE(2.5), DONE; final double speed; State() { this(1); } State(double s) { speed = s; } State next() { return values()[(ordinal() + 1) % values().length]; } }
    interface Shape { double area(); String NAME = "shape"; }
    static abstract class Base implements Shape {
        protected final int id; { made++; }
        Base() { id = made; describe(); }
        String what = "field";
        void describe() { log += "base" + what + ";"; }
        @Override public String toString() { return getClass().getSimpleName() + "#" + id + "=" + area(); }
        static String log = "";
    }
    static class Square extends Base { double side = 3; Square() { } Square(double s) { this(); side = s; } public double area() { return side * side; } @Override void describe() { super.describe(); log += "square" + side + what + ";"; } }
    static class Round extends Base { public double area() { return Math.PI; } @Override public boolean equals(Object o) { return o instanceof Round; } @Override public int hashCode() { return 1; } }
    class Counter { int n; int up() { return ++n + total++; } Counter twin() { return new Counter(); } }
    static class Trouble extends Exception { final int code; Trouble(String s, int code) { super(s); this.code = code; } }
    int total = 10;
    int[] marks = {3, 1, 2};
    private double[][] grid = {{1, 2}, {3.5}};

    private void say(String s) { telemetry.addLine(s); }
    private int fib(int n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
    private static double mean(double... v) { double s = 0; for (double x : v) s += x; return v.length == 0 ? Double.NaN : s / v.length; }
    private String over(int a) { return "int"; } private String over(long a) { return "long"; } private String over(double a) { return "double"; } private String over(Object a) { return "Object"; } private String over(char a) { return "char"; }
    private <T> T pick(boolean first, T a, T b) { return first ? a : b; }
    private int risky(int k) throws Trouble {
        try { if (k == 1) throw new Trouble("one", 41); if (k == 2) { int[] a = new int[2]; a[k] = 1; } if (k == 3) return 5 / (k - 3); return k; }
        catch (ArithmeticException e) { return -1; }
        finally { total += 100; }
    }
    private boolean mark(String s, boolean v) { say("eval " + s); return v; }

    @Override
    public void runOpMode() {
        say("ints " + 7 / 2 + " " + -7 / 2 + " " + -7 % 3 + " " + 7 % -3 + " " + (2147483647 + 1) + " " + 123456789 * 987654321 + " " + (1 << 33) + " " + (-16 >> 2) + " " + (-16 >>> 28) + " " + (5 & 3 | 8 ^ 2) + " " + ~5);
        say("longs " + 7L / 2 + " " + 1000000 * 1000000L + " " + (1L << 40) + " " + (int) 5000000000L + " " + (long) 1e19 + " " + (5000000000L % 7));
        say("casts " + (int) 3.99 + " " + (int) -3.99 + " " + (int) 1e10 + " " + (int) Double.NaN + " " + (byte) 200 + " " + (short) 70000 + " " + (char) 66 + " " + (int) 'a' + " " + (char) ('a' + 1) + " " + (float) 0.1 + " " + (double) 0.1f);
        say("doubles " + 1.0 + " " + 100.0 + " " + 1e7 + " " + 12345678.9 + " " + 0.001 + " " + 0.0001 + " " + 1.0 / 3 + " " + 0.1 * 3 + " " + -0.0 + " " + 1 / 0.0 + " " + 0.0 / 0 + " " + 1e300 * 1e10 + " " + 5e-324);
        say("floats " + 0.1f + " " + 1f / 3 + " " + 16777217f + " " + 0.1f * 3 + " " + (0.1f + 0.2) + " " + 1e10f + " " + 3.0f);
        int i = 5; i += 3.7; i -= 1; i *= 1.5; i /= 2; i %= 4; i <<= 3; byte b = 120; b += 10; char c = 'x'; c++; c += 1; short sh = 1; sh -= 2; float f = 1; f += 0.1; long l = 1; l *= 2.6;
        say("compound " + i + " " + b + " " + c + " " + sh + " " + f + " " + l);
        int k = 1; int m = k++ + ++k; marks[k - 1]++; marks[0] += marks[1]--; say("steps " + k + " " + m + " " + Arrays.toString(marks) + " " + (k-- - --k));
        String s = "a" + 1 + 2 + 'c' + 1.0 + true + null + 1.5f; s += 5; s += 'x'; say(s + (1 + 2) + "z" + ('a' + 1));
        say("math " + Math.round(2.5) + " " + Math.round(-2.5) + " " + Math.round(2.4f) + " " + Math.floor(-1.5) + " " + Math.rint(2.5) + " " + Math.max(1, 2.0) + " " + Math.max(3, 4) + " " + Math.abs(-3) + " " + Math.signum(-2.0) + " " + Math.hypot(3, 4) + " " + Math.toDegrees(Math.PI) + " " + Math.toRadians(90) + " " + Math.pow(2, 10) + " " + Math.sqrt(2) + " " + Math.floorMod(-1, 4));
        say("logic " + (1 < 2 == true) + " " + (true ^ false) + " " + (true & false | true) + " " + (i > 3 ? "big" : "small") + " " + (true ? 1 : 2.0) + " " + (false ? 1 : 'a') + " " + (true ? null : 0));
        if (mark("a", false) && mark("b", true) || mark("c", true)) say("short circuit"); boolean bb = false; bb |= mark("d", true); bb &= mark("e", true); say("" + bb);
        say(String.format("%d|%5d|%-5d|%05d|%+d|%,d|%x|%X", 42, 42, 42, -42, 42, 1234567, 255, 255) + String.format("|%.2f|%8.3f|%-8.1f|%+.0f|%f|%.1f|%.1f|%e", 1.005, 3.14159, 2.25, 2.5, 1.0, 0.25, 0.35, 12345.678) + String.format("|%s|%10s|%-6s|%b|%c|%%|%n", "x", "right", "left", true, 'q').trim() + String.format("|%s %s|%2$s %1$s", 1.0, State.DRIVE) + String.format("|%.3f", 0.1f) + String.format("|%s", 1 / 3.0));
        State st = State.START; String path = ""; for (int n = 0; n < 4; n++) { switch (st) { case START: path += "S"; st = State.DRIVE; break; case DRIVE: path += "D" + st.speed; default: path += "!"; st = st.next(); } } say("enum " + path + " " + st + " " + st.ordinal() + " " + State.valueOf("DONE").name() + " " + State.values().length + " " + (st == State.DONE) + " " + st.compareTo(State.START));
        switch ("b" + 1) { case "b1": say("string switch"); case "zz": say("falls through"); break; default: say("no"); }
        switch (B) { case A: say("A"); break; case B: say("B " + B); }
        Base q = new Square(1.5), r = new Round(); say(q + " " + r + " " + Base.log + " " + made + " " + r.equals(new Round()) + " " + q.equals(r) + " " + (q instanceof Shape) + " " + (r instanceof Round ? ((Round) r).area() : 0) + " " + Shape.NAME + " " + r.hashCode());
        Counter n1 = new Counter(), n2 = n1.twin(); n1.up(); say("inner " + n1.up() + " " + n2.up() + " " + total + " " + new Counter().n);
        String got = ""; for (int t = 0; t < 4; t++) try { got += risky(t) + ","; } catch (Trouble e) { got += e.getMessage() + e.code + ","; } catch (ArrayIndexOutOfBoundsException | IllegalStateException e) { got += "index,"; } finally { got += "f"; } say("try " + got + " " + total);
        try { Object o = "text"; Integer w = (Integer) o; say("no" + w); } catch (ClassCastException e) { say("cast"); } try { String z = null; z.length(); } catch (NullPointerException e) { say("null"); } try { say(String.format("%d", 1.0)); } catch (IllegalArgumentException e) { say("format"); } try { Integer.parseInt("1x"); } catch (NumberFormatException e) { say(e.getMessage()); }
        try { hardwareMap.get(DcMotor.class, "nope"); } catch (IllegalArgumentException e) { say(e.getMessage()); }
        int sum = 0; outer: for (int x = 0; x < 5; x++) { for (int y = 0; ; y++) { if (y == 3) continue outer; if (x == 3) break outer; if (y == 1 && x == 1) break; sum += 10 * x + y; } } do { sum++; if (sum % 2 == 0) continue; sum += 2; } while (sum < 100); int w = 0; while (true) { if (++w > 5) break; } say("loops " + sum + " " + w); block: { if (w > 0) break block; say("never"); }
        say("calls " + fib(15) + " " + mean() + " " + mean(1, 2, 4) + " " + over(1) + over(1L) + over(1f) + over('c') + over("s") + over((short) 1) + over(Integer.valueOf(3)) + " " + pick(true, "x", "y") + pick(false, 1, 2));
        List<Integer> list = new ArrayList<>(); for (int x = 0; x < 5; x++) list.add(x * x); list.remove(1); list.remove(Integer.valueOf(16)); int tot = 0; for (int x : list) tot += x; say("list " + list + " " + tot + " " + list.contains(9) + " " + list.get(1) + " " + list.size());
        Map<String, Double> map = new HashMap<>(); map.put("a", 1.0); map.put("a", map.get("a") + 0.5); say("map " + map + " " + map.get("zz") + " " + map.containsKey("a"));
        double[] da = new double[2]; da[1] = 2; double[] alias = da, copy = da.clone(); alias[0] = 9; say("arrays " + Arrays.toString(da) + " " + copy[0] + " " + grid[1][0] + " " + grid.length + new int[2][3][1].length + " " + marks.length);
        Integer p1 = 127, p2 = 127; Object o5 = 5.0; Double nul = null; say("boxes " + p1.equals(p2) + " " + (p1 + p2) + " " + o5 + " " + o5.equals(5) + " " + (nul == null) + " " + ((Object) 'c') + " " + p1.doubleValue()); try { double un = nul; } catch (NullPointerException e) { say("unbox"); }
        String word = "Hello Robot"; char[] letters = word.toCharArray(); String back = ""; for (int x = letters.length - 1; x >= 0; x--) back += letters[x]; say(back + " " + word.length() + word.charAt(4) + word.substring(6) + word.substring(0, 3) + word.indexOf("Rob") + word.indexOf('o') + word.contains("bot") + word.toUpperCase() + word.replace('o', '0') + word.split(" ")[1] + "  x ".trim() + "a".compareTo("c") + word.hashCode() + "A".equalsIgnoreCase("a") + word.isEmpty());
        StringBuilder sb = new StringBuilder("sb"); sb.append(1).append('c').append(2.0).append(true); say(sb.toString() + sb.length()); say("clip " + Range.clip(5.5, -1, 1) + " " + Range.clip(5, 0, 10) + " " + Range.scale(5, 0, 10, 0, 1) + " " + AngleUnit.normalizeDegrees(270) + " " + AngleUnit.RADIANS.fromDegrees(180) + " " + AngleUnit.DEGREES);
        ElapsedTime timer = new ElapsedTime(ElapsedTime.Resolution.MILLISECONDS); sleep(500); say("time " + Math.round(timer.time() / 10) + " " + isStarted() + " " + opModeIsActive());
        telemetry.addData("item", 1.0); telemetry.addData("pair", "%.1f of %d", 2.0, 3); telemetry.addData("bool", true); telemetry.addData("state", st);
        telemetry.update();
    }
}
