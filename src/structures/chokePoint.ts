import { defenseFieldTiles } from "../config/defense";
import { rockReservedTiles, tileKey } from "./placement";
import type { StructureTypeId, StructuresConfig } from "./structureTypes";

/** Bonus damage multiplier when a spike trap sits in a 1-2 tile choke point. */
export const CHOKE_SPIKE_DAMAGE_MUL = 1.25;

/** Brief slow applied by a choke-point spike trap (0..1 fraction). */
export const CHOKE_SPIKE_SLOW_FRACTION = 0.25;

/** Duration of the choke-point spike trap slow (ms). */
export const CHOKE_SPIKE_SLOW_MS = 900;

export type ChokeStructureInput = {
  uid: string;
  typeId: StructureTypeId;
  tileX: number;
  tileY: number;
  alive: boolean;
};

/** Tile keys covered by living player-built solid structures. */
export function buildStructureSolidTileSet(
  cfg: StructuresConfig,
  structures: readonly ChokeStructureInput[],
): Set<number> {
  const solid = new Set<number>();
  for (const s of structures) {
    if (!s.alive) continue;
    const def = cfg.types[s.typeId];
    if (!def.solid) continue;
    for (let dy = 0; dy < def.h; dy++) {
      for (let dx = 0; dx < def.w; dx++) {
        solid.add(tileKey(s.tileX + dx, s.tileY + dy));
      }
    }
  }
  return solid;
}

/**
 * True when `(tileX, tileY)` sits in a 1- or 2-tile choke corridor flanked on
 * opposite sides (horizontally or vertically) by solid blockers (living solid
 * structures, map rocks, or the field edge), with **at least one** of the two
 * flanking sides being a living player-built solid structure.
 *
 * Supporting 2-tile gaps matches the defense nav grid's 18 wu obstacle
 * clearance, where a 2-tile gap is the narrowest walkable funnel between two
 * barricades.
 */
export function isSpikeChokePoint(
  tileX: number,
  tileY: number,
  structureSolids: ReadonlySet<number>,
  rocks: ReadonlySet<number> = rockReservedTiles(),
  field: { cols: number; rows: number } = defenseFieldTiles(),
): boolean {
  const isStruct = (x: number, y: number): boolean =>
    structureSolids.has(tileKey(x, y));
  const isBlocked = (x: number, y: number): boolean =>
    x < 0 ||
    x >= field.cols ||
    y < 0 ||
    y >= field.rows ||
    rocks.has(tileKey(x, y)) ||
    isStruct(x, y);

  const pairChoke = (ax: number, ay: number, bx: number, by: number): boolean =>
    isBlocked(ax, ay) &&
    isBlocked(bx, by) &&
    (isStruct(ax, ay) || isStruct(bx, by));

  return (
    pairChoke(tileX - 1, tileY, tileX + 1, tileY) ||
    pairChoke(tileX - 1, tileY, tileX + 2, tileY) ||
    pairChoke(tileX - 2, tileY, tileX + 1, tileY) ||
    pairChoke(tileX, tileY - 1, tileX, tileY + 1) ||
    pairChoke(tileX, tileY - 1, tileX, tileY + 2) ||
    pairChoke(tileX, tileY - 2, tileX, tileY + 1)
  );
}

/** Uids of all living spike traps that currently sit in a choke point. */
export function chokeSpikeUids(
  cfg: StructuresConfig,
  structures: readonly ChokeStructureInput[],
  rocks: ReadonlySet<number> = rockReservedTiles(),
  field: { cols: number; rows: number } = defenseFieldTiles(),
): Set<string> {
  const structureSolids = buildStructureSolidTileSet(cfg, structures);
  if (structureSolids.size === 0) return new Set();
  const out = new Set<string>();
  for (const s of structures) {
    if (!s.alive || s.typeId !== "spike_trap") continue;
    if (isSpikeChokePoint(s.tileX, s.tileY, structureSolids, rocks, field)) {
      out.add(s.uid);
    }
  }
  return out;
}
