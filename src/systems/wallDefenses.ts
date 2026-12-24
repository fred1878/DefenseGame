import type { WallDefenseChoices } from "../core/save/wallDefenseChoices";
import { getWallDefensesConfig } from "../wallDefenses/wallDefensesConfig";
import {
  WALL_DEFENSE_IDS,
  type WallDefenseId,
  type WallDefenseTier,
  type WallDefensesConfig,
} from "../wallDefenses/wallDefenseTypes";

export type { WallDefenseChoices } from "../core/save/wallDefenseChoices";
export { normalizeWallDefenseChoices } from "../core/save/wallDefenseChoices";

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

/** Label of the automatic (highest unlocked) tier choice. */
export const WALL_DEFENSE_AUTO_LABEL = "Auto (newest)";

/** One unlocked tier a player can choose from the wall sheet. */
export type WallDefenseChoiceOption = {
  /** Tier unlock level; null is the Auto (newest) choice. */
  level: number | null;
  name: string;
  /** True for the choice that is active now. */
  selected: boolean;
};

/**
 * The active tier of one defense at `wallLevel`: the highest tier the level
 * grants, or an unlocked tier pinned by `choices`. A choice for an unknown or
 * still-locked tier falls back to the highest unlocked tier. Null when the
 * defense is not unlocked yet.
 */
export function wallDefenseTierAt(
  id: WallDefenseId,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
  choices?: WallDefenseChoices,
): WallDefenseTier | null {
  const unlocked: WallDefenseTier[] = [];
  for (const tier of cfg[id].tiers) {
    if (tier.level <= wallLevel) unlocked.push(tier);
    else break;
  }
  const highest = unlocked[unlocked.length - 1] ?? null;
  if (!highest) return null;
  const chosen = choices?.[id];
  if (chosen === undefined) return highest;
  return unlocked.find((tier) => tier.level === chosen) ?? highest;
}

/** Every defense active at `wallLevel`, in data order. */
export function activeWallDefensesAtLevel(
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
  choices?: WallDefenseChoices,
): ActiveWallDefense[] {
  const out: ActiveWallDefense[] = [];
  for (const id of WALL_DEFENSE_IDS) {
    const tier = wallDefenseTierAt(id, wallLevel, cfg, choices);
    if (tier) out.push({ id, label: cfg[id].label, tier });
  }
  return out;
}

/**
 * The choices a wall sheet may offer for `id`: Auto (newest) first, then every
 * tier unlocked at `wallLevel`, each marked selected when it is active. Empty
 * when the defense is locked.
 */
export function wallDefenseChoiceOptions(
  id: WallDefenseId,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
  choices?: WallDefenseChoices,
): WallDefenseChoiceOption[] {
  if (!wallDefenseTierAt(id, wallLevel, cfg, choices)) return [];
  const unlocked = cfg[id].tiers.filter((tier) => tier.level <= wallLevel);
  const newest = unlocked[unlocked.length - 1]!;
  const pinned = unlocked.find(
    (tier) => tier.level === choices?.[id] && tier.level !== newest.level,
  );
  return [
    {
      level: null,
      name: WALL_DEFENSE_AUTO_LABEL,
      selected: pinned === undefined,
    },
    ...unlocked.map((tier) => ({
      level: tier.level,
      name: tier.name,
      selected: pinned?.level === tier.level,
    })),
  ];
}

/**
 * Pin unlocked tier `level` for `id` at `wallLevel` in a copy of `choices`.
 * `null` picks Auto (newest), and picking the newest unlocked tier also clears
 * the pin. Returns `choices` unchanged when the defense has one tier, the tier
 * is not unlocked, or the choice already matches.
 */
export function withWallDefenseChoice(
  choices: WallDefenseChoices | undefined,
  id: WallDefenseId,
  level: number | null,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): WallDefenseChoices | undefined {
  if (cfg[id].tiers.length < 2) return choices;
  const unlocked = cfg[id].tiers.filter((tier) => tier.level <= wallLevel);
  const newest = unlocked[unlocked.length - 1];
  if (!newest) return choices;
  const picked =
    level === null
      ? null
      : (unlocked.find((tier) => tier.level === level) ?? null);
  if (level !== null && picked === null) return choices;
  if (picked === null || picked.level === newest.level) {
    if (choices?.[id] === undefined) return choices;
    const { [id]: _removed, ...rest } = choices;
    return Object.keys(rest).length > 0 ? rest : undefined;
  }
  if (choices?.[id] === picked.level) return choices;
  return { ...choices, [id]: picked.level };
}

/** Active tier names of the multi-tier defenses, in data order. */
export function activeWallDefenseTierNames(
  wallLevel: number | undefined,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
  choices?: WallDefenseChoices,
): string {
  const level = wallLevel ?? 0;
  const names: string[] = [];
  for (const id of WALL_DEFENSE_IDS) {
    if (cfg[id].tiers.length < 2) continue;
    const tier = wallDefenseTierAt(id, level, cfg, choices);
    if (tier) names.push(tier.name);
  }
  return names.join(" · ");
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
