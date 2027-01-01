import type { DefenseObstacleRect } from "../../config/defense";

export type AllySpawnSpot = { x: number; y: number };

export type AllySpawnArea = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/** Candidate offsets (world units) beside, behind and around the hero. */
const CANDIDATE_OFFSETS_WU: readonly (readonly [number, number])[] = [
  [-72, 24],
  [72, 24],
  [-64, 64],
  [64, 64],
  [0, 88],
  [-96, 0],
  [96, 0],
  [0, -88],
];

function blocked(
  x: number,
  y: number,
  radius: number,
  props: readonly DefenseObstacleRect[],
): boolean {
  return props.some((rect) => {
    const cx = Math.max(rect.x - rect.w / 2, Math.min(x, rect.x + rect.w / 2));
    const cy = Math.max(rect.y - rect.h / 2, Math.min(y, rect.y + rect.h / 2));
    return Math.hypot(x - cx, y - cy) < radius;
  });
}

/**
 * Spots for contract allies on adventure map arrival: beside or behind the
 * hero, inside the map, clear of solid props and of each other. Falls back to
 * the hero's spot only when every candidate is blocked.
 */
export function adventureAllySpawnSpots(
  hero: AllySpawnSpot,
  count: number,
  wu: (n: number) => number,
  props: readonly DefenseObstacleRect[],
  area: AllySpawnArea,
  bodyRadiusPx: number,
): AllySpawnSpot[] {
  const spots: AllySpawnSpot[] = [];
  const gap = wu(56);
  for (let i = 0; i < count; i++) {
    let chosen: AllySpawnSpot | null = null;
    for (const [dx, dy] of CANDIDATE_OFFSETS_WU) {
      const x = hero.x + wu(dx);
      const y = hero.y + wu(dy);
      if (
        x < area.minX + bodyRadiusPx ||
        x > area.maxX - bodyRadiusPx ||
        y < area.minY + bodyRadiusPx ||
        y > area.maxY - bodyRadiusPx
      ) {
        continue;
      }
      if (blocked(x, y, bodyRadiusPx, props)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < gap)) continue;
      chosen = { x, y };
      break;
    }
    spots.push(chosen ?? { x: hero.x, y: hero.y });
  }
  return spots;
}
