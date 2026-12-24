package sim;

import java.util.HashMap;
import java.util.Map;
import java.util.Random;

/** Values of one run: best estimates for run 0, moved inside their ranges by a seeded generator for all others. */
final class Params {
    static final Map<String, double[]> table = new HashMap<>(); // name → value, low, high
    final Random random;
    private final boolean vary;
    private final Map<String, Double> drawn = new HashMap<>();

    Params(int run) { vary = run > 0; random = new Random(90210L + run); }

    double get(String name) { return drawn.computeIfAbsent(name, this::fresh); }

    /** A new draw each time, for things that differ from shot to shot or from side to side. */
    double fresh(String name) {
        double[] p = table.get(name);
        if (p == null) throw new IllegalArgumentException("params.json has no " + name);
        if (!vary || Double.isNaN(p[1])) return p[0];
        // Bell shaped around the best estimate; the ends of the range are two standard deviations away.
        double g = Math.max(-2, Math.min(2, random.nextGaussian())) / 2;
        return p[0] + g * (g < 0 ? p[0] - p[1] : p[2] - p[0]);
    }
    /** Names in a fixed order, so that a change in the program does not change the draw. */
    void drawAll() { table.keySet().stream().sorted().forEach(this::get); }
}
