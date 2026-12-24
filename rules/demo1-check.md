# Demo 1 check: the StarterBot tips the red HIVE

Result: **red 28, blue 0**, all in AUTO.

| Claim shown in the demo | Rule | Page | Version | Checked |
|---|---|---|---|---|
| AUTO runs from 2:30 to 2:00, then an 8 s transition | 10.4; Referee Training slide 22 | 85 | TU14; V26-27.2 | Yes |
| Each raised CELL starts with 3 NECTAR of its own colour | 10.3.1 B | 84 | TU14 | Yes |
| POLLEN is yellow, 40 balls. NECTAR is 8 red and 8 blue | 9.8, 10.3.1 | 74, 83 | TU14 | Yes |
| The robot starts with 4 POLLEN, touches the wall, stays on its own half, clear of FLOWER and LOADING ZONE | G304 | 104 | TU14 | Yes, by a test |
| POLLEN of absent robots waits in the LOADING ZONES | 10.3.1 A | 83 | TU14 | Yes, by a test |
| 3 NECTAR + 3 POLLEN tip a HIVE | Field Acceptance Checklist 2.3 to 2.6 | 2 | 26-27.3 | Yes. Also seen in goBILDA's match video |
| HIVE TIP = 20, counted live when the other damper touches | 10.5.1, Table 10-2 | 87, 91 | TU14 | Yes |
| Launching into the upward CELL is the only legal way to tip | G417 | 112 | TU14 | Yes |
| One tip lets red bring in 1 more red NECTAR | G426 | 117 | TU14 | Yes |
| LEAVE = 3, counted at the end of AUTO, robot off the wall | 10.5.4, Table 10-2 | 90, 91 | TU14 | Yes |
| PARK = 5, robot partly in its LOADING ZONE | 10.5.4, Table 10-2 | 90, 91 | TU14 | Yes |
| Spilled balls touch the tile before the robot | G409 | 109 | TU14 | Yes, by a test |
| The robot does not cross to the blue side in AUTO | G402 | 106 | TU14 | Yes, by a test |
| No powered movement in the transition | G403 | 107 | TU14 | Yes, by a test |

**Separate calculation.** A test measures the drawn positions with its own arithmetic: 1 tip x 20 + off the wall 3 + in the zone 5 = 28. The scoring engine gives the same. The engine also gives 23 and 83 for the two totals on goBILDA's match video scoreboard, and matches the four FLOWER examples in FIRST's Game Animation.

## Measured, assumed and simplified
- **Measured in goBILDA's match video:** time between shots (0.45, 0.5 and 1.6 s), how the HIVE creeps and then swings (about 2.3 s from the deciding ball), top drive speed about 1.5 m/s.
- **Assumed:** 1.5 s launcher spin-up, 1.1 m/s demo speed, 2 m/s2 acceleration, bounce and rolling of the balls. All in `src/config/starterbot.json` with a reason for each.
- **Simplified:** flight without air drag, a HIVE that falls by a fixed curve, balls that roll without spin, wheels that never slip.
- **Our route, not goBILDA's:** their example only launches and moves 12 cm off the wall (LEAVE). Driving on to PARK is our addition, with moves this robot can make.
- **Skipped:** about 12 s in which the parked robot only waits. The app says so.
- **Not checked yet:** speed on a real phone, the Arabic by a native speaker, and whether the CAD licences allow publishing.
