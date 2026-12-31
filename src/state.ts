/**
 * The one contract between the player and the 3D view: everything that moves, at one instant.
 * A Scenario is a pure function of time, so any t can be shown in any order.
 */
import type { Alliance, BallKind, FieldData, Vec3 } from './data';
import type { Category, Severity } from './rules';
import type { Summary } from './scenarios/recorded';
import type { Tray } from './robots/genericShape';
import type { FieldFacts, GameEvent } from './scoring';

/** Position of the robot origin on the floor; yaw about +Y in radians, 0 = front towards -Z (far wall). */
export interface Pose { x: number; z: number; yaw: number }

export type RobotKind = 'starterbot' | 'generic';
export interface StarterBotState {
  kind: 'starterbot';
  pose: Pose;
  /** Distance rolled by each side of the tank drive, metres, forward positive. */
  travelLeft: number;
  travelRight: number;
  /** Angles in radians, positive = working direction from robot.json. */
  intake: number;
  windmill: number;
  launcher: number;
  armLift: number;
}
/** The invented robot: mecanum wheels and a tray on a lift. */
export interface GenericState {
  kind: 'generic';
  pose: Pose;
  /** Metres rolled: front left, front right, rear left, rear right. */
  rolled: [number, number, number, number];
  tray: Tray;
  /** Roller angle in radians, positive = pulls a ball in. */
  roller: number;
}
export type RobotState = StarterBotState | GenericState;

export interface SimState {
  /** Same order as Scenario.robots. */
  robots: RobotState[];
  /** rotation.x of each hive, radians. Negative = audience cell up. */
  hives: { red: number; blue: number };
  /** Ball centres, metres; order: pollen, nectar_red, nectar_blue as listed in field.json. */
  balls: Vec3[];
  /** Practice floor: no HIVES, no FLOWERS. */
  bare?: boolean;
}

export interface Caption { from: number; key: CaptionKey }
export type CaptionKey = 'capStart' | 'capLaunch' | 'capEnough' | 'capTipped' | 'capDrive' | 'capSkip' | 'capAutoEnd'
  | 'capFlStart' | 'capFlPick' | 'capFlVolume' | 'capFlRed' | 'capFlBlue' | 'capFlRed2' | 'capSkipEnd' | 'capFlEnd'
  | 'capGaStart' | 'capGaRoll' | 'capGaFull' | 'capGaEnd'
  | 'capEnStart' | 'capEnShoot' | 'capEnPark' | 'capEnEnd'
  | 'capToField' | 'capToHives' | 'capToCells' | 'capToBalls' | 'capToFlower' | 'capToGarden' | 'capToLoading' | 'capToRobots'
  | 'capRun' | 'capRunLaunch' | 'capRunDrive' | 'capRunEndLeave' | 'capRunEndNone' | 'capDuo' | 'capDuoSecond' | 'capDuoEnd' | 'capSide'
  | 'capNewStart' | 'capNewAuto' | 'capNewTeleop' | 'capNewMinute' | 'capNewEnd' | 'capStrongStart' | 'capStrongAuto' | 'capStrongTeleop' | 'capStrongMinute' | 'capStrongEnd'
  | 'capTransition' | 'capWhistle' | 'capRest'
  | 'capPairStart' | 'capPairWait' | 'capPairFill' | 'capPairEnd' | 'capTwoFill' | 'capTwoPick' | 'capTwoAgain' | 'capTwoTip' | 'capTwoEnd' | 'noteFlower'
  | 'capMatchReady' | 'capMatchAuto' | 'capMatchWait' | 'capMatchDrive' | 'capRefWatch' | 'capRefVote' | 'capRefOk'
  | 'capLab' | 'capLabWorking' | 'capLabInit' | 'capLabLive' | 'capLabReplay' | 'capLabError'
  | 'capG402Start' | 'capG402Wrong' | 'capG402Right' | 'capG403Start' | 'capG403Wrong' | 'capG403Right' | 'capG407Start' | 'capG407Wrong' | 'capG407Fix' | 'capG407Right'
  | 'capG408Start' | 'capG408Wrong' | 'capG408Fix' | 'capG408Right' | 'capG409Start' | 'capG409Wrong' | 'capG409Next' | 'capG409Right' | 'capG410Start' | 'capG410Way' | 'capG410Wrong' | 'capG410Wait' | 'capG410Right'
  | 'capG421Start' | 'capG421Count' | 'capG421Wrong' | 'capG421Off' | 'capG421Right' | 'capG421End' | 'capG426Start' | 'capG426Wrong' | 'capG426Tip' | 'capG426Right';
export type PinKey = 'red' | 'blue' | 'pinAudience' | 'pinFar' | 'hiveRed' | 'hiveBlue' | 'pinCellUp' | 'pinCellDown' | 'pollen' | 'nectarRed'
  | 'pinTop' | 'pinVolume' | 'pinBottom' | 'garden' | 'pinLoading' | 'pinArea' | 'pinStarter' | 'pinGeneric';
export type RoleKey = 'roleHive' | 'roleHelp' | 'roleFlower';
export type SceneKey = 'tour' | 'demoTip' | 'demoFlower' | 'demoGarden' | 'demoEnd' | 'runGobilda' | 'runPark' | 'runSide' | 'runDuo' | 'codeRoute' | 'codeTwoTips' | 'lab' | 'referee' | 'match' | 'matchNew' | 'matchStrong'
  | 'foulG402' | 'foulG403' | 'foulG407' | 'foulG408' | 'foulG409' | 'foulG410' | 'foulG421' | 'foulG426';

/** Camera views. 'guided' follows the scenario's own list. */
export type ViewId = 'guided' | 'overview' | 'top' | 'hives' | 'balls' | `hive:${Alliance}` | `flower:${string}` | `garden:${Alliance}` | `loading:${Alliance}` | `robot:${number}` | /** The same robot from its other side. */ `beside:${number}`;
/** Something on the field that can be lit up. */
export type Spot = `hive:${Alliance}` | `loading:${Alliance}` | `garden:${Alliance}` | `flower:${string}`;
/** A name shown at a place in the picture, between two clip times. */
export interface Pin { from: number; to: number; key: PinKey; at: Vec3 }
/** A ball that has just arrived where it would score if the match ended now; match time. */
export interface Placed { t: number; team: number; category: Category; spot: Spot }

/** What a referee calls, in match time. 'count' = the referee counts the seconds of a pin; a warning costs nothing. */
export interface Call { t: number; until: number; team: number; severity: Severity | 'warning' | 'count'; rule: string }

export interface Scenario {
  labelKey: SceneKey;
  /** Length of the clip. All times below that are called match time count from the start of the match instead. */
  duration: number;
  /** Clip time → match time. They differ only when a demo cuts out a wait. */
  matchTime(t: number): number;
  /** Match time → clip time. */
  clipTime(match: number): number;
  /** Team list index of every robot on the field. */
  robots: number[];
  /** What each of them is; 'starterbot' when left out. */
  kinds?: RobotKind[];
  /** What each robot does for its alliance, shown beside its number. */
  roles?: RoleKey[];
  /** A whole match: ranking points are shown at the end. */
  full?: boolean;
  /** Close-up views offered next to overview and top; both HIVES when left out. */
  closeUps?: ViewId[];
  /** Camera of the 'guided' view, in clip time order. */
  guide?: { from: number; view: ViewId }[];
  pins?: Pin[];
  placed?: Placed[];
  /** Referee signals. */
  calls?: Call[];
  /** The viewer is the referee: name, signals and explanations stay hidden until the answer. */
  referee?: boolean;
  /** An assumption that stays on the picture. */
  note?: CaptionKey;
  /** Is this clip time shown in slow motion? */
  slow?(t: number): boolean;
  /** What is lit up at a clip time, apart from fresh points. */
  lit?(t: number): { at: Spot; alliance: Alliance; strength: number }[];
  /** What happened, in match time, for the scoring engine. Never points. */
  events: GameEvent[];
  /** Only for recorded runs of real code: per robot the file name and Driver Hub text at a clip time, results of the repeats. */
  program?: { summary?: Summary; parts: { team: number; file: string; screen(t: number): string }[] };
  /** Explanations, in clip time order. */
  captions: Caption[];
  /** What would be assessed if the running period ended at this match time. */
  factsAt(match: number): FieldFacts;
  stateAt(t: number): SimState;
}

/** Kind of ball number i in SimState.balls. */
export function ballKinds(f: FieldData): BallKind[] {
  return (['pollen', 'nectar_red', 'nectar_blue'] as const).flatMap((k) => f.staged[k].map(() => k));
}

export function toWorld(p: Pose, v: Vec3): Vec3 {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.x + c * v[0] + s * v[2], v[1], p.z - s * v[0] + c * v[2]];
}
