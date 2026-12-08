import { RARITY_IDS, type RarityId } from "../../gear/gearTypes";
import type { LootConfig, LootTable, RollCountBand } from "../../gear/loot";
import {
  ConfigLoadError,
  optionalFiniteNumber,
  requireFiniteNumber,
  requireNumberFields,
  requireRecord,
} from "./configValidation";

export const LOOT_FILE_BOOT_KEYS = [
  "inventoryCapacity",
  "sellBackPct",
  "lostNightGoldPct",
  "tables",
] as const;
export const LOOT_TABLE_BOOT_KEYS = [
  "minRolls",
  "maxRolls",
  "rollsByLevel",
  "rollWeights",
  "firstRollRarityMul",
  "minItemLevelOffset",
  "maxItemLevelOffset",
  "rarityByLevel",
  "fromLevel",
  "weights",
] as const;

function normalizeTable(id: string, raw: unknown): LootTable {
  const path = `loot.tables.${id}`;
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(
    row,
    ["minRolls", "maxRolls", "minItemLevelOffset", "maxItemLevelOffset"],
    path,
  ) as Omit<
    LootTable,
    "rarityByLevel" | "rollWeights" | "rollsByLevel" | "firstRollRarityMul"
  >;
  if (nums.maxRolls < nums.minRolls) {
    throw new ConfigLoadError(`${path}.maxRolls must be >= minRolls`);
  }
  if (row.rollsByLevel !== undefined && row.rollWeights !== undefined) {
    throw new ConfigLoadError(
      `${path} cannot set both rollsByLevel and rollWeights`,
    );
  }
  if (!Array.isArray(row.rarityByLevel) || row.rarityByLevel.length === 0) {
    throw new ConfigLoadError(
      `Missing or empty array at ${path}.rarityByLevel`,
    );
  }
  const rarityByLevel = row.rarityByLevel.map((band, i) => {
    const b = requireRecord(band, `${path}.rarityByLevel[${i}]`);
    const w = requireRecord(b.weights, `${path}.rarityByLevel[${i}].weights`);
    const weights: Partial<Record<RarityId, number>> = {};
    for (const [rarity, value] of Object.entries(w)) {
      if (!RARITY_IDS.includes(rarity as RarityId)) {
        throw new ConfigLoadError(
          `Unknown rarity "${rarity}" at ${path}.rarityByLevel[${i}].weights`,
        );
      }
      weights[rarity as RarityId] = requireFiniteNumber(
        value,
        `${path}.rarityByLevel[${i}].weights.${rarity}`,
      );
    }
    return {
      fromLevel: requireFiniteNumber(
        b.fromLevel,
        `${path}.rarityByLevel[${i}].fromLevel`,
      ),
      weights,
    };
  });
  rarityByLevel.sort((a, b) => a.fromLevel - b.fromLevel);
  const rollWeights = normalizeRollWeights(row.rollWeights, nums, path);
  const rollsByLevel = normalizeRollBands(row.rollsByLevel, path);
  const firstRollRarityMul = normalizeRarityMul(row.firstRollRarityMul, path);
  return {
    ...nums,
    rarityByLevel,
    ...(rollWeights ? { rollWeights } : {}),
    ...(rollsByLevel ? { rollsByLevel } : {}),
    ...(firstRollRarityMul ? { firstRollRarityMul } : {}),
  };
}

/** Optional `rollsByLevel`: per-level min/max roll-count bands, sorted. */
function normalizeRollBands(
  raw: unknown,
  path: string,
): RollCountBand[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ConfigLoadError(`${path}.rollsByLevel must be a non-empty array`);
  }
  const bands = raw.map((band, i) => {
    const row = requireRecord(band, `${path}.rollsByLevel[${i}]`);
    const minRolls = requireFiniteNumber(
      row.minRolls,
      `${path}.rollsByLevel[${i}].minRolls`,
    );
    const maxRolls = requireFiniteNumber(
      row.maxRolls,
      `${path}.rollsByLevel[${i}].maxRolls`,
    );
    if (maxRolls < minRolls) {
      throw new ConfigLoadError(
        `${path}.rollsByLevel[${i}].maxRolls must be >= minRolls`,
      );
    }
    return {
      fromLevel: requireFiniteNumber(
        row.fromLevel,
        `${path}.rollsByLevel[${i}].fromLevel`,
      ),
      minRolls,
      maxRolls,
    };
  });
  bands.sort((a, b) => a.fromLevel - b.fromLevel);
  return bands;
}

/** Optional `firstRollRarityMul`: rarity id → weight multiplier (≥ 0). */
function normalizeRarityMul(
  raw: unknown,
  path: string,
): Partial<Record<RarityId, number>> | undefined {
  if (raw === undefined) return undefined;
  const row = requireRecord(raw, `${path}.firstRollRarityMul`);
  const mul: Partial<Record<RarityId, number>> = {};
  for (const [rarity, value] of Object.entries(row)) {
    if (!RARITY_IDS.includes(rarity as RarityId)) {
      throw new ConfigLoadError(
        `Unknown rarity "${rarity}" at ${path}.firstRollRarityMul`,
      );
    }
    const n = requireFiniteNumber(
      value,
      `${path}.firstRollRarityMul.${rarity}`,
    );
    if (n < 0) {
      throw new ConfigLoadError(
        `${path}.firstRollRarityMul.${rarity} must be >= 0`,
      );
    }
    mul[rarity as RarityId] = n;
  }
  return mul;
}

/** Optional `rollWeights`: one weight per count from minRolls to maxRolls. */
function normalizeRollWeights(
  raw: unknown,
  nums: { minRolls: number; maxRolls: number },
  path: string,
): number[] | undefined {
  if (raw === undefined) return undefined;
  const expected = nums.maxRolls - nums.minRolls + 1;
  if (!Array.isArray(raw) || raw.length !== expected) {
    throw new ConfigLoadError(
      `${path}.rollWeights must list ${expected} weights (minRolls..maxRolls)`,
    );
  }
  return raw.map((w, i) => {
    const n = requireFiniteNumber(w, `${path}.rollWeights[${i}]`);
    if (n < 0) {
      throw new ConfigLoadError(`${path}.rollWeights[${i}] must be >= 0`);
    }
    return n;
  });
}

/** Validate `public/data/loot.json` (bag size, sell-back rate, drop tables). */
export function normalizeLoot(raw: unknown): LootConfig {
  const root = requireRecord(raw, "loot");
  const tables = requireRecord(root.tables, "loot.tables");
  return {
    inventoryCapacity: requireFiniteNumber(
      root.inventoryCapacity,
      "loot.inventoryCapacity",
    ),
    sellBackPct: requireFiniteNumber(root.sellBackPct, "loot.sellBackPct"),
    lostNightGoldPct:
      optionalFiniteNumber(root.lostNightGoldPct, "loot.lostNightGoldPct") ??
      25,
    tables: Object.fromEntries(
      Object.entries(tables).map(([id, t]) => [id, normalizeTable(id, t)]),
    ),
  };
}
