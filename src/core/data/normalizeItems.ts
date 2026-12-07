import {
  DAMAGE_CLASSES,
  DAMAGE_TYPES,
  damageClass,
  type DamageClass,
} from "../../combat/rules/damageTypes";
import type { DamageType } from "../../combat/rules/DamageSystem";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import {
  SPELL_POOL_SCHOOL_ORDER,
  type SpellPoolSchool,
} from "../../content/spellPoolSchools";
import {
  AFFIX_CONDITION_KINDS,
  AFFIX_POOLS,
  AFFIX_TRIGGERS,
  FLAT_STAT_IDS,
  isWholeBandParam,
  ITEM_TYPES,
  RAMP_SOURCES,
  RARITY_IDS,
  RIDER_CONDITIONS,
  SUBTYPE_IDS,
  SUBTYPE_SLOTS,
  type ActiveAbilityDef,
  type AffixDef,
  type AffixCondition,
  type AffixEffect,
  type AffixMechanic,
  type AffixParam,
  type AffixPool,
  type AffixRamp,
  type AffixPoolRules,
  type AffixRider,
  type AffixTier,
  type AffixTierBand,
  type AffixTrigger,
  type FlatStatId,
  type GearCatalog,
  type GearMechanic,
  type ItemBase,
  type ItemRollSource,
  type ItemType,
  type MeleeWeaponProfile,
  type OnHitProc,
  type RangedWeaponProfile,
  type RiderArgKey,
  type RampSource,
  type RiderArgs,
  type RiderCondition,
  type FamilyDef,
  type ItemTraitDef,
  type RarityDef,
  type RarityId,
  type SetBonus,
  type SetDef,
  type StatModifier,
  type SubtypeDef,
  type SubtypeId,
  type SubtypeSetDef,
  type SubtypeSetMatch,
  type SubtypeSlot,
  type ThermalShockElement,
  type TraitEffects,
  type UniqueDef,
  type WeaponKind,
} from "../../gear/gearTypes";
import {
  ConfigLoadError,
  optionalFiniteNumber,
  requireFiniteNumber,
  requireNumberFields,
  requireRecord,
  requireArray,
  requireBoolean,
  requireOneOf,
  requireString,
} from "./configValidation";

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

export function requireDamageType(value: unknown, path: string): DamageType {
  return requireOneOf(value, DAMAGE_TYPES, path);
}

/** Parse `#rrggbb` to 0xRRGGBB. */
export function parseHexColor(value: unknown, path: string): number {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new ConfigLoadError(`Expected #rrggbb colour at ${path}`);
  }
  return Number.parseInt(value.slice(1), 16);
}

export function normalizeStatModifier(
  raw: unknown,
  path: string,
): StatModifier {
  const row = requireRecord(raw, path);
  const value = requireFiniteNumber(row.value, `${path}.value`);
  const stat = row.stat;
  if (stat === "elementDamagePct") {
    return {
      stat,
      element: requireDamageType(row.element, `${path}.element`),
      value,
    };
  }
  if (stat === "classDamagePct") {
    return {
      stat,
      class: requireOneOf<DamageClass>(
        row.class,
        DAMAGE_CLASSES,
        `${path}.class`,
      ),
      value,
    };
  }
  if (stat === "spellDamagePct") {
    return { stat, spell: requireString(row.spell, `${path}.spell`), value };
  }
  if (stat === "spellCooldownPct") {
    if (row.school !== undefined) {
      return {
        stat,
        school: requireOneOf<SpellPoolSchool>(
          row.school,
          SPELL_POOL_SCHOOL_ORDER,
          `${path}.school`,
        ),
        value,
      };
    }
    return { stat, spell: requireString(row.spell, `${path}.spell`), value };
  }
  return {
    stat: requireOneOf<FlatStatId>(stat, FLAT_STAT_IDS, `${path}.stat`),
    value,
  };
}

export function normalizeOnHitProc(raw: unknown, path: string): OnHitProc {
  const row = requireRecord(raw, path);
  const chancePct = requireFiniteNumber(row.chancePct, `${path}.chancePct`);
  const kind = requireOneOf(row.kind, ["dot", "slow", "stun"], `${path}.kind`);
  if (kind === "dot") {
    return {
      kind,
      damageType: requireDamageType(row.damageType, `${path}.damageType`),
      chancePct,
      dps: requireFiniteNumber(row.dps, `${path}.dps`),
      ms: requireFiniteNumber(row.ms, `${path}.ms`),
    };
  }
  if (kind === "slow") {
    return {
      kind,
      chancePct,
      slowPct: requireFiniteNumber(row.slowPct, `${path}.slowPct`),
      ms: requireFiniteNumber(row.ms, `${path}.ms`),
    };
  }
  return { kind, chancePct, ms: requireFiniteNumber(row.ms, `${path}.ms`) };
}

function normalizeModifierList(raw: unknown, path: string): StatModifier[] {
  if (raw === undefined) return [];
  return requireArray(raw, path).map((m, i) =>
    normalizeStatModifier(m, `${path}[${i}]`),
  );
}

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

function normalizeMelee(raw: unknown, path: string): MeleeWeaponProfile {
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(row, ITEMS_MELEE_BOOT_KEYS, path) as Record<
    (typeof ITEMS_MELEE_BOOT_KEYS)[number],
    number
  >;
  return { style: requireString(row.style, `${path}.style`), ...nums };
}

function normalizeRanged(raw: unknown, path: string): RangedWeaponProfile {
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(row, ITEMS_RANGED_BOOT_KEYS, path) as Record<
    (typeof ITEMS_RANGED_BOOT_KEYS)[number],
    number
  >;
  const projectileKey = requireOneOf(
    row.projectile,
    Object.keys(COMBAT_FX_TEXTURE) as (keyof typeof COMBAT_FX_TEXTURE)[],
    `${path}.projectile`,
  );
  const out: RangedWeaponProfile = {
    style: requireString(row.style, `${path}.style`),
    ...nums,
    projectile: COMBAT_FX_TEXTURE[projectileKey],
  };
  if (row.projectileTint !== undefined) {
    out.projectileTint = parseHexColor(
      row.projectileTint,
      `${path}.projectileTint`,
    );
  }
  return out;
}

/** Which subtype slot an item type belongs to (null for rings / trinkets). */
function subtypeSlotFor(type: ItemType): SubtypeSlot | null {
  if (type === "meleeWeapon") return "meleeWeapon";
  if (type === "rangedWeapon") return "rangedWeapon";
  if (type === "ring" || type === "trinket") return null;
  return "armour";
}

const SUBTYPE_SLOT_BY_ID: Record<SubtypeId, SubtypeSlot> = {
  sword: "meleeWeapon",
  axe: "meleeWeapon",
  spear: "meleeWeapon",
  hammer: "meleeWeapon",
  dagger: "meleeWeapon",
  greatsword: "meleeWeapon",
  bow: "rangedWeapon",
  crossbow: "rangedWeapon",
  javelin: "rangedWeapon",
  sling: "rangedWeapon",
  cloth: "armour",
  leather: "armour",
  mail: "armour",
  plate: "armour",
};

function defaultSubtype(id: SubtypeId): SubtypeDef {
  return {
    id,
    label: id.charAt(0).toUpperCase() + id.slice(1),
    slot: SUBTYPE_SLOT_BY_ID[id],
    family: id,
    tags: [],
  };
}

/**
 * Every subtype, authored rows overriding the defaults. A base may rely on the
 * default row, so adding a subtype does not force a `subtypes` block.
 */
function normalizeSubtypes(raw: unknown): Record<SubtypeId, SubtypeDef> {
  const out = Object.fromEntries(
    SUBTYPE_IDS.map((id) => [id, defaultSubtype(id)]),
  ) as Record<SubtypeId, SubtypeDef>;
  if (raw === undefined) return out;
  const rec = requireRecord(raw, "items.subtypes");
  for (const [key, value] of Object.entries(rec)) {
    const id = requireOneOf<SubtypeId>(key, SUBTYPE_IDS, "items.subtypes");
    const path = `items.subtypes.${key}`;
    const row = requireRecord(value, path);
    out[id] = {
      id,
      label: requireString(row.label, `${path}.label`),
      slot:
        row.slot === undefined
          ? SUBTYPE_SLOT_BY_ID[id]
          : requireOneOf<SubtypeSlot>(row.slot, SUBTYPE_SLOTS, `${path}.slot`),
      family: requireString(row.family, `${path}.family`),
      tags:
        row.tags === undefined
          ? []
          : requireArray(row.tags, `${path}.tags`).map((t, i) =>
              requireString(t, `${path}.tags[${i}]`),
            ),
      ...(row.damageType === undefined
        ? {}
        : {
            damageType: requireDamageType(row.damageType, `${path}.damageType`),
          }),
      ...(row.implicit === undefined
        ? {}
        : { implicit: normalizeImplicit(row.implicit, `${path}.implicit`) }),
    };
  }
  return out;
}

function normalizeImplicit(
  raw: unknown,
  path: string,
): { stat: FlatStatId; min: number; max: number } {
  const row = requireRecord(raw, path);
  const stat = requireOneOf<FlatStatId>(
    row.stat,
    FLAT_STAT_IDS,
    `${path}.stat`,
  );
  const min = requireFiniteNumber(row.min, `${path}.min`);
  const max = requireFiniteNumber(row.max, `${path}.max`);
  if (max < min) {
    throw new ConfigLoadError(`${path}.max must be >= min`);
  }
  return { stat, min, max };
}

function normalizeBase(
  id: string,
  raw: unknown,
  subtypes: Record<SubtypeId, SubtypeDef>,
): ItemBase {
  const path = `items.bases.${id}`;
  const row = requireRecord(raw, path);
  const type = requireOneOf<ItemType>(row.type, ITEM_TYPES, `${path}.type`);
  const base: ItemBase = {
    id,
    name: requireString(row.name, `${path}.name`),
    type,
    minItemLevel: requireFiniteNumber(row.minItemLevel, `${path}.minItemLevel`),
    price: requireFiniteNumber(row.price, `${path}.price`),
    modifiers: normalizeModifierList(row.modifiers, `${path}.modifiers`),
  };
  if (type === "meleeWeapon") {
    base.melee = normalizeMelee(row.melee, `${path}.melee`);
  } else if (type === "rangedWeapon") {
    base.ranged = normalizeRanged(row.ranged, `${path}.ranged`);
  }
  // Every weapon and armour base names its subtype; jewellery has none. The
  // animation `style` is presentation only and never stands in for it.
  const declared = row.subtype;
  const wanted = subtypeSlotFor(type);
  if (declared === undefined) {
    if (wanted) {
      throw new ConfigLoadError(`${path}: a ${type} needs a subtype`);
    }
    return base;
  }
  const subtype = requireOneOf<SubtypeId>(
    declared,
    SUBTYPE_IDS,
    `${path}.subtype`,
  );
  if (!wanted) {
    throw new ConfigLoadError(
      `${path}.subtype: a ${type} takes no subtype (jewellery has none)`,
    );
  }
  const slot = subtypes[subtype].slot;
  if (slot !== wanted) {
    throw new ConfigLoadError(
      `${path}.subtype: "${subtype}" is a ${slot}, not a ${wanted}`,
    );
  }
  base.subtype = subtype;
  // A weapon's hit type is its subtype's damage type; every weapon subtype
  // authors one, and an unauthored one falls back to `impact`.
  const damageType = subtypes[subtype].damageType ?? "impact";
  if (base.melee) base.melee.damageType = damageType;
  if (base.ranged) base.ranged.damageType = damageType;
  return base;
}

/** One condition row: a kind, plus `pct` for the HP conditions. */
export function normalizeAffixCondition(
  raw: unknown,
  path: string,
): AffixCondition {
  const row = requireRecord(raw, path);
  const kind = requireOneOf(row.kind, AFFIX_CONDITION_KINDS, `${path}.kind`);
  if (kind === "nearWall" || kind === "awayFromWall") return { kind };
  return { kind, pct: num(row, "pct", path) };
}

/** `items.json` `affixes.*.effect.mechanic`: which mechanic, and its fixed fields. */
function normalizeAffixMechanic(
  raw: unknown,
  path: string,
  trigger: AffixTrigger,
): AffixMechanic {
  // Either a bare kind (`"thorns"`) or a row with its fixed fields
  // (`{ kind: "execute", belowPct: 30 }`); both end up as the same value.
  const row =
    typeof raw === "string" ? { kind: raw } : requireRecord(raw, path);
  const kind = requireOneOf(
    row.kind,
    [
      "thorns",
      "execute",
      "wallbond",
      "flurry",
      "momentum",
      "killHeal",
      "killRefund",
      "conditionDamage",
    ] as const,
    `${path}.kind`,
  );
  // Kill mechanics are only meaningful on a kill trigger, and hit mechanics on
  // a hit trigger: the pair is one contract, not two free fields.
  const wantsKill = kind === "killHeal" || kind === "killRefund";
  if (wantsKill !== (trigger === "kill")) {
    throw new ConfigLoadError(
      `${path}: "${kind}" needs trigger ${wantsKill ? '"kill"' : '"hit"'}`,
    );
  }
  switch (kind) {
    case "thorns":
    case "killHeal":
    case "killRefund":
      return { kind };
    case "conditionDamage":
      return {
        kind,
        condition: normalizeAffixCondition(row.condition, `${path}.condition`),
      };
    case "execute":
      return {
        kind,
        belowPct: param(row, "belowPct", path, { maxPct: true }),
      };
    case "wallbond":
      return { kind, rangeWu: param(row, "rangeWu", path, { min: 0 }) };
    case "flurry":
      return {
        kind,
        weapon: requireOneOf<WeaponKind>(
          row.weapon,
          ["melee", "ranged"],
          `${path}.weapon`,
        ),
        maxStacks: param(row, "maxStacks", path, { min: 1 }),
        durationMs: param(row, "durationMs", path, { min: 0 }),
      };
    case "momentum":
      return {
        kind,
        maxStacks: param(row, "maxStacks", path, { min: 1 }),
        durationMs: param(row, "durationMs", path, { min: 0 }),
      };
  }
}

/**
 * `items.json` affix `effect.split`: conversion or gain. `convert` moves a
 * slice of physical damage into an element; `gain` copies it and adds the
 * element on top. The rolled tier value is the share, so no `pct` is authored
 * here. Only `physical` can be the source (the class shorthand) and only an
 * element can be the destination.
 */
function normalizeAffixSplit(
  row: Record<string, unknown>,
  path: string,
): AffixEffect {
  const kind = requireOneOf(
    row.split,
    ["convert", "gain"] as const,
    `${path}.split`,
  );
  const from = requireOneOf(row.from, ["physical"] as const, `${path}.from`);
  const to = requireDamageType(row.to, `${path}.to`);
  if (damageClass(to) !== "magic") {
    throw new ConfigLoadError(
      `${path}.to: a split needs an elemental (magic) damage type`,
    );
  }
  if (kind === "convert") {
    if (
      row.scope !== undefined ||
      row.splashPct !== undefined ||
      row.radiusWu !== undefined
    ) {
      throw new ConfigLoadError(
        `${path}: a convert row takes no scope, splashPct or radiusWu`,
      );
    }
    return { split: "convert", from, to };
  }
  const scope =
    row.scope === undefined
      ? "any"
      : requireOneOf(row.scope, ["weapon", "any"] as const, `${path}.scope`);
  const splashPct =
    row.splashPct === undefined
      ? undefined
      : requireFiniteNumber(row.splashPct, `${path}.splashPct`);
  const radiusWu =
    row.radiusWu === undefined
      ? undefined
      : requireFiniteNumber(row.radiusWu, `${path}.radiusWu`);
  if ((splashPct === undefined) !== (radiusWu === undefined)) {
    throw new ConfigLoadError(
      `${path}: splashPct and radiusWu are authored together`,
    );
  }
  if (splashPct !== undefined && (splashPct < 0 || splashPct > 100)) {
    throw new ConfigLoadError(`${path}.splashPct must be 0–100`);
  }
  if (radiusWu !== undefined && radiusWu <= 0) {
    throw new ConfigLoadError(`${path}.radiusWu must be > 0`);
  }
  if (splashPct !== undefined && radiusWu !== undefined) {
    return { split: "gain", from, to, scope, splashPct, radiusWu };
  }
  return { split: "gain", from, to, scope };
}

function normalizeAffixEffect(
  raw: unknown,
  path: string,
  trigger: AffixTrigger,
): AffixEffect {
  const row = requireRecord(raw, path);
  if (row.rider !== undefined && row.stat === undefined) {
    throw new ConfigLoadError(`${path}.rider is only valid on stat effects`);
  }
  if (row.ramp !== undefined && row.stat === undefined) {
    throw new ConfigLoadError(`${path}.ramp is only valid on stat effects`);
  }
  if (row.split !== undefined) return normalizeAffixSplit(row, path);
  if (row.mechanic !== undefined) {
    return {
      mechanic: normalizeAffixMechanic(
        row.mechanic,
        `${path}.mechanic`,
        trigger,
      ),
    };
  }
  if (row.proc !== undefined) {
    const proc = requireOneOf(
      row.proc,
      ["dot", "slow", "stun"],
      `${path}.proc`,
    );
    const chancePct = param(row, "chancePct", path, { maxPct: true });
    if (proc === "dot") {
      return {
        proc,
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
        chancePct,
        ms: param(row, "ms", path, { min: 0 }),
      };
    }
    if (proc === "slow") {
      return { proc, chancePct, ms: param(row, "ms", path, { min: 0 }) };
    }
    return { proc, chancePct };
  }
  return normalizeStatEffect(row, path);
}

/** The stat half of an effect, including its optional rider and ramp. */
function normalizeStatEffect(
  row: Record<string, unknown>,
  path: string,
): AffixEffect {
  const rider =
    row.rider === undefined
      ? undefined
      : normalizeRider(row.rider, `${path}.rider`);
  const ramp =
    row.ramp === undefined
      ? undefined
      : normalizeRamp(row.ramp, `${path}.ramp`);
  const extras = {
    ...(rider ? { rider } : {}),
    ...(ramp ? { ramp } : {}),
  };
  if (row.stat === "elementDamagePct") {
    return {
      stat: row.stat,
      element: requireDamageType(row.element, `${path}.element`),
      ...extras,
    };
  }
  if (row.stat === "classDamagePct") {
    return {
      stat: row.stat,
      class: requireOneOf<DamageClass>(
        row.class,
        DAMAGE_CLASSES,
        `${path}.class`,
      ),
      ...extras,
    };
  }
  if (row.stat === "spellDamagePct") {
    const spells = requireArray(row.spells, `${path}.spells`).map((s, i) =>
      requireString(s, `${path}.spells[${i}]`),
    );
    if (spells.length === 0) {
      throw new ConfigLoadError(`${path}.spells must not be empty`);
    }
    return { stat: row.stat, spells, ...extras };
  }
  if (row.stat === "spellCooldownPct") {
    const schools = requireArray(row.schools, `${path}.schools`).map((s, i) =>
      requireOneOf<SpellPoolSchool>(
        s,
        SPELL_POOL_SCHOOL_ORDER,
        `${path}.schools[${i}]`,
      ),
    );
    if (schools.length === 0) {
      throw new ConfigLoadError(`${path}.schools must not be empty`);
    }
    return { stat: row.stat, schools, ...extras };
  }
  return {
    stat: requireOneOf<FlatStatId>(row.stat, FLAT_STAT_IDS, `${path}.stat`),
    ...extras,
  };
}

/**
 * A ramp block: one closed-set event source, plus its per-stack, stack-cap and
 * decay bands. Generation 1 rows carry no ramp.
 */
function normalizeRamp(raw: unknown, path: string): AffixRamp {
  const row = requireRecord(raw, path);
  const ramp = {
    source: requireOneOf<RampSource>(
      row.source,
      RAMP_SOURCES,
      `${path}.source`,
    ),
    perStack: param(row, "perStack", path, { min: 0 }),
    maxStacks: param(row, "maxStacks", path, { min: 1 }),
    decayMs: param(row, "decayMs", path, { min: 1, wholeKey: "ramp.decayMs" }),
  };
  return ramp;
}

/** The argument keys each condition requires, and only those. */
const RIDER_ARGS_BY_CONDITION: Record<RiderCondition, readonly RiderArgKey[]> =
  {
    whileBelowHpPct: ["pct"],
    whileAboveHpPct: ["pct"],
    vsBelowHpPct: ["pct"],
    vsAboveHpPct: ["pct"],
    whileStationaryMs: ["ms"],
    whileMoving: [],
    afterMissMs: ["ms"],
    afterHitTakenMs: ["ms"],
    afterDodgeMs: ["ms"],
    afterKillMs: ["ms"],
    noDamageTakenMs: ["ms"],
    outOfCombatMs: ["ms"],
    atRangeMin: ["wu"],
    nearbyEnemiesMin: ["n"],
    vsArmourAbove: ["value"],
    vsShielded: [],
    atFullResource: [],
  };

/**
 * A rider block: a closed-set condition, exactly its own args (each a number or
 * a band) and the rider's own band. Generation 1 rows carry no rider; nothing
 * here is persisted except the rolled numbers.
 */
function normalizeRider(raw: unknown, path: string): AffixRider {
  const row = requireRecord(raw, path);
  const condition = requireOneOf<RiderCondition>(
    row.condition,
    RIDER_CONDITIONS,
    `${path}.condition`,
  );
  const allowed = RIDER_ARGS_BY_CONDITION[condition];
  const rawArgs =
    row.args === undefined ? {} : requireRecord(row.args, `${path}.args`);
  for (const key of Object.keys(rawArgs)) {
    if (!(allowed as readonly string[]).includes(key)) {
      throw new ConfigLoadError(
        `${path}.args.${key} is not an argument of ${condition}`,
      );
    }
  }
  const args: RiderArgs = {};
  for (const key of allowed) {
    if (rawArgs[key] === undefined) {
      throw new ConfigLoadError(
        `${path}.args.${key} is required for ${condition}`,
      );
    }
    args[key] = param(rawArgs, key, `${path}.args`, {
      min: 0,
      maxPct: key === "pct",
      wholeKey: `rider.args.${key}`,
    });
  }
  return {
    condition,
    ...(allowed.length ? { args } : {}),
    value: param(row, "value", path, { min: 0 }),
  };
}

/**
 * `items.json` affix `tierBands`: names for runs of tiers, keyed by the 1-based
 * tier index so a band follows the ladder when tiers are re-spaced. The first
 * band must start at tier 1 and bands must ascend; any tier past the last
 * `from` keeps the last name.
 */
function normalizeTierBands(
  raw: unknown,
  path: string,
  tierCount: number,
): AffixTierBand[] | undefined {
  if (raw === undefined) return undefined;
  const bands = requireArray(raw, path).map((entry, i) => {
    const at = `${path}[${i}]`;
    const row = requireRecord(entry, at);
    return {
      from: requirePositiveInt(row, "from", at),
      name: requireString(row.name, `${at}.name`),
    };
  });
  if (bands[0]!.from !== 1) {
    throw new ConfigLoadError(
      `${path}[0].from must be 1 (bands name tiers in order)`,
    );
  }
  for (let i = 1; i < bands.length; i++) {
    if (bands[i]!.from <= bands[i - 1]!.from) {
      throw new ConfigLoadError(
        `${path}[${i}].from must be greater than the band before it`,
      );
    }
  }
  const last = bands[bands.length - 1]!;
  if (last.from > tierCount) {
    throw new ConfigLoadError(
      `${path}[${bands.length - 1}].from is past the last tier (${tierCount})`,
    );
  }
  return bands;
}

function normalizeAffix(id: string, raw: unknown): AffixDef {
  const path = `items.affixes.${id}`;
  const row = requireRecord(raw, path);
  const tiers: AffixTier[] = requireArray(row.tiers, `${path}.tiers`).map(
    (t, i) =>
      requireNumberFields(
        requireRecord(t, `${path}.tiers[${i}]`),
        ["minItemLevel", "min", "max"],
        `${path}.tiers[${i}]`,
      ) as AffixTier,
  );
  if (tiers.length === 0) {
    throw new ConfigLoadError(`${path}.tiers must not be empty`);
  }
  tiers.sort((a, b) => a.minItemLevel - b.minItemLevel);
  // Rolling window, not a resolution rule: past `maxItemLevel` the affix stops
  // being pickable, while `affixTierFor` still answers for saved items.
  const maxItemLevel = optionalFiniteNumber(
    row.maxItemLevel,
    `${path}.maxItemLevel`,
  );
  const lastTierStart = tiers[tiers.length - 1]!.minItemLevel;
  if (maxItemLevel !== undefined && !(maxItemLevel > lastTierStart)) {
    throw new ConfigLoadError(
      `${path}.maxItemLevel must be greater than the last tier's minItemLevel (${lastTierStart})`,
    );
  }
  const tierBands = normalizeTierBands(
    row.tierBands,
    `${path}.tierBands`,
    tiers.length,
  );
  const pool =
    row.pool === undefined
      ? "stat"
      : requireOneOf<AffixPool>(row.pool, AFFIX_POOLS, `${path}.pool`);
  const trigger =
    row.trigger === undefined
      ? "hit"
      : requireOneOf<AffixTrigger>(
          row.trigger,
          AFFIX_TRIGGERS,
          `${path}.trigger`,
        );
  let requires: AffixDef["requires"];
  if (row.requires !== undefined) {
    const reqPath = `${path}.requires`;
    const req = requireRecord(row.requires, reqPath);
    if (req.subtypes !== undefined) {
      const list = requireArray(req.subtypes, `${reqPath}.subtypes`).map(
        (s, i) =>
          requireOneOf<SubtypeId>(s, SUBTYPE_IDS, `${reqPath}.subtypes[${i}]`),
      );
      if (list.length === 0) {
        throw new ConfigLoadError(`${reqPath}.subtypes must not be empty`);
      }
      requires = { subtypes: list };
    }
  }
  return {
    id,
    label: requireString(row.label, `${path}.label`),
    position: requireOneOf(
      row.position,
      ["prefix", "suffix"],
      `${path}.position`,
    ),
    types: requireArray(row.types, `${path}.types`).map((t, i) =>
      requireOneOf<ItemType>(t, ITEM_TYPES, `${path}.types[${i}]`),
    ),
    weight: requireFiniteNumber(row.weight, `${path}.weight`),
    pool,
    trigger,
    ...(requires ? { requires } : {}),
    ...(row.family === undefined
      ? {}
      : { family: requireString(row.family, `${path}.family`) }),
    tiers,
    ...(maxItemLevel === undefined ? {} : { maxItemLevel }),
    ...(tierBands === undefined ? {} : { tierBands }),
    effect: normalizeAffixEffect(row.effect, `${path}.effect`, trigger),
  };
}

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

const num = (row: Record<string, unknown>, key: string, path: string) =>
  requireFiniteNumber(row[key], `${path}.${key}`);

/** Checked value of one affix param, band end or plain number. */
function paramValue(
  value: unknown,
  at: string,
  opts: { maxPct?: boolean; min?: number },
): number {
  const n = requireFiniteNumber(value, at);
  if (opts.maxPct && (n < 0 || n > 100)) {
    throw new ConfigLoadError(`${at} must be 0–100`);
  }
  if (opts.min !== undefined && n < opts.min) {
    throw new ConfigLoadError(`${at} must be >= ${opts.min}`);
  }
  return n;
}

/**
 * An affix effect param: a plain number, or a `{ min, max }` band that rolls
 * once per item (inclusive both ends). A count or a millisecond window must be
 * whole, in a band or not; every other field may carry fractional ends and
 * rolls to 2 decimals. `wholeKey` names the saved param where the field's own
 * key is not one (`ramp.decayMs`, a rider's args). The rolled value is saved
 * on the affix roll; items from before bands existed use the midpoint.
 */
function param(
  row: Record<string, unknown>,
  key: string,
  path: string,
  opts: { maxPct?: boolean; min?: number; wholeKey?: string } = {},
): AffixParam {
  const at = `${path}.${key}`;
  const whole = isWholeBandParam(opts.wholeKey ?? key);
  const checked = (value: unknown, valueAt: string): number => {
    const n = paramValue(value, valueAt, opts);
    if (whole && !Number.isInteger(n)) {
      throw new ConfigLoadError(`${valueAt} must be a whole number`);
    }
    return n;
  };
  const raw = row[key];
  if (typeof raw === "number") return checked(raw, at);
  const band = requireRecord(raw, at);
  const min = checked(band.min, `${at}.min`);
  const max = checked(band.max, `${at}.max`);
  if (min > max) throw new ConfigLoadError(`${at}.max must be >= min`);
  return { min, max };
}

/** Optional positive integer (`aegis.charges`); authored 0, fractions or junk throw. */
function optionalPositiveInt(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  if (row[key] === undefined) return undefined;
  const n = num(row, key, path);
  if (!Number.isInteger(n) || n < 1) {
    throw new ConfigLoadError(`${path}.${key} must be a positive integer`);
  }
  return n;
}

/** A positive number field (`cooldownMs`, `intervalMs`); 0 and negatives throw. */
function requirePositive(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const n = num(row, key, path);
  if (n <= 0) throw new ConfigLoadError(`${path}.${key} must be > 0`);
  return n;
}

/** An optional positive number field (`thermalShock.buffMs`); absent stays absent. */
function optionalPositive(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  return row[key] === undefined ? undefined : requirePositive(row, key, path);
}

/** A positive integer field (`everyHits`, `jumps`); fractions and 0 throw. */
function requirePositiveInt(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const n = num(row, key, path);
  if (!Number.isInteger(n) || n < 1) {
    throw new ConfigLoadError(`${path}.${key} must be a positive integer`);
  }
  return n;
}

/**
 * The reaction / trigger mechanics, split from the stat-like kinds so the main
 * row normalizer stays small. Returns null for a kind it does not own.
 */
function normalizeReactionMechanic(
  row: Record<string, unknown>,
  kind: string,
  path: string,
): GearMechanic | null {
  switch (kind) {
    case "thermalShock": {
      const buffMs = optionalPositive(row, "buffMs", path);
      return {
        kind,
        damageType: requireOneOf<ThermalShockElement>(
          row.damageType,
          ["fire", "frost"],
          `${path}.damageType`,
        ),
        bonusPct: num(row, "bonusPct", path),
        stunMs: num(row, "stunMs", path),
        cooldownMs: requirePositive(row, "cooldownMs", path),
        ...(buffMs === undefined ? {} : { buffMs }),
      };
    }
    case "stormchain":
      return {
        kind,
        everyHits: requirePositiveInt(row, "everyHits", path),
        damage: num(row, "damage", path),
        jumps: requirePositiveInt(row, "jumps", path),
        rangeWu: num(row, "rangeWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
      };
    case "riposte":
      return {
        kind,
        charges: requirePositiveInt(row, "charges", path),
        bonusPct: num(row, "bonusPct", path),
        durationMs: num(row, "durationMs", path),
      };
    case "soulflare":
      return {
        kind,
        damagePctMaxHp: num(row, "damagePctMaxHp", path),
        radiusWu: num(row, "radiusWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
        cooldownMs: requirePositive(row, "cooldownMs", path),
      };
    case "arcAura":
      return {
        kind,
        intervalMs: requirePositive(row, "intervalMs", path),
        damage: num(row, "damage", path),
        radiusWu: num(row, "radiusWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
      };
    default:
      return null;
  }
}

/** One authored unique mechanic (`items.json` `uniques.*.mechanics[]`). */
function normalizeGearMechanic(raw: unknown, path: string): GearMechanic {
  const row = requireRecord(raw, path);
  const kind = requireOneOf(row.kind, GEAR_MECHANIC_KINDS, `${path}.kind`);
  const reaction = normalizeReactionMechanic(row, kind, path);
  if (reaction) return reaction;
  switch (kind) {
    case "thorns":
      return { kind, flat: num(row, "flat", path) };
    case "aegis": {
      const cooldownMs = requirePositive(row, "cooldownMs", path);
      // Optional: an item can ignore more than one hit per recharge.
      const charges = optionalPositiveInt(row, "charges", path);
      return charges === undefined
        ? { kind, cooldownMs }
        : { kind, cooldownMs, charges };
    }
    case "spellEcho":
      return {
        kind,
        chancePct: num(row, "chancePct", path),
        powerPct: num(row, "powerPct", path),
      };
    case "execute":
      return {
        kind,
        belowPct: num(row, "belowPct", path),
        bonusPct: num(row, "bonusPct", path),
      };
    case "wallbond":
      return {
        kind,
        rangeWu: num(row, "rangeWu", path),
        damagePct: num(row, "damagePct", path),
      };
    case "flurry":
      return {
        kind,
        weapon: requireOneOf<WeaponKind>(
          row.weapon,
          ["melee", "ranged"],
          `${path}.weapon`,
        ),
        perStackPct: num(row, "perStackPct", path),
        maxStacks: num(row, "maxStacks", path),
        durationMs: num(row, "durationMs", path),
      };
    case "momentum":
      return {
        kind,
        perStackPct: num(row, "perStackPct", path),
        maxStacks: num(row, "maxStacks", path),
        durationMs: num(row, "durationMs", path),
      };
    case "killHeal":
      return { kind, healPct: num(row, "healPct", path) };
    case "killRefund":
      return { kind, ms: num(row, "ms", path) };
    case "conditionDamage":
      return {
        kind,
        condition: normalizeAffixCondition(row.condition, `${path}.condition`),
        damagePct: num(row, "damagePct", path),
      };
  }
  throw new ConfigLoadError(`${path}.kind: unhandled mechanic "${kind}"`);
}

/** Active ability granted by a unique (`items.json` `uniques.*.active`). */
function normalizeActiveAbility(raw: unknown, path: string): ActiveAbilityDef {
  const row = requireRecord(raw, path);
  const effect = requireRecord(row.effect, `${path}.effect`);
  const kind = requireOneOf(effect.kind, ["rally"], `${path}.effect.kind`);
  return {
    id: requireString(row.id, `${path}.id`),
    name: requireString(row.name, `${path}.name`),
    cooldownMs: requireFiniteNumber(row.cooldownMs, `${path}.cooldownMs`),
    effect: {
      kind,
      healPct: requireFiniteNumber(effect.healPct, `${path}.effect.healPct`),
      attackSpeedPct: requireFiniteNumber(
        effect.attackSpeedPct,
        `${path}.effect.attackSpeedPct`,
      ),
      durationMs: requireFiniteNumber(
        effect.durationMs,
        `${path}.effect.durationMs`,
      ),
    },
  };
}

function normalizeUnique(
  id: string,
  raw: unknown,
  bases: Record<string, ItemBase>,
): UniqueDef {
  const path = `items.uniques.${id}`;
  const row = requireRecord(raw, path);
  const baseId = requireString(row.baseId, `${path}.baseId`);
  if (!bases[baseId]) {
    throw new ConfigLoadError(`${path}.baseId: unknown base "${baseId}"`);
  }
  const rarity = requireOneOf<RarityId>(
    row.rarity,
    RARITY_IDS,
    `${path}.rarity`,
  );
  if (rarity === "common") {
    throw new ConfigLoadError(`${path}.rarity: uniques start at magic`);
  }
  const itemLevel = requireFiniteNumber(row.itemLevel, `${path}.itemLevel`);
  // Every unique drops inside a band: it appears at `itemLevel` and stops at
  // `maxItemLevel` (exclusive), so early uniques leave the pool instead of
  // competing with the ones authored for the current stretch of the campaign.
  const maxItemLevel = requireFiniteNumber(
    row.maxItemLevel,
    `${path}.maxItemLevel`,
  );
  if (!(maxItemLevel > itemLevel)) {
    throw new ConfigLoadError(
      `${path}.maxItemLevel must be greater than itemLevel (${itemLevel})`,
    );
  }
  return {
    id,
    name: requireString(row.name, `${path}.name`),
    rarity,
    baseId,
    itemLevel,
    maxItemLevel,
    price: requireFiniteNumber(row.price, `${path}.price`),
    modifiers: normalizeModifierList(row.modifiers, `${path}.modifiers`),
    procs: requireArray(row.procs, `${path}.procs`).map((p, i) =>
      normalizeOnHitProc(p, `${path}.procs[${i}]`),
    ),
    mechanics:
      row.mechanics === undefined
        ? []
        : requireArray(row.mechanics, `${path}.mechanics`).map((m, i) =>
            normalizeGearMechanic(m, `${path}.mechanics[${i}]`),
          ),
    active:
      row.active === undefined
        ? null
        : normalizeActiveAbility(row.active, `${path}.active`),
    ...(row.setId === undefined
      ? {}
      : { setId: requireString(row.setId, `${path}.setId`) }),
    note: typeof row.note === "string" ? row.note : "",
  };
}

/** Threshold bonuses shared by families and authored sets. */
function normalizeSetBonuses(raw: unknown, path: string): SetBonus[] {
  if (raw === undefined) return [];
  const rows = requireArray(raw, path).map((entry, i) => {
    const rowPath = `${path}[${i}]`;
    const row = requireRecord(entry, rowPath);
    const pieces = requireFiniteNumber(row.pieces, `${rowPath}.pieces`);
    if (pieces < 1 || !Number.isInteger(pieces)) {
      throw new ConfigLoadError(`${rowPath}.pieces must be a positive integer`);
    }
    return {
      pieces,
      ...(row.label === undefined
        ? {}
        : { label: requireString(row.label, `${rowPath}.label`) }),
      ...(row.modifiers === undefined
        ? {}
        : {
            modifiers: normalizeModifierList(
              row.modifiers,
              `${rowPath}.modifiers`,
            ),
          }),
      ...(row.mechanics === undefined
        ? {}
        : {
            mechanics: requireArray(row.mechanics, `${rowPath}.mechanics`).map(
              (m, j) => normalizeGearMechanic(m, `${rowPath}.mechanics[${j}]`),
            ),
          }),
    } satisfies SetBonus;
  });
  rows.sort((a, b) => a.pieces - b.pieces);
  return rows;
}

function normalizeTraitEffects(raw: unknown, path: string): TraitEffects {
  if (raw === undefined) return {};
  const row = requireRecord(raw, path);
  const out: TraitEffects = {};
  if (row.modifiers !== undefined) {
    out.modifiers = normalizeModifierList(row.modifiers, `${path}.modifiers`);
  }
  if (row.mechanics !== undefined) {
    out.mechanics = requireArray(row.mechanics, `${path}.mechanics`).map(
      (m, i) => normalizeGearMechanic(m, `${path}.mechanics[${i}]`),
    );
  }
  if (row.affixCountBonus !== undefined) {
    const n = requireFiniteNumber(
      row.affixCountBonus,
      `${path}.affixCountBonus`,
    );
    if (!Number.isInteger(n)) {
      throw new ConfigLoadError(`${path}.affixCountBonus must be an integer`);
    }
    out.affixCountBonus = n;
  }
  if (row.affixValueMulPct !== undefined) {
    out.affixValueMulPct = requireFiniteNumber(
      row.affixValueMulPct,
      `${path}.affixValueMulPct`,
    );
  }
  if (row.banStats !== undefined) {
    out.banStats = requireArray(row.banStats, `${path}.banStats`).map((s, i) =>
      requireOneOf<FlatStatId>(s, FLAT_STAT_IDS, `${path}.banStats[${i}]`),
    );
  }
  if (row.requiresSubtypeTags !== undefined) {
    out.requiresSubtypeTags = requireArray(
      row.requiresSubtypeTags,
      `${path}.requiresSubtypeTags`,
    ).map((t, i) => requireString(t, `${path}.requiresSubtypeTags[${i}]`));
  }
  if (row.onDeath !== undefined) {
    out.onDeath = requireOneOf(
      row.onDeath,
      ["destroy", "explode"] as const,
      `${path}.onDeath`,
    );
  }
  return out;
}

function normalizeTraits(raw: unknown): Record<string, ItemTraitDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.traits", (id, value) => {
    const path = `items.traits.${id}`;
    const row = requireRecord(value, path);
    const trait: ItemTraitDef = {
      id,
      label: requireString(row.label, `${path}.label`),
      weight: requireFiniteNumber(row.weight, `${path}.weight`),
      minRarity:
        row.minRarity === undefined
          ? "magic"
          : requireOneOf<RarityId>(
              row.minRarity,
              RARITY_IDS,
              `${path}.minRarity`,
            ),
      ...(row.exclusiveGroup === undefined
        ? {}
        : {
            exclusiveGroup: requireString(
              row.exclusiveGroup,
              `${path}.exclusiveGroup`,
            ),
          }),
      stackable:
        row.stackable === undefined
          ? true
          : requireBoolean(row.stackable, `${path}.stackable`),
      learnable:
        row.learnable === undefined
          ? false
          : requireBoolean(row.learnable, `${path}.learnable`),
      pricePoints:
        row.pricePoints === undefined
          ? 0
          : requireFiniteNumber(row.pricePoints, `${path}.pricePoints`),
      effects: normalizeTraitEffects(row.effects, `${path}.effects`),
    };
    // The Traitwright can only teach what does something after the roll, so a
    // generation-only trait marked learnable is an authoring bug, not a no-op
    // imprint that silently eats gold.
    const runtime =
      (trait.effects.modifiers?.length ?? 0) +
      (trait.effects.mechanics?.length ?? 0);
    if (trait.learnable && runtime === 0) {
      throw new ConfigLoadError(
        `${path}.learnable needs effects.modifiers or effects.mechanics`,
      );
    }
    return trait;
  });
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

function normalizeFamilies(raw: unknown): Record<string, FamilyDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.families", (id, value) => {
    const path = `items.families.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      label: requireString(row.label, `${path}.label`),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
}

function normalizeSets(raw: unknown): Record<string, SetDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.sets", (id, value) => {
    const path = `items.sets.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      name: requireString(row.name, `${path}.name`),
      members: requireArray(row.members, `${path}.members`).map((m, i) =>
        requireString(m, `${path}.members[${i}]`),
      ),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
}

/** `match.subtypes`: known ids, at least one. */
function matchSubtypeIds(raw: unknown, path: string): SubtypeId[] {
  const list = requireArray(raw, `${path}.subtypes`).map((v, i) =>
    requireOneOf<SubtypeId>(v, SUBTYPE_IDS, `${path}.subtypes[${i}]`),
  );
  if (list.length === 0) {
    throw new ConfigLoadError(`${path}.subtypes: needs at least one subtype`);
  }
  return list;
}

/** `match.family`: a family that some subtype already uses. */
function matchSubtypeFamily(
  raw: unknown,
  path: string,
  known: ReadonlySet<string>,
): string {
  const family = requireString(raw, `${path}.family`);
  if (!known.has(family)) {
    throw new ConfigLoadError(
      `${path}.family: unknown subtype family "${family}"`,
    );
  }
  return family;
}

/** `match.tags`: known tags, at least one. */
function matchSubtypeTags(
  raw: unknown,
  path: string,
  known: ReadonlySet<string>,
): string[] {
  const list = requireArray(raw, `${path}.tags`).map((v, i) => {
    const tag = requireString(v, `${path}.tags[${i}]`);
    if (!known.has(tag)) {
      throw new ConfigLoadError(
        `${path}.tags[${i}]: unknown subtype tag "${tag}"`,
      );
    }
    return tag;
  });
  if (list.length === 0) {
    throw new ConfigLoadError(`${path}.tags: needs at least one tag`);
  }
  return list;
}

/** Any-of membership rule: subtype ids, a subtype family, subtype tags. */
function normalizeSubtypeMatch(
  raw: unknown,
  path: string,
  subtypes: Record<SubtypeId, SubtypeDef>,
): SubtypeSetMatch {
  const row = requireRecord(raw, path);
  const match: SubtypeSetMatch = {};
  if (row.subtypes !== undefined) {
    match.subtypes = matchSubtypeIds(row.subtypes, path);
  }
  if (row.family !== undefined) {
    match.family = matchSubtypeFamily(
      row.family,
      path,
      new Set(Object.values(subtypes).map((s) => s.family)),
    );
  }
  if (row.tags !== undefined) {
    match.tags = matchSubtypeTags(
      row.tags,
      path,
      new Set(Object.values(subtypes).flatMap((s) => s.tags)),
    );
  }
  if (!match.subtypes && !match.family && !match.tags) {
    throw new ConfigLoadError(`${path}: name subtypes, a family or tags`);
  }
  return match;
}

/**
 * A family, an authored set and a subtype set share the `set:<id>` mechanic
 * source, so an id may belong to only one of them: a collision would silently
 * pool two different sets' rows.
 */
function assertUniqueSetIds(
  families: Record<string, FamilyDef>,
  sets: Record<string, SetDef>,
  subtypeSets: Record<string, SubtypeSetDef>,
): void {
  const owners = new Map<string, string>();
  const groups: Array<[string, string, readonly string[]]> = [
    ["families", "family", Object.keys(families)],
    ["sets", "authored set", Object.keys(sets)],
    ["subtypeSets", "subtype set", Object.keys(subtypeSets)],
  ];
  for (const [kind, label, ids] of groups) {
    for (const id of ids) {
      const owner = owners.get(id);
      if (owner) {
        throw new ConfigLoadError(
          `items.${kind}.${id}: id is already used by a ${owner}`,
        );
      }
      owners.set(id, label);
    }
  }
}

function normalizeSubtypeSets(
  raw: unknown,
  subtypes: Record<SubtypeId, SubtypeDef>,
): Record<string, SubtypeSetDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.subtypeSets", (id, value) => {
    const path = `items.subtypeSets.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      label: requireString(row.label, `${path}.label`),
      match: normalizeSubtypeMatch(row.match, `${path}.match`, subtypes),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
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

function mapRecord<T>(
  raw: unknown,
  path: string,
  fn: (id: string, value: unknown) => T,
): Record<string, T> {
  const rec = requireRecord(raw, path);
  return Object.fromEntries(
    Object.entries(rec).map(([id, value]) => [id, fn(id, value)]),
  );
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
