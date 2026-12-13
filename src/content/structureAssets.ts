import type { StructureTypeId } from "../structures/structureTypes";
import { isWallTileType } from "../structures/wallConnections";

/**
 * Fortify structure art under `public/assets/structures/`: Pixor CC0 sprites,
 * palette-mapped to the field palette (see docs/STRUCTURES.md "Art pipeline" and
 * CREDITS.md). 64 px cells, one image per file.
 */
export const STRUCTURE_ASSET_ROOT = "assets/structures";

export const STRUCTURE_IMAGE_ASSETS = [
  { key: "structure_palisade_l1", file: "palisade_l1.png" },
  { key: "structure_palisade_l2", file: "palisade_l2.png" },
  { key: "structure_wall", file: "wall_low.png" },
  { key: "structure_wall_damaged", file: "wall_damaged.png" },
  { key: "structure_wall_ruin", file: "wall_ruin.png" },
  { key: "structure_debris_wood", file: "debris_wood.png" },
  { key: "structure_tar_pit", file: "tar_pit.png" },
  { key: "structure_tar_pit_l2", file: "tar_pit_l2.png" },
  { key: "structure_tar_pit_l3", file: "tar_pit_l3.png" },
  { key: "structure_powder_keg", file: "powder_keg.png" },
  { key: "structure_powder_keg_l2", file: "powder_keg_l2.png" },
  { key: "structure_powder_keg_l3", file: "powder_keg_l3.png" },
] as const;

/** Animated sheets (frames side by side, `frameWidth` px each). */
export const STRUCTURE_SHEET_ASSETS = [
  {
    key: "structure_spike_trap",
    file: "spike_trap.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_spike_trap_l2",
    file: "spike_trap_l2.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_spike_trap_l3",
    file: "spike_trap_l3.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  // Turrets: four facings stacked vertically, rows S / E / N / W.
  {
    key: "structure_arrow_turret",
    file: "arrow_turret.png",
    frameWidth: 48,
    frameHeight: 48,
  },
  {
    key: "structure_arrow_turret_l2",
    file: "arrow_turret_l2.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_arrow_turret_l3",
    file: "arrow_turret_l3.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_ballista",
    file: "ballista.png",
    frameWidth: 72,
    frameHeight: 72,
  },
  // The heavier ballista: a copy of the L1 sheet until dedicated art lands, so
  // it keeps all four facings.
  {
    key: "structure_ballista_l2",
    file: "ballista_l2.png",
    frameWidth: 72,
    frameHeight: 72,
  },
  // The catapult attack sheet: six frames per facing row, cocked to arm
  // forward, so a facing row's frames are `row * 6 .. row * 6 + 5`.
  // The trebuchet sheet is the same idea, five frames per facing row.
  {
    key: "structure_catapult",
    file: "catapult.png",
    frameWidth: 80,
    frameHeight: 80,
  },
  {
    key: "structure_catapult_l2",
    file: "catapult_l2.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_fx_explosion",
    file: "fx_explosion.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_fx_fire_small",
    file: "fx_fire_small.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_fx_spark_burst",
    file: "fx_spark_burst.png",
    frameWidth: 64,
    frameHeight: 64,
  },
  {
    key: "structure_fx_smoke_puff",
    file: "fx_smoke_puff.png",
    frameWidth: 64,
    frameHeight: 64,
  },
] as const;

/** Texture keys of the trap / blast effects. */
export const STRUCTURE_FX = {
  explosion: "structure_fx_explosion",
  fire: "structure_fx_fire_small",
  sparks: "structure_fx_spark_burst",
  smoke: "structure_fx_smoke_puff",
} as const;

/**
 * On-screen scale of a body sheet. Most sheets draw the engine at the same
 * pixel scale inside their frame, so stretching them to the footprint keeps
 * them the same size. The trebuchet (the catapult's tier 2) is cut at 64 px
 * against the catapult's 80, so it needs that ratio back to read as the same
 * size engine on the field.
 */
const BODY_ART_SCALE: Record<string, number> = {
  structure_catapult_l2: 80 / 64,
};

/** Scale a body sheet is drawn at (`structureArtScale`). */
export function structureArtScale(textureKey: string): number {
  return BODY_ART_SCALE[textureKey] ?? 1;
}

/**
 * Types whose sheet holds one drawing (the Pixor side elevation) instead of a
 * drawing per facing: the catapult and its trebuchet tier. Their sprite mirrors
 * to the shot; the ballista swaps rows because it has real art for all four.
 */
export function structureTurnsToFire(typeId: StructureTypeId): boolean {
  return typeId === "catapult";
}

/**
 * Whether a drawn-west siege engine must be mirrored to face the shot. Pixor
 * draws its catapult and trebuchet throwing west, so a shot with an eastward
 * component shows the sheet mirrored and a westward one shows it as drawn.
 * The sheet holds no drawing for the other two directions, and rotating the
 * side elevation puts the wheels on their side, so the engine mirrors and
 * stays upright instead of turning.
 */
export function structureMirrorToFire(angleRad: number): boolean {
  if (!Number.isFinite(angleRad)) return false;
  // A straight north or south shot is not eastward: cos(+/-pi/2) is ~6e-17.
  return Math.cos(angleRad) > 1e-9;
}

/** Sheet row (0 S, 1 E, 2 N, 3 W) of the facing closest to `angleRad` (0 = east, +y = south). */
export function turretFacingRow(angleRad: number): number {
  const quarter = Math.PI / 2;
  const a = ((angleRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const q = Math.round(a / quarter) % 4; // 0 E, 1 S, 2 W, 3 N
  return [1, 0, 3, 2][q]!;
}

/**
 * Frames in each facing row of a body sheet (1 for a still piece). Only the two
 * siege engines carry a swing: the catapult (six frames, cocked to arm forward)
 * and the trebuchet (five frames, loaded arm to arm forward).
 */
const ATTACK_SWING_FRAMES: Record<string, number> = {
  structure_catapult: 6,
  structure_catapult_l2: 5,
};

export function structureRowFrames(textureKey: string): number {
  return ATTACK_SWING_FRAMES[textureKey] ?? 1;
}

/**
 * Frame of a body sheet's facing row (0 S, 1 E, 2 N, 3 W) at animation step
 * `step` (0 = at rest). A still sheet has one frame per row, so its frame is
 * the row itself.
 */
export function facingFrame(textureKey: string, row: number, step = 0): number {
  return row * structureRowFrames(textureKey) + step;
}

/** Frames in each effect sheet. */
export const STRUCTURE_FX_FRAMES = {
  spike: 12,
  explosion: 10,
  fire: 6,
  sparks: 6,
  smoke: 12,
} as const;

export const STRUCTURE_TEXTURE = {
  damaged: "structure_wall_damaged",
  ruin: "structure_wall_ruin",
  debris: "structure_debris_wood",
} as const;

/**
 * Texture key of a connected wall variant: the wall's own sprite plus a 4-bit
 * link mask (`wallLinkMasks`), baked at runtime by `ensureWallTexture`. Only the
 * autotiling types have one (`isWallTileType`); a palisade L1 has none (it is a
 * fence row, not a wall) and an isolated tile (mask 0) keeps the plain sprite.
 * The `wall` type has a single tier, so its key carries no level.
 */
export function wallConnectTexture(
  typeId: StructureTypeId,
  level: number,
  mask: number,
): string | null {
  if (!isWallTileType(typeId)) return null;
  const links = Number.isFinite(mask) ? Math.trunc(mask) & 0b1111 : 0;
  if (links === 0) return null;
  if (typeId === "wall") return `structure_wall_c${links}`;
  const t = Math.min(ART_TIERS.palisade, tier(level));
  if (t === 1) return null;
  return `structure_palisade_l${t}_c${links}`;
}

/** Tier (1..3) of a structure level, clamped; junk levels read as L1. */
function tier(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(3, Math.max(1, Math.floor(level)));
}

/**
 * Art tiers loaded per type (one sprite per tier under `assets/structures/`).
 * A level above the count clamps to the top sprite, so junk data can never ask
 * for a texture that is not loaded. `structureAssets.test.ts` keeps this in
 * step with the level ladders in `structures.json`.
 */
const ART_TIERS: Record<StructureTypeId, number> = {
  palisade: 2,
  wall: 1,
  spike_trap: 3,
  tar_pit: 3,
  powder_keg: 3,
  arrow_turret: 3,
  ballista: 2,
  catapult: 2,
};

/** Level of art to draw for a type: the level, clamped to that type's tiers. */
function artTier(typeId: StructureTypeId, level: number): number {
  return Math.min(ART_TIERS[typeId], tier(level));
}

/**
 * Body texture for a structure type at a level (1..3). Every type has its own
 * art per tier, under the type's own name: `structure_catapult`, then
 * `structure_catapult_l2` (a palisade carries the level on the plain key). `connections` is the wall link mask: a wall tile with neighbours is
 * drawn from its connected variant instead of the bare segment.
 */
export function structureBodyTexture(
  typeId: StructureTypeId,
  level: number,
  connections = 0,
): string {
  const t = artTier(typeId, level);
  const plain =
    typeId === "palisade"
      ? `structure_palisade_l${t}`
      : t === 1
        ? `structure_${typeId}`
        : `structure_${typeId}_l${t}`;
  return wallConnectTexture(typeId, level, connections) ?? plain;
}

/** Autotiling wall bodies swap to the cracked sprite below this HP share. */
export const STRUCTURE_DAMAGED_HP_SHARE = 0.5;

/** Texture for a structure as it looks right now: ruin, cracked, or its normal body. */
export function structureArtKey(s: {
  typeId: StructureTypeId;
  level: number;
  hp: number;
  hpMax: number;
  ruined: boolean;
  /** Wall link mask (`wallLinkMasks`). */
  connections?: number | undefined;
}): string {
  if (s.ruined) return STRUCTURE_TEXTURE.ruin;
  const body = structureBodyTexture(s.typeId, s.level, s.connections ?? 0);
  if (isWallTileType(s.typeId) && s.hp < s.hpMax * STRUCTURE_DAMAGED_HP_SHARE) {
    return STRUCTURE_TEXTURE.damaged;
  }
  return body;
}
