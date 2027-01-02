import { GAME } from "../../config";
import type { DefenseObstacleRect } from "../../config/defense";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { propInstanceVariation } from "./adventureDecor";
import {
  ADVENTURE_TILE_SIZE,
  type AdventureWorldRect,
  adventureWorldRect,
} from "./adventureWorld";

/** Stage rectangle inside the 540×1200 UI canvas. */
export const ADVENTURE_MAP_RECT = {
  x: 24,
  y: 164,
  w: GAME.width - 48,
  h: 672,
} as const;

/** World bounds of the Adventure nav grid (one grid for every map). */
export const ADVENTURE_NAV_BOUNDS = {
  minX: ADVENTURE_MAP_RECT.x,
  minY: ADVENTURE_MAP_RECT.y,
  maxX: ADVENTURE_MAP_RECT.x + ADVENTURE_MAP_RECT.w,
  maxY: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h,
} as const;

/** A* cell size for the Adventure grid (same scale as the Defense field). */
export const ADVENTURE_NAV_CELL_PX = 16;

/** Default stage fill and outline colours when a map row omits them. */
export const ADVENTURE_DEFAULT_GROUND = 0x1d3328;
export const ADVENTURE_DEFAULT_ACCENT = 0x3f6b52;

/**
 * Legacy solid props used when a map row has no `props`. Kept clear of the
 * legacy player start and enemy spawn rows.
 */
export const ADVENTURE_PROPS: readonly DefenseObstacleRect[] = [
  {
    x: ADVENTURE_MAP_RECT.x + 300,
    y: ADVENTURE_MAP_RECT.y + 340,
    w: 58,
    h: 44,
  },
  {
    x: ADVENTURE_MAP_RECT.x + 150,
    y: ADVENTURE_MAP_RECT.y + 430,
    w: 46,
    h: 46,
  },
  {
    x: ADVENTURE_MAP_RECT.x + 400,
    y: ADVENTURE_MAP_RECT.y + 520,
    w: 52,
    h: 40,
  },
];

export type AdventureMapLayout = {
  /** World rectangle this layout's normalised points are fractions of. */
  world: AdventureWorldRect;
  props: DefenseObstacleRect[];
  playerStart: { x: number; y: number };
  ground: number;
  accent: number;
  zonePosition: (zone: string) => { x: number; y: number };
  enemySpawn: (slot: number, zone?: string) => { x: number; y: number };
};

function stagePoint(
  world: AdventureWorldRect,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: world.x + x * world.w,
    y: world.y + y * world.h,
  };
}

function legacyPlayerStart(): { x: number; y: number } {
  return {
    x: ADVENTURE_MAP_RECT.x + 90,
    y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h - 90,
  };
}

function legacyZonePosition(
  zone: string,
  map?: AdventureMapDef,
): { x: number; y: number } {
  const listed = map?.spawnZones.indexOf(zone) ?? -1;
  const index = Math.max(listed, 0);
  return {
    x: ADVENTURE_MAP_RECT.x + 110 + (index % 2) * 210,
    y: ADVENTURE_MAP_RECT.y + 130 + Math.floor(index / 2) * 150,
  };
}

function legacyEnemySpawn(slot: number): { x: number; y: number } {
  const col = slot % 4;
  const row = Math.floor(slot / 4) % 3;
  return {
    x: ADVENTURE_MAP_RECT.x + 70 + col * 117,
    y: ADVENTURE_MAP_RECT.y + 90 + row * 70,
  };
}

function clampSpawn(
  world: AdventureWorldRect,
  x: number,
  y: number,
): { x: number; y: number } {
  const inset = 28;
  return {
    x: Math.min(world.x + world.w - inset, Math.max(world.x + inset, x)),
    y: Math.min(world.y + world.h - inset, Math.max(world.y + inset, y)),
  };
}

function hexToColor(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  return Number.parseInt(value.slice(1), 16);
}

function stageProps(
  map: AdventureMapDef | undefined,
  world: AdventureWorldRect,
): DefenseObstacleRect[] {
  const base = !map?.props
    ? [...ADVENTURE_PROPS]
    : map.props.map((prop, index) => {
        const { scale } = propInstanceVariation(map.id, index);
        return {
          x: world.x + prop.x * world.w,
          y: world.y + prop.y * world.h,
          // Prop sizes stay relative to the on-screen stage and scale with
          // their deterministic per-instance variation so hitboxes match art.
          w: prop.w * ADVENTURE_MAP_RECT.w * scale,
          h: prop.h * ADVENTURE_MAP_RECT.h * scale,
        };
      });
  for (const b of map?.buildingBlocks ?? []) {
    base.push({
      x: world.x + (b.col + b.cols / 2) * ADVENTURE_TILE_SIZE,
      y: world.y + (b.row + b.rows / 2) * ADVENTURE_TILE_SIZE,
      w: b.cols * ADVENTURE_TILE_SIZE,
      h: b.rows * ADVENTURE_TILE_SIZE,
    });
  }
  for (const lm of map?.landmarks ?? []) {
    if (!lm.solid) continue;
    base.push({
      x: world.x + lm.x * world.w,
      y: world.y + lm.y * world.h,
      w: lm.w * 0.65,
      h: lm.h * 0.55,
    });
  }
  return base;
}

/** Resolve a map row into stage geometry, colours and spawn helpers. */
export function adventureMapLayout(map?: AdventureMapDef): AdventureMapLayout {
  const world = adventureWorldRect(map);
  const zonePosition = (zone: string): { x: number; y: number } => {
    const point = map?.zonePositions?.[zone];
    if (point) return stagePoint(world, point.x, point.y);
    return legacyZonePosition(zone, map);
  };
  const playerStart = map?.playerStart
    ? stagePoint(world, map.playerStart.x, map.playerStart.y)
    : legacyPlayerStart();
  const enemySpawn = (
    slot: number,
    zone?: string,
  ): { x: number; y: number } => {
    if (zone !== undefined && map?.zonePositions?.[zone]) {
      const center = zonePosition(zone);
      const angle = (slot % 8) * (Math.PI / 4);
      const radius = 22 + Math.floor(slot / 8) * 16;
      return clampSpawn(
        world,
        center.x + Math.cos(angle) * radius,
        center.y + Math.sin(angle) * radius,
      );
    }
    return legacyEnemySpawn(slot);
  };
  return {
    world,
    props: stageProps(map, world),
    playerStart,
    ground: hexToColor(map?.ground, ADVENTURE_DEFAULT_GROUND),
    accent: hexToColor(map?.accent, ADVENTURE_DEFAULT_ACCENT),
    zonePosition,
    enemySpawn,
  };
}

/** Legacy hero start helper (no map row). */
export function adventurePlayerStart(map?: AdventureMapDef): {
  x: number;
  y: number;
} {
  return adventureMapLayout(map).playerStart;
}

/** Spawn point for one real enemy body, at its zone when the map gives one. */
export function adventureEnemySpawnPosition(
  slot: number,
  zone?: string,
  map?: AdventureMapDef,
): {
  x: number;
  y: number;
} {
  return adventureMapLayout(map).enemySpawn(slot, zone);
}

/** Row position for one objective interaction button below the stage. */
export function adventureInteractionPosition(index: number): {
  x: number;
  y: number;
} {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: ADVENTURE_MAP_RECT.x + 86 + col * 160,
    y: ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h + 32 + row * 48,
  };
}
