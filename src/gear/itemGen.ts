import { roundAffixRoll } from "./affixQuality";
import type {
  AffixDef,
  AffixParam,
  AffixPool,
  BandValue,
  EquipSlot,
  GearCatalog,
  ItemBase,
  ItemInstance,
  ItemRollSource,
  ItemType,
  RarityId,
  RolledAffix,
} from "./gearTypes";
import { isWholeBandParam, RARITY_IDS, RIDER_ARG_KEYS } from "./gearTypes";
import { createRng, pickWeighted, randInt, type Rng } from "../core/rng";
import { rollTrait, traitGenerationEffects } from "./traits";

/** An item before it is added to an inventory (no uid yet). */
export type ItemDraft = Omit<ItemInstance, "uid">;

export type RarityWeights = Partial<Record<RarityId, number>>;

export function equipSlotsForType(type: ItemType): EquipSlot[] {
  if (type === "ring") return ["ring1", "ring2"];
  if (type === "trinket") return ["trinket1", "trinket2"];
  return [type];
}

/** Fitting equip slots, including the gated Relic slot for trinkets. */
export function fittingEquipSlots(
  type: ItemType,
  relicUnlocked = false,
): EquipSlot[] {
  const slots = equipSlotsForType(type);
  return relicUnlocked && type === "trinket" ? [...slots, "relic"] : slots;
}

/**
 * Highest affix tier unlocked at `itemLevel`, or undefined when none is.
 * Compares `minItemLevel` rather than relying on the tiers being stored in
 * ascending order, so a tier inserted out of order still resolves correctly.
 */
export function affixTierFor(
  affix: AffixDef,
  itemLevel: number,
): AffixDef["tiers"][number] | undefined {
  let best: AffixDef["tiers"][number] | undefined;
  for (const tier of affix.tiers) {
    if (tier.minItemLevel > itemLevel) continue;
    if (!best || tier.minItemLevel > best.minItemLevel) best = tier;
  }
  return best;
}

/**
 * True when a roll at `itemLevel` may pick this affix: a tier is unlocked and
 * the affix's window (its `maxItemLevel`, exclusive) has not closed. Generation
 * only — `affixTierFor` still resolves the tier of an item that already
 * carries an affix that has since retired.
 */
export function affixRollableAt(affix: AffixDef, itemLevel: number): boolean {
  if (affixTierFor(affix, itemLevel) === undefined) return false;
  return affix.maxItemLevel === undefined || itemLevel < affix.maxItemLevel;
}

/**
 * Display name of the tier band the rolled tier sits in, when the affix authors
 * `tierBands`. `tierMinItemLevel` is the tier's `minItemLevel` as saved on the
 * roll; an unknown tier (or an item saved before the roll record existed) has
 * no band name and callers fall back to the affix's own `label`.
 */
export function affixTierName(
  affix: AffixDef,
  tierMinItemLevel: number | undefined,
): string | undefined {
  if (tierMinItemLevel === undefined || !affix.tierBands) return undefined;
  const index = affix.tiers.findIndex(
    (tier) => tier.minItemLevel === tierMinItemLevel,
  );
  if (index < 0) return undefined;
  const tierNumber = index + 1;
  let name: string | undefined;
  for (const band of affix.tierBands) {
    if (band.from > tierNumber) break;
    name = band.name;
  }
  return name;
}

/**
 * How a rolled affix is named: the band its own rolled tier sits in when the
 * affix authors `tierBands` ("of Lightning" at tier 3), else its `label`. A
 * banded affix's `label` is only its first band ("of Thunder"), so a higher
 * tier must not fall back to it. Shared by the item title and every card that
 * tags an affix line, so the two can never disagree.
 */
export function affixDisplayName(
  def: AffixDef | undefined,
  rolled: RolledAffix,
): string {
  if (!def) return rolled.id;
  return affixTierName(def, rolled.roll?.tier) ?? def.label;
}

/**
 * Uniques of `rarity` whose roll level is reached, whose base fits `types` and
 * which `claimed` does not already hold.
 */
function eligibleUniques(
  catalog: GearCatalog,
  itemLevel: number,
  rarity: RarityId,
  types: readonly ItemType[] | undefined,
  claimed?: ReadonlySet<string>,
) {
  return Object.values(catalog.uniques).filter((u) => {
    if (claimed?.has(u.id)) return false;
    if (u.rarity !== rarity) return false;
    if (u.itemLevel > itemLevel) return false;
    // Bands, not widening: a unique that has aged out stops rolling rather
    // than being replaced by the nearest one still in date.
    if (itemLevel >= u.maxItemLevel) return false;
    const base = catalog.bases[u.baseId];
    return !!base && (!types || types.includes(base.type));
  });
}

/**
 * Percent chance a roll of `rarity` from `source` is an authored unique (0 for
 * common), after the source's `uniqueChanceBySource` modifier.
 */
export function uniqueChanceFor(
  catalog: GearCatalog,
  rarity: RarityId,
  source?: ItemRollSource,
): number {
  if (rarity === "common") return 0;
  const modPct = source ? (catalog.uniqueChanceBySource[source] ?? 0) : 0;
  const chance = catalog.uniqueChanceByRarity[rarity] * (1 + modPct / 100);
  return Math.max(0, Math.min(100, chance));
}

/** Pick a rarity allowed at this item level (weights override `items.json` defaults). */
export function rollRarity(
  catalog: GearCatalog,
  rng: Rng,
  itemLevel: number,
  weights?: RarityWeights,
): RarityId {
  const pick = pickWeighted(rng, RARITY_IDS, (id) => {
    const def = catalog.rarities[id];
    if (def.minItemLevel > itemLevel) return 0;
    return weights?.[id] ?? def.weight;
  });
  return pick ?? "common";
}

/** Common copy of a base with no affixes (blacksmith stock). */
export function createBaseItem(
  catalog: GearCatalog,
  baseId: string,
  itemLevel: number,
): ItemDraft {
  const base = catalog.bases[baseId];
  if (!base) throw new Error(`Unknown item base "${baseId}"`);
  return {
    baseId,
    rarity: "common",
    itemLevel: Math.max(itemLevel, base.minItemLevel),
    affixes: [],
  };
}

/** Authored unique at `itemLevel` (defaults to, and never below, its own level). */
export function createUniqueItem(
  catalog: GearCatalog,
  uniqueId: string,
  itemLevel?: number,
): ItemDraft {
  const unique = catalog.uniques[uniqueId];
  if (!unique) throw new Error(`Unknown unique item "${uniqueId}"`);
  return {
    baseId: unique.baseId,
    rarity: unique.rarity,
    itemLevel: Math.max(itemLevel ?? unique.itemLevel, unique.itemLevel),
    uniqueId,
    affixes: [],
  };
}

/**
 * Pick weight for a base `levelsStale` item levels under the roll level: 1
 * until `outdatedBaseStartLevels`, `outdatedBaseStartWeight` at that level,
 * tapering linearly to 0 at `outdatedBaseEndLevels` (and never above).
 */
export function basePickWeight(
  generation: GearCatalog["generation"],
  levelsStale: number,
): number {
  const start = generation.outdatedBaseStartLevels;
  const end = generation.outdatedBaseEndLevels;
  if (levelsStale < start) return 1;
  if (levelsStale >= end) return 0;
  const span = Math.max(1, end - start);
  return (
    generation.outdatedBaseStartWeight * (1 - (levelsStale - start) / span)
  );
}

/** The unique a roll of `rarity` lands on, or null when it stays a normal item. */
function rollUniqueFor(
  catalog: GearCatalog,
  rng: Rng,
  rarity: RarityId,
  itemLevel: number,
  types: readonly ItemType[] | undefined,
  source: ItemRollSource | undefined,
  claimed: ReadonlySet<string> | undefined,
) {
  const chance = uniqueChanceFor(catalog, rarity, source);
  if (chance <= 0) return null;
  if (chance < 100 && rng() * 100 >= chance) return null;
  return (
    pickWeighted(
      rng,
      eligibleUniques(catalog, itemLevel, rarity, types, claimed),
      () => 1,
    ) ?? null
  );
}

/** A param that rolls per item, or undefined when the field is a plain number. */
function asBand(param: AffixParam): BandValue | undefined {
  return typeof param === "number" ? undefined : param;
}

/**
 * Rider and ramp bands of a stat effect, in their fixed field order. Rider
 * fields draw after the effect's own bands, so a given seed still produces the
 * same item after this feature lands; ramp fields follow.
 */
function statEffectBands(
  e: Extract<AffixDef["effect"], { stat: unknown }>,
  add: (key: string, param: AffixParam) => void,
): void {
  if (e.rider) {
    add("rider.value", e.rider.value);
    for (const key of RIDER_ARG_KEYS) {
      const p = e.rider.args?.[key];
      if (p !== undefined) add(`rider.args.${key}`, p);
    }
  }
  if (e.ramp) {
    add("ramp.perStack", e.ramp.perStack);
    add("ramp.maxStacks", e.ramp.maxStacks);
    add("ramp.decayMs", e.ramp.decayMs);
  }
}

/**
 * The band params one effect authors, in a fixed field order. Only bands are
 * listed: a plain number never draws, so adding a band is the only thing that
 * changes an item's RNG sequence.
 */
function bandParams(def: AffixDef): Array<[string, BandValue]> {
  const e = def.effect;
  const out: Array<[string, BandValue]> = [];
  const add = (key: string, param: AffixParam) => {
    const band = asBand(param);
    if (band) out.push([key, band]);
  };
  if ("proc" in e) {
    add("chancePct", e.chancePct);
    if ("ms" in e) add("ms", e.ms);
  } else if ("mechanic" in e) {
    const m = e.mechanic;
    if (m.kind === "execute") add("belowPct", m.belowPct);
    else if (m.kind === "wallbond") add("rangeWu", m.rangeWu);
    else if (m.kind === "flurry" || m.kind === "momentum") {
      add("maxStacks", m.maxStacks);
      add("durationMs", m.durationMs);
    }
  } else if ("stat" in e) {
    statEffectBands(e, add);
  }
  return out;
}

/**
 * Resolve every band param of `def` from the same seeded RNG, in field order.
 * Returns undefined when the effect authors no bands, so plain-number rows keep
 * their exact previous draw sequence. The resolved numbers are persisted on the
 * roll: the item keeps what it rolled, and `itemStats` stays RNG-free. Every
 * param is one draw, whether it lands on a whole number or 2 decimal places.
 */
export function resolveAffixParams(
  def: AffixDef,
  rng: Rng,
): Record<string, number> | undefined {
  const bands = bandParams(def);
  if (bands.length === 0) return undefined;
  const params: Record<string, number> = {};
  for (const [key, band] of bands) {
    params[key] = isWholeBandParam(key)
      ? randInt(rng, band.min, band.max)
      : rollBandValue(rng, band.min, band.max);
  }
  return params;
}

/**
 * Uniform value in `[min, max]` (inclusive), kept to 2 decimal places so a roll
 * keeps its precision instead of collapsing to a whole percent. Affix values,
 * base implicits and every non-count band param all draw through here, so one
 * precision rule covers the whole item.
 */
function rollBandValue(rng: Rng, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.round((lo + rng() * (hi - lo)) * 100) / 100;
}

/**
 * Every affix `base` may roll at `itemLevel`: the type fits, the tier is
 * unlocked, the window is open and no trait bans its stat. `requires.subtypes`
 * is a second gate on top of `types`: a spear can never roll a bow-only affix,
 * even though both are weapons. Item pricing calls it with an empty ban set so
 * the price uses the same eligible pool as generation.
 */
export function affixPoolFor(
  catalog: GearCatalog,
  base: ItemBase,
  itemLevel: number,
  bans: ReadonlySet<string>,
): AffixDef[] {
  const subtype = base.subtype;
  const banned = (a: AffixDef) => "stat" in a.effect && bans.has(a.effect.stat);
  return Object.values(catalog.affixes).filter(
    (a) =>
      a.types.includes(base.type) &&
      affixRollableAt(a, itemLevel) &&
      !banned(a) &&
      (!a.requires?.subtypes ||
        (subtype !== undefined && a.requires.subtypes.includes(subtype))),
  );
}

/** Draw one affix's value and params from `rng` and build its saved roll. */
function rollOneAffix(
  rng: Rng,
  itemLevel: number,
  affix: AffixDef,
  valueMul: number,
): RolledAffix {
  const tier = affixTierFor(affix, itemLevel)!;
  const raw = rollBandValue(rng, tier.min, tier.max);
  const rolled: RolledAffix = {
    id: affix.id,
    value:
      Math.round(roundAffixRoll(raw, tier.min, tier.max) * valueMul * 100) /
      100,
    // Keep the roll under the hood: the info card shows the range it came
    // from and the drawn value even if `items.json` is rebalanced later.
    roll: { raw, min: tier.min, max: tier.max, tier: tier.minItemLevel },
  };
  if ("spells" in affix.effect) {
    const spells = affix.effect.spells;
    rolled.spell = spells[randInt(rng, 0, spells.length - 1)]!;
  } else if ("schools" in affix.effect) {
    const schools = affix.effect.schools;
    rolled.school = schools[randInt(rng, 0, schools.length - 1)]!;
  }
  const params = resolveAffixParams(affix, rng);
  if (params) rolled.params = params;
  return rolled;
}

/**
 * The item's affixes with every banned stat rerolled: a saved roll of a stat
 * its traits now ban (rolled before the ban, or imprinted later) is replaced by
 * a fresh legal affix of the same position and, when it can, the same pool. The
 * seed is the item uid and the affix index, so a load always draws the same
 * replacement. A roll with no legal affix left is dropped: no banned stat ever
 * reaches the resolve.
 */
export function rerollBannedAffixes(
  catalog: GearCatalog,
  item: ItemInstance,
  base: ItemBase,
  rarity: RarityId,
  banned: ReadonlySet<string>,
  valueMul = 1,
): RolledAffix[] {
  if (banned.size === 0) return item.affixes;
  const bannedStat = (def: AffixDef | undefined) =>
    !!def && "stat" in def.effect && banned.has(def.effect.stat);
  const pool = affixPoolFor(catalog, base, item.itemLevel, banned);
  const used = new Set(item.affixes.map((a) => a.id));
  const perPool: Record<AffixPool, number> = { stat: 0, mechanic: 0 };
  for (const rolled of item.affixes) {
    const def = catalog.affixes[rolled.id];
    if (def && !bannedStat(def)) perPool[def.pool] += 1;
  }
  const out: RolledAffix[] = [];
  item.affixes.forEach((rolled, index) => {
    const def = catalog.affixes[rolled.id];
    if (!def || !bannedStat(def)) {
      out.push(rolled);
      return;
    }
    const rng = createRng(item.uid * 64 + index + 1);
    used.delete(rolled.id);
    const pick = pickWeighted(rng, pool, (a) => {
      if (used.has(a.id)) return 0;
      if (a.position !== def.position) return 0;
      const rules = catalog.generation.pools[a.pool];
      const cap = rules?.maxPerItemByRarity?.[rarity];
      if (cap !== undefined && perPool[a.pool] >= cap) return 0;
      const weight = a.weight * (rules?.weightMulByRarity?.[rarity] ?? 1);
      // The same kind of affix (stat for stat, mechanic for mechanic) is the
      // closest like-for-like swap, so it draws twice as often.
      return a.pool === def.pool ? weight * 2 : weight;
    });
    if (!pick) return;
    used.add(pick.id);
    perPool[pick.pool] += 1;
    out.push(rollOneAffix(rng, item.itemLevel, pick, valueMul));
  });
  return out;
}

function rollAffixes(
  catalog: GearCatalog,
  rng: Rng,
  base: ItemBase,
  itemLevel: number,
  count: number,
  rarity: RarityId,
  bans: ReadonlySet<string> = new Set(),
  valueMul = 1,
): RolledAffix[] {
  const pool = affixPoolFor(catalog, base, itemLevel, bans);
  const out: RolledAffix[] = [];
  const used = new Set<string>();
  const perPosition = { prefix: 0, suffix: 0 };
  const perPool: Record<AffixPool, number> = { stat: 0, mechanic: 0 };
  const poolRules = (a: AffixDef) => catalog.generation.pools[a.pool];
  const weightFor = (a: AffixDef): number => {
    if (used.has(a.id)) return 0;
    if (perPosition[a.position] >= catalog.generation.maxAffixesPerPosition) {
      return 0;
    }
    const rules = poolRules(a);
    const cap = rules?.maxPerItemByRarity?.[rarity];
    if (cap !== undefined && perPool[a.pool] >= cap) return 0;
    return a.weight * (rules?.weightMulByRarity?.[rarity] ?? 1);
  };
  for (let i = 0; i < count; i++) {
    const affix = pickWeighted(rng, pool, weightFor);
    if (!affix) break;
    used.add(affix.id);
    perPosition[affix.position] += 1;
    perPool[affix.pool] += 1;
    out.push(rollOneAffix(rng, itemLevel, affix, valueMul));
  }
  return out;
}

export type RollItemOptions = {
  itemLevel: number;
  /** Force this rarity; its unique chance still applies. */
  rarity?: RarityId;
  rarityWeights?: RarityWeights;
  /** Limit to these item types (default: any). */
  types?: readonly ItemType[];
  /** Where the roll came from; applies `uniqueChanceBySource` (`items.json`). */
  source?: ItemRollSource;
  /**
   * Uniques the save already carries, plus any another stock row or shop is
   * already showing. They are removed from the unique pool before it is drawn
   * from, so a roll never hands one out a second time and never has to be
   * repeated: a hit with nothing left to pick stays a plain item of the rolled
   * rarity.
   */
  claimedUniques?: ReadonlySet<string>;
};

/**
 * Random item at `itemLevel`: rarity, base and affixes from the catalog.
 * `claimedUniques` are taken out of the unique pool first, so a unique the
 * player already owns can never be rolled again; when every fitting unique is
 * claimed, the roll keeps its rarity as a plain item instead of vanishing.
 */
export function rollItem(
  catalog: GearCatalog,
  rng: Rng,
  opts: RollItemOptions,
): ItemDraft | null {
  const itemLevel = Math.max(1, Math.floor(opts.itemLevel));
  const rarity =
    opts.rarity ?? rollRarity(catalog, rng, itemLevel, opts.rarityWeights);
  const unique = rollUniqueFor(
    catalog,
    rng,
    rarity,
    itemLevel,
    opts.types,
    opts.source,
    opts.claimedUniques,
  );
  if (unique) return createUniqueItem(catalog, unique.id, itemLevel);
  return rollPlainItem(catalog, rng, opts, itemLevel, rarity);
}

/** Base, trait and affixes at `rarity`, with no chance of becoming a unique. */
function rollPlainItem(
  catalog: GearCatalog,
  rng: Rng,
  opts: RollItemOptions,
  itemLevel: number,
  rarity: RarityId,
): ItemDraft | null {
  // A miss keeps the rarity it rolled — including a guaranteed-unique rarity
  // whose unique does not fit, whose source modifier made the roll miss, or
  // whose fitting uniques the save already carries. Uniqueness is a bonus on
  // top of the rarity, never a reason to trade it down.
  const rarityDef = catalog.rarities[rarity];
  const base = pickWeighted(rng, Object.values(catalog.bases), (b) => {
    if (b.minItemLevel > itemLevel) return 0;
    if (opts.types && !opts.types.includes(b.type)) return 0;
    return basePickWeight(catalog.generation, itemLevel - b.minItemLevel);
  });
  if (!base) return null;
  // The trait is rolled before the affixes, because its generation effects
  // (extra affixes, banned stats, value multiplier) shape that roll.
  const trait = rollTrait(catalog, rng, rarity, base);
  const traits = trait ? [trait.id] : [];
  const effects = traitGenerationEffects(trait ? [trait] : []);
  // A trait's bonus affixes are on top of the rarity roll; the per-position cap
  // in `rollAffixes` is still what bounds them.
  const count = Math.max(
    0,
    randInt(rng, rarityDef.minAffixes, rarityDef.maxAffixes) +
      effects.affixCountBonus,
  );
  const affixes = rollAffixes(
    catalog,
    rng,
    base,
    itemLevel,
    count,
    rarity,
    effects.banStats,
    effects.affixValueMul,
  );
  const implicit = rollImplicit(catalog, rng, base);
  return {
    baseId: base.id,
    rarity: affixes.length === 0 && count > 0 ? "common" : rarity,
    itemLevel,
    affixes,
    ...(implicit === undefined ? {} : { implicit }),
    ...(traits.length ? { traits } : {}),
  };
}

/**
 * Rolled base implicit for a base's subtype, or undefined when that subtype has
 * none. It is not an affix: it never counts toward the rarity's affix count. It
 * keeps the same 2-decimal precision as an affix value.
 */
function rollImplicit(
  catalog: GearCatalog,
  rng: Rng,
  base: ItemBase,
): number | undefined {
  const def = base.subtype
    ? catalog.subtypes[base.subtype]?.implicit
    : undefined;
  if (!def) return undefined;
  return rollBandValue(rng, def.min, def.max);
}
