import type { StructureTypeId, StructuresConfig } from "./structureTypes";

/** Stable key for a field tile, used by placement and spike mounting. */
export function tileKey(tileX: number, tileY: number): number {
  return tileY * 1000 + tileX;
}

/** Every tile covered by a structure footprint whose top-left is (tileX, tileY). */
export function footprintTiles(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
): Array<{ tileX: number; tileY: number }> {
  const def = cfg.types[typeId];
  const out: Array<{ tileX: number; tileY: number }> = [];
  for (let dy = 0; dy < def.h; dy++) {
    for (let dx = 0; dx < def.w; dx++) {
      out.push({ tileX: tileX + dx, tileY: tileY + dy });
    }
  }
  return out;
}
