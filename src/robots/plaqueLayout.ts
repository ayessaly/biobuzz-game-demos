/** Plaque sizes in millimetres, kept apart from the drawing so they can be tested. */
export const PLAQUE = {
  // The asked minimum is 165 x 64, but 57 mm digits with 6 mm margins need 69 mm of height,
  // and five digits read better on the full 178 mm between the tower edges and the Control Hub.
  width: 178,
  height: 70,
  thickness: 3,
  digitHeight: 57,
  margin: 6.5,
  digitGap: 5,
} as const;

export interface DigitBox { x: number; y: number; w: number; h: number }

/** Boxes (from the top left corner) that each digit has to fill exactly. */
export function digitBoxes(count: number): DigitBox[] {
  const { width, height, digitHeight, margin, digitGap } = PLAQUE;
  const w = Math.min(36, (width - 2 * margin - digitGap * (count - 1)) / count);
  const total = w * count + digitGap * (count - 1);
  return Array.from({ length: count }, (_, i) => ({
    x: (width - total) / 2 + i * (w + digitGap), y: (height - digitHeight) / 2, w, h: digitHeight,
  }));
}
