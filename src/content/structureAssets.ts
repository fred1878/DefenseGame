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
] as const;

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
  return null;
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
