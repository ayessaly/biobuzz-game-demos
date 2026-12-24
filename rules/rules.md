# BIOBUZZ rules sheet for the 3D demo app

**Approved on 23 December 2026.** Unofficial study tool.

Source: FIRST Tech Challenge Competition Manual **TU14**, 17 December 2026, 175 pages, plus Team Updates 00 to 14. Page numbers are from that manual unless another document is named. Two official field documents fill in what the manual leaves out: the Field Acceptance Checklist (26-27.3) and the Event Field Setup Guide (V1.0).

## Three questions the manual leaves open, and what the demos do
The plan is what the demos will do unless you say otherwise.

**Q1. Is there a foul for putting POLLEN into a FLOWER before the last 60 seconds?**  
Section 10.5.2 says early balls still score but may be penalised. G410 gives a foul only for NECTAR, and the official Q&A has no answer for POLLEN. Answered after approval by the official Referee Training (slide 41): POLLEN may be scored in FLOWERS at any time, but it can be taken out again until NECTAR is scored in that FLOWER. So there is no foul.  
Plan: No robot puts anything in a FLOWER before 1:00, and the app names a foul only for NECTAR. *(10.5.2, G410, p. 88, 110)*

**Q2. Which mixes of balls tip a HIVE, apart from the two official tests?**  
Only 8 POLLEN and 3 NECTAR + 3 POLLEN are published.  
Plan: Give a POLLEN 3 units and a NECTAR 5, and tip at 24. This fits all four published tests, but other values would too, so it is marked as our assumption. It also fits what FIRST's Game Animation shows (5 NECTAR tip a HIVE) and goBILDA's match video (3 NECTAR + 3 POLLEN start the tip). *(2.3-2.6, p. 2 (Field Acceptance Checklist 26-27.3))*

**Q3. Can the StarterBot handle NECTAR?**  
goBILDA only describes POLLEN. In our 3D model a 91 mm NECTAR does not fit the 88.7 mm launcher channel.  
Plan: The StarterBot only takes POLLEN from the floor and from the bottom of FLOWERS, launches it, and parks. A different, clearly labelled generic robot handles NECTAR and scores in FLOWERS.

## Match
| Part | Length | Source |
|---|---|---|
| Autonomous (AUTO): robots run on their own, no driver control | 30 s | 10.4, p. 85 |
| Transition: no powered robot movement | 8 s | 10.4 and G403, p. 85, 107 |
| Driver-controlled (TELEOP) | 120 s | 10.4, p. 85 |

Two alliances, red and blue, with two teams each (10, p. 81). Red is on the left, seen from the audience (9.5, p. 68).
At 1:00 left, FLOWER scoring opens and all remaining NECTAR may enter. A train whistle sounds at 0:20 (Table 9-1, G426, p. 79, 117).

## Every way to score
| Action | AUTO | TELEOP | When it counts | When it is checked | Limits | Source |
|---|---|---|---|---|---|---|
| **LEAVE** (per robot) | 3 | – | At the end of AUTO the robot is not touching the perimeter wall. Leaving and then touching the wall again earns nothing. | End of AUTO | Once per robot, so at most 6 per alliance | 10.5.4, 10.5 F, Table 10-2, Q&A 21, 52, p. 90, 86, 91 |
| **PARK** (per robot) | 5 | 5 | The robot is at least partially in its own alliance's LOADING ZONE. | AUTO: end of AUTO. TELEOP: end of the match | Once per robot in each period, so at most 10 + 10 per alliance | 10.5.4, 10.5 F-G, Table 10-2, p. 90, 86, 91 |
| **HIVE TIP** (per tip) | 20 | 20 | The HIVE moves from one stable position to the other, the lower CELL becomes the upper one, and the other damper then touches the frame. Any cause scores for that HIVE's alliance, but launching into the upward CELL is the only legal way (G417). | All through the match, until everything is at rest after the end. A tip completed before TELEOP starts counts as AUTO. A tip already under way at 0:00 still counts | No maximum given | 10.5.1, 10.5 A-B, Table 10-2, Q&A 54, 59, 68, p. 87, 86, 91 |
| **POLLEN or NECTAR left in a CELL** (per ball) | – | 2 | The ball is in the alliance's upward-facing CELL at the end. | After everything is at rest at the end of the match | Upward-facing CELL only | 10.5.1, 10.5 C, Table 10-2, p. 87, 86, 91 |
| **Bottom NECTAR Bonus** (per flower) | – | 5 | The alliance's NECTAR is the lowest NECTAR in the FLOWER scoring volume. | Through the match, final check when everything is at rest after the end | One alliance per FLOWER, 4 FLOWERS. One single NECTAR can be both bottom and top | 10.5.2, 10.5 D, Fig 10-5, Table 10-2, p. 88, 86, 89, 91 |
| **POLLEN or NECTAR in an owned FLOWER** (per ball) | – | 2 | The alliance whose NECTAR is the highest NECTAR in the scoring volume owns the FLOWER. The owner scores every POLLEN and NECTAR at least partially in the scoring volume, whoever put it there. | Through the match, final check when everything is at rest after the end | No NECTAR in the volume means no owner, so 0 points. The volume runs from the middle ring to the top ring; a ball fully below the middle ring or above the top ring does not count | 10.5.2, 10.5 D, Fig 10-5, Table 10-2, p. 88, 86, 89, 91 |
| **POLLEN or NECTAR in a GARDEN** (per ball) | – | 1 | The ball is at least partially in the GARDEN zone. Points go to the GARDEN's colour, whoever put it there, and NECTAR of either colour counts. | End of TELEOP, when everything is at rest | Either alliance may remove balls during the match | 10.5.3, 10.5 E, Table 10-2, p. 89, 86, 91 |

A robot can earn both LEAVE and PARK in AUTO, but only if it parks without touching the wall. The LOADING ZONE is just 11 in deep (Q&A 21, 47).

## What makes a HIVE tip
An upward CELL tips when its load reaches either 8 POLLEN, or 3 NECTAR + 3 POLLEN. 7 POLLEN, or 3 NECTAR + 2 POLLEN, must not tip it. The manual itself only says 'enough'. Real HIVES vary a little. (2.3-2.6, p. 2 (Field Acceptance Checklist 26-27.3))

## Worth knowing
These follow from the rules above; the manual does not state them itself.
- 3 of the 4 POLLEN that start in each FLOWER are already in the scoring volume, so one NECTAR on an untouched FLOWER is worth 5 + 2 x 4 = 13 points. *(Fig 10-5 (p. 89), Table 10-2 (p. 91) and the CAD sizes)*
- The 4 POLLEN that start in each GARDEN are worth 4 points if nobody moves them. *(10.3.1 (p. 83), 10.5.3 (p. 89))*
- Two robots that LEAVE and PARK in AUTO earn 6 + 10 = 16 points, enough for the Swarm RP at once. *(Tables 10-2 and 10-3 (p. 91))*
- The first tip needs only 3 POLLEN, because each raised CELL starts with 3 NECTAR. *(10.3.1 (p. 84), Field Acceptance Checklist 2.3-2.4)*

## Ranking points
| Name | RP | Condition | Source |
|---|---|---|---|
| Win | 3 | More match points than the opponent | Table 10-2, p. 91 |
| Tie | 1 | The same match points as the opponent | Table 10-2, p. 91 |
| Swarm | 1 | LEAVE + PARK points together reach 16 | Tables 10-2, 10-3, p. 91 |
| Pollinator 1 | 1 | At least 4 HIVE TIPS | Tables 10-2, 10-3, p. 91 |
| Pollinator 2 | 1 | At least 7 HIVE TIPS | Tables 10-2, 10-3, p. 91 |

Thresholds are for regional championships and all other events. FIRST Championship is still TBA; Premier Events may set their own. RP exist only in Qualification Matches. (Table 10-3, 13.6.3, 13.7, p. 91, 154, 156)

## Main penalties
MINOR FOUL = 5 points and MAJOR FOUL = 20 points, both **given to the opponent** (Table 10-4, p. 92). STRATEGIC means done to gain an advantage (p. 92).

| Rule | What happens | Cost | Page |
|---|---|---|---|
| G204 | Forcing the other alliance to break a rule | MAJOR each time, YELLOW if repeated; the forced alliance gets no penalty | 100 |
| G402 | Disrupting the other alliance in AUTO, such as controlling balls or touching a robot on its side | MAJOR per match; plus YELLOW CARD if STRATEGIC | 106 |
| G403 | Powered robot movement in the transition | Warning; MAJOR + YELLOW if STRATEGIC | 107 |
| G404 | Powered robot movement after the match ends | Warning; MAJOR + YELLOW if STRATEGIC | 107 |
| G405 | Deliberately throwing a ball out of the field | MAJOR per ball. Missed or blocked shots are not a foul | 107 |
| G407 | Controlling more than 4 balls at once | Warning; MAJOR + YELLOW if STRATEGIC | 108 |
| G408 | Controlling the other alliance's NECTAR | Warning; YELLOW if STRATEGIC | 109 |
| G409 | Catching or deflecting balls that spill from a tipped HIVE before they touch something else | Warning; YELLOW if STRATEGIC | 109 |
| G410 | Putting NECTAR into a FLOWER before the last 60 seconds | MAJOR per NECTAR | 110 |
| G411 | Keeping the other alliance from more than 8 balls | Warning; MAJOR + YELLOW if STRATEGIC | 110 |
| G416 | Growing beyond the size limit or deliberately dropping parts | Warning; MAJOR each time if STRATEGIC | 111 |
| G417 | Moving the HIVE in any way except launching into its upward CELL | Warning; MAJOR + YELLOW if STRATEGIC | 112 |
| G418 | Using a FLOWER wrongly: balls go in only at the top, only POLLEN comes out, only at the bottom | Warning; MAJOR + YELLOW if STRATEGIC | 112 |
| G419 | Damaging an opponent's robot | Warning; MAJOR + YELLOW if STRATEGIC, RED if it can no longer drive | 113 |
| G420 | Tipping or entangling an opponent's robot | Warning; MAJOR + YELLOW if STRATEGIC, RED in the worst cases | 114 |
| G421 | Pinning an opponent for more than 3 seconds | MAJOR, and one more MAJOR for every 3 seconds it continues | 115 |
| G425 | A drive team member touching a robot, a FIELD element, or a ball that touches a robot or tile | Warning; MAJOR + YELLOW if STRATEGIC | 117 |
| G426 | A person entering NECTAR too early | MINOR per NECTAR | 117 |
| G427 | NECTAR not entered by hand through the LOADING ZONE, touching the tile there first | MINOR per NECTAR | 118 |
| G428 | A person taking a ball off the field | MINOR per ball | 118 |

**Cards:** A RED CARD, or a second YELLOW CARD, disqualifies the team: 0 match points and 0 RP. In playoffs it hits the whole alliance. (Table 10-4, 10.6.1, 10.6.3, p. 92, 93, 95)

**Balls that leave the field:** Field staff put POLLEN back at the nearest convenient place. NECTAR goes back to its own drive team, who may enter it again without a new TIP. (10.8.2, G426, p. 97, 117)

## Before the match
Each robot must be:
- Fully on its own side: columns A-C red, D-F blue
- Touching the perimeter wall
- Not touching a FLOWER and not in its scoring volume
- Not in the LOADING ZONE
- Inside the 18 x 18 x 18 in starting size
- Touching exactly 4 preloaded POLLEN, all on its own side
- Not moving after INIT
(G304, R102, p. 104, 122)

During the match a robot may grow to 18 x 24 x 29 in tall (R105, G416, p. 123, 111) and control at most **4** balls (G407, p. 108).

| Balls | Where they start |
|---|---|
| 40 POLLEN | 4 in each of 4 FLOWERS, 4 in each GARDEN, 4 with each robot |
| 8 NECTAR per alliance | 3 in the raised CELL, 5 with the drive team |

(10.3.1, 9.8, p. 83, 84, 74)

The raised CELL is on the audience side for red and on the far side for blue (11.1, p. 23 (Event Field Setup Guide V1.0)).

The 4 preload POLLEN of a robot that is not there are placed at about the centre of its alliance's LOADING ZONE, against the wall. (10.3.1 A, p. 83)

**Is the setup random?** BIOBUZZ has no random setup. Every match starts with the same layout, and only the way volunteers place the balls may differ slightly. (10.3.1, p. 84)

**New NECTAR:** Each TIP of the alliance's HIVE allows one more of its 5 NECTAR onto the field. With 60 seconds left, all that remain may enter. By hand, own colour only, first contact on the tile in the own LOADING ZONE. (G426, G427, p. 117, 118)

## Field sizes
| Item | Size | Source |
|---|---|---|
| Field, inside the walls | 144 x 144 in, 36 tiles | 9.2, p. 64 |
| ALLIANCE AREA | 97 x 54 in | 9.3, p. 65, 66 |
| LOADING ZONE | 23 x 11 in | 9.3, p. 65, 66 |
| GARDEN | 23 x 2 in | 9.3, p. 65, 66 |
| LOADING ZONE tiles | red A5, blue F2 | 8.3, 8.4, p. 14, 15 (Event Field Setup Guide V1.0) |
| GARDEN tiles | red A1, blue F6 | 8.3, 8.4, p. 14, 15 (Event Field Setup Guide V1.0) |
| HIVE frame | 49.46 x 38.95 in, pivots 43.95 in high | 9.6.1, p. 69 |
| CELL opening | 20 x 14 in, 12 in deep; CELLS 18.8 in apart | 9.6.2, p. 70 |
| Raised CELL opening | 53.5 to 65.6 in above the tiles, HIVE tilted 30° | Fig 9-10, p. 71 |
| FLOWER (4) | 4 in opening, 21.5 in high; bottom opening 3.55 in | 9.7, 9.2, p. 72, 64 |
| POLLEN / NECTAR | 2.8 in yellow / 3.6 in red or blue | 9.8, p. 74 |

The manual allows ±1 in on these sizes (9.1, p. 63). In the official CAD the inside of the walls measures 141.2 in, not 144. The app will use the CAD, which the manual calls the official representation of the field.

## Robot number signs
At least 2 signs. Opposite or adjacent surfaces, at least 90 degrees apart; the top also counts. Each has a solid red or blue background of at least 6.5 x 2.5 in, with solid white Arabic numerals (0-9), not stacked vertically, about 2.25 in tall, with about 0.25 in of background around them (R401, R402, R403, p. 129, 130).

This matches what you asked for: white numbers on red or blue.
