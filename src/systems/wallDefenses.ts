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

/**
 * Chosen tier level per defense id (`save.wallDefenseChoices`). A missing or
 * invalid entry means the highest unlocked tier is active.
 */
export type WallDefenseChoices = Readonly<
  Partial<Record<WallDefenseId, number>>
>;

/** One unlocked tier a player can choose from the wall sheet. */
export type WallDefenseChoiceOption = {
  level: number;
  name: string;
  /** True for the tier that is active now (chosen, or the highest unlocked). */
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
 * The tiers a wall sheet may offer for `id`: every tier unlocked at
 * `wallLevel`, each marked selected when it is the active one. Empty when the
 * defense is locked.
 */
export function wallDefenseChoiceOptions(
  id: WallDefenseId,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
  choices?: WallDefenseChoices,
): WallDefenseChoiceOption[] {
  const active = wallDefenseTierAt(id, wallLevel, cfg, choices);
  if (!active) return [];
  return cfg[id].tiers
    .filter((tier) => tier.level <= wallLevel)
    .map((tier) => ({
      level: tier.level,
      name: tier.name,
      selected: tier.level === active.level,
    }));
}

/**
 * Pin unlocked tier `level` for `id` at `wallLevel` in a copy of `choices`.
 * Returns `choices` unchanged when the defense has one tier, the tier is not
 * unlocked, or the tier is already active.
 */
export function withWallDefenseChoice(
  choices: WallDefenseChoices | undefined,
  id: WallDefenseId,
  level: number,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): WallDefenseChoices | undefined {
  if (cfg[id].tiers.length < 2) return choices;
  const picked = cfg[id].tiers.find(
    (tier) => tier.level === level && tier.level <= wallLevel,
  );
  const active = wallDefenseTierAt(id, wallLevel, cfg, choices);
  if (!picked || !active || picked.level === active.level) return choices;
  return { ...choices, [id]: picked.level };
}

/**
 * Sanitize `save.wallDefenseChoices`: keep only known defenses with more than
 * one tier, and only whole tier levels that exist and are unlocked at
 * `wallLevel`. Returns undefined when nothing valid remains, so old saves and
 * saves without choices stay identical.
 */
export function normalizeWallDefenseChoices(
  raw: unknown,
  wallLevel: number,
  cfg: WallDefensesConfig = getWallDefensesConfig(),
): WallDefenseChoices | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  const out: Partial<Record<WallDefenseId, number>> = {};
  for (const id of WALL_DEFENSE_IDS) {
    const tiers = cfg[id].tiers;
    if (tiers.length < 2) continue;
    const value = row[id];
    if (typeof value !== "number" || !Number.isInteger(value)) continue;
    const tier = tiers.find((t) => t.level === value && t.level <= wallLevel);
    if (tier) out[id] = tier.level;
  }
  return Object.keys(out).length > 0 ? out : undefined;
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
