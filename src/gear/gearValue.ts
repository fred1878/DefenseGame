/**
 * What a loadout is worth in a fight: one number to compare items by.
 *
 * A night is won on two things: the damage the player deals and the HP the
 * player keeps, weighted as `HP_WEIGHT` sets. Both read the game's own formulas
 * (`effectivePlayerTuning`, `weaponHitDamage`, `armourReduction`), so a swap is
 * valued on what it does in a fight, not on how many rows of the compare table
 * turn green. One lower stat cannot make a stronger piece look weaker, and one
 * higher stat cannot save a weaker one.
 *
 * The score is the product of the two axes, so a percent of damage and a
 * percent of defence are worth the same share of it, with one exception: max HP
 * counts at `HP_WEIGHT`, less than its percent gain (see there), so a bigger
 * pool does not outvote the damage or the armour it is weighed against.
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
 * Spell stats use fixed weights ordered by reach, and the score does not read
 * the player's spell bar: general spell power counts most, element damage and
 * school cooldown less, and one named spell's damage or cooldown less again.
 * The same piece therefore gets the same value whatever spells the player
 * carries.
 *
 * The stats neither axis reads (lifesteal, speed, reach, arc, procs) multiply the
 * score at a small weight. Reach and arc read the effective profile, so a
 * weapon's own base reach and arc count beside the flat percent affixes; base
 * weapon knockback is left out. None of them wins a fight alone, so they break
 * close calls instead of outvoting the two axes.
 *
 * A change inside `VALUE_BAND_PCT` is a sidegrade, with one exception: a piece
 * that moves every compare row the same way has no trade-off to weigh, so the
 * screen calls it Better or Worse even when the score cannot feel the gap.
 */
import { damageClass, type DamageType } from "../combat/rules/damageTypes";
import { basePlayerTuning, type PlayerTuning } from "../config/player";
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
  /** Survivability: max HP at `HP_WEIGHT`, against the armour curve. */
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
 * Share of a max HP gain the score counts. A bigger pool is worth less than its
 * percent gain: healing from potions, lifesteal and kill heals does not grow
 * with the pool, and death only happens at zero HP. Max HP enters defence as
 * `maxHp ** HP_WEIGHT`, so +15% max HP is worth +11.8%.
 */
const HP_WEIGHT = 0.8;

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
 * Fixed weight of spell stats per point, ordered by how many spells they
 * reach: general spell stats first, one element or spell school next, one
 * named spell last.
 */
const SPELL_STAT_WEIGHT = 0.005;
const ELEMENT_STAT_WEIGHT = 0.003;
const NAMED_SPELL_STAT_WEIGHT = 0.0015;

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
 *   Read from the effective profile (weapon base × percent bonus) against the
 *   bare-handed base, so a weapon's own reach and arc count too.
 * - Ranged range 0.001: a point of arc. A longer firing line adds no shot (no
 *   affix rolls it, only base implicits do).
 * - Knockback 0.001: a point of arc. It buys spacing, but pushes the next
 *   swing out of reach. Only the flat percent affix counts; a weapon's own base
 *   knockback is left out.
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

/**
 * The stats neither axis reads, as one multiplier.
 *
 * Spell stats use fixed weights: general spell stats (spell power, global
 * cooldown, blast, damage over time, spell vamp and magic damage) count most,
 * element damage and school cooldown less, and one named spell's damage or
 * cooldown less again. Each other stat takes its own weight from
 * `UTILITY_POINT_WEIGHT`, and one proc, mechanic or active is a flat 2%. A
 * unique with no stats at all is therefore never valued at nothing.
 *
 * Reach and arc are read from the effective tuning against the
 * bare-handed `base`: a weapon whose reach is 10% above the base profile is
 * worth the same as a +10% melee reach affix, and its flat percent bonus is
 * already inside the effective value. Knockback counts only its flat percent
 * affix.
 */
function utilityMult(
  stats: GearStats,
  t: PlayerTuning,
  base: PlayerTuning,
): number {
  const f = stats.flat;
  const generalSpellPct =
    f.spellPowerPct +
    f.cooldownPct +
    f.blastDamagePct +
    f.dotDamagePct +
    f.spellVampPct +
    (stats.classDamagePct.magic ?? 0);
  const elementPct =
    mapTotal(stats.elementDamagePct) + mapTotal(stats.spellSchoolCooldownPct);
  const namedSpellPct =
    mapTotal(stats.spellDamagePct) + mapTotal(stats.spellCooldownPct);
  const w = UTILITY_POINT_WEIGHT;
  const offAxis =
    f.moveSpeedPct * w.moveSpeedPct +
    (t.meleeStrikeRangeWu / base.meleeStrikeRangeWu - 1) *
      100 *
      w.meleeRangePct +
    (t.meleeArcDeg / base.meleeArcDeg - 1) * 100 * w.meleeArcPct +
    f.rangedRangePct * w.rangedRangePct +
    f.projectileSpeedPct * w.projectileSpeedPct +
    f.knockbackPct * w.knockbackPct +
    f.flatDamageReduction * w.flatDamageReduction +
    f.lifestealPct * w.lifestealPct;
  const effects =
    stats.procs.length + stats.mechanics.length + stats.actives.length;
  return (
    1 +
    SPELL_STAT_WEIGHT * generalSpellPct +
    ELEMENT_STAT_WEIGHT * elementPct +
    NAMED_SPELL_STAT_WEIGHT * namedSpellPct +
    offAxis +
    effects * 0.02
  );
}

/** What the gear on `gear` is worth, worn as it is. */
export function gearValue(
  catalog: GearCatalog,
  gear: SaveGear,
  base: PlayerTuning = basePlayerTuning(),
  armourNight = 1,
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
  const defence =
    t.maxHp ** HP_WEIGHT /
    (1 - armourReduction(catalog, stats.flat.armour, armourNight));
  const utility = utilityMult(stats, t, base);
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
  armourNight = 1,
): SwapValue {
  const b = gearValue(catalog, before, base, armourNight);
  const a = gearValue(catalog, after, base, armourNight);
  const changePct = ((a.score - b.score) / b.score) * 100;
  const gain = changePct > 0;
  // Inside the band the score cannot separate the two, so the compare rows
  // decide: a piece that moves every row the same way is a clean win or loss,
  // not a trade. The rows are only read when the band needs them.
  let strict = false;
  if (changePct !== 0 && Math.abs(changePct) <= VALUE_BAND_PCT) {
    const rows = compareGear(catalog, before, after, base, armourNight);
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
