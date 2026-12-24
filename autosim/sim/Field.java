package sim;

import java.util.ArrayList;
import java.util.List;

/** Walls and fixed things a robot can hit, as boxes seen from above. Written by scripts/autosim.mjs from field.json. */
final class Field {
    static double wallX, wallZ;                       // inner faces
    static double minX, maxX, minZ, maxZ;             // robot outline around its origin
    static final class Box { String name; double cx, cz, hx, hz, yaw; }
    static final List<Box> boxes = new ArrayList<>();

    private Field() {}
}
