/**
 * Validate `public/data/items.json` into a `GearCatalog`: rarities, unique
 * chances, roll pools, and the cross-references between every table.
 */
import {
  requireRecord,
  requireNumberFields,
  ConfigLoadError,
  requireString,
  requireOneOf,
  requireFiniteNumber,
} from "./configValidation";
import {
  type RarityId,
  type RarityDef,
  RARITY_IDS,
  type GearCatalog,
  type AffixPool,
  type AffixPoolRules,
  AFFIX_POOLS,
  FLAT_STAT_IDS,
} from "../../gear/gearTypes";
import {
  GEAR_ROLL_SOURCES,
  ITEMS_GENERATION_BOOT_KEYS,
  ITEMS_UNIQUE_CHANCE_BOOT_KEYS,
} from "./itemsConfigKeys";
import { normalizeAffix } from "./normalizeItemAffixes";
import { normalizeBase, normalizeSubtypes } from "./normalizeItemBases";
import { mapRecord, parseHexColor } from "./normalizeItemFields";
import {
  assertUniqueSetIds,
  normalizeFamilies,
  normalizeSets,
  normalizeSubtypeSets,
  normalizeTraits,
} from "./normalizeItemSets";
import { normalizeUnique } from "./normalizeItemUniques";

function normalizeRarity(id: RarityId, raw: unknown): RarityDef {
  const path = `items.rarities.${id}`;
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(
    row,
    ["minAffixes", "maxAffixes", "priceMul", "minItemLevel", "weight"],
    path,
  ) as Record<
    "minAffixes" | "maxAffixes" | "priceMul" | "minItemLevel" | "weight",
    number
  >;
  if (nums.maxAffixes < nums.minAffixes) {
    throw new ConfigLoadError(`${path}.maxAffixes must be >= minAffixes`);
  }
  parseHexColor(row.color, `${path}.color`);
  return {
    id,
    label: requireString(row.label, `${path}.label`),
    color: row.color as string,
    ...nums,
  };
}

function normalizeTraitChance(raw: unknown): Partial<Record<RarityId, number>> {
  if (raw === undefined) return {};
  const path = "items.generation.traitChanceByRarity";
  const row = requireRecord(raw, path);
  const out: Partial<Record<RarityId, number>> = {};
  for (const [key, value] of Object.entries(row)) {
    const rarity = requireOneOf<RarityId>(key, RARITY_IDS, path);
    const pct = requireFiniteNumber(value, `${path}.${key}`);
    if (pct < 0 || pct > 100) {
      throw new ConfigLoadError(`${path}.${key} must be between 0 and 100`);
    }
    out[rarity] = pct;
  }
  return out;
}

function normalizeUniqueChance(
  raw: unknown,
): GearCatalog["uniqueChanceByRarity"] {
  const path = "items.uniqueChanceByRarity";
  const row = requireRecord(raw, path);
  const out = {} as GearCatalog["uniqueChanceByRarity"];
  for (const id of ITEMS_UNIQUE_CHANCE_BOOT_KEYS) {
    const pct = requireFiniteNumber(row[id], `${path}.${id}`);
    if (pct < 0 || pct > 100) {
      throw new ConfigLoadError(`${path}.${id} must be between 0 and 100`);
    }
    out[id] = pct;
  }
  return out;
}

/** Per-pool roll rules (`items.json` `generation.pools`); omitted pools keep defaults. */
function normalizeAffixPools(
  raw: unknown,
): Partial<Record<AffixPool, AffixPoolRules>> {
  if (raw === undefined) return {};
  const path = "items.generation.pools";
  const row = requireRecord(raw, path);
  const out: Partial<Record<AffixPool, AffixPoolRules>> = {};
  for (const [key, value] of Object.entries(row)) {
    const pool = requireOneOf<AffixPool>(key, AFFIX_POOLS, path);
    const rulesPath = `${path}.${key}`;
    const rules = requireRecord(value, rulesPath);
    const outRules: AffixPoolRules = {};
    if (rules.weightMulByRarity !== undefined) {
      const byRarity = requireRecord(
        rules.weightMulByRarity,
        `${rulesPath}.weightMulByRarity`,
      );
      outRules.weightMulByRarity = {};
      for (const [id, mul] of Object.entries(byRarity)) {
        const rarity = requireOneOf<RarityId>(
          id,
          RARITY_IDS,
          `${rulesPath}.weightMulByRarity`,
        );
        const n = requireFiniteNumber(
          mul,
          `${rulesPath}.weightMulByRarity.${id}`,
        );
        if (n < 0) {
          throw new ConfigLoadError(
            `${rulesPath}.weightMulByRarity.${id} must be >= 0`,
          );
        }
        outRules.weightMulByRarity[rarity] = n;
      }
    }
    if (rules.maxPerItemByRarity !== undefined) {
      const byRarity = requireRecord(
        rules.maxPerItemByRarity,
        `${rulesPath}.maxPerItemByRarity`,
      );
      outRules.maxPerItemByRarity = {};
      for (const [id, cap] of Object.entries(byRarity)) {
        const rarity = requireOneOf<RarityId>(
          id,
          RARITY_IDS,
          `${rulesPath}.maxPerItemByRarity`,
        );
        const n = requireFiniteNumber(
          cap,
          `${rulesPath}.maxPerItemByRarity.${id}`,
        );
        if (!Number.isInteger(n) || n < 0) {
          throw new ConfigLoadError(
            `${rulesPath}.maxPerItemByRarity.${id} must be a whole number >= 0`,
          );
        }
        outRules.maxPerItemByRarity[rarity] = n;
      }
    }
    out[pool] = outRules;
  }
  return out;
}

function optionalNonNegativeNumber(raw: unknown, path: string): number {
  if (raw === undefined) return 0;
  const n = requireFiniteNumber(raw, path);
  if (n < 0) throw new ConfigLoadError(`${path} must be at least 0`);
  return n;
}

/** Optional per-source percent modifiers to the per-rarity unique chances. */
function normalizeUniqueChanceBySource(
  raw: unknown,
): GearCatalog["uniqueChanceBySource"] {
  if (raw === undefined) return {};
  const path = "items.uniqueChanceBySource";
  const row = requireRecord(raw, path);
  const out: GearCatalog["uniqueChanceBySource"] = {};
  for (const key of Object.keys(row)) {
    const source = requireOneOf(key, GEAR_ROLL_SOURCES, path);
    const pct = requireFiniteNumber(row[key], `${path}.${key}`);
    if (pct < -100) {
      throw new ConfigLoadError(`${path}.${key} must be at least -100`);
    }
    out[source] = pct;
  }
  return out;
}

/** Validate `public/data/items.json` into a `GearCatalog`. */
export function normalizeItems(raw: unknown): GearCatalog {
  const root = requireRecord(raw, "items");
  const armour = requireRecord(root.armour, "items.armour");
  const capsRaw = requireRecord(root.statCaps, "items.statCaps");
  const statCaps: GearCatalog["statCaps"] = {};
  for (const [key, value] of Object.entries(capsRaw)) {
    const stat = requireOneOf(
      key,
      [...FLAT_STAT_IDS, "spellCooldownPct" as const],
      "items.statCaps",
    );
    statCaps[stat] = requireFiniteNumber(value, `items.statCaps.${key}`);
  }
  const raritiesRaw = requireRecord(root.rarities, "items.rarities");
  const rarities = Object.fromEntries(
    RARITY_IDS.map((id) => [id, normalizeRarity(id, raritiesRaw[id])]),
  ) as Record<RarityId, RarityDef>;
  const subtypes = normalizeSubtypes(root.subtypes);
  const bases = mapRecord(root.bases, "items.bases", (id, v) =>
    normalizeBase(id, v, subtypes),
  );
  const affixes = mapRecord(root.affixes, "items.affixes", normalizeAffix);
  const uniques = mapRecord(root.uniques, "items.uniques", (id, v) =>
    normalizeUnique(id, v, bases),
  );
  const families = normalizeFamilies(root.families);
  const sets = normalizeSets(root.sets);
  const subtypeSets = normalizeSubtypeSets(root.subtypeSets, subtypes);
  assertUniqueSetIds(families, sets, subtypeSets);
  const traits = normalizeTraits(root.traits);
  // References are validated both ways, so a typo'd family or set is a boot
  // error instead of a bonus that silently never fires.
  for (const a of Object.values(affixes)) {
    if (a.family !== undefined && !families[a.family]) {
      throw new ConfigLoadError(
        `items.affixes.${a.id}.family: unknown family "${a.family}"`,
      );
    }
  }
  for (const u of Object.values(uniques)) {
    if (u.setId === undefined) continue;
    const set = sets[u.setId];
    if (!set) {
      throw new ConfigLoadError(
        `items.uniques.${u.id}.setId: unknown set "${u.setId}"`,
      );
    }
    if (!set.members.includes(u.id)) {
      throw new ConfigLoadError(
        `items.uniques.${u.id}.setId: "${u.setId}" does not list this unique`,
      );
    }
  }
  for (const set of Object.values(sets)) {
    for (const member of set.members) {
      const unique = uniques[member];
      if (!unique) {
        throw new ConfigLoadError(
          `items.sets.${set.id}.members: unknown unique "${member}"`,
        );
      }
      if (unique.setId !== set.id) {
        throw new ConfigLoadError(
          `items.sets.${set.id}.members: "${member}" does not carry setId "${set.id}"`,
        );
      }
    }
  }
  return {
    armourHalfReductionAt: requireFiniteNumber(
      armour.halfReductionAt,
      "items.armour.halfReductionAt",
    ),
    armourMaxReductionPct: requireFiniteNumber(
      armour.maxReductionPct,
      "items.armour.maxReductionPct",
    ),
    armourSiegeFatiguePerNight: optionalNonNegativeNumber(
      armour.siegeFatiguePerNight,
      "items.armour.siegeFatiguePerNight",
    ),
    armourSiegeCapShrinkPerNight: optionalNonNegativeNumber(
      armour.siegeCapShrinkPerNight,
      "items.armour.siegeCapShrinkPerNight",
    ),
    armourSiegeCapFloorPct: optionalNonNegativeNumber(
      armour.siegeCapFloorPct,
      "items.armour.siegeCapFloorPct",
    ),
    itemLevelPriceStepPct: requireFiniteNumber(
      root.itemLevelPriceStepPct,
      "items.itemLevelPriceStepPct",
    ),
    statCaps,
    uniqueChanceByRarity: normalizeUniqueChance(root.uniqueChanceByRarity),
    uniqueChanceBySource: normalizeUniqueChanceBySource(
      root.uniqueChanceBySource,
    ),
    generation: {
      ...(requireNumberFields(
        requireRecord(root.generation, "items.generation"),
        ITEMS_GENERATION_BOOT_KEYS,
        "items.generation",
      ) as Omit<GearCatalog["generation"], "pools" | "traitChanceByRarity">),
      pools: normalizeAffixPools(
        requireRecord(root.generation, "items.generation").pools,
      ),
      traitChanceByRarity: normalizeTraitChance(
        requireRecord(root.generation, "items.generation").traitChanceByRarity,
      ),
    },
    rarities,
    subtypes,
    families,
    sets,
    subtypeSets,
    traits,
    bases,
    affixes,
    uniques,
  };
}
