import type { GearCatalog, RarityId } from "./gearTypes";
import { RARITY_IDS } from "./gearTypes";
import type { RarityWeights } from "./itemGen";

/** Relative rarity weights at `itemLevel`, after ilvl gates (missing tiers = 0). */
export function effectiveRarityWeights(
  catalog: GearCatalog,
  itemLevel: number,
  weights: RarityWeights,
): Partial<Record<RarityId, number>> {
  const out: Partial<Record<RarityId, number>> = {};
  for (const id of RARITY_IDS) {
    const w = weights[id] ?? 0;
    if (w <= 0) continue;
    if (catalog.rarities[id].minItemLevel > itemLevel) continue;
    out[id] = w;
  }
  return out;
}

/** Percent share per rarity (sums to 100 when any tier is legal). */
export function effectiveRarityPercents(
  catalog: GearCatalog,
  itemLevel: number,
  weights: RarityWeights,
): Partial<Record<RarityId, number>> {
  const raw = effectiveRarityWeights(catalog, itemLevel, weights);
  const sum = RARITY_IDS.reduce((s, id) => s + (raw[id] ?? 0), 0);
  if (sum <= 0) return {};
  const pct: Partial<Record<RarityId, number>> = {};
  for (const id of RARITY_IDS) {
    const w = raw[id];
    if (w !== undefined) pct[id] = (100 * w) / sum;
  }
  return pct;
}

/** Ilvl range for a campaign night (trader offsets, clamped to ≥ 1). */
export function traderIlvlRange(
  night: number,
  minOffset: number,
  maxOffset: number,
): { min: number; max: number } {
  return {
    min: Math.max(1, night + minOffset),
    max: Math.max(1, night + maxOffset),
  };
}
