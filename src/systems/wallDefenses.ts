import { getWallDefensesConfig } from "../wallDefenses/wallDefensesConfig";
import {
  WALL_DEFENSE_IDS,
  type WallDefenseId,
  type WallDefenseTier,
  type WallDefensesConfig,
} from "../wallDefenses/wallDefenseTypes";

/** One wall level's change to a defense: an unlock or a tier upgrade. */
export type WallDefenseChange = {
  id: WallDefenseId;
  label: string;
  tier: WallDefenseTier;
  /** The tier the defense had before (null when this level unlocks it). */
  previous: WallDefenseTier | null;
  unlocked: boolean;
};

/** A defense that is active at a wall level. */
export type ActiveWallDefense = {
  id: WallDefenseId;
  label: string;
  tier: WallDefenseTier;
};

/** The highest tier of one defense granted by `wallLevel`, or null. */
export function wallDefenseTierAt(
  id: WallDefenseId,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): WallDefenseTier | null {
  let active: WallDefenseTier | null = null;
  for (const tier of cfg[id].tiers) {
    if (tier.level <= wallLevel) active = tier;
    else break;
  }
  return active;
}

/** Every defense active at `wallLevel`, in data order. */
export function activeWallDefensesAtLevel(
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): ActiveWallDefense[] {
  const out: ActiveWallDefense[] = [];
  for (const id of WALL_DEFENSE_IDS) {
    const tier = wallDefenseTierAt(id, wallLevel, cfg);
    if (tier) out.push({ id, label: cfg[id].label, tier });
  }
  return out;
}

/** Every unlock and upgrade that lands on exactly `level`. */
export function wallDefenseChangesAtLevel(
  level: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): WallDefenseChange[] {
  const out: WallDefenseChange[] = [];
  for (const id of WALL_DEFENSE_IDS) {
    const tiers = cfg[id].tiers;
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]!;
      if (tier.level !== level) continue;
      out.push({
        id,
        label: cfg[id].label,
        tier,
        previous: i > 0 ? tiers[i - 1]! : null,
        unlocked: i === 0,
      });
    }
  }
  return out;
}

/** Enemies moved slower by Scorched Ground stack with their status slow. */
export function combinedSlowSpeedMultiplier(
  statusSpeedMul: number,
  terrainSlowPct: number,
  minSlowSpeedMul: number,
): number {
  const statusSlow = Math.max(0, 1 - statusSpeedMul);
  const terrainSlow = Math.max(0, Math.min(100, terrainSlowPct)) / 100;
  return Math.max(minSlowSpeedMul, 1 - statusSlow - terrainSlow);
}
