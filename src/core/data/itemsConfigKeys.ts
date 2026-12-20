/**
 * The `items.json` key tables: which fields the loader requires at boot and
 * which ones `DATA_FIELDS.md` must document. No parsing lives here.
 */
import type { RarityId, ItemRollSource } from "../../gear/gearTypes";

export const ITEMS_FILE_BOOT_KEYS = [
  "armour",
  "halfReductionAt",
  "maxReductionPct",
  "itemLevelPriceStepPct",
  "statCaps",
  "uniqueChanceByRarity",
  "generation",
  "rarities",
  "bases",
  "affixes",
  "uniques",
] as const;

/** Boot-required keys of `items.json` `generation` (random item rolls). */
export const ITEMS_GENERATION_BOOT_KEYS = [
  "maxAffixesPerPosition",
  "outdatedBaseStartLevels",
  "outdatedBaseEndLevels",
  "outdatedBaseStartWeight",
] as const;

/** Boot-required keys of `items.json` `uniqueChanceByRarity` (percent each). */
export const ITEMS_UNIQUE_CHANCE_BOOT_KEYS = [
  "magic",
  "rare",
  "epic",
  "legendary",
] as const satisfies readonly Exclude<RarityId, "common">[];

/** Every `items.json` `uniqueChanceBySource` key (percent modifier per source). */
export const GEAR_ROLL_SOURCES = [
  "loot",
  "trader",
  "blacksmith",
] as const satisfies readonly ItemRollSource[];

/** Documented (optional) `items.json` key: per-source unique chance modifiers. */
export const ITEMS_UNIQUE_SOURCE_DOC_KEYS = ["uniqueChanceBySource"] as const;

/** Documented (optional) `items.json` `armour` siege-fatigue fields. */
export const ITEMS_ARMOUR_SIEGE_DOC_KEYS = [
  "siegeFatiguePerNight",
  "siegeCapShrinkPerNight",
  "siegeCapFloorPct",
] as const;
/**
 * Fields documented for `uniques.*.mechanics[]` rows in DATA_FIELDS.md. Not boot
 * keys (the list is optional), but the doc-parity test still wants them listed.
 */

export const ITEMS_MECHANIC_DOC_KEYS = [
  "kind",
  "condition",
  "pct",
  "healPct",
  "flat",
  "cooldownMs",
  "charges",
  "chancePct",
  "powerPct",
  "belowPct",
  "bonusPct",
  "perStackPct",
  "maxStacks",
  "durationMs",
  "rangeWu",
  "damagePct",
  "damageType",
  "damage",
  "everyHits",
  "jumps",
  "stunMs",
  "buffMs",
  "radiusWu",
  "damagePctMaxHp",
  "intervalMs",
] as const;

export const ITEMS_RARITY_BOOT_KEYS = [
  "label",
  "color",
  "minAffixes",
  "maxAffixes",
  "priceMul",
  "minItemLevel",
  "weight",
] as const;

export const ITEMS_BASE_BOOT_KEYS = [
  "name",
  "type",
  "subtype",
  "price",
  "modifiers",
  "melee",
  "ranged",
] as const;

/** Documented (optional) `items.json` `subtypes` fields. */
export const ITEMS_SUBTYPE_DOC_KEYS = [
  "subtypes",
  "slot",
  "family",
  "tags",
  "damageType",
  "implicit",
] as const;

export const ITEMS_MELEE_BOOT_KEYS = [
  "damage",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "rangeWu",
  "arcDeg",
  "knockbackWu",
] as const;

export const ITEMS_RANGED_BOOT_KEYS = [
  "damage",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "rangeWu",
  "projectileSpeedWu",
  "knockbackWu",
] as const;

export const ITEMS_WEAPON_EXTRA_KEYS = [
  "style",
  "projectile",
  "projectileTint",
] as const;

export const ITEMS_AFFIX_BOOT_KEYS = [
  "position",
  "types",
  "effect",
  "tiers",
  "min",
  "max",
  "proc",
  "spells",
  "schools",
  "pool",
  "trigger",
  "mechanic",
  "requires",
  "family",
] as const;

/** Documented `items.json` affix pricing field. */
export const ITEMS_AFFIX_PRICING_DOC_KEYS = ["priceWeight"] as const;

/** Documented (optional) `items.json` affix window / tier-name fields. */
export const ITEMS_AFFIX_WINDOW_DOC_KEYS = [
  "maxItemLevel",
  "tierBands",
  "from",
] as const;

/** Documented `items.json` affix conversion / gain split fields. */
export const ITEMS_AFFIX_SPLIT_DOC_KEYS = [
  "split",
  "scope",
  "to",
  "splashPct",
  "radiusWu",
] as const;

/** Documented `items.json` conditional rider fields. */
export const ITEMS_AFFIX_RIDER_DOC_KEYS = [
  "rider",
  "condition",
  "args",
] as const;

/** Documented `items.json` stat ramp fields. */
export const ITEMS_AFFIX_RAMP_DOC_KEYS = [
  "ramp",
  "source",
  "perStack",
  "maxStacks",
  "decayMs",
] as const;

/** Documented `items.json` trait fields. */
export const ITEMS_TRAIT_DOC_KEYS = [
  "traits",
  "minRarity",
  "exclusiveGroup",
  "stackable",
  "learnable",
  "pricePoints",
  "effects",
  "affixCountBonus",
  "affixValueMulPct",
  "banStats",
  "requiresSubtypeTags",
  "onDeath",
  "cannotUnequip",
  "traitChanceByRarity",
] as const;

/** Documented `items.json` family / set fields. */
export const ITEMS_SET_DOC_KEYS = [
  "families",
  "sets",
  "subtypeSets",
  "match",
  "bonuses",
  "pieces",
  "members",
  "family",
  "setId",
] as const;

/** Documented (optional) `items.json` `generation.pools` keys. */
export const ITEMS_POOL_DOC_KEYS = [
  "pools",
  "weightMulByRarity",
  "maxPerItemByRarity",
] as const;

export const ITEMS_UNIQUE_BOOT_KEYS = [
  "rarity",
  "baseId",
  "itemLevel",
  "procs",
  "note",
] as const;

export const ITEMS_MODIFIER_BOOT_KEYS = [
  "stat",
  "value",
  "element",
  "class",
  "spell",
  "school",
  "kind",
  "damageType",
  "chancePct",
  "dps",
  "ms",
  "slowPct",
] as const;

/** Every `.kind` `items.json` uniques may use in a `mechanics` row. */
export const GEAR_MECHANIC_KINDS = [
  "thorns",
  "aegis",
  "spellEcho",
  "execute",
  "momentum",
  "wallbond",
  "flurry",
  "killHeal",
  "killRefund",
  "conditionDamage",
  "thermalShock",
  "stormchain",
  "riposte",
  "soulflare",
  "arcAura",
] as const;
