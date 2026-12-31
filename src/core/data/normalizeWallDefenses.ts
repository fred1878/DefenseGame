import {
  WALL_DEFENSE_IDS,
  type WallDefenseDef,
  type WallDefenseId,
  type WallDefenseTier,
  type WallDefensesConfig,
} from "../../wallDefenses/wallDefenseTypes";
import {
  ConfigLoadError,
  requireArray,
  requireNonNegative,
  requirePositiveInt,
  requireRecord,
  requireString,
  requireWholeNumber,
} from "./configValidation";

/** Required numeric tier keys for each wall defense. */
export const WALL_DEFENSE_TIER_KEYS: Record<WallDefenseId, readonly string[]> =
  {
    wall_sentry: [
      "damage",
      "cooldownMs",
      "rangeWu",
      "slowPct",
      "slowMs",
      "aoeRadiusWu",
    ],
    pitch_spouts: [
      "damage",
      "cooldownMs",
      "reachWu",
      "slowPct",
      "slowMs",
      "burnTickDamage",
      "burnMs",
      "burnIntervalMs",
      "markBonusPct",
    ],
    wall_scorpion: [
      "damage",
      "cooldownMs",
      "rangeWu",
      "pierce",
      "knockbackWu",
      "bossKnockbackWu",
      "rootMs",
      "aoeRadiusWu",
    ],
    ward_stones: [
      "procChancePct",
      "knockbackWu",
      "bossKnockbackWu",
      "stunMs",
      "bossStunMs",
    ],
    witchfire_braziers: [
      "cooldownMs",
      "reachWu",
      "damage",
      "burnDps",
      "burnMs",
    ],
    rallying_cry: ["triggerEnemies", "buffPct", "buffMs"],
    scorched_ground: ["rows", "slowPct"],
    beacon_flare: ["triggerPct", "stunMs", "bossStunMs", "knockbackWu"],
  };

/** Documented fields on a defense entry in `wall_defenses.json`. */
export const WALL_DEFENSES_ENTRY_BOOT_KEYS = [
  "label",
  "count",
  "tiers",
] as const;

/** Documented fields on one wall defense tier (all values are flat on the tier). */
export const WALL_DEFENSE_TIER_BOOT_KEYS = [
  "level",
  "name",
  "damage",
  "cooldownMs",
  "rangeWu",
  "reachWu",
  "slowPct",
  "slowMs",
  "aoeRadiusWu",
  "burnTickDamage",
  "burnMs",
  "burnIntervalMs",
  "markBonusPct",
  "pierce",
  "knockbackWu",
  "bossKnockbackWu",
  "rootMs",
  "procChancePct",
  "stunMs",
  "bossStunMs",
  "burnDps",
  "triggerEnemies",
  "buffPct",
  "buffMs",
  "rows",
  "triggerPct",
] as const;

const WHOLE_KEYS = new Set([
  "pierce",
  "triggerEnemies",
  "rows",
  "cooldownMs",
  "slowMs",
  "burnMs",
  "burnIntervalMs",
  "rootMs",
  "stunMs",
  "bossStunMs",
  "buffMs",
]);

function normalizeTier(
  id: WallDefenseId,
  raw: unknown,
  path: string,
): WallDefenseTier {
  const r = requireRecord(raw, path);
  const level = requirePositiveInt(r.level, `${path}.level`);
  const name = requireString(r.name, `${path}.name`);
  const values: Record<string, number> = {};
  for (const key of WALL_DEFENSE_TIER_KEYS[id]) {
    if (r[key] === undefined) {
      throw new ConfigLoadError(`Missing number at ${path}.${key}`);
    }
    const n = WHOLE_KEYS.has(key)
      ? requireWholeNumber(r[key], `${path}.${key}`)
      : requireNonNegative(r[key], `${path}.${key}`);
    if (
      (key === "slowPct" ||
        key === "procChancePct" ||
        key === "markBonusPct" ||
        key === "buffPct" ||
        key === "triggerPct") &&
      n > 100
    ) {
      throw new ConfigLoadError(`Expected a percent 0..100 at ${path}.${key}`);
    }
    values[key] = n;
  }
  if (
    Object.keys(r).some(
      (key) => key !== "level" && key !== "name" && !(key in values),
    )
  ) {
    throw new ConfigLoadError(`Unknown field at ${path}`);
  }
  return { level, name, values };
}

function normalizeDefense(id: WallDefenseId, raw: unknown): WallDefenseDef {
  const path = `wall_defenses.${id}`;
  const r = requireRecord(raw, path);
  const label = requireString(r.label, `${path}.label`);
  const count =
    r.count === undefined ? 1 : requireWholeNumber(r.count, `${path}.count`);
  const tiers = requireArray(r.tiers, `${path}.tiers`).map((tier, i) =>
    normalizeTier(id, tier, `${path}.tiers[${i}]`),
  );
  if (tiers.length === 0) {
    throw new ConfigLoadError(`Expected at least 1 tier at ${path}.tiers`);
  }
  for (let i = 1; i < tiers.length; i++) {
    const prev = tiers[i - 1]!.level;
    if (tiers[i]!.level <= prev) {
      throw new ConfigLoadError(
        `${path}.tiers levels must be strictly increasing`,
      );
    }
  }
  return { id, label, count, tiers };
}

/** Validate `wall_defenses.json`; throws `ConfigLoadError` with the JSON path. */
export function normalizeWallDefenses(raw: unknown): WallDefensesConfig {
  const r = requireRecord(raw, "wall_defenses");
  for (const key of Object.keys(r)) {
    if (!(WALL_DEFENSE_IDS as readonly string[]).includes(key)) {
      throw new ConfigLoadError(`Unknown wall defense "${key}"`);
    }
  }
  const out = {} as WallDefensesConfig;
  for (const id of WALL_DEFENSE_IDS) {
    out[id] = normalizeDefense(id, r[id]);
  }
  return out;
}
