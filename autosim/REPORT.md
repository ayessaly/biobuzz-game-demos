# Auto-code simulator: first results (24 December 2026)

The program file runs unchanged. A small Java stand-in replaces the FTC SDK, and each file also compiles against the real SDK 12.0. No program here has been checked on a real robot by us.

## Results
Each program ran once with our best numbers and 199 times with small changes in start place (2 cm), heading (1.5°), grip, battery, weight, motor strength and launch.

| Program | Best numbers | 200 runs |
|---|---|---|
| goBILDA `StarterBotAuto` | 23 points: HIVE TIP 20, LEAVE 3 | tip 200, LEAVE 200, PARK 0 (it does not try) |
| Our draft `StarterBotAutoPark` for Lesson 09 | 28 points: tip 20, LEAVE 3, PARK 5 | tip 200, LEAVE 200, PARK 200, no contact with the field |
| `StarterBotAutoSide`, one robot, starts at the red wall | 28 points: tip 20, LEAVE 3, PARK 5 | tip 200, LEAVE 200, PARK 200; touched a wall or FLOWER in 2 |
| Two robots of one alliance: `StarterBotAutoPark` and `StarterBotAutoPartner` | 36 points: tip 20, LEAVE 6, PARK 10. LEAVE + PARK = 16, enough for the Swarm ranking point | tip 200, both LEAVE 200, both PARK 200, no contact; closest the robots came: 7 cm |
| Lesson 06 `StarterBotSquare`, on open tiles | turns 301° in all instead of 360°, ends 0.55 m from the start | turns 165° to 432°, ends 0 to 1.75 m from the start, 0.52 m in the middle |

- goBILDA's 23 points are the same as the score after AUTO in their own match video.
- The square misses because time says nothing about how far the robot really went. That is a good opening for encoders and IMU in Lesson 09.

## What the simulator caught in our own draft
1. The first version drove 110 cm along the wall, scraped the wall while turning, then hit the FLOWER on the red wall and never parked.
2. The next version worked with the best numbers, but in 40 runs 2 missed PARK and 2 lost LEAVE because the robot touched the wall at the end. It stopped turning as soon as the heading was right, and rolled past it.
3. The present version waits until the heading has been right for 0.2 s and steers while driving.

4. The first side-start program launched from too close to the HIVE and missed in all 200 runs. It now goes back to the wall first.
5. With two robots, the first pair touched in 1 of 200 runs. `StarterBotAutoPark` now drives 192 cm instead of 230 on its last leg, which leaves its partner room in the LOADING ZONE.

## Two robots at the same time
The robots start on opposite walls, both with the rear to the red HIVE. `Park` tips it. `Partner` waits 8 seconds, launches into the CELL that is now up on its side, and parks in the other half of the LOADING ZONE. Its 4 POLLEN do not tip the HIVE again. The wait is a fixed time: if the first robot fails to tip the HIVE, the partner launches at a CELL that is down and gets nothing.

## How far off may the launch be?
With goBILDA's program, all four POLLEN go in while:
- the balls fly 8 % slower to 8 % faster than our best number; at 10 % either way all four miss,
- the robot stands up to 25 cm left or right of its place; at 30 cm all miss,
- the robot stands up to 50 cm further from the wall; at 60 cm all miss.

Missed balls bounce off the outside of the CELLS in a simple way, so where they end up is only roughly right.

## Where the numbers come from
All of them are in `params.json`, each with source and range.
- **From shops:** motors, servos, battery 597 g, hub 209 g, wheels.
- **From the FTC SDK file:** speed at power 1 with encoder.
- **From our 3D model:** robot about 7.5 kg, almost balanced over the middle wheels, turning inertia 0.244 kg m². Material density times volume for everything without a shop weight; no cables.
- **Set to match goBILDA's video:** ball speed. So the simulator cannot prove that the launcher works.
- **Our estimates:** grip on EVA tiles, foam stiffness, battery resistance, gear losses, speed control inside the hub, weight of a POLLEN.

Checks against things we did not put in: top speed is 1.61 m/s in the simulator; we measured about 1.4 to 1.6 m/s in the video. Shots come about 0.47 s apart; the video shows 0.45 and 0.5 s, then one gap of 1.6 s that we do not reproduce.

## What it cannot show
- Loose balls do not push or block the robot. In the draft the robot drives through balls that fell from the HIVE.
- Real grip, launcher accuracy, wiring, a loose chain, a jammed ball.
- Other robots on the field.

One phone video of a teacher's robot driving 2 m and turning once would let us correct grip and speed.

## Mounting of the Control Hub
The IMU line in the draft says logo RIGHT, USB UP, as in our 3D guide (hub upright on the outside of the right tower). A team that mounts the hub another way must change that line, or the heading is wrong.

## Run it again
`npm run autosim` (needs a JDK). New programs go into `autosim/opmodes/` and `autosim/programs.json`.
