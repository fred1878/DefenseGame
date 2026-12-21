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

/** 8-sector hero facing for a movement delta; null when the delta is zero. */
export function directionFromDelta(
  dx: number,
  dy: number,
): PlayerDirection | null {
  if (dx === 0 && dy === 0) return null;
  return directionFromAngle(Math.atan2(dy, dx));
}

/** 8-sector hero facing for an angle; each sector spans 45° around its name. */
export function directionFromAngle(radians: number): PlayerDirection {
  const deg = ((((radians * 180) / Math.PI) % 360) + 360) % 360;
  const sector = Math.floor(((deg + 22.5) % 360) / 45);
  return DIRECTIONS_CLOCKWISE[sector]!;
}
