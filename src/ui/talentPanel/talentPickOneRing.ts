/** Dashed outer ring on orbs that belong to a pick-one station group. */

const SEGMENTS = 12;
/** Fraction of each segment that is ink (gaps read as exclusive / either-or). */
const DASH_SPAN = 0.42;

/**
 * Orbits outside the solid state ring so pick-one nodes read as a pair before
 * either is chosen.
 */
export function strokeExclusivePickOneRing(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  stroke: number,
  width = 2,
): void {
  const step = (Math.PI * 2) / SEGMENTS;
  const dash = step * DASH_SPAN;
  g.lineStyle(width, stroke, 1);
  for (let i = 0; i < SEGMENTS; i++) {
    const start = -Math.PI / 2 + i * step;
    g.beginPath();
    g.arc(x, y, radius, start, start + dash, false);
    g.strokePath();
  }
}
