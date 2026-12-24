/** Geometry of the invented robot as pure maths: used by the scenarios to place balls and by the 3D view to place parts. */
import type { Outline } from '../collision';
import type { Vec3 } from '../data';
import g from '../config/generic.json';

/** Tray position: height of its floor in the middle, how far it slides out, tilt in radians (positive = mouth down). */
export interface Tray { lift: number; reach: number; tilt: number }

export const genericOutline: Outline = {
  minX: -g.size.width / 2, maxX: g.size.width / 2, minZ: -g.size.length / 2, maxZ: g.size.length / 2, height: g.size.height,
};
/** The tray lies flat on the tiles, ready to take a ball. */
export const TRAY_DOWN: Tray = { lift: g.tray.floor, reach: 0, tilt: 0 };

/** Robot-space centre of a ball of this radius, `s` metres from the mouth along the tray. */
export function inTray(tray: Tray, s: number, radius: number): Vec3 {
  const { length, mouthZ } = g.tray, d = s - length / 2, c = Math.cos(tray.tilt), k = Math.sin(tray.tilt);
  return [0, tray.lift + radius * c + d * k, mouthZ - tray.reach + length / 2 + d * c - radius * k];
}
