package sim;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import java.io.PrintWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

/** java sim.Main input.txt output.json: runs one program many times. Input is written by scripts/autosim.mjs. */
public final class Main {
    private static double startX, startZ, startYaw;
    private static int runs;
    private static String program;

    public static void main(String[] args) throws Exception {
        Locale.setDefault(Locale.ROOT);
        for (String line : Files.readAllLines(Path.of(args[0]))) read(line.split("\\s+"));
        // A loop without any robot call would hang here; the real Driver Hub stops such a program too.
        Thread guard = new Thread(() -> {
            try { Thread.sleep(240_000); } catch (InterruptedException e) { return; }
            System.err.println("The program hangs: a loop never calls the robot, a timer or opModeIsActive()."); Runtime.getRuntime().halt(3);
        });
        guard.setDaemon(true); guard.start();
        try (PrintWriter out = new PrintWriter(args[1])) {
            out.print("[");
            for (int i = 0; i < runs; i++) { if (i > 0) out.print(",\n"); run(i, out); }
            out.print("]\n");
        }
    }

    private static void read(String[] w) {
        switch (w[0]) {
            case "param": Params.table.put(w[1], new double[] {num(w[2]), num(w[3]), num(w[4])}); break;
            case "walls": Field.wallX = num(w[1]); Field.wallZ = num(w[2]); break;
            case "outline": Field.minX = num(w[1]); Field.maxX = num(w[2]); Field.minZ = num(w[3]); Field.maxZ = num(w[4]); break;
            case "box": { Field.Box b = new Field.Box(); b.name = w[1]; b.cx = num(w[2]); b.cz = num(w[3]); b.hx = num(w[4]); b.hz = num(w[5]); b.yaw = num(w[6]); Field.boxes.add(b); break; }
            case "start": startX = num(w[1]); startZ = num(w[2]); startYaw = num(w[3]); break;
            case "runs": runs = (int) num(w[1]); break;
            case "program": program = w[1]; break;
            default: throw new IllegalArgumentException(w[0]);
        }
    }
    private static double num(String s) { return Double.parseDouble(s); }

    private static void run(int index, PrintWriter out) throws Exception {
        Params p = new Params(index);
        p.drawAll();
        Robot r = new Robot(p, startX, startZ, startYaw);
        Sim.reset(r);
        String error = null;
        double ended = -1;
        try {
            OpMode m = (OpMode) Class.forName(program).getDeclaredConstructor().newInstance();
            m.hardwareMap = r.hardware();
            Sim.Screen screen = new Sim.Screen();
            m.telemetry = screen;
            if (m instanceof LinearOpMode) ((LinearOpMode) m).runOpMode();
            else {
                m.init(); screen.update();
                while (!Sim.started()) { m.init_loop(); screen.update(); Sim.spend(0.001); }
                m.start();
                while (true) { m.time = m.getRuntime(); m.loop(); screen.update(); Sim.spend(0.001); }
            }
            ended = Sim.match();
        } catch (Sim.Stopped e) { // end of AUTO
        } catch (Exception e) {
            error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        // A program that ends early leaves everything switched off for the rest of AUTO.
        r.finish(Math.max(0, Sim.INIT + Sim.AUTO - Sim.now) + 5);

        out.printf("{\"run\":%d,\"error\":%s,\"ended\":%.3f,\"stoppedAt\":%.2f,\"movedInInit\":%.4f,", index, error == null ? "null" : quote(error), ended, r.stoppedAt, r.movedInInit);
        double[] a = r.axleShares();
        out.printf("\"axles\":[%.3f,%.3f,%.3f],\"conditions\":{", a[0], a[1], a[2]);
        String sep = "";
        for (String k : new String[] {"wheels.grip", "battery.voltage", "body.mass", "placement.along", "placement.off", "placement.heading", "launcher.elevation", "launcher.speedShare"}) { out.printf("%s\"%s\":%.4f", sep, k, p.get(k)); sep = ","; }
        out.print("},\"shots\":["); sep = "";
        for (Robot.Shot s : r.shots) { out.printf("%s{\"t\":%.4f,\"slot\":%d,\"speed\":%.4f,\"side\":%.5f,\"elevation\":%.5f,\"wheel\":%.0f}", sep, s.t, s.slot, s.speed, s.side, s.elevation, s.wheel); sep = ","; }
        out.print("],\"touches\":["); sep = "";
        for (Object[] t : r.touches) { out.printf("%s{\"t\":%.3f,\"what\":%s,\"speed\":%.3f}", sep, t[0], quote((String) t[1]), t[2]); sep = ","; }
        out.print("],\"screen\":["); sep = "";
        if (index == 0) for (Object[] t : Sim.lines) { out.printf("%s[%.2f,%s]", sep, t[0], quote((String) t[1])); sep = ","; }
        out.print("],\"track\":["); sep = "";
        for (double[] q : r.track) { out.printf("%s[%.4f,%.4f,%.5f,%.4f,%.4f,%.2f,%.2f,%.3f]", sep, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]); sep = ","; }
        out.print("]}");
    }
    private static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) { if (c == '"' || c == '\\') b.append('\\').append(c); else if (c == '\n') b.append("\\n"); else if (c < 32) b.append(' '); else b.append(c); }
        return b.append('"').toString();
    }
}
