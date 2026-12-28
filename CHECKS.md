# What was checked, and what is assumed (24 December 2026)

Rules: Competition Manual TU14 (17 Dec 2026), Referee Training V26-27.2.

## Facts shown in the penalty demos
| Demo | What it says | Source |
|---|---|---|
| G402 | Hitting an opponent on its side in AUTO: MAJOR, at most one per team in a match | Manual p. 106; Referee Training slide 33 |
| G403 | Powered movement in the transition: warning; MAJOR and yellow card if STRATEGIC | p. 107; slide 32 |
| G407 | More than 4 balls: warning | p. 108; Q&A 3 |
| G408 | NECTAR of the other colour: warning | p. 109 |
| G409 | Catching a spilled ball before it touches the tiles: warning | p. 109; slide 37 |
| G410 | NECTAR into a FLOWER before the last 60 s: MAJOR per NECTAR | p. 110 |
| G421 | Pinning: MAJOR after 3 s, one more every 3 s; the count ends after 3 s at 2 ft apart | p. 115; slide 47 |
| G426 | NECTAR brought in before a TIP allows it: MINOR per NECTAR | p. 117 |
| Signals | Flag pointed, flag waved, flag waved and arms crossed overhead | slide 51 |
| Points | MINOR 5, MAJOR 20, to the other alliance | Table 10-4, p. 92 |

FIRST publishes no list of the most common fouls. These eight are our choice.

## Tests
- Every way to score with its edge cases, and every foul.
- Both full matches: the final score equals a second count that reads tips from the HIVE angle and the rest from where robots and balls lie.
- Robots never overlap each other, a wall, the HIVE frame or a FLOWER, 60 times per second.
- No accidental foul: no NECTAR in a FLOWER early, no movement in the transition or after 0:00, no robot on the other side in AUTO.

- "Your code": 233 small programs get the same yes or no, at the same lines, as from javac with the real SDK 12.0 jars. A long test program prints the same as on a real JVM. Three AUTO programs end within 2 cm of our Java simulator.

## "Your code": assumed or simplified
- Weight, grip, motor and launch numbers are the estimates of `autosim/params.json`. Nothing was measured on a real robot.
- The intake takes any POLLEN that touches the middle 26 cm of the front, up to 4. The real corners were not tested.
- One red robot alone on the field. No NECTAR from the drive team, no other robots, no referee.
- `long` numbers above 2^53 are not exact. Rumble and lights of the gamepad do nothing.
- Joysticks were tested as simulated input, not with a real one.

## Assumed or simplified
- **Weight that tips a HIVE:** POLLEN 3 units, NECTAR 5, tip at 24. It fits all published tests; other values would too.
- **How well the match robots play:** speed, misses and pauses are our choice (`src/config/skills.json`), not measured from real teams. Each match was picked out of 24 played ones because it shows the game well.
- **The purple robot is invented.** It stays inside the size limits.
- StarterBots take POLLEN only from the tiles, not from the bottom of FLOWERS.
- People are not drawn; NECTAR from the drive team floats in.
- Balls do not spin, and a robot under a falling ball is a plain block.
- Referee calls are shown at the moment of the foul. A real referee needs a moment longer.

## Not checked
- Nothing has been run on a real robot or a real phone.
- No native speaker has read the Arabic. The words for MINOR and MAJOR FOUL and "pinning" are our own translation.
- The CAD licences do not clearly allow a public version (`LICENCES.md`).
- The robot page button has not been tried with a real Control Hub.
