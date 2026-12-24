/** Types for the two measured data files in public/models, and how to fetch them. */
export type Vec3 = [number, number, number];
export type Alliance = 'red' | 'blue';
export type BallKind = 'pollen' | 'nectar_red' | 'nectar_blue';

export interface Rect { x: [number, number]; z: [number, number] }
export interface FrameSegment { name: string; a: Vec3; b: Vec3; radius: number }
export interface HiveData {
  file: string;
  pivot: Vec3;
  cad_rotation_x_deg: number;
  cells: {
    local_z_sign: number; back_wall_z: number; opening: { plane_z: number; y: [number, number] };
    planes: { list: { name: string; n: Vec3; d: number; open?: boolean }[] };
  }[];
}
export interface FlowerData {
  center: Vec3;
  /** The scoring volume runs from the bottom of the middle ring to the top of the top ring. */
  rings: Record<'top' | 'middle', { y_bottom: number; y_top: number }>;
  inward: Vec3;
  pipes: { x: number; z: number; radius: number }[];
}
export interface FieldData {
  frame: { segments: FrameSegment[] };
  balls: Record<'pollen' | 'nectar_red' | 'nectar_blue', { color_srgb_hex: string }> &
    Record<'pollen' | 'nectar', { radius: number }>;
  staged: Record<BallKind, Vec3[]>;
  staged_where: Record<BallKind, string[]>;
  hives: Record<Alliance, HiveData>;
  flowers: Record<string, FlowerData>;
  zones: Record<Alliance, { loading_zone: Rect; garden: Rect }>;
  walls: { inner_x: [number, number]; inner_z: [number, number]; height: number };
}

export interface PlaquePlace { name: string; centre: Vec3; normal: Vec3; up: Vec3 }
export interface RobotData {
  dimensions: { bounds: { min: Vec3; max: Vec3 }; withoutPowerSwitch: { length: number; width: number; height: number }; startingCube: number };
  drive: { wheelRadius: number; trackWidth: { middle: number } };
  movingNodes: Record<string, { axis: Vec3 }>;
  pollen: { storage: { slot: number; p: Vec3 }[]; path: { p: Vec3; what: string }[]; launcher: { exitPoint: Vec3; elevationDeg: number } };
  plaques: PlaquePlace[];
}

/** The one-file build (scripts/single.mjs) carries the models inside the page. */
const inside = (globalThis as { __models?: Record<string, string> }).__models;
/** True in the one-file copy people download. */
export const isLocalCopy = inside !== undefined;
export const modelUrl = (file: string): string => inside?.[file] ?? `${import.meta.env.BASE_URL}models/${file}`;

export async function fetchJson<T>(file: string): Promise<T> {
  const r = await fetch(modelUrl(file));
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return (await r.json()) as T;
}
