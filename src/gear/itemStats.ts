import type { DamageType } from "../combat/rules/DamageSystem";
import type { DamageClass } from "../combat/rules/damageTypes";
import {
  SPELL_POOL_SCHOOL_ORDER,
  spellPoolSchool,
  type SpellPoolSchool,
} from "../content/spellPoolSchools";
import { spellById } from "../content/spells";
import type { PlayerTuning } from "../config/player";
import {
  FLAT_STAT_IDS,
  RIDER_ARG_KEYS,
  type ActiveAbilityDef,
  type AffixDamageSplit,
  type AffixDef,
  type AffixMechanic,
  type AffixParam,
  type AffixRamp,
  type AffixRampState,
  type AffixRider,
  type AffixRiderState,
  type AffixSplitEffect,
  type FlatStatId,
  type GearCatalog,
  type GearMechanic,
  type ItemBase,
  type ItemInstance,
  type ItemTraitDef,
  type MeleeWeaponProfile,
  type OnHitProc,
  type RangedWeaponProfile,
  type RarityDef,
  type RolledAffix,
  type SaveGear,
  type StatBonus,
  type StatModifier,
  type UniqueDef,
} from "./gearTypes";
import { isWholeBandParam, withDotSource } from "./gearTypes";
import {
  affixRollColor,
  affixRollPercent,
  isPerfectAffixRoll,
} from "./affixQuality";
import { mergeMechanics, withMechanicSource } from "./gearMechanics";
import { setTotals } from "./setBonuses";
import {
  affixDisplayName,
  affixPoolFor,
  affixTierFor,
  rerollBannedAffixes,
} from "./itemGen";
import { traitGenerationEffects } from "./traits";

export type ResolvedItem = {
  item: ItemInstance;
  base: ItemBase;
  /** Display label of the base's weapon / armour subtype, if it has one. */
  subtypeLabel: string | undefined;
  unique: UniqueDef | undefined;
  rarity: RarityDef;
  name: string;
  modifiers: StatModifier[];
  /**
   * The rolled affixes as they read now: a roll of a banned stat is replaced
   * by a legal reroll of the same position (see `rerollBannedAffixes`), so the
   * panels show what the item gives, not the saved roll it no longer does.
   */
  affixes: RolledAffix[];
  /** Leading `modifiers` from the base (implicit, base, unique, traits); the rest are rolled. */
  baseModifierCount: number;
  /**
   * One entry per trait modifier row at the end of the base block: the id of
   * the trait it came from. A banned row is left out, so one trait's rows can
   * never shift another trait's label; its length is the trait row count.
   */
  traitModifierSources: string[];
  /** The rolled base implicit, when the base's subtype has one. */
  implicit?: StatModifier;
  /** Trait definitions on this item, in save order. */
  traits: ItemTraitDef[];
  procs: OnHitProc[];
  /** Gear mechanics this item grants (uniques only). */
  mechanics: GearMechanic[];
  /** Conversion / gain rows this item grants, with their rolled share. */
  splits: AffixDamageSplit[];
  /** Conditional stat riders this item grants, base stat excluded. */
  riders: AffixRiderState[];
  /** Stat ramps this item grants; stacks are runtime-only. */
  ramps: AffixRampState[];
  /** Active ability this item grants, or null. */
  active: ActiveAbilityDef | null;
  /** Rolled affixes in the perfect top 5% (two or more = glow). */
  perfectAffixRolls: number;
  price: number;
};

export type GearStats = {
  flat: Record<FlatStatId, number>;
  elementDamagePct: Partial<Record<DamageType, number>>;
  classDamagePct: Partial<Record<DamageClass, number>>;
  spellDamagePct: Record<string, number>;
  /** Talent or legacy per-spell cooldown reduction. */
  spellCooldownPct: Record<string, number>;
  /** Cooldown reduction that covers every spell in a pool school. */
  spellSchoolCooldownPct: Partial<Record<SpellPoolSchool, number>>;
  procs: OnHitProc[];
  /** Equipped mechanics, merged (see `mergeMechanics`). */
  mechanics: GearMechanic[];
  /** Conversion / gain rows, one per equipped affix that authors one. */
  splits: AffixDamageSplit[];
  /** Conditional stat riders, kept out of the static totals on purpose. */
  riders: AffixRiderState[];
  /** Stat ramps, kept out of the static totals until their stacks build. */
  ramps: AffixRampState[];
  /** Every distinct active ability the gear grants (deduplicated by id). */
  actives: ActiveAbilityDef[];
  melee: MeleeWeaponProfile | null;
  ranged: RangedWeaponProfile | null;
};

/**
 * Value range of one rolled affix, from the roll saved on the item (so a data
 * rebalance never recolours a roll that already happened) or, for items rolled
 * before that was recorded, the tier unlocked at `itemLevel`.
 */
export function affixRollRange(
  catalog: GearCatalog,
  itemLevel: number,
  rolled: RolledAffix,
): { min: number; max: number; tier?: number } | undefined {
  if (rolled.roll) {
    return {
      min: rolled.roll.min,
      max: rolled.roll.max,
      tier: rolled.roll.tier,
    };
  }
  const def = catalog.affixes[rolled.id];
  const tier = def ? affixTierFor(def, itemLevel) : undefined;
  return tier
    ? { min: tier.min, max: tier.max, tier: tier.minItemLevel }
    : undefined;
}

/**
 * Value a tier range is graded against: the raw draw, never the stored value.
 * The stored value carries the trait multiplier (`affixValueMul`) on top of
 * `roundAffixRoll`, so it can sit above the tier's own maximum and would grade
 * a roll better than the draw it came from. Items rolled before the record
 * existed have no raw draw and fall back to the stored value.
 */
function drawnValue(rolled: RolledAffix): number {
  return rolled.roll?.raw ?? rolled.value;
}

/**
 * A resolved effect param: the number rolled onto the item, or the band's
 * midpoint when the item predates band params (old saves and crafted
 * fixtures). A midpoint follows the same precision rule as a roll: whole for a
 * count or a millisecond window, 2 decimals for every other value. Plain
 * numbers pass through untouched.
 */
function resolvedParam(
  param: AffixParam,
  rolled: RolledAffix | undefined,
  key: string,
): number {
  if (typeof param === "number") return param;
  const stored = rolled?.params?.[key];
  if (stored !== undefined) return stored;
  const mid = (param.min + param.max) / 2;
  return isWholeBandParam(key) ? Math.round(mid) : Math.round(mid * 100) / 100;
}

/** Band colour of one rolled affix value. */
export function affixValueColor(
  catalog: GearCatalog,
  itemLevel: number,
  rolled: RolledAffix,
): string | undefined {
  const range = affixRollRange(catalog, itemLevel, rolled);
  return range
    ? affixRollColor(drawnValue(rolled), range.min, range.max)
    : undefined;
}

/** Rolled affixes of `item` in the perfect top 5% (the glow). */
function perfectAffixCount(
  catalog: GearCatalog,
  itemLevel: number,
  affixes: readonly RolledAffix[],
): number {
  let count = 0;
  for (const rolled of affixes) {
    const range = affixRollRange(catalog, itemLevel, rolled);
    if (range && isPerfectAffixRoll(drawnValue(rolled), range.min, range.max)) {
      count += 1;
    }
  }
  return count;
}

/** A conversion / gain row with its rolled share and scope. */
function splitContribution(
  e: AffixSplitEffect,
  value: number,
): AffixDamageSplit {
  const pct = Math.max(0, Math.min(100, value));
  if (e.split === "convert") return { kind: "convert", to: e.to, pct };
  return {
    kind: "gain",
    to: e.to,
    pct,
    scope: e.scope,
    ...(e.splashPct === undefined ? {} : { splashPct: e.splashPct }),
    ...(e.radiusWu === undefined ? {} : { radiusWu: e.radiusWu }),
  };
}

/** One rolled affix mechanic, with the rolled value filling its magnitude. */
function affixMechanic(
  m: AffixMechanic,
  value: number,
  rolled: RolledAffix,
): GearMechanic {
  switch (m.kind) {
    case "thorns":
      return { kind: "thorns", flat: value };
    case "execute":
      return {
        kind: "execute",
        belowPct: resolvedParam(m.belowPct, rolled, "belowPct"),
        bonusPct: value,
      };
    case "wallbond":
      return {
        kind: "wallbond",
        rangeWu: resolvedParam(m.rangeWu, rolled, "rangeWu"),
        damagePct: value,
      };
    case "flurry":
      return {
        kind: "flurry",
        weapon: m.weapon,
        perStackPct: value,
        maxStacks: resolvedParam(m.maxStacks, rolled, "maxStacks"),
        durationMs: resolvedParam(m.durationMs, rolled, "durationMs"),
      };
    case "momentum":
      return {
        kind: "momentum",
        perStackPct: value,
        maxStacks: resolvedParam(m.maxStacks, rolled, "maxStacks"),
        durationMs: resolvedParam(m.durationMs, rolled, "durationMs"),
      };
    case "killHeal":
      return { kind: "killHeal", healPct: value };
    case "killRefund":
      return { kind: "killRefund", ms: value };
    case "conditionDamage":
      return {
        kind: "conditionDamage",
        condition: m.condition,
        damagePct: value,
      };
  }
}

const POOL_SCHOOLS = new Set<string>(SPELL_POOL_SCHOOL_ORDER);

/**
 * School a cooldown affix covers. A saved roll names `school`; an older item
 * that stored one spell id covers that spell's school instead.
 */
function cooldownSchool(
  schools: readonly SpellPoolSchool[],
  rolled: RolledAffix,
): SpellPoolSchool {
  const rolledSchool = rolled.school as string | undefined;
  if (rolledSchool === "water") return "frost";
  if (rolledSchool && POOL_SCHOOLS.has(rolledSchool)) {
    return rolledSchool as SpellPoolSchool;
  }
  const fromSpell = rolled.spell ? spellById(rolled.spell) : undefined;
  if (fromSpell) return spellPoolSchool(fromSpell);
  return schools[0]!;
}

/** What one rolled affix adds (a stat modifier, an on-hit proc, a mechanic or a split). */
export function affixContribution(
  def: AffixDef,
  rolled: RolledAffix,
  /** The item's roll identity (`uid:affixId`): the ramp key and DoT channel. */
  identity = "",
): {
  modifier?: StatModifier;
  rider?: AffixRiderState;
  ramp?: AffixRampState;
  proc?: OnHitProc;
  mechanic?: GearMechanic;
  split?: AffixDamageSplit;
} {
  const e = def.effect;
  const value = rolled.value;
  if ("split" in e) return { split: splitContribution(e, value) };
  if ("mechanic" in e) {
    return { mechanic: affixMechanic(e.mechanic, value, rolled) };
  }
  if ("proc" in e) {
    if (e.proc === "dot") {
      return {
        proc: identity
          ? withDotSource(
              {
                kind: "dot",
                damageType: e.damageType,
                chancePct: resolvedParam(e.chancePct, rolled, "chancePct"),
                dps: value,
                ms: resolvedParam(e.ms, rolled, "ms"),
              },
              identity,
            )
          : {
              kind: "dot",
              damageType: e.damageType,
              chancePct: resolvedParam(e.chancePct, rolled, "chancePct"),
              dps: value,
              ms: resolvedParam(e.ms, rolled, "ms"),
            },
      };
    }
    if (e.proc === "slow") {
      return {
        proc: {
          kind: "slow",
          chancePct: resolvedParam(e.chancePct, rolled, "chancePct"),
          slowPct: value,
          ms: resolvedParam(e.ms, rolled, "ms"),
        },
      };
    }
    return {
      proc: {
        kind: "stun",
        chancePct: resolvedParam(e.chancePct, rolled, "chancePct"),
        ms: value,
      },
    };
  }
  let modifier: StatModifier;
  if (e.stat === "elementDamagePct") {
    modifier = { stat: e.stat, element: e.element, value };
  } else if (e.stat === "classDamagePct") {
    modifier = { stat: e.stat, class: e.class, value };
  } else if (e.stat === "spellDamagePct") {
    const spell = rolled.spell ?? e.spells[0]!;
    modifier = { stat: e.stat, spell, value };
  } else if (e.stat === "spellCooldownPct") {
    modifier = {
      stat: e.stat,
      school: cooldownSchool(e.schools, rolled),
      value,
    };
  } else {
    modifier = { stat: e.stat, value };
  }
  return {
    modifier,
    ...(e.rider ? { rider: riderContribution(e.rider, rolled, modifier) } : {}),
    ...(e.ramp
      ? { ramp: rampContribution(e.ramp, rolled, modifier, identity) }
      : {}),
  };
}

/** The same stat at another value (base stat, rider or ramp). */
function withValue(base: StatModifier, value: number): StatModifier {
  if (base.stat === "elementDamagePct") {
    return { stat: base.stat, element: base.element, value };
  }
  if (base.stat === "classDamagePct") {
    return { stat: base.stat, class: base.class, value };
  }
  if (base.stat === "spellCooldownPct" && "school" in base) {
    return { stat: base.stat, school: base.school, value };
  }
  if (base.stat === "spellDamagePct" || base.stat === "spellCooldownPct") {
    return { stat: base.stat, spell: base.spell, value };
  }
  return { stat: base.stat, value };
}

/** A resolved ramp: rolled bands plus its per-stack stat modifier. */
function rampContribution(
  ramp: AffixRamp,
  rolled: RolledAffix,
  base: StatModifier,
  key: string,
): AffixRampState {
  const perStack = resolvedParam(ramp.perStack, rolled, "ramp.perStack");
  return {
    key,
    source: ramp.source,
    perStack,
    maxStacks: resolvedParam(ramp.maxStacks, rolled, "ramp.maxStacks"),
    decayMs: resolvedParam(ramp.decayMs, rolled, "ramp.decayMs"),
    modifier: withValue(base, perStack),
  };
}

/** A resolved rider: rolled args, plus the same stat at the rider's band. */
function riderContribution(
  rider: AffixRider,
  rolled: RolledAffix,
  base: StatModifier,
): AffixRiderState {
  const args: AffixRiderState["args"] = {};
  for (const key of RIDER_ARG_KEYS) {
    const p = rider.args?.[key];
    if (p !== undefined) {
      args[key] = resolvedParam(p, rolled, `rider.args.${key}`);
    }
  }
  const value = resolvedParam(rider.value, rolled, "rider.value");
  return {
    condition: rider.condition,
    args,
    modifier: withValue(base, value),
  };
}

/** Quality price multiplier by roll percentile inside the saved tier range. */
const QUALITY_PRICE_BANDS: readonly { belowPct: number; mul: number }[] = [
  { belowPct: 20, mul: 0.85 },
  { belowPct: 40, mul: 0.92 },
  { belowPct: 60, mul: 1 },
  { belowPct: 80, mul: 1.08 },
  { belowPct: 95, mul: 1.15 },
];

/** Empty ban set: trait bans do not change the baseline affix pool. */
const NO_BANS: ReadonlySet<string> = new Set();

/** Affix price weight, defaulting to 1 for catalogs that omit it. */
function affixPriceWeight(def: AffixDef): number {
  return def.priceWeight ?? 1;
}

/**
 * Price multiplier of one rolled affix from its raw draw inside the tier range:
 * bottom 20% 0.85 up to the top 5% 1.25. A roll with no saved record, or a
 * zero-width tier (min = max), grades at 1: there is no draw to be lucky in.
 */
function affixQualityPriceMul(rolled: RolledAffix): number {
  const roll = rolled.roll;
  if (!roll || !(roll.max > roll.min)) return 1;
  const pct = affixRollPercent(roll.raw, roll.min, roll.max);
  for (const band of QUALITY_PRICE_BANDS) {
    if (pct < band.belowPct) return band.mul;
  }
  return 1.25;
}

/**
 * Roll-weight-weighted mean `priceWeight` of every affix the base can roll at
 * `itemLevel` for `rarityId`: the generation eligibility pool (type, subtype
 * `requires`, tier and window) with the pool `weightMulByRarity`. Trait bans,
 * pool caps and position limits do not change this baseline.
 */
function affixPoolAveragePriceWeight(
  catalog: GearCatalog,
  base: ItemBase,
  itemLevel: number,
  rarityId: RarityDef["id"],
): number {
  let totalWeight = 0;
  let weighted = 0;
  for (const affix of affixPoolFor(catalog, base, itemLevel, NO_BANS)) {
    const rules = catalog.generation.pools[affix.pool];
    const weight = affix.weight * (rules?.weightMulByRarity?.[rarityId] ?? 1);
    if (weight <= 0) continue;
    totalWeight += weight;
    weighted += weight * affixPriceWeight(affix);
  }
  return totalWeight > 0 ? weighted / totalWeight : 1;
}

/**
 * Gold price of an item. Uniques keep their authored price. A normal item
 * starts from the rounded base price at its item level and multiplies by:
 * - `rarity.priceMul`;
 * - `countFactor`: rolled affix count / the rarity's average count
 *   (`(minAffixes + maxAffixes) / 2`, or 1 when that average is 0); trait bonus
 *   affixes raise it;
 * - `typeFactor`: mean `priceWeight` of the rolled affixes / the eligible pool
 *   average for the base type, subtype and item level at this rarity (1 when
 *   that average is 0);
 * - `qualityFactor`: mean roll-band multiplier (0.85–1.25) from each saved
 *   `roll.raw` percentile; a missing roll or zero-width tier counts as 1.
 * Unknown affix ids are ignored. Zero known affixes (common, plain legendary)
 * keep the flat `basePrice × rarity.priceMul` price.
 */
export function itemPrice(
  catalog: GearCatalog,
  base: ItemBase,
  rarity: RarityDef,
  itemLevel: number,
  affixes: readonly RolledAffix[] = [],
  unique?: UniqueDef,
): number {
  if (unique) return unique.price;
  const levels = Math.max(0, itemLevel - base.minItemLevel);
  const basePrice = Math.round(
    base.price * (1 + (levels * catalog.itemLevelPriceStepPct) / 100),
  );
  let count = 0;
  let weightSum = 0;
  let qualitySum = 0;
  for (const rolled of affixes) {
    const def = catalog.affixes[rolled.id];
    if (!def) continue;
    count += 1;
    weightSum += affixPriceWeight(def);
    qualitySum += affixQualityPriceMul(rolled);
  }
  if (count === 0) {
    return Math.max(1, Math.round(basePrice * rarity.priceMul));
  }
  const avgCount = (rarity.minAffixes + rarity.maxAffixes) / 2;
  const countFactor = avgCount > 0 ? count / avgCount : 1;
  const poolAverage = affixPoolAveragePriceWeight(
    catalog,
    base,
    itemLevel,
    rarity.id,
  );
  const typeFactor = poolAverage > 0 ? weightSum / count / poolAverage : 1;
  const qualityFactor = qualitySum / count;
  return Math.max(
    1,
    Math.round(
      basePrice * rarity.priceMul * countFactor * typeFactor * qualityFactor,
    ),
  );
}

/** Gold returned when selling an item worth `price`. */
export function sellValue(price: number, sellBackPct: number): number {
  return Math.max(0, Math.floor((price * sellBackPct) / 100));
}

/**
 * Memoised resolves by item identity. An `ItemInstance` is never mutated once
 * rolled (affix edits build a new one), so a resolved row stays valid for as
 * long as the catalog object does — the sim resolves the same equipped items
 * for every candidate purchase.
 */
const resolveCache = new WeakMap<
  ItemInstance,
  { catalog: GearCatalog; resolved: ResolvedItem | null }
>();

/** Resolve stats and display name from the catalog; null when the item no longer exists in data. */
export function resolveItem(
  catalog: GearCatalog,
  item: ItemInstance,
): ResolvedItem | null {
  const cached = resolveCache.get(item);
  if (cached && cached.catalog === catalog) return cached.resolved;
  const resolved = resolveItemUncached(catalog, item);
  resolveCache.set(item, { catalog, resolved });
  return resolved;
}

function resolveItemUncached(
  catalog: GearCatalog,
  item: ItemInstance,
): ResolvedItem | null {
  const base = catalog.bases[item.baseId];
  if (!base) return null;
  const unique = item.uniqueId ? catalog.uniques[item.uniqueId] : undefined;
  if (item.uniqueId && !unique) return null;
  // A unique's authored rarity wins, so old saves follow the data.
  const rarity = catalog.rarities[unique?.rarity ?? item.rarity];
  if (!rarity) return null;
  const trait = traitRows(catalog, item);
  // A trait's `banStats` strips the item's own base rows, so a Hollow piece
  // gives no armour at all, not just no armour affixes.
  const traitEffects = traitGenerationEffects(trait.defs);
  const banned = traitEffects.banStats;
  // A saved roll of a banned stat is not dropped: it is rerolled to a legal
  // affix of the same position, so the item keeps its rarity's affix count.
  const affixes = rerollBannedAffixes(
    catalog,
    item,
    base,
    rarity.id,
    banned,
    traitEffects.affixValueMul,
  );
  const implicitRoll = implicitModifier(catalog, base, item);
  const implicit =
    implicitRoll && banned.has(implicitRoll.stat) ? undefined : implicitRoll;
  const traitModifierRows = traitRowsFor(trait.defs, banned);
  const baseModifiers = [
    ...(implicit ? [implicit] : []),
    ...base.modifiers,
    ...(unique?.modifiers ?? []),
    ...traitModifierRows.modifiers,
  ].filter((m) => !banned.has(m.stat));
  const modifiers = [...baseModifiers];
  const procs = (unique?.procs ?? []).map((p, i) =>
    withDotSource(p, `unique:${item.uid}:${i}`),
  );
  const mechanics = [...(unique?.mechanics ?? []), ...trait.mechanics];
  const splits: AffixDamageSplit[] = [];
  const riders: AffixRiderState[] = [];
  const ramps: AffixRampState[] = [];
  const { prefix, suffix } = applyAffixes(
    catalog,
    affixes,
    item.uid,
    modifiers,
    procs,
    mechanics,
    splits,
    riders,
    ramps,
  );
  const name =
    unique?.name ??
    [prefix, base.name, suffix].filter((s) => s !== undefined).join(" ");
  const perfectAffixRolls = perfectAffixCount(catalog, item.itemLevel, affixes);
  return {
    item,
    base,
    subtypeLabel: base.subtype
      ? (catalog.subtypes[base.subtype]?.label ?? base.subtype)
      : undefined,
    unique,
    rarity,
    name,
    modifiers,
    affixes,
    baseModifierCount: baseModifiers.length,
    traitModifierSources: traitModifierRows.sources,
    traits: trait.defs,
    ...(implicit ? { implicit } : {}),
    procs,
    mechanics,
    splits,
    riders,
    ramps,
    active: unique?.active ?? null,
    perfectAffixRolls,
    price: itemPrice(catalog, base, rarity, item.itemLevel, affixes, unique),
  };
}

/** Fold a rolled affix into the item, returning its prefix / suffix labels. */
function applyAffixes(
  catalog: GearCatalog,
  affixes: readonly RolledAffix[],
  uid: number,
  modifiers: StatModifier[],
  procs: OnHitProc[],
  mechanics: GearMechanic[],
  splits: AffixDamageSplit[],
  riders: AffixRiderState[],
  ramps: AffixRampState[],
): { prefix: string | undefined; suffix: string | undefined } {
  let prefix: string | undefined;
  let suffix: string | undefined;
  for (const rolled of affixes) {
    const def = catalog.affixes[rolled.id];
    if (!def) continue;
    const c = affixContribution(def, rolled, `${uid}:${rolled.id}`);
    if (c.modifier) modifiers.push(c.modifier);
    if (c.proc) procs.push(c.proc);
    if (c.mechanic) mechanics.push(c.mechanic);
    if (c.split) splits.push(c.split);
    if (c.rider) riders.push(c.rider);
    if (c.ramp) ramps.push(c.ramp);
    const name = affixDisplayName(def, rolled);
    if (def.position === "prefix") prefix ??= name;
    else suffix ??= name;
  }
  return { prefix, suffix };
}

/** The rolled base implicit as a modifier, when the subtype defines one. */
function implicitModifier(
  catalog: GearCatalog,
  base: ItemBase,
  item: ItemInstance,
): StatModifier | undefined {
  if (!base.subtype || item.implicit === undefined) return undefined;
  const def = catalog.subtypes[base.subtype]?.implicit;
  return def ? { stat: def.stat, value: item.implicit } : undefined;
}

/**
 * Trait modifier rows for the base block, plus the trait that owns each one.
 * A banned row is left out, so one trait's rows never shift another's label.
 */
function traitRowsFor(
  defs: readonly ItemTraitDef[],
  banned: ReadonlySet<string>,
): { modifiers: StatModifier[]; sources: string[] } {
  const modifiers: StatModifier[] = [];
  const sources: string[] = [];
  for (const def of defs) {
    for (const m of def.effects.modifiers ?? []) {
      if (banned.has(m.stat)) continue;
      modifiers.push(m);
      sources.push(def.id);
    }
  }
  return { modifiers, sources };
}

/** Resolved traits plus the mechanics they contribute. */
function traitRows(
  catalog: GearCatalog,
  item: ItemInstance,
): {
  defs: ItemTraitDef[];
  mechanics: GearMechanic[];
} {
  const defs = (item.traits ?? [])
    .map((id) => catalog.traits[id])
    .filter((t): t is ItemTraitDef => !!t);
  return {
    defs,
    mechanics: defs.flatMap((t) =>
      (t.effects.mechanics ?? []).map((m) =>
        withMechanicSource(m, `trait:${t.id}`),
      ),
    ),
  };
}

const EMPTY_FLAT = Object.freeze(
  Object.fromEntries(FLAT_STAT_IDS.map((k) => [k, 0])),
) as Readonly<Record<FlatStatId, number>>;

export function emptyGearStats(): GearStats {
  return {
    flat: { ...EMPTY_FLAT },
    elementDamagePct: {},
    classDamagePct: {},
    spellDamagePct: {},
    spellCooldownPct: {},
    spellSchoolCooldownPct: {},
    procs: [],
    mechanics: [],
    splits: [],
    riders: [],
    ramps: [],
    actives: [],
    melee: null,
    ranged: null,
  };
}

/** Add `value` of one modifier to the stat bucket it names. */
export function addStatModifier(
  stats: GearStats,
  m: StatModifier,
  value: number,
): void {
  if (m.stat === "elementDamagePct") {
    stats.elementDamagePct[m.element] =
      (stats.elementDamagePct[m.element] ?? 0) + value;
  } else if (m.stat === "classDamagePct") {
    stats.classDamagePct[m.class] =
      (stats.classDamagePct[m.class] ?? 0) + value;
  } else if (m.stat === "spellCooldownPct" && "school" in m) {
    stats.spellSchoolCooldownPct[m.school] =
      (stats.spellSchoolCooldownPct[m.school] ?? 0) + value;
  } else if (m.stat === "spellDamagePct" || m.stat === "spellCooldownPct") {
    const bucket = stats[m.stat];
    bucket[m.spell] = (bucket[m.spell] ?? 0) + value;
  } else {
    stats.flat[m.stat] += value;
  }
}

/**
 * Sum the stats of a list of resolved items plus optional extra sources
 * (talents), then apply `statCaps`.
 */
export function sumItemStats(
  catalog: GearCatalog,
  items: readonly ResolvedItem[],
  bonus?: StatBonus,
): GearStats {
  const stats = emptyGearStats();
  const rawMechanics: GearMechanic[] = [];
  for (const r of items) {
    for (const m of r.modifiers) addStatModifier(stats, m, m.value);
    stats.procs.push(...r.procs);
    // Tag each row with its item, so two items' flurry / momentum never pool.
    for (const m of r.mechanics) {
      rawMechanics.push(withMechanicSource(m, String(r.item.uid)));
    }
    stats.splits.push(...r.splits);
    stats.riders.push(...r.riders);
    stats.ramps.push(...r.ramps);
    const active = r.active;
    if (active && !stats.actives.some((a) => a.id === active.id)) {
      stats.actives.push(active);
    }
    if (r.base.melee) stats.melee = r.base.melee;
    if (r.base.ranged) stats.ranged = r.base.ranged;
  }
  // Families and authored sets read the equipped pieces, so their bonuses land
  // before the caps and their mechanics merge like an item's own.
  const setT = setTotals(catalog, items);
  for (const m of setT.modifiers) addStatModifier(stats, m, m.value);
  for (const m of setT.mechanics) rawMechanics.push(m);
  stats.mechanics = mergeMechanics(rawMechanics);
  if (bonus) {
    for (const m of bonus.modifiers) addStatModifier(stats, m, m.value);
    stats.procs.push(...bonus.procs);
  }
  // Armour percent is a multiplier on the summed armour, so it lands before the
  // caps (which are authored against the final number) and every consumer of
  // `flat.armour` — mitigation, the panel and the diff — sees the same value.
  const armourPct = stats.flat.armourPct;
  if (armourPct !== 0) {
    stats.flat.armour = Math.max(0, stats.flat.armour * (1 + armourPct / 100));
  }
  for (const id of FLAT_STAT_IDS) {
    const cap = catalog.statCaps[id];
    if (cap !== undefined) stats.flat[id] = Math.min(cap, stats.flat[id]);
  }
  capCooldown(stats, catalog.statCaps.spellCooldownPct);
  return stats;
}

function capCooldown(stats: GearStats, cdCap: number | undefined): void {
  if (cdCap === undefined) return;
  for (const [spell, v] of Object.entries(stats.spellCooldownPct)) {
    stats.spellCooldownPct[spell] = Math.min(cdCap, v);
  }
  for (const school of Object.keys(stats.spellSchoolCooldownPct)) {
    const key = school as SpellPoolSchool;
    // The key comes from this map's own keys.
    stats.spellSchoolCooldownPct[key] = Math.min(
      cdCap,
      stats.spellSchoolCooldownPct[key]!,
    );
  }
}

/** Resolved items currently equipped (missing uids / data rows are skipped). */
export function equippedItems(
  catalog: GearCatalog,
  gear: SaveGear,
): ResolvedItem[] {
  const out: ResolvedItem[] = [];
  for (const uid of Object.values(gear.equipped)) {
    const item = gear.items.find((i) => i.uid === uid);
    const resolved = item ? resolveItem(catalog, item) : null;
    if (resolved) out.push(resolved);
  }
  return out;
}

/** Equipped gear stats, plus `bonus` (talents) when given. */
export function gearStatsFor(
  catalog: GearCatalog,
  gear: SaveGear,
  bonus?: StatBonus,
): GearStats {
  return sumItemStats(catalog, equippedItems(catalog, gear), bonus);
}

/** Campaign night index for armour DR (1 on endless / wave planner). */
export function resolveArmourNight(
  night: number,
  mode?: { endless?: boolean; wavePlanner?: boolean },
): number {
  if (mode?.endless || mode?.wavePlanner) return 1;
  return Math.max(1, Math.floor(night));
}

/** `halfReductionAt` after siege fatigue for this night. */
export function armourHalfReductionAt(
  catalog: GearCatalog,
  night: number,
): number {
  const index = Math.max(1, Math.floor(night));
  return (
    catalog.armourHalfReductionAt +
    catalog.armourSiegeFatiguePerNight * (index - 1)
  );
}

/** Max armour DR percent after optional cap shrink. */
export function armourMaxReductionPct(
  catalog: GearCatalog,
  night: number,
): number {
  const cap = catalog.armourMaxReductionPct;
  const shrink = catalog.armourSiegeCapShrinkPerNight;
  if (shrink <= 0) return cap;
  const index = Math.max(1, Math.floor(night));
  const floor =
    catalog.armourSiegeCapFloorPct > 0 ? catalog.armourSiegeCapFloorPct : cap;
  return Math.max(floor, cap - shrink * (index - 1));
}

/** Damage reduction fraction (0..max) from armour for one night. */
export function armourReduction(
  catalog: GearCatalog,
  armour: number,
  night = 1,
): number {
  if (armour <= 0) return 0;
  const half = armourHalfReductionAt(catalog, night);
  const raw = armour / (armour + half);
  return Math.min(armourMaxReductionPct(catalog, night) / 100, raw);
}

/**
 * Damage of one landed weapon hit (melee or ranged) after the static percent
 * stats that ride every hit: general weapon damage plus physical class damage.
 * Conditional riders and ramps are not included.
 */
export function weaponHitDamage(hitDamage: number, stats: GearStats): number {
  const pct = stats.flat.damagePct + (stats.classDamagePct.physical ?? 0);
  return Math.max(0, hitDamage * (1 + pct / 100));
}

function scaled(baseValue: number, from: number, to: number): number {
  return from > 0 ? baseValue * (to / from) : to;
}

/**
 * Player tuning with gear applied: weapons replace the melee / ranged base
 * profile, attack speed shortens windup, active and recovery, and flat stats add on.
 */
export function effectivePlayerTuning(
  base: PlayerTuning,
  stats: GearStats,
): PlayerTuning {
  const f = stats.flat;
  const speed = 1 + f.attackSpeedPct / 100;
  // `damagePct` is general physical damage and lands on the hit, not here, so
  // weapon tuning stays the authored profile plus flat weapon stats.
  // Weapon-feel stats multiply the weapon profile. The timing divisors keep a
  // small floor: a floor of 0 would divide by zero and an unclamped one could
  // turn a swing into a negative duration, so 20x shorter is the hard ceiling.
  const windupMul = Math.max(0.05, 1 + f.windupPct / 100);
  const recoveryMul = Math.max(0.05, 1 + f.recoveryPct / 100);
  const knockbackMul = Math.max(0, 1 + f.knockbackPct / 100);
  const projectileMul = Math.max(0, 1 + f.projectileSpeedPct / 100);
  const melee = stats.melee;
  const ranged = stats.ranged;

  const meleeWindupMs =
    (melee?.windupMs ?? base.meleeWindupMs) / speed / windupMul;
  const meleeActiveMs = (melee?.activeMs ?? base.meleeActiveMs) / speed;
  const meleeStrikeRangeWu =
    (melee?.rangeWu ?? base.meleeStrikeRangeWu) *
    Math.max(0, 1 + f.meleeRangePct / 100);
  const rangedMaxRangeWu =
    (ranged?.rangeWu ?? base.rangedMaxRangeWu) *
    Math.max(0, 1 + f.rangedRangePct / 100);

  const out: PlayerTuning = {
    ...base,
    moveSpeedWu: base.moveSpeedWu * (1 + f.moveSpeedPct / 100),
    maxHp: Math.max(
      1,
      Math.round((base.maxHp + f.maxHp) * Math.max(0, 1 + f.maxHpPct / 100)),
    ),
    meleeWindupMs,
    meleeActiveMs,
    meleeRecoveryMs:
      (melee?.recoveryMs ?? base.meleeRecoveryMs) / speed / recoveryMul,
    meleeFxStartMs: scaled(
      base.meleeFxStartMs,
      base.meleeWindupMs,
      meleeWindupMs,
    ),
    meleeStrikeRangeWu,
    meleeArcDeg: Math.min(
      360,
      (melee?.arcDeg ?? base.meleeArcDeg) *
        Math.max(0, 1 + f.meleeArcPct / 100),
    ),
    meleeDamage: Math.max(
      1,
      (melee?.damage ?? base.meleeDamage) + f.meleeDamage,
    ),
    meleeKnockbackWu:
      (melee?.knockbackWu ?? base.meleeKnockbackWu) * knockbackMul,
    // Crit chance is a chance: the total (base + gear) never passes 100%.
    critChancePct: Math.min(
      100,
      Math.max(0, base.critChancePct + f.critChancePct),
    ),
    critDamagePct: Math.max(0, base.critDamagePct + f.critDamagePct),
    rangedWindupMs:
      (ranged?.windupMs ?? base.rangedWindupMs) / speed / windupMul,
    rangedActiveMs: (ranged?.activeMs ?? base.rangedActiveMs) / speed,
    rangedRecoveryMs:
      (ranged?.recoveryMs ?? base.rangedRecoveryMs) / speed / recoveryMul,
    rangedDamage: Math.max(
      1,
      (ranged?.damage ?? base.rangedDamage) + f.rangedDamage,
    ),
    rangedMaxRangeWu,
    autoAttackRangedRange: scaled(
      base.autoAttackRangedRange,
      base.rangedMaxRangeWu,
      rangedMaxRangeWu,
    ),
    projectileSpeedWu:
      (ranged?.projectileSpeedWu ?? base.projectileSpeedWu) * projectileMul,
    rangedKnockbackWu:
      (ranged?.knockbackWu ?? base.rangedKnockbackWu) * knockbackMul,
    autoAttackMeleeRange:
      base.autoAttackMeleeRange - base.meleeStrikeRangeWu + meleeStrikeRangeWu,
  };
  if (base.meleeFxDurationMs !== undefined) {
    out.meleeFxDurationMs = scaled(
      base.meleeFxDurationMs,
      base.meleeActiveMs,
      meleeActiveMs,
    );
  }
  return out;
}
