import {
  DEFENSE_MAP,
  defenseFieldTiles,
  defenseGroundTileStep,
  defenseObstaclePlacements,
  defenseObstacleColliderFromPlacement,
} from "../config/defense";
import { footprintTiles, tileKey } from "./structureFootprint";
import { canMountSpike, type MountItem } from "./spikeMount";

export { footprintTiles, tileKey };
import type { StructureTypeId, StructuresConfig } from "./structureTypes";

/** Anything occupying field tiles (saved structure, layout entry or draft). */
export type TileOccupant = {
  typeId: StructureTypeId;
  tileX: number;
  tileY: number;
  /** Saved structures carry these, so spike mounting can skip ruins. */
  uid?: string | undefined;
  hp?: number | undefined;
  ruined?: boolean | undefined;
};

export type PlacementError =
  | "outOfField"
  | "outOfBand"
  | "heroClearing"
  | "rock"
  | "overlap"
  | "typeCap"
  | "totalCap"
  | "locked"
  | "badLevel"
  | "needsWall"
  | "spikeFollow";

/** Rules the placement check runs under (the Fortify scene vs the sandbox). */
export type PlacementRules = {
  /** Yard level (1..the configured yard levels); ignored when `sandbox`. */
  yardLevel: number;
  /** Debug sandbox: every type + tier unlocked, widest band, sandbox cap. */
  sandbox: boolean;
  /** Raised structure cap from cap materials. */
  capBonus?: number;
  /** Raised build-band rows from cap materials. */
  buildBandBonus?: number;
};

export function clampYardLevel(level: number, max = 3): number {
  return Math.min(max, Math.max(1, Math.floor(level) || 1));
}

export function structureCap(
  cfg: StructuresConfig,
  rules: PlacementRules,
): number {
  if (rules.sandbox) return cfg.sandboxMaxStructures;
  const base =
    cfg.maxStructuresByYardLevel[
      clampYardLevel(rules.yardLevel, cfg.maxStructuresByYardLevel.length) - 1
    ] ?? 0;
  return base + (rules.capBonus ?? 0);
}

export function maxTier(cfg: StructuresConfig, rules: PlacementRules): number {
  if (rules.sandbox) return topTier(cfg);
  return (
    cfg.tierByYardLevel[
      clampYardLevel(rules.yardLevel, cfg.tierByYardLevel.length) - 1
    ] ?? 1
  );
}

function globalTierYardLevel(
  cfg: StructuresConfig,
  tier: number,
): number | null {
  const i = cfg.tierByYardLevel.findIndex((t) => t >= tier);
  return i < 0 ? null : i + 1;
}

/** Yard level required to build or upgrade to structure tier `tier`. */
export function yardLevelForStructureTier(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  tier: number,
): number {
  if (tier <= 1) return cfg.types[typeId].yardLevel;
  const row = cfg.types[typeId].levels[tier - 1];
  if (row?.yardLevel !== undefined) return row.yardLevel;
  return globalTierYardLevel(cfg, tier) ?? tier;
}

/** Highest tier of `typeId` allowed under the Yard (and sandbox ignores gates). */
export function maxAllowedLevelForType(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  rules: PlacementRules,
): number {
  const def = cfg.types[typeId];
  if (rules.sandbox) return def.levels.length;
  const globalCap = Math.min(maxTier(cfg, rules), def.levels.length);
  for (let level = globalCap; level >= 1; level--) {
    if (rules.yardLevel >= yardLevelForStructureTier(cfg, typeId, level)) {
      return level;
    }
  }
  return 0;
}

/** Highest tier any type authors; the sandbox unlocks all of them. */
function topTier(cfg: StructuresConfig): number {
  return Math.max(3, ...Object.values(cfg.types).map((t) => t.levels.length));
}

export function isTypeUnlocked(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  rules: PlacementRules,
): boolean {
  return rules.sandbox || cfg.types[typeId].yardLevel <= rules.yardLevel;
}

/** Inclusive tile-row band structures may occupy. */
export function buildBand(
  cfg: StructuresConfig,
  rules: PlacementRules,
): { rowMin: number; rowMax: number } {
  const wide = rules.sandbox || clampYardLevel(rules.yardLevel) >= 3;
  const base = wide
    ? { rowMin: cfg.buildRowMinYard3, rowMax: cfg.buildRowMaxYard3 }
    : { rowMin: cfg.buildRowMin, rowMax: cfg.buildRowMax };
  return {
    rowMin: base.rowMin,
    rowMax: base.rowMax + (rules.buildBandBonus ?? 0),
  };
}

export function isHeroClearingTile(
  cfg: StructuresConfig,
  tileX: number,
  tileY: number,
): boolean {
  return (
    tileX >= cfg.heroClearingColMin &&
    tileX <= cfg.heroClearingColMax &&
    tileY >= cfg.heroClearingRowMin &&
    tileY <= cfg.heroClearingRowMax
  );
}

let reservedCache: {
  placements: ReturnType<typeof defenseObstaclePlacements>;
  field: ReturnType<typeof defenseFieldTiles>;
  tiles: ReadonlySet<number>;
} | null = null;

/**
 * Tiles reserved by the map's rocks: every tile a rock collider touches once
 * inflated by one nav cell (so the art halo stays clear). Default world scale.
 * Memoised per loaded map (the map config replaces its arrays on load).
 */
export function rockReservedTiles(): ReadonlySet<number> {
  const placements = defenseObstaclePlacements();
  const field = defenseFieldTiles();
  if (
    reservedCache?.placements === placements &&
    reservedCache.field === field
  ) {
    return reservedCache.tiles;
  }
  const tiles = computeRockReservedTiles();
  reservedCache = { placements, field, tiles };
  return tiles;
}

function computeRockReservedTiles(): Set<number> {
  const reserved = new Set<number>();
  const field = defenseFieldTiles();
  const step = defenseGroundTileStep();
  const halo = DEFENSE_MAP.cellSize;
  for (const placement of defenseObstaclePlacements()) {
    reserved.add(tileKey(placement.tileX, placement.tileY));
    const rect = defenseObstacleColliderFromPlacement(placement);
    // Tile (tx, ty) spans [tx*step, (tx+1)*step) from the field's top-left corner.
    const left = rect.x - rect.w / 2 - halo + (field.cols * step) / 2;
    const right = rect.x + rect.w / 2 + halo + (field.cols * step) / 2;
    const top = rect.y - rect.h / 2 - halo + (field.rows * step) / 2;
    const bottom = rect.y + rect.h / 2 + halo + (field.rows * step) / 2;
    const tx0 = Math.floor(left / step);
    const tx1 = Math.ceil(right / step) - 1;
    const ty0 = Math.floor(top / step);
    const ty1 = Math.ceil(bottom / step) - 1;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) reserved.add(tileKey(tx, ty));
    }
  }
  return reserved;
}

function tileProblem(
  cfg: StructuresConfig,
  band: { rowMin: number; rowMax: number },
  reserved: ReadonlySet<number>,
  t: { tileX: number; tileY: number },
): PlacementError | null {
  const field = defenseFieldTiles();
  if (t.tileX < 0 || t.tileY < 0) return "outOfField";
  if (t.tileX >= field.cols || t.tileY >= field.rows) return "outOfField";
  if (t.tileY < band.rowMin || t.tileY > band.rowMax) return "outOfBand";
  if (isHeroClearingTile(cfg, t.tileX, t.tileY)) return "heroClearing";
  if (reserved.has(tileKey(t.tileX, t.tileY))) return "rock";
  return null;
}

/** Occupants as the spike-mounting rule sees them (layout entries are always standing). */
function mountItems(existing: readonly TileOccupant[]): MountItem[] {
  return existing.map((s, i) => ({
    uid: s.uid ?? `#${i}`,
    typeId: s.typeId,
    tileX: s.tileX,
    tileY: s.tileY,
    hp: s.hp ?? 1,
    ruined: s.ruined,
  }));
}

/** First rule a placement breaks, or null when it is legal. No lane rule: a sealed field is allowed. */
export function validatePlacement(
  cfg: StructuresConfig,
  rules: PlacementRules,
  existing: readonly TileOccupant[],
  draft: TileOccupant & { level?: number },
  reserved: ReadonlySet<number> = rockReservedTiles(),
): PlacementError | null {
  if (!isTypeUnlocked(cfg, draft.typeId, rules)) return "locked";
  const level = draft.level ?? 1;
  if (level < 1 || level > maxAllowedLevelForType(cfg, draft.typeId, rules)) {
    return "badLevel";
  }
  const band = buildBand(cfg, rules);
  const tiles = footprintTiles(cfg, draft.typeId, draft.tileX, draft.tileY);
  for (const t of tiles) {
    const problem = tileProblem(cfg, band, reserved, t);
    if (problem) return problem;
  }
  const taken = new Set<number>();
  let sameType = 0;
  for (const s of existing) {
    if (s.typeId === draft.typeId) sameType += 1;
    for (const t of footprintTiles(cfg, s.typeId, s.tileX, s.tileY)) {
      taken.add(tileKey(t.tileX, t.tileY));
    }
  }
  if (tiles.some((t) => taken.has(tileKey(t.tileX, t.tileY)))) return "overlap";
  if (
    draft.typeId === "spike_trap" &&
    !canMountSpike(cfg, mountItems(existing), draft.tileX, draft.tileY)
  ) {
    return "needsWall";
  }
  if (existing.length >= structureCap(cfg, rules)) return "totalCap";
  const typeCap = cfg.types[draft.typeId].maxPerLayout;
  if (typeCap > 0 && sameType >= typeCap) return "typeCap";
  return null;
}

/**
 * Verdict for `typeId` anchored at every field tile, row-major
 * (`index = tileY * cols + tileX`): null where `validatePlacement` accepts it,
 * else the first rule it breaks. Fortify's overlay and hover ghost read this,
 * so what they show can never disagree with a tap.
 */
export function placementMap(
  cfg: StructuresConfig,
  rules: PlacementRules,
  existing: readonly TileOccupant[],
  typeId: StructureTypeId,
  reserved: ReadonlySet<number> = rockReservedTiles(),
): (PlacementError | null)[] {
  const { cols, rows } = defenseFieldTiles();
  const out: (PlacementError | null)[] = new Array(cols * rows);
  for (let tileY = 0; tileY < rows; tileY++) {
    for (let tileX = 0; tileX < cols; tileX++) {
      out[tileY * cols + tileX] = validatePlacement(
        cfg,
        rules,
        existing,
        { typeId, tileX, tileY, level: 1 },
        reserved,
      );
    }
  }
  return out;
}

/**
 * Tiles the map itself forbids under these rules (band, rocks, hero
 * clearing), whatever is built: the same check for a 1x1 palisade (always
 * unlocked) on an empty layout.
 */
export function terrainPlacementMap(
  cfg: StructuresConfig,
  rules: PlacementRules,
  reserved: ReadonlySet<number> = rockReservedTiles(),
): (PlacementError | null)[] {
  return placementMap(cfg, rules, [], "palisade", reserved);
}

/** Player-facing text for a placement refusal. */
export function placementErrorText(error: PlacementError): string {
  switch (error) {
    case "outOfField":
      return "Outside the field";
    case "outOfBand":
      return "Too close to the edge";
    case "heroClearing":
      return "Keep the hero's spot clear";
    case "rock":
      return "Blocked by a rock";
    case "overlap":
      return "Something is already there";
    case "typeCap":
      return "Limit reached for this type";
    case "totalCap":
      return "Yard is full - upgrade the Yard";
    case "locked":
      return "Needs a higher Yard level";
    case "badLevel":
      return "Tier not unlocked";
    case "needsWall":
      return "Spike traps must go beside a wall";
    case "spikeFollow":
      return "A mounted spike trap can't follow";
  }
}
