import type { PlayerCardinal, PlayerDirection } from "../content/assets";

export function cardinalFromDelta(
  dx: number,
  dy: number,
): PlayerCardinal | null {
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "e" : "w";
  }
  return dy >= 0 ? "s" : "n";
}

export function cardinalFromAngle(radians: number): PlayerCardinal {
  const deg = (radians * 180) / Math.PI;
  if (deg >= -45 && deg < 45) return "e";
  if (deg >= 45 && deg < 135) return "s";
  if (deg >= -135 && deg < -45) return "n";
  return "w";
}

/** 8-dir order clockwise from east; angles grow clockwise because y points down. */
const DIRECTIONS_CLOCKWISE: PlayerDirection[] = [
  "e",
  "se",
  "s",
  "sw",
  "w",
  "nw",
  "n",
  "ne",
];

/** Extra degrees past a sector border before the facing flips. */
export const PLAYER_FACING_HYSTERESIS_DEG = 8;

const HALF_SECTOR_DEG = 22.5;

function directionFromDegrees(deg: number): PlayerDirection {
  const sector = Math.floor(((deg + HALF_SECTOR_DEG) % 360) / 45);
  return DIRECTIONS_CLOCKWISE[sector]!;
}

/** 8-sector hero facing for a movement delta; null when the delta is zero. */
export function directionFromDelta(
  dx: number,
  dy: number,
  previous?: PlayerDirection,
): PlayerDirection | null {
  if (dx === 0 && dy === 0) return null;
  return directionFromAngle(Math.atan2(dy, dx), previous);
}

/**
 * 8-sector hero facing for an angle; each sector spans 45° around its name.
 * With a previous facing, the old sector holds until the angle passes its
 * border by `PLAYER_FACING_HYSTERESIS_DEG`, so small aim jitter at a border
 * does not flip the row back and forth.
 */
export function directionFromAngle(
  radians: number,
  previous?: PlayerDirection,
): PlayerDirection {
  const deg = ((((radians * 180) / Math.PI) % 360) + 360) % 360;
  if (previous !== undefined) {
    const center = DIRECTIONS_CLOCKWISE.indexOf(previous) * 45;
    const offCenter = Math.abs(((deg - center + 540) % 360) - 180);
    if (offCenter <= HALF_SECTOR_DEG + PLAYER_FACING_HYSTERESIS_DEG) {
      return previous;
    }
  }
  return directionFromDegrees(deg);
}
