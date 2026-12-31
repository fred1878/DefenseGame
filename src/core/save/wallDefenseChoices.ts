import { getWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import {
  WALL_DEFENSE_IDS,
  type WallDefenseId,
  type WallDefensesConfig,
} from "../../wallDefenses/wallDefenseTypes";

/**
 * Chosen tier level per defense id (`save.wallDefenseChoices`). A missing or
 * invalid entry means the highest unlocked tier is active.
 */
export type WallDefenseChoices = Readonly<
  Partial<Record<WallDefenseId, number>>
>;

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
