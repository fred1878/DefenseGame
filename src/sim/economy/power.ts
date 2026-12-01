import { basePlayerTuning } from "../../config/player";
import { pickAutoCastSpell } from "../../combat/rules/spellAutoCast";
import { autoCastOrder } from "./spellBars";
import {
  createDefaultSpellBarSlots,
  spellById,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import { spellCastMs } from "../../content/spellTargeting";
import {
  applyGearLoadout,
  gearDamageTypeMult,
  gearSpellDamageMult,
  gearWeaponDamageType,
} from "../../gear/gearRuntime";
import type {
  ActiveAbilityDef,
  GearCatalog,
  GearMechanic,
  SaveGear,
  StatBonus,
} from "../../gear/gearTypes";
import { conditionUptime } from "../../gear/affixConditions";
import { SPELL_ECHO_CHANCE_CAP } from "../../gear/gearMechanics";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../../talents/talentLogic";
import {
  COIN_REFRESH_MS,
  coinHeadsPct,
  coinTailsPct,
} from "../../talents/talentCombat";
import {
  armourReduction,
  effectivePlayerTuning,
  type GearStats,
} from "../../gear/itemStats";
import type { NightDifficulty, SimData } from "./simData";

/**
 * Knobs for the power model (all exposed on the CLI). The model is
 * crowd-aware: area attacks (melee arcs, AoE spells, bombs) hit more enemies
 * the more are alive at once, and killing a wave fast cuts the damage it
 * deals. The defaults are fitted to real headless fights (`npm run
 * sim:fights -- fit`, docs/ECONOMY_SIM.md).
 */
export type PowerModel = {
  /**
   * Share of the fight the player stands still, when auto-cast runs the
   * whole bar in slot order (cast-windup spells included).
   */
  castStillShare: number;
  /**
   * Share of the fight the player moves, when auto-cast skips spells with a
   * cast windup or channel and only instant spells fire.
   */
  castMovingShare: number;
  /**
   * Share of single-target weapon DPS that lands over a fight (walking
   * between targets, knockback, kiting), melee and ranged.
   */
  meleeUptime: number;
  rangedUptime: number;
  /**
   * Share of the crowd-area extra targets a melee swing actually hits
   * (knockback scatters packs; 0 = always one target).
   */
  weaponCrowd: number;
  /** Seconds after the last spawn the player gets to finish the wave. */
  graceSec: number;
  /** Fraction of each enemy's hit (player and wall) assumed to land per night. */
  threatScale: number;
  /** Win-chance steepness: chance = r^k / (1 + r^k), so r = 1 is 50%. */
  steepness: number;
  /** Exponents of the offence / defence / wall ratios in the power ratio. */
  offenceWeight: number;
  defenceWeight: number;
  wallWeight: number;
  /**
   * Area (world units²) the living enemies are spread over around the
   * player. An attack covering area A hits 1 + (alive − 1) × min(1, A / this)
   * enemies.
   */
  crowdAreaWu2: number;
  /**
   * How incoming damage scales with kill time: enemy hits × (kill time ÷
   * fight time)^this. 0 = the old flat threat; higher = fast killers take
   * much less damage.
   */
  exposure: number;
  /**
   * Area (wu²) a melee pack is clustered over around the player. Smaller than
   * `crowdAreaWu2` on purpose: enemies converge on the player, so a swing
   * catches several. This is what makes melee arc worth anything here.
   */
  meleePackAreaWu2: number;
  /** Share of lifesteal healing over the fight that counts as extra EHP. */
  lifestealUptime: number;
  /** Damage taken removed per unit of slow / stun uptime on hit enemies (crowd control). */
  crowdControl: number;
  /**
   * Enemy walk speed (wu/s) a knockback undoes: a blast that pushes an enemy
   * `d` wu keeps it walking back in for `d / this` seconds, which is control
   * uptime. Enemy speeds in enemies.json run 27–119; a night's spawns weight
   * to ~75.
   */
  knockbackSpeedWu: number;
  /**
   * Share of incoming damage a 100% move-speed bonus avoids: faster
   * repositioning slips more hits. 0 = move speed is not priced.
   */
  moveSpeedAvoidance: number;
  /**
   * Share of the fight the player stands within a Wallbond item's range of
   * the wall (Stonebound Plate: +damage near the wall).
   */
  nearWallShare: number;
  /**
   * Premium on the share of a night's player damage that comes from ranged
   * bodies (`NightComposition.rangedDamageShare`). Melee bodies have to walk
   * to the wall and can be body-blocked or kited; ranged ones shoot over it,
   * so at 1 a night that is half ranged damage hits 1.5× as hard as its bare
   * total says, and at −0.5 ranged damage is discounted (the bowler is cheap
   * to answer). Signed on purpose: the fit decides which way the mix runs.
   */
  rangedThreat: number;
};

export const DEFAULT_POWER_MODEL: PowerModel = {
  // Refit 30 Nov 2026 on 1134 fixed-step fights (27 strategies, nights 7–20,
  // p10/p50/p90; train nights 13–20, held out 7–12): docs/ECONOMY_SIM.md,
  // docs/sim-baselines/power-model-refit.json. `defenceWeight` landed on the
  // bottom of its grid, so read its 0 as unidentified, not as a measurement.
  castStillShare: 0.1,
  castMovingShare: 0.25,
  meleeUptime: 0.5,
  rangedUptime: 0.15,
  weaponCrowd: 0,
  graceSec: 45,
  threatScale: 1,
  steepness: 1,
  offenceWeight: 1.3,
  defenceWeight: 0,
  wallWeight: 0.4,
  crowdAreaWu2: 640000,
  meleePackAreaWu2: 80000,
  exposure: 0,
  lifestealUptime: 1,
  crowdControl: 0,
  knockbackSpeedWu: 75,
  moveSpeedAvoidance: 0.5,
  nearWallShare: 0.5,
  // Composition is visible to `nightPressure` (the night carries its ranged /
  // siege shares) but the 30 Nov 2026 refit never scored a fight with this
  // knob off zero, so 0 is unidentified, not a measurement. `fit` searches
  // 0 from the interior of its grid now that the sign matters.
  rangedThreat: 0,
};

/** One damaging spell on the bar, as the game's auto-cast rotation uses it. */
export type SpellPower = {
  id: string;
  /** Single-target DPS (incl. its burn) while standing still. */
  stillDps: number;
  /** Single-target DPS while moving (0 for cast-windup / channel spells). */
  movingDps: number;
  /** Area each cast covers (0 = single target). */
  areaWu2: number;
  /** Gear / talent multiplier (spell power, element, named-spell boosts). */
  mult: number;
};

/** Single-target DPS of one bar spell at the model's still / moving shares. */
export const spellDpsFor = (s: SpellPower, model: PowerModel) =>
  s.mult *
  (model.castStillShare * s.stillDps + model.castMovingShare * s.movingDps);

export type PlayerPower = {
  meleeDps: number;
  rangedDps: number;
  /** Expected extra DPS from damage-over-time procs on weapon hits (per target hit). */
  procDps: number;
  /** Single-target weapon DPS of the better mode, procs included. */
  weaponDps: number;
  /** Expected melee multiplier from heavy blows (1 = none). */
  heavyBlowMult: number;
  /** Learned talent behaviours this power was computed with. */
  abilities: TalentAbilities;
  /** Flat damage removed from every hit on the player after armour. */
  flatDamageReduction: number;
  /** Melee is the better single-target mode (the fight bot picks the same). */
  meleeBest: boolean;
  /** Area of the melee swing (arc × reach²) in world units². */
  meleeAreaWu2: number;
  /** Expected share of time a hit enemy is slowed, stunned or knocked back
   *  (procs, the bar's blasts and talents). */
  ccUptime: number;
  /** Average gear multiplier on the default spell bar's damaging spells. */
  spellMult: number;
  spells: SpellPower[];
  /** Single-target spell DPS at the model's uptimes. */
  spellDps: number;
  /** weaponDps + spellDps (single target, no crowd). */
  offenceDps: number;
  /** Expected crit chance / bonus damage on everything the player deals. */
  critChancePct: number;
  critDamagePct: number;
  /** Expected damage multiplier from crits (1 = no crits). */
  critMult: number;
  /** Crit events per second: weapon hits plus damaging casts on the bar. */
  critEventsPerSec: number;
  /** Gear bomb damage / blast-radius multipliers (1 = none). */
  bombDamageMult: number;
  bombRadiusMult: number;
  /** Gear / talent bomb-knockback multiplier (Fuse Cutter, 1 = none). */
  bombKnockbackMult: number;
  /** Damage multiplier against controlled enemies (Shatterpoint). */
  damageVsControlMult: number;
  /**
   * Extra damage sources outside the bar (Ignite, Powder Keg), each with the
   * area one tick covers (0 = single target).
   */
  bonusDps: Array<{ dps: number; areaWu2: number }>;
  maxHp: number;
  armour: number;
  /** Fraction of damage removed by armour (0..max). */
  damageReduction: number;
  /** maxHp / (1 − reduction) (dodge included). */
  ehp: number;
  attackSpeedPct: number;
  spellPowerPct: number;
  lifestealPct: number;
  /** Gear / talent move speed plus the average of a moving-speed ramp. */
  moveSpeedPct: number;
  /** Unique-item mechanics and actives (see `gearMechanicPower`). */
  gear: GearMechanicPower;
};

/**
 * What the equipped uniques' mechanics and actives add (src/gear/gearMechanics.ts),
 * in the terms the power model can price. Flurry, momentum, spell echo and
 * Rally's attack speed are folded into the player's cycle and bar instead.
 */
export type GearMechanicPower = {
  /** Thorns: flat damage back to the attacker per hit taken. */
  thornsFlat: number;
  /** Aegis: hits ignored, `charges` per `cooldownMs` (0 charges = none). */
  aegisCharges: number;
  aegisCooldownMs: number;
  /** Execute and Wallbond: expected multiplier on all damage dealt. */
  damageMult: number;
  /** Active heals (Rally): share of max HP healed per second, used on cooldown. */
  healPctPerSec: number;
};

/**
 * Rough damage multiplier for the reaction / trigger mechanics, so a statless
 * unique is not priced at zero. The uptimes are deliberately blunt: thermal
 * shock fires on about a third of hits, a riposte counter is spent a quarter
 * of the time, and the chain / detonation / aura rows are priced against a
 * 40-DPS weapon baseline. Only relative ordering matters to the sim.
 */
function reactionMechanicPower(mechanics: readonly GearMechanic[]): number {
  let mult = 1;
  for (const m of mechanics) {
    switch (m.kind) {
      case "thermalShock":
        // A held window counts for its share of the reaction cooldown; a
        // hit-only reaction is priced at about a third of the hits.
        mult *=
          1 +
          (m.bonusPct / 100) *
            (m.buffMs === undefined
              ? 0.35
              : Math.min(1, m.buffMs / m.cooldownMs));
        break;
      case "stormchain":
        mult *= 1 + (m.damage * m.jumps) / (m.everyHits * 40);
        break;
      case "riposte":
        mult *= 1 + (m.bonusPct / 100) * 0.25;
        break;
      case "soulflare":
        mult *= 1 + (m.damagePctMaxHp / 100) * 0.15;
        break;
      case "arcAura":
        mult *= 1 + m.damage / (m.intervalMs / 1000) / 40;
        break;
      default:
        break;
    }
  }
  return mult;
}

/**
 * Price the merged gear mechanics and actives. Execute adds `bonusPct` to the
 * last `belowPct` of each enemy's health, so a kill takes (1 − b) + b ÷ (1 + k)
 * of the damage. Wallbond counts for the model's `nearWallShare` of the fight.
 * Flurry ramps like the talent (60% of its cap); momentum needs kills (50%);
 * an active is used whenever it is ready, so Rally's attack speed counts for
 * duration ÷ cooldown of the fight.
 */
export function gearMechanicPower(
  mechanics: readonly GearMechanic[],
  actives: readonly ActiveAbilityDef[],
  model: PowerModel,
): GearMechanicPower & {
  meleeFlurryPct: number;
  rangedFlurryPct: number;
  attackSpeedPct: number;
  echo: { chancePct: number; powerPct: number } | null;
} {
  const out = {
    thornsFlat: 0,
    aegisCharges: 0,
    aegisCooldownMs: 0,
    damageMult: 1,
    healPctPerSec: 0,
    meleeFlurryPct: 0,
    rangedFlurryPct: 0,
    attackSpeedPct: 0,
    echo: null as { chancePct: number; powerPct: number } | null,
  };
  for (const m of mechanics) {
    switch (m.kind) {
      case "thorns":
        out.thornsFlat += m.flat;
        break;
      case "aegis":
        out.aegisCharges += m.charges ?? 1;
        out.aegisCooldownMs = Math.max(out.aegisCooldownMs, m.cooldownMs);
        break;
      case "spellEcho":
        out.echo = {
          chancePct: (out.echo?.chancePct ?? 0) + m.chancePct,
          powerPct: (out.echo?.powerPct ?? 0) + m.powerPct,
        };
        break;
      case "execute": {
        const b = Math.min(1, Math.max(0, m.belowPct / 100));
        const k = Math.max(0, m.bonusPct / 100);
        out.damageMult *= 1 / (1 - b + b / (1 + k));
        break;
      }
      case "wallbond":
        out.damageMult *= 1 + (m.damagePct / 100) * model.nearWallShare;
        break;
      case "conditionDamage":
        // Priced as magnitude × how often the condition holds: a below-30%
        // row is worth its 15% uptime, not its face value.
        out.damageMult *=
          1 + (m.damagePct / 100) * conditionUptime(m.condition);
        break;
      case "momentum":
        out.attackSpeedPct += m.perStackPct * m.maxStacks * 0.5;
        break;
      case "flurry": {
        const pct = m.perStackPct * m.maxStacks * 0.6;
        if (m.weapon === "melee") out.meleeFlurryPct += pct;
        else out.rangedFlurryPct += pct;
        break;
      }
    }
  }
  out.damageMult *= reactionMechanicPower(mechanics);
  for (const a of actives) {
    const e = a.effect;
    if (e.kind !== "rally" || a.cooldownMs <= 0) continue;
    out.attackSpeedPct +=
      e.attackSpeedPct * Math.min(1, e.durationMs / a.cooldownMs);
    out.healPctPerSec += e.healPct / (a.cooldownMs / 1000);
  }
  return out;
}

function cycleSec(windupMs: number, activeMs: number, recoveryMs: number) {
  return Math.max(0.05, (windupMs + activeMs + recoveryMs) / 1000);
}

/**
 * Expected Combustion stacks between crits: each non-crit raises the next
 * hit's chance, so the chance of surviving k non-crits is the product of
 * (1 − chance) at each stack. Stacks sum those survival odds.
 */
function combustionStacks(baseChancePct: number, chancePerStackPct: number) {
  let stacks = 0;
  let survive = 1;
  for (let k = 0; k < 20; k++) {
    survive *=
      1 -
      Math.min(1, Math.max(0, (baseChancePct + k * chancePerStackPct) / 100));
    if (survive <= 1e-4) break;
    stacks += survive;
  }
  return stacks;
}

/** Weapon-proc damage and control uptime (slow and stun kept apart). */
function expectedProcs(stats: GearStats, hitsPerSec: number) {
  let dps = 0;
  let slow = 0;
  let stun = 0;
  for (const p of stats.procs) {
    const perSec = (p.chancePct / 100) * hitsPerSec;
    if (p.kind === "dot") dps += perSec * p.dps * (p.ms / 1000);
    else if (p.kind === "slow")
      slow += perSec * (p.ms / 1000) * (p.slowPct / 100);
    else stun += perSec * (p.ms / 1000);
  }
  return { dps, slow, stun };
}

/**
 * Share of a fight the learned talents hold enemies slowed or stunned. Procs
 * are the baseline; the Kairos behaviours add timed stops (Stopped Clock), a
 * line stun on weapon hits (Kairos' Due), a slowing trail (Echo Step) and
 * stronger / longer control (Winds of Change, Time Well).
 */
function crowdControlUptime(
  abilities: TalentAbilities,
  control: { slow: number; stun: number; knockback: number },
  hitsPerSec: number,
  model: PowerModel,
): number {
  const slowStrength = abilities.slowStrength
    ? 1 + abilities.slowStrength.pct / 100
    : 1;
  const stunMultiplier = abilities.stunDouble
    ? 1 +
      (abilities.stunDouble.chancePct / 100) *
        (abilities.stunDouble.multiplier - 1)
    : 1;
  let slow = control.slow * slowStrength;
  let stun = control.stun * stunMultiplier;
  const timeStop = abilities.timeStop;
  if (timeStop) {
    // Every `cooldownMs` the nearby wave stops: uptime is the stop's share.
    stun += (timeStop.stunMs / timeStop.cooldownMs) * stunMultiplier;
  }
  const lineStun = abilities.lineStun;
  if (lineStun) {
    stun +=
      (lineStun.chancePct / 100) *
      (lineStun.stunMs / 1000) *
      hitsPerSec *
      stunMultiplier;
  }
  const trail = abilities.slowTrail;
  if (trail) {
    // A drop every `dropMs` while moving; a pursuer stays in the trail about
    // as long as the drops last, so control is continuous while it runs.
    const continuous = Math.min(1, trail.lifeMs / trail.dropMs);
    slow +=
      model.castMovingShare * continuous * (trail.slowPct / 100) * slowStrength;
  }
  // Knockback is neither a slow nor a stun: the talents that strengthen those
  // do not touch it, so it is added last.
  return Math.min(1, slow + stun + control.knockback);
}

/**
 * Expected crit chance after Loaded Dice repeats a failed roll and The
 * Twenty-First guarantees one crit in every `hits` hits. Both raise the rate,
 * never the damage of the crits themselves.
 */
function critChanceWithLuck(
  chancePct: number,
  reroll: { chancePct: number } | null,
  sure: { hits: number } | null,
): number {
  const rerollShare = Math.min(1, Math.max(0, reroll?.chancePct ?? 0) / 100);
  const afterReroll =
    chancePct + (1 - chancePct / 100) * rerollShare * chancePct;
  const hits = sure && sure.hits > 0 ? sure.hits : 0;
  const afterSure =
    hits > 0
      ? afterReroll + (1 - afterReroll / 100) * (100 / hits)
      : afterReroll;
  return Math.min(100, afterSure);
}

const sector = (arcDeg: number, rangeWu: number) =>
  (Math.min(360, Math.max(0, arcDeg)) / 360) * Math.PI * rangeWu ** 2;

/** Area one cast of `def` covers (0 = single target). */
export function spellAreaWu2(def: SpellDefinition): number {
  switch (def.mechanicType) {
    case "cone":
    case "channeled_cone":
      return sector(def.coneArcDeg ?? 0, def.coneRangeWu ?? 0);
    case "swing":
    case "tracking_swing":
      return sector(def.swingArcDeg ?? 0, def.swingRangeWu ?? 0);
    case "tracking_projectile":
      return def.chainLightningHops
        ? Math.PI * (def.chainLightningHopRangeWu ?? 0) ** 2
        : 0;
    default:
      return def.blastRadiusWu ? Math.PI * def.blastRadiusWu ** 2 : 0;
  }
}

/** Damage of one cast of `def` on one target (hit + burst + full burn). */
export function spellCastDamage(def: SpellDefinition): number {
  return (
    (def.baseDamage ?? 0) +
    (def.burstDamage ?? 0) +
    ((def.onHit?.dotDps ?? 0) * (def.onHit?.dotMs ?? 0)) / 1000
  );
}

const ROTATION_MS = 60_000;
/** Re-check step for the next auto-cast (the game re-checks every frame). */
const CAST_GAP_MS = 50;
const rateCache = new Map<
  string,
  { defs: unknown[]; rates: Map<SpellId, number> }
>();

/**
 * Casts per second of each bar spell over a minute of auto-cast (the
 * game's own slot-priority pick), standing still or moving.
 */
export function autoCastRates(
  slots: readonly SpellId[],
  cooldownPct: number,
  moving: boolean,
  /** Stutter: every `resetMs` every cooldown clears (0 = no reset). */
  resetMs = 0,
): Map<SpellId, number> {
  // Memoised: the sim asks for the same bar every night (the spell
  // catalog's def objects are part of the key, so swapping it recomputes).
  const key = `${slots.join(",")}|${cooldownPct}|${moving}|${resetMs}`;
  const defs = slots.map((id) => spellById(id));
  const hit = rateCache.get(key);
  if (hit?.defs.every((d, i) => d === defs[i])) return hit.rates;
  const ready = new Map<SpellId, number>();
  const casts = new Map<SpellId, number>();
  let nextReset = resetMs > 0 ? resetMs : Number.POSITIVE_INFINITY;
  for (let t = 0; t < ROTATION_MS; ) {
    if (t >= nextReset) {
      // Every spell (and the gear active) comes back at the pulse.
      ready.clear();
      while (nextReset <= t) nextReset += resetMs;
    }
    const pick = pickAutoCastSpell(
      [...slots],
      slots,
      moving,
      (id) => Math.max(0, (ready.get(id) ?? 0) - t),
      false,
    );
    if (!pick) {
      t += CAST_GAP_MS;
      continue;
    }
    const def = spellById(pick.spellId)!;
    casts.set(pick.spellId, (casts.get(pick.spellId) ?? 0) + 1);
    ready.set(pick.spellId, t + def.cooldownMs * (1 - cooldownPct / 100));
    t += Math.max(CAST_GAP_MS, spellCastMs(def) + def.channelMs);
  }
  const rates = new Map<SpellId, number>();
  for (const [id, n] of casts) rates.set(id, n / (ROTATION_MS / 1000));
  rateCache.set(key, { defs, rates });
  return rates;
}

/**
 * Control uptime one cast adds by pushing a blast's targets back: each target
 * spends `knockbackWu / knockbackSpeedWu` seconds walking in again. A single
 * target's push is not crowd control, so only area spells count.
 */
function blastKnockbackUptime(def: SpellDefinition, model: PowerModel) {
  const push = def.knockbackWu ?? 0;
  if (push <= 0 || spellAreaWu2(def) <= 0) return 0;
  return push / model.knockbackSpeedWu;
}

/**
 * Damaging spells on one bar, plus the slow / stun / knockback uptime that
 * bar's spells apply. Uptime is weighted by the same still / moving cast
 * shares as DPS, so a frost bar's slows, roots and stuns are a control source
 * for the talents that strengthen or extend them, and a blast's knockback
 * counts as the time its targets spend walking back in.
 */
/**
 * A cast's damage multiplier: the spell-gear rows plus the element / general
 * physical bonus its own damage type earns.
 */
function spellHitMult(def: SpellDefinition): number {
  const type = def.damageType;
  const cast = gearSpellDamageMult(def);
  return type ? cast * gearDamageTypeMult(type, "spell") : cast;
}

function spellBarPower(
  bar: readonly SpellId[],
  still: ReadonlyMap<SpellId, number>,
  move: ReadonlyMap<SpellId, number>,
  model: PowerModel,
  controlRadiusMult: number,
  dotMult: number,
): { spells: SpellPower[]; slow: number; stun: number; knockback: number } {
  const spells: SpellPower[] = [];
  let slow = 0;
  let stun = 0;
  let knockback = 0;
  for (const id of bar) {
    const def = spellById(id);
    if (!def) continue;
    const rate =
      model.castStillShare * (still.get(id) ?? 0) +
      model.castMovingShare * (move.get(id) ?? 0);
    const hit = def.onHit;
    if (hit) {
      const slowPct = hit.slowPct ?? 0;
      slow +=
        rate *
        ((hit.slowMs ?? 0) / 1000) *
        (slowPct <= 1 ? slowPct : slowPct / 100);
      stun += rate * (((hit.stunMs ?? 0) + (hit.rootMs ?? 0)) / 1000);
    }
    knockback += rate * blastKnockbackUptime(def, model);
    // Kindling raises only the burn part of a cast.
    const dot = ((hit?.dotDps ?? 0) * (hit?.dotMs ?? 0)) / 1000;
    const dmg = spellCastDamage(def) + dot * (dotMult - 1);
    if (dmg <= 0) continue;
    const controls = Boolean(hit?.slowMs || hit?.stunMs || hit?.rootMs);
    spells.push({
      id: def.id,
      stillDps: dmg * (still.get(id) ?? 0),
      movingDps: dmg * (move.get(id) ?? 0),
      areaWu2: spellAreaWu2(def) * (controls ? controlRadiusMult ** 2 : 1),
      mult: spellHitMult(def),
    });
  }
  return { spells, slow, stun, knockback };
}

/**
 * Expected crit chance and crit damage for a build, plus Sharp Edge's flat
 * weapon DPS. Combustion banks one stack per hit that did not crit (expected
 * (1 − c) / c); Oddsmaker rolls twice, so chance becomes 1 − (1 − c)² and its
 * double-crit bonus is priced as extra crit damage. All In is priced at a
 * quarter of its cap, the average of the ramp below half health.
 */
function critProfile(
  abilities: TalentAbilities,
  baseChancePct: number,
  baseDamagePct: number,
  ccUptime: number,
  weaponCycleSec: number,
): { chancePct: number; damagePct: number; weaponFlatDps: number } {
  const critBase = Math.min(100, Math.max(0, baseChancePct));
  const combustion = abilities.combustion;
  const stacks = combustion
    ? combustionStacks(critBase, combustion.critChancePct)
    : 0;
  const rolled = critChanceWithLuck(
    critBase +
      stacks * (combustion?.critChancePct ?? 0) +
      abilities.critVsControlPct * ccUptime,
    abilities.critReroll,
    abilities.sureCrit,
  );
  const doubleCrit = abilities.doubleCrit;
  const chancePct = doubleCrit ? 100 * (1 - (1 - rolled / 100) ** 2) : rolled;
  const damagePct = Math.max(
    0,
    baseDamagePct +
      stacks * (combustion?.critDamagePct ?? 0) +
      (abilities.critDamageAtLowHp?.maxPct ?? 0) * 0.25 +
      (doubleCrit?.bonusPct ?? 0) * (chancePct / 100),
  );
  const sharp = abilities.critWeaponDamage;
  const flat = sharp
    ? Math.floor(chancePct / Math.max(1, sharp.perCritPct)) * sharp.damage
    : 0;
  return {
    chancePct,
    damagePct,
    weaponFlatDps: weaponCycleSec > 0 ? flat / weaponCycleSec : 0,
  };
}

/**
 * Flurry and momentum as attack speed. Flurry ramps: a fight averages three
 * of its five stacks, so it is priced at 60% of the full bonus, on the melee
 * cycle only. Momentum needs a kill to start (50%) and applies to either
 * weapon. Gear flurry / momentum keep their own stacks (one buff per source),
 * so they add to the talent's; Rally's attack speed counts at its uptime.
 */
function stackSpeedPcts(
  abilities: TalentAbilities,
  gm: ReturnType<typeof gearMechanicPower>,
): { flurryPct: number; momentumPct: number } {
  const flurry = abilities.flurry;
  const momentum = abilities.momentum;
  return {
    flurryPct:
      (flurry ? flurry.pctPerStack * flurry.maxStacks * 0.6 : 0) +
      gm.meleeFlurryPct,
    momentumPct:
      (momentum ? momentum.pctPerStack * momentum.maxStacks * 0.5 : 0) +
      gm.attackSpeedPct,
  };
}

/**
 * Spell echo: a share of casts resolves twice at reduced power. Gear and
 * talent echo add their chances (capped) and powers, as the game's
 * `gearSpellEchoRoll` does.
 */
function spellEchoMult(
  abilities: TalentAbilities,
  gear: { chancePct: number; powerPct: number } | null,
): number {
  const echo = abilities.spellEcho;
  const chance = Math.min(
    SPELL_ECHO_CHANCE_CAP,
    (echo?.chancePct ?? 0) + (gear?.chancePct ?? 0),
  );
  const power = (echo?.powerPct ?? 0) + (gear?.powerPct ?? 0);
  return 1 + (chance / 100) * (power / 100);
}

/**
 * Player combat power with `gear` equipped (plus `bonus`, e.g. learned
 * talents), using the game's own stat code.
 */
/**
 * On-crit bonus damage, priced with the gear that boosts it: Ignite's burn runs
 * at full uptime once two crit rolls land, and Powder Keg's blast is fire and a
 * blast, so it takes spell, fire and bomb gear.
 */
function critBonusDps(opts: {
  ignite: { dps: number } | null | undefined;
  keg: { damage: number; radiusWu: number } | null | undefined;
  critChancePct: number;
  critEventsPerSec: number;
  dotMult: number;
  bombDamageMult: number;
  bombRadiusMult: number;
}): Array<{ dps: number; areaWu2: number }> {
  const { ignite, keg } = opts;
  const out: Array<{ dps: number; areaWu2: number }> = [];
  const igniteDps = ignite
    ? ignite.dps * opts.dotMult * Math.min(1, (opts.critChancePct / 100) * 2)
    : 0;
  if (igniteDps > 0) out.push({ dps: igniteDps, areaWu2: 0 });
  if (!keg) return out;
  const kegMult =
    gearSpellDamageMult({ id: "powder_keg", mechanicType: "blast" }) *
    gearDamageTypeMult("fire", "talent");
  const kegDps =
    opts.critEventsPerSec * keg.damage * kegMult * opts.bombDamageMult;
  if (kegDps > 0) {
    out.push({
      dps: kegDps,
      areaWu2: Math.PI * (keg.radiusWu * opts.bombRadiusMult) ** 2,
    });
  }
  return out;
}

export function playerPower(
  catalog: GearCatalog,
  gear: SaveGear,
  model: PowerModel = DEFAULT_POWER_MODEL,
  bonus?: StatBonus,
  abilities: TalentAbilities = emptyAbilities(),
  /** Spells on the bar (default: the starting bar). */
  slots: readonly SpellId[] = createDefaultSpellBarSlots(),
): PlayerPower {
  const stats = applyGearLoadout(gear, catalog, bonus);
  const gm = gearMechanicPower(stats.mechanics, stats.actives, model);
  const { flurryPct, momentumPct } = stackSpeedPcts(abilities, gm);
  const withStacks = (extraPct: number) => {
    const total = extraPct + momentumPct;
    return total
      ? {
          ...stats,
          flat: {
            ...stats.flat,
            attackSpeedPct: stats.flat.attackSpeedPct + total,
          },
        }
      : stats;
  };
  const t = effectivePlayerTuning(
    basePlayerTuning(),
    withStacks(gm.rangedFlurryPct),
  );
  const tMelee = effectivePlayerTuning(
    basePlayerTuning(),
    withStacks(flurryPct),
  );
  const meleeCycle = cycleSec(
    tMelee.meleeWindupMs,
    tMelee.meleeActiveMs,
    tMelee.meleeRecoveryMs,
  );
  const rangedCycle = cycleSec(
    t.rangedWindupMs,
    t.rangedActiveMs,
    t.rangedRecoveryMs,
  );
  const heavy = abilities.heavyBlow;
  const heavyBlowMult = heavy
    ? 1 + (heavy.chancePct / 100) * (heavy.multiplier - 1)
    : 1;
  // A weapon hit takes its subtype's damage type and the weapon-damage class
  // stat (`gearDamageTypeMult`); price that with the weapon DPS, not the cast
  // multiplier.
  const meleeTypeMult = gearDamageTypeMult(
    gearWeaponDamageType("melee"),
    "weapon",
  );
  const rangedTypeMult = gearDamageTypeMult(
    gearWeaponDamageType("ranged"),
    "weapon",
  );
  const meleeDps = (t.meleeDamage * heavyBlowMult * meleeTypeMult) / meleeCycle;
  const rangedDps = (t.rangedDamage * rangedTypeMult) / rangedCycle;
  const meleeBest = meleeDps >= rangedDps;
  const hitsPerSec = 1 / (meleeBest ? meleeCycle : rangedCycle);
  const procs = expectedProcs(stats, hitsPerSec);
  let weaponDps = Math.max(meleeDps, rangedDps) + procs.dps;
  // Global cooldown reduction casts the bar proportionally more often.
  const cdCap = catalog.statCaps.spellCooldownPct ?? 100;
  const cdPct = Math.min(cdCap, Math.max(0, stats.flat.cooldownPct));
  const bar = autoCastOrder(slots);
  // Stutter: every cooldown (spell, gear active, bomb, potion) clears on the
  // pulse. Only the spell part changes this model's DPS; the bar replay lets
  // the pulse free the long cooldowns instead of waiting them out.
  const resetMs = abilities.cooldownReset?.cooldownMs ?? 0;
  const still = autoCastRates(bar, cdPct, false, resetMs);
  const move = autoCastRates(bar, cdPct, true, resetMs);
  // Spell-borne control counts too: a frost bar's slows, roots and stuns are
  // a slow/stun source for Winds of Change and Time Well.
  const controlRadiusMult = abilities.slowStrength
    ? 1 + abilities.slowStrength.aoeRadiusPct / 100
    : 1;
  const dotMult = 1 + Math.max(0, stats.flat.dotDamagePct) / 100;
  const barPower = spellBarPower(
    bar,
    still,
    move,
    model,
    controlRadiusMult,
    dotMult,
  );
  const spells = barPower.spells;
  const spellMult = spells.length
    ? spells.reduce((a, s) => a + s.mult, 0) / spells.length
    : 1;
  // Spell echo: a share of casts resolves twice at reduced power.
  const echoMult = spellEchoMult(abilities, gm.echo);
  // Static Charge ramps spell damage while standing still; the model's still
  // share is the standing time it can count on.
  const stillCharge = abilities.stillness;
  const stillnessMult = stillCharge
    ? 1 + (stillCharge.maxSpellDamagePct / 100) * model.castStillShare
    : 1;
  const spellDps =
    spells.reduce((a, s) => a + spellDpsFor(s, model), 0) *
    echoMult *
    stillnessMult;
  const damageReduction = armourReduction(catalog, stats.flat.armour);
  // A dodged hit deals nothing, so it multiplies effective HP. Reflection of
  // that hit needs the night's damage, so it is priced in `nightPressure`.
  const dodgePct = abilities.dodge
    ? Math.min(100, Math.max(0, abilities.dodge.chancePct))
    : 0;
  const ehp = t.maxHp / (1 - damageReduction) / (1 - dodgePct / 100);
  // Still Field multiplies flat mitigation while the player has stood still;
  // the model's still share is the standing time it can count on.
  const stillField = abilities.stillField;
  const flatDamageReduction =
    stats.flat.flatDamageReduction *
    (stillField ? 1 + (stillField.multiplier - 1) * model.castStillShare : 1);
  const ccUptime = crowdControlUptime(
    abilities,
    {
      slow: procs.slow + barPower.slow,
      stun: procs.stun + barPower.stun,
      knockback: barPower.knockback,
    },
    hitsPerSec,
    model,
  );
  const crit = critProfile(
    abilities,
    t.critChancePct,
    t.critDamagePct,
    ccUptime,
    meleeBest ? meleeCycle : rangedCycle,
  );
  const critChancePct = crit.chancePct;
  const critDamagePct = crit.damagePct;
  weaponDps += crit.weaponFlatDps;
  const critMult = 1 + (critChancePct / 100) * (critDamagePct / 100);
  const bombDamageMult = 1 + Math.max(0, stats.flat.bombDamagePct) / 100;
  const bombRadiusMult = 1 + Math.max(0, stats.flat.bombRadiusPct) / 100;
  const bombKnockbackMult = 1 + Math.max(0, stats.flat.bombKnockbackPct) / 100;
  // Casts per second of the damaging bar (each cast rolls a crit per target).
  let spellCastsPerSec = 0;
  for (const s of spells) {
    spellCastsPerSec +=
      model.castStillShare * (still.get(s.id as SpellId) ?? 0) +
      model.castMovingShare * (move.get(s.id as SpellId) ?? 0);
  }
  const critEventsPerSec = hitsPerSec + spellCastsPerSec;
  const bonusDps = critBonusDps({
    ignite: abilities.spellCritBurn,
    keg: abilities.powderKeg,
    critChancePct,
    critEventsPerSec,
    dotMult,
    bombDamageMult,
    bombRadiusMult,
  });
  // Sands of Time ramps while moving; a fight averages 60% of its cap (the
  // same share Flurry is priced at). Drift and Footwork are flat stats.
  const moveSpeedPct =
    stats.flat.moveSpeedPct +
    (abilities.movingSpeed ? abilities.movingSpeed.maxPct * 0.6 : 0);
  return {
    meleeDps,
    rangedDps,
    heavyBlowMult,
    abilities,
    flatDamageReduction,
    procDps: procs.dps,
    weaponDps,
    meleeBest,
    meleeAreaWu2: sector(t.meleeArcDeg, t.meleeStrikeRangeWu),
    ccUptime,
    spellMult,
    spells,
    spellDps,
    offenceDps: weaponDps + spellDps,
    critChancePct,
    critDamagePct,
    critMult,
    critEventsPerSec,
    bombDamageMult,
    bombRadiusMult,
    bombKnockbackMult,
    damageVsControlMult: 1 + (abilities.damageVsControlPct / 100) * ccUptime,
    bonusDps,
    maxHp: t.maxHp,
    armour: stats.flat.armour,
    damageReduction,
    ehp,
    // Stacks of the weapon this build actually swings (flurry is melee only).
    attackSpeedPct:
      stats.flat.attackSpeedPct + momentumPct + (meleeBest ? flurryPct : 0),
    spellPowerPct: stats.flat.spellPowerPct,
    lifestealPct: stats.flat.lifestealPct,
    moveSpeedPct,
    gear: {
      thornsFlat: gm.thornsFlat,
      aegisCharges: gm.aegisCharges,
      aegisCooldownMs: gm.aegisCooldownMs,
      damageMult: gm.damageMult,
      healPctPerSec: gm.healPctPerSec,
    },
  };
}

export type NightPressure = {
  /** DPS needed to kill every enemy within the spawn span + grace. */
  requiredDps: number;
  /** Crowd-adjusted DPS (weapon + procs + spells + bombs). */
  effectiveDps: number;
  /** Average enemies alive at once (from kill time vs spawn window). */
  alive: number;
  /** Enemies a melee swing hits on average (1 for ranged). */
  weaponTargets: number;
  offenceRatio: number;
  defenceRatio: number;
  wallRatio: number;
  /** offence^wo × defence^wd × wall^ww (model weights; 1 = even fight). */
  powerRatio: number;
  /** Player-facing damage the night actually lands, composition priced in. */
  threatDamage: number;
  winChance: number;
};

/** Extra power from consumables spent on a night. */
export type ConsumableBoost = {
  healHp: number;
  bombDamage: number;
  /** Bombs carried (Detonate only pays on these). */
  bombCount?: number;
  /** Bomb knockback carried (wu), before the bomb-knockback multiplier. */
  bombKnockbackWu?: number;
  /** Kill damage fortified structures deal over the night (P11). */
  structureDamage?: number;
  /** Extra wall HP from palisades (P11). */
  structureWallHp?: number;
};

const NO_BOOST: ConsumableBoost = {
  healHp: 0,
  bombDamage: 0,
  bombCount: 0,
  bombKnockbackWu: 0,
};

/**
 * Potions and bombs carried into a night, summed into one boost. Unknown ids
 * (never bought from the loaded config) and empty stacks contribute nothing.
 */
export function consumableBoost(
  items: SimData["consumables"]["items"],
  consumables: Readonly<Record<string, number>>,
): ConsumableBoost {
  const boost: ConsumableBoost = { healHp: 0, bombDamage: 0, bombCount: 0 };
  for (const [id, count] of Object.entries(consumables)) {
    const def = items[id];
    if (!def || !(count > 0)) continue;
    if (def.kind === "heal") boost.healHp += (def.healHp ?? 0) * count;
    else {
      boost.bombDamage += (def.bomb?.damage ?? 0) * count;
      boost.bombCount = (boost.bombCount ?? 0) + count;
      boost.bombKnockbackWu =
        (boost.bombKnockbackWu ?? 0) + (def.bomb?.knockbackWu ?? 0) * count;
    }
  }
  return boost;
}

/** Enemies an attack covering `areaWu2` hits with `alive` enemies around. */
export function crowdTargets(
  alive: number,
  areaWu2: number,
  model: PowerModel,
  /** Area the crowd is spread over; defaults to the spell/player spread. */
  spreadAreaWu2: number = model.crowdAreaWu2,
): number {
  if (areaWu2 <= 0 || alive <= 1) return 1;
  return 1 + (alive - 1) * Math.min(1, areaWu2 / Math.max(1, spreadAreaWu2));
}

/** Most coin flips a second the refresh gate allows. */
const COIN_FLIPS_PER_SEC = 1000 / COIN_REFRESH_MS;

/**
 * Expected damage multiplier from the Wager coin over one night. Every crit
 * flips it, at most once per refresh gate; heads pays damage for `payoutMs`
 * and tails cuts it for `penaltyMs`. Only one window is up at a time, so the
 * window's expected multiplier is the heads share times its payout plus the
 * tails share times its cut, blended with the share of the night no window is
 * up. The heads payout and tails cut come from the talent runtime's own coin
 * maths, so the sim and the fight price the same gamble.
 */
function coinMult(power: PlayerPower): number {
  const coin = power.abilities.coin;
  if (!coin) return 1;
  const headsShare =
    Math.min(100, coin.winChancePct + power.abilities.coinBiasPct) / 100;
  const flipsPerSec = Math.min(
    COIN_FLIPS_PER_SEC,
    power.critEventsPerSec * (power.critChancePct / 100),
  );
  if (flipsPerSec <= 0) return 1;
  const windowSec =
    (headsShare * coin.payoutMs + (1 - headsShare) * coin.penaltyMs) / 1000;
  const uptime = Math.min(1, flipsPerSec * windowSec);
  const doubleMult = power.abilities.coinDoubleMult;
  const payout =
    coinHeadsPct(power.critChancePct, power.critDamagePct, doubleMult) / 100;
  const cut =
    coinTailsPct(power.critChancePct, power.critDamagePct, doubleMult) / 100;
  // The House Always Wins hastes the swings that land while heads is up.
  const hastePct = power.abilities.coinHeadsHaste?.attackSpeedPct ?? 0;
  const headsMult = (1 + payout) * (1 + hastePct / 100);
  const up = headsShare * headsMult + (1 - headsShare) * Math.max(0, 1 - cut);
  return 1 + uptime * (up - 1);
}

/** Compare player power and wall HP to a night's enemy totals. */
export function nightPressure(
  power: PlayerPower,
  night: NightDifficulty,
  wallHpMax: number,
  model: PowerModel = DEFAULT_POWER_MODEL,
  boost: ConsumableBoost = NO_BOOST,
): NightPressure {
  const fightSec = night.spawnSpanSec + model.graceSec;
  const requiredDps = night.totalHp / fightSec;
  // Two nights with the same damage total are not the same fight: a melee
  // body has to close and can be blocked, a ranged one shoots over the wall.
  // The night carries its own mix, so the model prices the composition it is
  // actually facing instead of reading a bare total.
  const rangedShare = night.composition?.rangedDamageShare ?? 0;
  const threatDamage = Math.max(
    0,
    night.totalDamage * (1 + model.rangedThreat * rangedShare),
  );
  // The Wager coin pays or cuts a share of the night's damage.
  const coin = coinMult(power);
  const count = Math.max(1, night.enemyCount);
  // Area attacks hit the extra bodies `crowdTargets` credits them, but only
  // for the part of the night that is a crowd. HP sitting in a few elites
  // (`eliteHpShare`, measured from the wave data) is a duel: there is no
  // second body to sweep, so the crowd bonus shrinks (or disappears).
  const crowdScale = 1 - Math.min(1, Math.max(0, night.eliteHpShare ?? 0));
  const crowdAlive = (alive: number) => 1 + (alive - 1) * crowdScale;
  // Stolen Frame throws an ignored hit back at its attacker, scaled by spell
  // power. One hit taken per enemy is the floor, like flat mitigation below.
  const dodge = power.abilities.dodge
    ? Math.min(1, power.abilities.dodge.chancePct / 100)
    : 0;
  const reflectedDps =
    power.abilities.reflectIgnoredHit && dodge > 0
      ? (dodge * threatDamage * model.threatScale * power.spellMult) / fightSec
      : 0;
  // Thorns hit back once per hit taken; the model takes `threatScale` of one
  // hit per enemy over a night, the same count it prices damage with.
  const hitsTaken = count * model.threatScale;
  const thornsDps = (power.gear.thornsFlat * hitsTaken) / fightSec;
  const weaponHit =
    power.weaponDps *
    (power.meleeBest ? model.meleeUptime : model.rangedUptime);
  /** Extra enemies one melee swing catches (0 for ranged). */
  const meleeExtra = (alive: number) =>
    power.meleeBest
      ? Math.max(
          0,
          crowdTargets(
            crowdAlive(alive),
            power.meleeAreaWu2,
            model,
            model.meleePackAreaWu2,
          ) - 1,
        )
      : 0;
  /** Wide-arc stacks a fight holds at `alive` enemies. */
  const arcMult = (extra: number) => {
    const wide = power.abilities.wideArc;
    if (!wide || extra <= 0) return 1;
    const stacks = Math.min(wide.maxStacks, extra);
    return 1 + (wide.pctPerStack * stacks) / 100;
  };
  /** Sweeping Strikes: share of swings that also hit a second enemy. */
  const sweepMult = (extra: number) => {
    const sweep = power.abilities.sweeping;
    if (!sweep || extra <= 0) return 1;
    return 1 + (sweep.chancePct / 100) * Math.min(1, extra);
  };
  const dpsAt = (alive: number) => {
    const extra = meleeExtra(alive);
    // `weaponCrowd` damps the extra enemies a swing kills (knockback scatters
    // packs, fitted to real fights); the talent multipliers below price the
    // crowd the swing still sweeps through.
    const wt = power.meleeBest
      ? (1 + model.weaponCrowd * extra) * arcMult(extra) * sweepMult(extra)
      : 1;
    let spells = 0;
    for (const s of power.spells) {
      spells +=
        spellDpsFor(s, model) *
        crowdTargets(crowdAlive(alive), s.areaWu2, model);
    }
    let bonus = 0;
    for (const b of power.bonusDps) {
      bonus += b.dps * crowdTargets(crowdAlive(alive), b.areaWu2, model);
    }
    // Bombs take spell and bomb gear; Detonate makes one every cooldown worth
    // `multiplier` times its damage, so only the extra share is counted.
    const bombMult = power.bombDamageMult * power.spellMult;
    const bombCount = boost.bombCount ?? 0;
    const perBomb = bombCount > 0 ? boost.bombDamage / bombCount : 0;
    const detonate = power.abilities.empoweredBomb;
    const detonations = detonate
      ? Math.min(bombCount, Math.floor((fightSec * 1000) / detonate.cooldownMs))
      : 0;
    const detonateExtra = detonate
      ? detonations * perBomb * (detonate.multiplier - 1)
      : 0;
    const bombDamage = (boost.bombDamage + detonateExtra) * bombMult;
    const bombArea = Math.PI * (90 * power.bombRadiusMult) ** 2;
    const bombs =
      (bombDamage * crowdTargets(crowdAlive(alive), bombArea, model)) /
      fightSec;
    const structures = (boost.structureDamage ?? 0) / fightSec;
    return {
      wt,
      dps:
        (weaponHit * wt + spells + bonus + bombs) *
          power.critMult *
          coin *
          power.damageVsControlMult *
          power.gear.damageMult +
        reflectedDps +
        thornsDps +
        structures,
    };
  };
  // Fixed point: more enemies alive → area attacks hit more → faster kills
  // → fewer alive. Kill time vs spawn window gives the share alive at once.
  let alive = count;
  let cur = dpsAt(alive);
  for (let i = 0; i < 6; i++) {
    const killSec = night.totalHp / Math.max(1e-6, cur.dps);
    alive = Math.max(1, (count * killSec) / (night.spawnSpanSec + killSec));
    cur = dpsAt(alive);
  }
  const killSec = night.totalHp / Math.max(1e-6, cur.dps);
  // Enemies that die fast hit less often: scale incoming damage by kill time.
  const exposure = (killSec / fightSec) ** model.exposure;
  // Bomb knockback (Fuse Cutter, bomb-knockback gear) pushes the blast's
  // targets back `d` wu; they spend `d / knockbackSpeedWu` seconds walking in
  // again, which is control uptime on top of the bar's slows and stuns.
  const bombControlUptime = Math.min(
    1,
    ((boost.bombKnockbackWu ?? 0) * power.bombKnockbackMult) /
      model.knockbackSpeedWu /
      fightSec,
  );
  const cc = Math.max(
    0,
    1 - model.crowdControl * Math.min(1, power.ccUptime + bombControlUptime),
  );
  // Lifesteal heals a share of weapon damage dealt (all targets) over the
  // fight; low-health talents raise the rate across a typical fight.
  const hangOn = power.abilities.hangOn;
  const lifestealScale = hangOn ? 1 + 0.35 * (hangOn.maxMultiplier - 1) : 1;
  const sustain =
    (power.lifestealPct / 100) *
    lifestealScale *
    weaponHit *
    cur.wt *
    Math.min(killSec, fightSec) *
    model.lifestealUptime;
  // Second Chance / Rewind survive a killing blow: one extra life (Rewind
  // gives back the last seconds of HP), plus the damage Second Chance's short
  // ward absorbs. Both are priced in HP on top of ordinary effective HP.
  const rewindHp = power.abilities.rewind ? power.maxHp : 0;
  const refuse = power.abilities.refuseDeath;
  const incomingPerSec = (threatDamage * model.threatScale) / fightSec;
  const refuseHp = refuse
    ? incomingPerSec * (refuse.wardMs / 1000) +
      (threatDamage * model.threatScale) / count
    : 0;
  // Rally heals a share of max HP each time it is ready over the fight.
  const activeHealHp =
    power.maxHp *
    (power.gear.healPctPerSec / 100) *
    Math.min(killSec, fightSec);
  const ehp =
    power.ehp + boost.healHp + sustain + rewindHp + refuseHp + activeHealHp;
  const ratio = (have: number, need: number) => (need > 0 ? have / need : 10);
  const offenceRatio = ratio(cur.dps, requiredDps);
  // Flat mitigation (Ironclad) comes off each hit after armour. A night lands at
  // least one hit per enemy, so that is the floor this prices; more hits would
  // only make it worth more.
  // Faster movement slips some hits: the same effect as taking less damage
  // (the knob is the share of damage a 100% speed bonus avoids).
  const moveAvoid = 1 + (power.moveSpeedPct / 100) * model.moveSpeedAvoidance;
  // Aegis ignores `charges` hits per cooldown, up to the hits the night lands.
  const landed = (hitsTaken * exposure * cc) / moveAvoid;
  const aegisBlocks =
    power.gear.aegisCharges > 0 && power.gear.aegisCooldownMs > 0
      ? Math.min(
          landed,
          power.gear.aegisCharges *
            (1 +
              (Math.min(killSec, fightSec) * 1000) /
                power.gear.aegisCooldownMs),
        )
      : 0;
  const aegisShare = landed > 0 ? aegisBlocks / landed : 0;
  const incoming =
    ((threatDamage * model.threatScale * exposure * cc) / moveAvoid) *
    (1 - aegisShare);
  const flatSaved = power.flatDamageReduction * count * exposure;
  const defenceRatio = ratio(ehp, Math.max(0, incoming - flatSaved));
  const wallRatio = ratio(
    wallHpMax + (boost.structureWallHp ?? 0),
    night.totalWallDamage * model.threatScale * exposure,
  );
  const powerRatio =
    offenceRatio ** model.offenceWeight *
    defenceRatio ** model.defenceWeight *
    wallRatio ** model.wallWeight;
  return {
    requiredDps,
    effectiveDps: cur.dps,
    alive,
    weaponTargets: cur.wt,
    offenceRatio,
    defenceRatio,
    wallRatio,
    powerRatio,
    threatDamage,
    winChance: winChance(powerRatio, model.steepness),
  };
}

export function winChance(powerRatio: number, steepness: number): number {
  if (powerRatio <= 0) return 0;
  const x = powerRatio ** steepness;
  return x / (1 + x);
}
