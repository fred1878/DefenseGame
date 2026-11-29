import type { StructureTypeId } from "../structures/structureTypes";

/**
 * Fortify structure art under `public/assets/structures/`: Pixor CC0 sprites,
 * palette-mapped to the field palette (see docs/STRUCTURES.md "Art pipeline" and
 * CREDITS.md). 64 px cells, one image per file.
 */
export const STRUCTURE_ASSET_ROOT = "assets/structures";

export const STRUCTURE_IMAGE_ASSETS = [
  { key: "structure_palisade_l1", file: "palisade_l1.png" },
  { key: "structure_palisade_l2", file: "palisade_l2.png" },
  { key: "structure_palisade_l3", file: "palisade_l3.png" },
  { key: "structure_wall_damaged", file: "wall_damaged.png" },
  { key: "structure_wall_ruin", file: "wall_ruin.png" },
  { key: "structure_debris_wood", file: "debris_wood.png" },
  { key: "structure_tar_pit", file: "tar_pit.png" },
  { key: "structure_powder_keg", file: "powder_keg.png" },
] as const;

/** Animated sheets (frames side by side, `frameWidth` px each). */
export const STRUCTURE_SHEET_ASSETS = [
  {
    key: "structure_spike_trap",
    file: "spike_trap.png",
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
    key: "structure_ballista",
    file: "ballista.png",
    frameWidth: 72,
    frameHeight: 72,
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
  spikeSheet: "structure_spike_trap",
  explosion: "structure_fx_explosion",
  fire: "structure_fx_fire_small",
  sparks: "structure_fx_spark_burst",
  smoke: "structure_fx_smoke_puff",
  arrowTurretSheet: "structure_arrow_turret",
  ballistaSheet: "structure_ballista",
} as const;

/** Turret sheet rows by facing: south, east, north, west. */
export const TURRET_FACING_ROWS = 4;

/** Sheet row (0 S, 1 E, 2 N, 3 W) of the facing closest to `angleRad` (0 = east, +y = south). */
export function turretFacingRow(angleRad: number): number {
  const quarter = Math.PI / 2;
  const a = ((angleRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const q = Math.round(a / quarter) % 4; // 0 E, 1 S, 2 W, 3 N
  return [1, 0, 3, 2][q]!;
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
  palisade: [
    "structure_palisade_l1",
    "structure_palisade_l2",
    "structure_palisade_l3",
  ],
  damaged: "structure_wall_damaged",
  ruin: "structure_wall_ruin",
  debris: "structure_debris_wood",
} as const;

/** Body texture for a structure type at a level (1..3); null until its art lands. */
export function structureBodyTexture(
  typeId: StructureTypeId,
  level: number,
): string | null {
  if (typeId === "palisade") {
    return STRUCTURE_TEXTURE.palisade[Math.min(2, Math.max(0, level - 1))]!;
  }
  if (typeId === "spike_trap") return STRUCTURE_FX.spikeSheet;
  if (typeId === "tar_pit") return "structure_tar_pit";
  if (typeId === "powder_keg") return "structure_powder_keg";
  if (typeId === "arrow_turret") return STRUCTURE_FX.arrowTurretSheet;
  if (typeId === "ballista") return STRUCTURE_FX.ballistaSheet;
  return null;
}

/**
 * Recolour for upgraded tiers of the types that share one sprite across levels
 * (traps, turrets, keg): multiplicative tint, cool steel at L2 and warm gold
 * at L3. Palisades have real per-tier art, so they return null.
 */
export function structureTierTint(
  typeId: StructureTypeId,
  level: number,
): number | null {
  if (typeId === "palisade" || level < 2) return null;
  return level === 2 ? 0xb4c8ff : 0xffd27a;
}

/** Palisade-style bodies swap to the cracked sprite below this HP share. */
export const STRUCTURE_DAMAGED_HP_SHARE = 0.5;

/** Texture for a structure as it looks right now: ruin, cracked, or its normal body. */
export function structureArtKey(s: {
  typeId: StructureTypeId;
  level: number;
  hp: number;
  hpMax: number;
  ruined: boolean;
}): string | null {
  if (s.ruined) return STRUCTURE_TEXTURE.ruin;
  const body = structureBodyTexture(s.typeId, s.level);
  if (body === null) return null;
  if (s.typeId === "palisade" && s.hp < s.hpMax * STRUCTURE_DAMAGED_HP_SHARE) {
    return STRUCTURE_TEXTURE.damaged;
  }
  return body;
}
