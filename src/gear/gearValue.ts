/**
 * What a loadout is worth in a fight: one number to compare items by.
 *
 * A night is won on two things: the damage the player deals and the effective
 * HP the player keeps. Both read the game's own formulas
 * (`effectivePlayerTuning`, `weaponHitDamage`, `armourReduction`), so a swap is
 * valued on what it does in a fight, not on how many rows of the compare table
 * turn green. One lower stat cannot make a stronger piece look weaker, and one
 * higher stat cannot save a weaker one.
 *
 * The score is the product of the two axes, so a percent of damage and a
 * percent of effective HP are worth the same share of it: a swap that gains 10%
 * of one and loses 10% of the other is a sidegrade, while a big gain on one side
 * beats a small loss on the other.
 *
 * Both weapon modes count. The player holds a melee weapon and a ranged one and
 * fights in one mode at a time, so the better mode leads and the other counts at
 * `SECOND_MODE_WEIGHT`: a bow upgrade is never worth nothing to a sword build,
 * and neither mode can cancel the other.
 *
 * A weapon hit is read with the game's own hit formula: its type (the weapon's
 * subtype damage type, `impact` when unarmed), the element bonus of that type,
 * the general physical bonus on physical hits only, the class bonus, and the
 * crit roll. A gain split copies a share of the base hit as an element and is
 * scaled by that element's bonus, so +fire gear lifts a fire weapon hit. A
 * gen-3 splash lands on one other enemy within the affix's radius, not on the
 * target the swing is valued on, so the single-target score leaves it out. A
 * convert split moves a slice to an element and leaves the total unchanged in
 * the game (the moved slice takes no element bonus), so the score gives it no
 * extra damage.
 *
 * Riders and ramps count only where the live passes read them: the damage
 * rider pass reads element, class and physical damage, the defence rider pass
 * reads armour and max HP, the ramp pass reads attack speed, damage, element,
 * named-spell damage and cooldown, and any other stat adds nothing here (the
 * game ignores it there too). A rider also needs a condition its pass can see;
 * the rest pay nothing. Each counted rider adds its bonus times the condition's
 * share, and each counted ramp adds its per-stack bonus times its stack cap
 * times `RAMP_STACK_SHARE`. Both fold into the same stats the rest of the
 * score reads.
 *
 * Every stat outside the axes has its own weight per point, because they are not
 * worth the same: a percent of move speed slips hits, a percent of arc only
 * widens a crowd swing, and a flat point off every hit is large against a small
 * enemy hit. `UTILITY_POINT_WEIGHT` holds the table and why each value is there.
 *
 * Spell and element stats are priced from the bar the player carries: a percent
 * of spell power is worth the share of the bar that casts damage, and a percent
 * of fire damage only the share of the bar that casts fire. A caster's spell
 * piece is therefore a real gain, while the same piece on a weapon-only bar
 * stays a small tie-break. With no damaging spell on the bar the old flat weight
 * holds, since the player can put a spell there at any time.
 *
 * The stats neither axis reads (lifesteal, speed, reach, procs) multiply the
 * score at a small weight. None of them wins a fight alone, so they break close
 * calls instead of outvoting the two axes.
 *
 * A change inside `VALUE_BAND_PCT` is a sidegrade, with one exception: a piece
 * that moves every compare row the same way has no trade-off to weigh, so the
 * screen calls it Better or Worse even when the score cannot feel the gap.
 */
import { damageClass, type DamageType } from "../combat/rules/damageTypes";
import { basePlayerTuning, type PlayerTuning } from "../config/player";
import { type SpellId, spellById } from "../content/spells";
import { CONDITION_UPTIME } from "./affixConditions";
import { compareGear } from "./gearCompare";
import type {
  GearCatalog,
  RiderCondition,
  SaveGear,
  StatModifier,
} from "./gearTypes";
import {
  addStatModifier,
  armourReduction,
  effectivePlayerTuning,
  gearStatsFor,
  type GearStats,
} from "./itemStats";

export type GearValue = {
  /** Damage per second: the better weapon mode, crits included. */
  offence: number;
  /** Effective HP: max HP kept, against the armour curve. */
  defence: number;
  /** Multiplier for the stats the two axes do not read. */
  utility: number;
  /** The loadout's worth: the two axes, times `utility`. */
  score: number;
};

/** A swap inside this band (%) is a sidegrade, not a gain or a loss. */
const VALUE_BAND_PCT = 2;

/**
 * Share of the weaker weapon mode that counts. The player fights in one mode,
 * so the better one leads; the other is a fallback the player can switch to
 * (a pack at range, a boss up close), so it is worth half, not nothing.
 */
const SECOND_MODE_WEIGHT = 0.5;

/**
 * Share of a ramp's stack cap counted at an average moment in a fight. It is
 * the sim's own stack share (`talentStackShare` in `src/sim/economy/power.ts`):
 * "a ramp that needs hits is not worth its cap on average". Every ramp uses
 * this one share; its own per-stack value, cap and decay set the face value.
 */
const RAMP_STACK_SHARE = 0.5;

/**
 * Share of a fight a live rider condition holds when the sim has no measured
 * band for it. It is the sim's blunt half for a condition that comes and goes
 * (`nearWallShare`, `holdLineUptime`, Momentum's kill-gated ramp). The rolled
 * threshold or window is ignored, so a stricter condition reads the same as a
 * laxer one.
 */
const DEFAULT_RIDER_UPTIME = 0.5;

/**
 * Conditions each live rider pass can see, and the share of a fight they hold.
 * The damage pass (`installCombatHooks`) passes the wearer's and target's HP;
 * the defence pass (`livePlayerContext`) passes the wearer's HP, motion and
 * last-hit time. A condition missing from a pass never holds in the game, so it
 * pays nothing here. The HP / target conditions use the sim's measured bands
 * (`CONDITION_UPTIME`, also read by the sim's conditional damage rows); the
 * rest use `DEFAULT_RIDER_UPTIME`.
 */
const DAMAGE_RIDER_UPTIME: Partial<Record<RiderCondition, number>> = {
  whileBelowHpPct: CONDITION_UPTIME.belowHpPct,
  whileAboveHpPct: CONDITION_UPTIME.aboveHpPct,
  vsBelowHpPct: CONDITION_UPTIME.targetBelowHpPct,
  vsAboveHpPct: DEFAULT_RIDER_UPTIME,
};
const DEFENCE_RIDER_UPTIME: Partial<Record<RiderCondition, number>> = {
  whileBelowHpPct: CONDITION_UPTIME.belowHpPct,
  whileAboveHpPct: CONDITION_UPTIME.aboveHpPct,
  whileStationaryMs: DEFAULT_RIDER_UPTIME,
  whileMoving: DEFAULT_RIDER_UPTIME,
  afterHitTakenMs: DEFAULT_RIDER_UPTIME,
};

/**
 * Which live rider pass reads this stat, or null when neither does:
 * `riderDamageMult` reads element, class and physical damage on hits, and
 * `gearDefenceStats` reads the five defensive stats.
 */
function riderPass(m: StatModifier): "damage" | "defence" | null {
  switch (m.stat) {
    case "elementDamagePct":
    case "classDamagePct":
    case "damagePct":
      return "damage";
    case "armour":
    case "armourPct":
    case "flatDamageReduction":
    case "maxHp":
    case "maxHpPct":
      return "defence";
    default:
      return null;
  }
}

/**
 * Whether the live ramp pass reads this stat: `activeRampModifiers` is read
 * for attack speed, element / class / physical damage, named spell damage,
 * global cooldown and school cooldown only. A ramp on any other stat is
 * ignored by the game.
 */
function rampStatApplies(m: StatModifier): boolean {
  switch (m.stat) {
    case "attackSpeedPct":
    case "elementDamagePct":
    case "classDamagePct":
    case "damagePct":
    case "spellDamagePct":
    case "cooldownPct":
      return true;
    case "spellCooldownPct":
      return "school" in m;
    default:
      return false;
  }
}

/**
 * Weight of each stat the two axes cannot read, per point. Each point is
 * measured against one hit from the exchange, with the shipped numbers: a
 * median weapon hit is 37 (64 DPS on a 570 ms cycle), and enemy hits run 4-48
 * (median 15, worst 48).
 *
 * - Move speed 0.005: the sim prices +100% speed as half the hits avoided, so
 *   1% is worth 0.5% of the score.
 * - Flat damage reduction 0.02: a point comes off every hit, and 1 off a
 *   late-night hit of 48 is 2.1%. It is priced at the worst hit, so the end of
 *   a night is not overvalued.
 * - Lifesteal 0.008: a point heals 1% of a hit, 0.37 HP, which is 0.8% of a
 *   48 hit. It pays back on every hit and grows with the player's damage; a
 *   heal at full HP is wasted.
 * - Melee reach 0.002, melee arc 0.001: a swing covers arc × reach², so a point
 *   of reach adds 2% of area and a point of arc 1%. Both are paid at a tenth of
 *   that, because only an enemy at the edge of the swing turns into damage.
 * - Ranged range 0.001: a point of arc. A longer firing line adds no shot (no
 *   affix rolls it, only base implicits do).
 * - Knockback 0.001: a point of arc. It buys spacing, but pushes the next
 *   swing out of reach.
 * - Projectile speed 0.0005: half a point of arc. The shot already lands, it
 *   only lands sooner.
 */
const UTILITY_POINT_WEIGHT = {
  moveSpeedPct: 0.005,
  meleeRangePct: 0.002,
  meleeArcPct: 0.001,
  rangedRangePct: 0.001,
  projectileSpeedPct: 0.0005,
  knockbackPct: 0.001,
  flatDamageReduction: 0.02,
  lifestealPct: 0.008,
} as const;

/** One swing / shot cycle in seconds, never 0. */
const cycleSec = (windupMs: number, activeMs: number, recoveryMs: number) =>
  Math.max(0.001, (windupMs + activeMs + recoveryMs) / 1000);

/** Total of a per-element / per-spell stat map. */
function mapTotal(map: Readonly<Partial<Record<string, number>>>): number {
  let total = 0;
  for (const v of Object.values(map) as number[]) total += v;
  return total;
}

/**
 * The static stats with the riders and ramps the live passes read folded in at
 * their expected share of a fight. The base stat of an affix is already in
 * `stats`; this adds only the conditional half (rider × uptime) and the stacked
 * half (per stack × stacks × share), and skips a rider or ramp on a stat the
 * game does not apply.
 */
function expectedStats(stats: GearStats): GearStats {
  const out: GearStats = {
    ...stats,
    flat: { ...stats.flat },
    elementDamagePct: { ...stats.elementDamagePct },
    classDamagePct: { ...stats.classDamagePct },
    spellDamagePct: { ...stats.spellDamagePct },
    spellCooldownPct: { ...stats.spellCooldownPct },
    spellSchoolCooldownPct: { ...stats.spellSchoolCooldownPct },
  };
  // Armour percent is already folded into `flat.armour` for static gear, so a
  // rider's share multiplies the pool here instead of joining the flat row.
  let armourPct = 0;
  for (const ramp of stats.ramps) {
    if (!rampStatApplies(ramp.modifier)) continue;
    const value = ramp.perStack * ramp.maxStacks * RAMP_STACK_SHARE;
    addStatModifier(out, ramp.modifier, value);
  }
  for (const rider of stats.riders) {
    const pass = riderPass(rider.modifier);
    if (!pass) continue;
    const uptime = (
      pass === "damage" ? DAMAGE_RIDER_UPTIME : DEFENCE_RIDER_UPTIME
    )[rider.condition];
    if (!uptime) continue;
    const value = rider.modifier.value * uptime;
    if (rider.modifier.stat === "armourPct") armourPct += value;
    else addStatModifier(out, rider.modifier, value);
  }
  if (armourPct !== 0) {
    out.flat.armour = Math.max(0, out.flat.armour * (1 + armourPct / 100));
  }
  return out;
}

/**
 * Damage multiplier one weapon hit of `type` takes from gear, on the game's
 * `gearDamageTypeMult`: the element bonus of that type, the general physical
 * bonus (physical hits only) and the weapon class bonus.
 */
function typeMult(stats: GearStats, type: DamageType): number {
  const cls = damageClass(type);
  const pct =
    (stats.elementDamagePct[type] ?? 0) +
    (cls === "physical" ? stats.flat.damagePct : 0) +
    (stats.classDamagePct[cls] ?? 0);
  return Math.max(0, 1 + pct / 100);
}

/**
 * Total damage of one landed weapon hit before crit: the hit itself plus every
 * gain copy. A gain copies a share of the base hit as an element and is
 * scaled by that element's own multiplier, matching the game's split plan. A
 * gen-3 splash is left out: the game lands it on one other enemy within the
 * affix's radius, and the score values one target. Convert rows move a slice
 * to an element without changing the total, so they add nothing here.
 */
function weaponHitTotal(
  hit: number,
  type: DamageType,
  stats: GearStats,
): number {
  let total = hit * typeMult(stats, type);
  for (const split of stats.splits) {
    if (split.kind !== "gain") continue;
    const pct = Math.max(0, Math.min(100, split.pct));
    total += hit * (pct / 100) * typeMult(stats, split.to);
  }
  return total;
}

/** The bar's spell damage, split by the type each damaging spell hits with. */
type SpellBar = {
  /** Damaging spells on the bar, counted once each. */
  count: number;
  /** Damaging spells of each damage type. */
  byType: ReadonlyMap<string, number>;
};

/** A spell that hits for damage, so the bar can be read as a damage source. */
function isDamageSpell(id: SpellId): boolean {
  const def = spellById(id);
  if (!def) return false;
  return (
    (def.baseDamage ?? 0) > 0 ||
    (def.burstDamage ?? 0) > 0 ||
    (def.onHit?.dotDps ?? 0) > 0
  );
}

/** Read the spell bar once: how many damaging spells, and of which types. */
function spellBar(spells: readonly SpellId[]): SpellBar {
  const ids = [...new Set(spells)].filter(isDamageSpell);
  const byType = new Map<string, number>();
  for (const id of ids) {
    // Every damaging spell carries a damage type.
    const type = spellById(id)?.damageType as string;
    byType.set(type, (byType.get(type) ?? 0) + 1);
  }
  return { count: ids.length, byType };
}

/**
 * The stats neither axis reads, as one multiplier.
 *
 * A spell percent is worth the share of the bar that casts damage (a tenth off
 * a tenth of the bar's damage is a tenth of a percent of the score), and an
 * element percent the share of the bar that casts that element. Each other stat
 * takes its own weight from `UTILITY_POINT_WEIGHT`, and one proc, mechanic or
 * active is a flat 2%. A unique with no stats at all is therefore never valued
 * at nothing.
 */
function utilityMult(stats: GearStats, bar: SpellBar): number {
  const f = stats.flat;
  // With no damaging spell the bar says nothing about the build, so the shared
  // fallback weight (half a percent a point) holds.
  const spellShare = bar.count === 0 ? 0.5 : bar.count / (bar.count + 1);
  const spellPct =
    f.spellPowerPct +
    f.cooldownPct +
    f.blastDamagePct +
    f.dotDamagePct +
    f.spellVampPct +
    (stats.classDamagePct.magic ?? 0) +
    mapTotal(stats.spellDamagePct) +
    mapTotal(stats.spellCooldownPct) +
    mapTotal(stats.spellSchoolCooldownPct);
  let elementPct = 0;
  const elements = Object.entries(stats.elementDamagePct) as [string, number][];
  for (const [type, value] of elements) {
    const share = bar.count === 0 ? 1 : (bar.byType.get(type) ?? 0) / bar.count;
    elementPct += value * share;
  }
  const w = UTILITY_POINT_WEIGHT;
  const offAxis =
    f.moveSpeedPct * w.moveSpeedPct +
    f.meleeRangePct * w.meleeRangePct +
    f.meleeArcPct * w.meleeArcPct +
    f.rangedRangePct * w.rangedRangePct +
    f.projectileSpeedPct * w.projectileSpeedPct +
    f.knockbackPct * w.knockbackPct +
    f.flatDamageReduction * w.flatDamageReduction +
    f.lifestealPct * w.lifestealPct;
  const effects =
    stats.procs.length + stats.mechanics.length + stats.actives.length;
  return (
    1 + spellShare * 0.01 * (spellPct + elementPct) + offAxis + effects * 0.02
  );
}

/**
 * What the gear on `gear` is worth, worn as it is. `spells` is the player's bar:
 * it prices the spell and element stats against what the player casts.
 */
export function gearValue(
  catalog: GearCatalog,
  gear: SaveGear,
  base: PlayerTuning = basePlayerTuning(),
  spells: readonly SpellId[] = [],
): GearValue {
  const stats = expectedStats(gearStatsFor(catalog, gear));
  const t = effectivePlayerTuning(base, stats);
  const crit = 1 + (t.critChancePct / 100) * (t.critDamagePct / 100);
  const meleeType = stats.melee?.damageType ?? "impact";
  const rangedType = stats.ranged?.damageType ?? "impact";
  const meleeDps =
    weaponHitTotal(t.meleeDamage, meleeType, stats) /
    cycleSec(t.meleeWindupMs, t.meleeActiveMs, t.meleeRecoveryMs);
  const rangedDps =
    weaponHitTotal(t.rangedDamage, rangedType, stats) /
    cycleSec(t.rangedWindupMs, t.rangedActiveMs, t.rangedRecoveryMs);
  // The better mode leads; the other still counts, so a bow gain is not lost
  // behind a stronger sword (and the other way round).
  const offence =
    (Math.max(meleeDps, rangedDps) +
      SECOND_MODE_WEIGHT * Math.min(meleeDps, rangedDps)) *
    crit;
  const defence = t.maxHp / (1 - armourReduction(catalog, stats.flat.armour));
  const utility = utilityMult(stats, spellBar(spells));
  return {
    offence,
    defence,
    utility,
    score: offence * defence * utility,
  };
}

/** A swap's outcome, in the words the panels show. */
export type SwapVerdict = "better" | "worse" | "same" | "mixed";

export type SwapValue = {
  before: GearValue;
  after: GearValue;
  /** Change in `score`, % of the worn loadout (negative = the swap is worse). */
  changePct: number;
  verdict: SwapVerdict;
  /** True when every compare row moves the swap's way: no stat trade-off. */
  strict: boolean;
};

/** Value a swap: `after` over `before`, with the verdict its change earns. */
export function swapValue(
  catalog: GearCatalog,
  before: SaveGear,
  after: SaveGear,
  base: PlayerTuning = basePlayerTuning(),
  spells: readonly SpellId[] = [],
): SwapValue {
  const b = gearValue(catalog, before, base, spells);
  const a = gearValue(catalog, after, base, spells);
  const changePct = ((a.score - b.score) / b.score) * 100;
  const gain = changePct > 0;
  // Inside the band the score cannot separate the two, so the compare rows
  // decide: a piece that moves every row the same way is a clean win or loss,
  // not a trade. The rows are only read when the band needs them.
  let strict = false;
  if (changePct !== 0 && Math.abs(changePct) <= VALUE_BAND_PCT) {
    const rows = compareGear(catalog, before, after, base);
    strict = rows.length > 0 && rows.every((r) => r.better === gain);
  }
  const verdict: SwapVerdict =
    changePct === 0
      ? "same"
      : Math.abs(changePct) > VALUE_BAND_PCT || strict
        ? gain
          ? "better"
          : "worse"
        : "mixed";
  return { before: b, after: a, changePct, verdict, strict };
}
