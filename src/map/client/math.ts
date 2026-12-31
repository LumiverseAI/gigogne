/** A card in the world, or inside its parent: its left, its top and its width. Every card has the same shape. */
export type Place = [x: number, y: number, width: number];
/** A rectangle inside a card. */
export type Area = [x: number, y: number, width: number, height: number];

export const mix = (a: number, b: number, share: number) => a + (b - a) * share;
export const clamp = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
/** From 0, when `x` is `a`, to 1, when it is `b`, with a soft start and a soft end. */
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp(0, (x - a) / (b - a), 1);
  return t * t * (3 - 2 * t);
};
