import { basePlayerTuning, type PlayerTuning } from "../../config/player";
import { pickAutoCastSpell } from "../../combat/rules/spellAutoCast";
import { DAMAGE_TYPES, type DamageType } from "../../combat/rules/damageTypes";
import { everySpellBar, FILLER_MAX_COOLDOWN_MS } from "./spellBars";
import {
  createDefaultSpellBarSlots,
  spellById,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import {
  spellCastMs,
  spellRequiresStationary,
} from "../../content/spellTargeting";
import {
  applyGearLoadout,
  gearArmourIsAllMail,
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
} from "../../talents/talentAbilities";
import {
  COIN_REFRESH_MS,
  coinHeadsPct,
  coinTailsPct,
} from "../../talents/talentCoin";
import {
  armourReduction,
  effectivePlayerTuning,
  type GearStats,
} from "../../gear/itemStats";
import type { NightDifficulty, SimData } from "./simData";
import type { WallDefensePower } from "./wallDefensePower";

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
   * Share of the auto-cast rotation's spell DPS that lands in a fight.
   * Measured from the fight records, not fitted: the 980-fight sweep recorded
   * 0.028 of the model's spell DPS (median; train nights 0.030, held out
   * 0.026, ranged rows 0.034). The rotation prices every ready spell at its
   * own cast rate, which the fights do not reach.
   */
  spellUptime: number;
  /**
   * Share of fight time a zero-cooldown move-cast filler (shadow bolt) spends
   * casting. Measured on the seed-2 diverse sweep: no-spend cast shadow bolt
   * 56.2 times a fight in 33.4 s at 0.38 s a cast = 0.64 of fight time (all
   * builds 82.6 × 0.38 / 43.7 = 0.72), not the paper 1/castMs = 1.0. Tuned to
   * 0.56 on the seed-2 corpora so ranged builds, which lose weapon uptime
   * here, stay calibrated. Bars without the filler keep full weapon uptime.
   */
  moveFillerCastShare: number;
  /**
   * Share of the auto-cast rotation's spell DPS that lands in a fight on a
   * bar with a move-cast filler. Measured on the seed-2 diverse sweep:
   * recorded spell DPS ÷ (paper spell DPS × crit × gear) is 0.19–0.33 across
   * the eight builds (median about 0.25). Bars without the filler keep
   * `spellUptime` 0.028.
   */
  moveFillerSpellUptime: number;
  /**
   * Cap on lifesteal and spell-vamp sustain for builds with the low-health
   * lifesteal ramp (Undying's hangOn), as a share of the night's damage taken.
   * Recorded healing averages 0.67 of damage taken (301 HP a fight against
   * 446); 0.8 leaves the capped builds calibrated.
   */
  sustainCapShare: number;
  /**
   * Share of single-target weapon DPS that lands over a fight (walking
   * between targets, knockback, kiting), melee and ranged.
   */
  meleeUptime: number;
  rangedUptime: number;
  /**
   * Scale on the paper outgoing damage (weapon, procs, spells and bonus DPS;
   * consumable bombs, thorns, reflected damage and structures stay unscaled)
   * that matches the recorded fights. Measured, not fitted: on the 980-fight
   * replay corpus (10 builds × nights 6–25) summed recorded damage ÷ summed
   * uncalibrated `offenceDps` is 0.912, rounded to 0.91. That ratio is not a
   * constant share across the campaign: it rises from 0.20 on night 6 to 1.05
   * on night 25 (train nights >= 13 0.98, held out nights 6–12 0.35), because
   * paper `offenceDps` is single-target with the default bar's full spell
   * rotation and no crit or gear multipliers, while recorded damage is mostly
   * weapon hits and gains those multipliers and crowd hits late. 0.91 is the
   * pooled figure, dominated by the later fights. The 4-night replay sample
   * (13 fights) is validation only.
   */
  damageCalibration: number;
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
   * Fitted log-odds calibration per night, keyed by night number as a string.
   * Positive means the fights were easier than the power ratios said. A night
   * with no offset uses 0.
   */
  nightOffsets: Record<string, number>;
  /**
   * Fitted log-odds calibration per strategy. Positive means the fights were
   * easier than the power ratios said. A strategy with no offset uses 0, and
   * a bar or school suffix (`balanced/frost`) falls back to its base strategy.
   */
  strategyOffsets: Record<string, number>;
  /**
   * Fitted log-odds steepness per strategy. It multiplies the whole log-odds
   * (the power ratio and the calibration offset) for that strategy. A strategy
   * with no entry uses 1, and a bar or school suffix falls back to its base
   * strategy.
   */
  strategySteepness: Record<string, number>;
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
  /**
   * Share of a full stack buff (Adaptive Armor, Grit) assumed to be up over a
   * fight. A ramp that needs hits is not worth its cap on average.
   */
  talentStackShare: number;
  /**
   * Share of a fight spent below a low-HP threshold (Last Stand,
   * Undying Will). The tree reads these on a curve, not at their cap.
   */
  lowHpShare: number;
  /** Share of a fight the player is unhit long enough for Regenerate. */
  outOfCombatShare: number;
  /** Share of the fight Hold the Line is assumed planted at its cap. */
  holdLineUptime: number;
  /**
   * Share of incoming damage that is an enemy crit's bonus over a plain hit
   * (Stubborn turns a crit back into that plain hit).
   */
  enemyCritDamageShare: number;
  /**
   * Debug / what-if: player spells ignore cooldown in cast-rate math (separate
   * spell cadence from gearing and talents when sweeping balance).
   */
  zeroSpellCooldown: boolean;
};

export const DEFAULT_POWER_MODEL: PowerModel = {
  // Weights and offsets refit 27 Dec 2026 on the all-strategy corpus (1,496
  // valid fights): the 8-build 1,000-fight sweep 51476234240 (996 valid,
  // 24 Dec 2026) plus the 4-caster 500-fight sweep 51941053650 (26 Dec 2026).
  // The wall gate was removed from `combinedPressureRatio`; with night and
  // strategy offsets refitted together at ridge 1 each, the grid picked
  // defenceWeight 2.17 and wallWeight 0.84; offenceWeight stays 1.3. Train
  // log loss fell from 0.352 (old weights and offsets) to 0.304, and 0.316
  // with the gate and 1.86/0.66. The surface is flat around defence 2.0–2.3
  // and wall 0.8–0.9. Full holdout results are in docs/ECONOMY_SIM.md,
  // "Global survival-weight fit and holdout".
  // Earlier fit: 15 Dec 2026 on the 980-fight replay corpus (10 builds × nights 6–25;
  // train nights >= 13 = 630 fights, held out nights 6–12 = 350) after the
  // wall gate and the damage calibration measured on that corpus. Only the
  // three ratio weights were moved: offenceWeight 1.3, defenceWeight 0.2,
  // wallWeight 0.5 (all inside the grid). The fit pins crowdControl at 0:
  // train log loss 0.236, held out 0.450, all 980 fights 0.312 and validation
  // 0.553. The shipped model (crowdControl 0.3) scores train 0.236, held out
  // 0.449, all 980 fights 0.312 (84% predicted vs 90% real, Brier 0.091) and
  // validation 0.552 (88% predicted vs 77% real, Brier 0.186). The 4-night
  // sample (nights 10/12/14/16, 13 fights) is validation only. The rest of the
  // knobs keep the earlier fits. That fit kept the wall gate; it is removed
  // now, so each ratio enters `combinedPressureRatio` with its own exponent
  // and a surplus in one can cover a deficit in another.
  // Previous fit: 14 Dec 2026, 273-fight corpus (5 focus builds + `diverse`,
  // nights 7–20, p10/p50/p90; train nights >= 13 = 156 fights, held out 7–12 =
  // 117): train log loss 0.275 → 0.227, held out 0.626 → 0.581. Full result in
  // docs/sim-baselines/power-model-refit-2026-12-14.json.
  // `crowdControl` stays at 0.3; harness refits pin it at 0
  // (`--fix crowdControl=0`). Knobs on the grid edge read as bounds:
  // `crowdAreaWu2` 640000, `weaponCrowd` 1, `lifestealUptime` 1, `threatScale` 1.
  // `graceSec` stays 5: the 273-fight refit pinned 0 (grid edge); at 0 the economy
  // sim cannot clear the campaign (every strategy exhausts maxAttempts).
  castStillShare: 0.1,
  castMovingShare: 0.25,
  /**
   * Measured, not fitted: the 980-fight sweep recorded a median 0.028 of the
   * rotation's spell DPS (train nights 0.030, held out 0.026, ranged rows
   * 0.034, melee rows 0.028; pooled 0.043). Kept out of `FIT_GRID`, because
   * a fit that is free to move it trades it against the weapon terms instead
   * of pricing the damage the fights show.
   */
  spellUptime: 0.028,
  // Measured on the seed-2 diverse sweep (28 Dec 2026): a bar with the
  // zero-cooldown move-cast filler (shadow bolt) casts it for 0.64 of the
  // fight (no-spend: 56.2 casts × 0.38 s / 33.4 s) and lands about 0.25 of
  // its paper spell DPS. Tuned to 0.56 cast share on the seed-2 corpora so
  // ranged stays calibrated. The cast time takes weapon uptime because the
  // player cannot swing during a cast.
  moveFillerCastShare: 0.56,
  moveFillerSpellUptime: 0.25,
  // Recorded healing averages 0.67 of damage taken (301 HP against 446);
  // capped for the low-health lifesteal ramp (Undying's hangOn).
  sustainCapShare: 0.8,
  meleeUptime: 0.8,
  /**
   * Measured, not fitted: the ranged saves in the 980-fight sweep dealt 0.88
   * of the model's single-target weapon DPS over the fight (median of the
   * train nights). The fit used to pull this to 0 to price those saves' low
   * win rate, which the recorded weapon hits contradict, so it is out of
   * `FIT_GRID`.
   */
  rangedUptime: 0.88,
  // Measured, not fitted: summed recorded damage ÷ summed uncalibrated paper
  // offence DPS is 0.912 on the 980-fight corpus, rounded to 0.91 (see the
  // field comment; the ratio rises with night).
  damageCalibration: 0.91,
  weaponCrowd: 1,
  graceSec: 5,
  threatScale: 1,
  steepness: 1,
  offenceWeight: 1.3,
  defenceWeight: 2.17,
  wallWeight: 0.84,
  // On 31 Dec 2026 all 25 night offsets and all 12 strategy offsets were
  // replaced together by the midpoint between the previous shipped values
  // and a joint fit (night ridge 4, strategy ridge 1), rounded to three
  // decimals. The fit used the 1,492 valid fights of seed2-caster and
  // seed2-diverse (runs 52237468188 and 52237485314); 8 timeouts were
  // excluded. Held-out log loss: 5-fold cross-validation 0.4042 to 0.3818,
  // and 96 fresh fights 0.4673 to 0.4094. The fresh fights reused saved
  // builds. The seed-2 corpus is easier for tank and survivor than the
  // corpus behind their earlier offsets. Frost steepness stays 1.35 and
  // every other strategy stays 1. Details and caveats: docs/ECONOMY_SIM.md,
  // "Halfway joint refit (31 December 2026)".
  //
  // History of the night and strategy offsets: refitted together on the same all-strategy
  // corpus (51476234240 + 51941053650, 1,496 valid fights) after the gate was
  // removed and the weights above were applied, with ridge 1 for nights and
  // for strategies; all 12 strategies carry an offset. The four caster offsets
  // (fire, frost, lightning, spell) were then refitted level-only with ridge 1
  // on the 1,499 fights of the three caster corpora (casterfit, casterhold and
  // seed2-caster) after the move-cast bar budget landed. Destruction,
  // gear-first and walls-first were refitted level-only with ridge 1 on the
  // tuned fit8 + hold8 corpora (1,985 fights) and checked held out on
  // diverse-fresh; no-spend, ranged and kairos keep their earlier offsets.
  // On 31 Dec 2026 the four caster offsets were replaced with the values from
  // #1042: frost-caster -2.622 at its 1.35 steepness, fire-caster -1.707,
  // lightning-caster -2.102 and spell-caster -1.003.
  // Earlier night offsets came from sweep 51476234240 alone; earlier strategy
  // offsets came from sweep 51352990644 and the caster fits. See
  // docs/ECONOMY_SIM.md, "Global survival-weight fit and holdout" and "Night
  // offsets refit (December 2026, nights 1–25)".
  // Other strategies use 0.
  nightOffsets: {
    "1": 0.545,
    "2": 0.455,
    "3": 1.773,
    "4": 1.908,
    "5": 1.362,
    "6": 0.114,
    "7": 1.712,
    "8": -0.247,
    "9": -1.249,
    "10": -0.155,
    "11": -0.722,
    "12": -0.539,
    "13": -0.875,
    "14": -1.065,
    "15": -0.185,
    "16": -0.224,
    "17": -1.206,
    "18": -0.82,
    "19": -0.034,
    "20": -0.05,
    "21": -0.07,
    "22": -0.526,
    "23": -0.839,
    "24": -0.925,
    "25": -0.958,
  },
  strategyOffsets: {
    destruction: -0.217,
    "fire-caster": -1.786,
    "frost-caster": -2.427,
    "gear-first": -0.492,
    kairos: 2.122,
    "lightning-caster": -2.225,
    "no-spend": -0.125,
    ranged: -1.203,
    "spell-caster": -1.444,
    survivor: -0.756,
    tank: -0.288,
    "walls-first": -1.284,
  },
  // The element casters' log-odds read too shallow as a group: their fit and
  // holdout calibration slopes were 1.37 and 1.32, while spell-caster and the
  // 8-build corpora were near 1. Only frost-caster holds up at 1.35 out of
  // sample (seed-2 and pooled caster holdout), so it is the only strategy with
  // a steepness; fire-caster, lightning-caster and the rest use 1.
  strategySteepness: {
    "frost-caster": 1.35,
  },
  crowdAreaWu2: 640000,
  meleePackAreaWu2: 80000,
  exposure: 0.5,
  lifestealUptime: 1,
  crowdControl: 0.3,
  knockbackSpeedWu: 75,
  moveSpeedAvoidance: 0.5,
  nearWallShare: 0.5,
  // Composition is visible to `nightPressure` (the night carries its ranged /
  // siege shares). The 11 Dec 2026 refit on the current waves put −1 on it, the
  // bottom of its signed grid and the opposite sign to the earlier fit: on
  // these fights a night with more ranged bodies reads as easier. Unidentified.
  rangedThreat: 0.75,
  // Survivor pricing. These are read-model assumptions, not measurements:
  // they should be fitted once a tank profile is in the sim's strategies.
  talentStackShare: 0.5,
  lowHpShare: 0.2,
  outOfCombatShare: 0.3,
  holdLineUptime: 0.5,
  enemyCritDamageShare: 0.1,
  zeroSpellCooldown: false,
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
/**
 * One spell's DPS with the still / moving shares applied. The build's own
 * shares go in when the bar sets its own cast time (`playerPower`); every
 * other caller keeps the model's fitted shares.
 */
export const spellDpsFor = (
  s: SpellPower,
  model: PowerModel,
  stillShare = model.castStillShare,
  movingShare = model.castMovingShare,
) => s.mult * (stillShare * s.stillDps + movingShare * s.movingDps);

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
  /**
   * Spell-power multiplier with no spell def (spell power and talent spell
   * damage, times the arcane element): Stolen Frame's reflected hit lands as
   * arcane and takes no bar element or named-spell bonus.
   */
  reflectMult: number;
  /**
   * Multiplier of a bomb blast of each damage type: spell power, the blast
   * bonus and the bomb's own element. A thrown bomb's blast takes its own
   * def (`consumable_<id>`), not the bar's average `spellMult`.
   */
  bombElementMult: Record<DamageType, number>;
  spells: SpellPower[];
  /** Single-target spell DPS at the model's uptimes. */
  spellDps: number;
  /** Still / moving shares this build's own bar casts at (over the model's). */
  castStillShare: number;
  castMovingShare: number;
  /** Share of a fight a zero-cooldown move-cast filler spends casting. */
  fillerCastShare: number;
  /** Share of the paper spell rotation this bar's fights support. */
  spellUptime: number;
  /** Risen allies' single-target DPS (calibrated, crit and rider included). */
  allyDps: number;
  /** Zombie share of `allyDps` (the bodies enemies can target). */
  zombieDps: number;
  /** Wraith share of `allyDps` (Deathless Vow heals off it). */
  wraithDps: number;
  /** weaponDps + spellDps + allyDps (single target, no crowd). */
  offenceDps: number;
  /** Expected crit chance / bonus damage on weapon swings (Combustion excluded). */
  weaponCritChancePct: number;
  weaponCritDamagePct: number;
  weaponCritMult: number;
  /** Expected crit chance / bonus damage on spell casts (Combustion included). */
  spellCritChancePct: number;
  spellCritDamagePct: number;
  spellCritMult: number;
  /**
   * Spell-side crit multiplier — matches `spellCritMult`. Kept for older
   * scoring hooks that read `critMult`.
   */
  critChancePct: number;
  critDamagePct: number;
  critMult: number;
  /** Weapon hits per second at the model's swing cycle. */
  weaponHitsPerSec: number;
  /** Damaging spell casts per second on the bar. */
  spellCastsPerSec: number;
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
  /** maxHp / (1 − reduction), plus the winds' HP and dodge. */
  ehp: number;
  /** HP the threshold heals give back over a night (already inside `ehp`). */
  windHp: number;
  /** Targetable zombies' effective HP (max HP, ally bonuses and armour). */
  allyEhp: number;
  /** Zombies' lifesteal share, in percent (heals the body between hits). */
  zombieLifeStealPct: number;
  /** Ally flat damage reduction (zombies' flat reduction per rank of Bone Wall). */
  allyFlatReduction: number;
  /** Effective spell vamp rate, in percent (gear, Requiem, coin, low HP). */
  spellVampPct: number;
  /** Deathless twin bolts' single-target paper DPS (one bolt per cast). */
  deathlessBoltDps: number;
  /** Incoming-damage multiplier (Deathless Shadowform's damage reduction). */
  incomingMult: number;
  /** Damage of one melee weapon hit, for per-hit procs (Thunderous Rebuke). */
  meleeHitDamage: number;
  /** Every armour slot holds mail (Shieldwall's gate). */
  allMailArmour: boolean;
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
 * Expected Combustion stacks between spell crits: each spell non-crit raises
 * the next hit's chance, so the chance of surviving k non-crits is the product
 * of (1 − chance) at each stack. Stacks sum those survival odds.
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
 * Long Second line stuns (Kairos' Due), a slowing trail (Echo Step) and
 * stronger / longer control (Winds of Change, Time Well).
 */
function crowdControlUptime(
  abilities: TalentAbilities,
  control: { slow: number; stun: number; knockback: number },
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
  zeroSpellCooldown = false,
): Map<SpellId, number> {
  // Memoised: the sim asks for the same bar every night (the spell
  // catalog's def objects are part of the key, so swapping it recomputes).
  const key = `${slots.join(",")}|${cooldownPct}|${moving}|${resetMs}|${zeroSpellCooldown}`;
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
    const cdMs = zeroSpellCooldown
      ? 0
      : def.cooldownMs * (1 - cooldownPct / 100);
    ready.set(pick.spellId, t + cdMs);
    t += Math.max(CAST_GAP_MS, spellCastMs(def) + def.channelMs);
  }
  const rates = new Map<SpellId, number>();
  for (const [id, n] of casts) rates.set(id, n / (ROTATION_MS / 1000));
  rateCache.set(key, { defs, rates });
  return rates;
}

/**
 * Casts per second of every spell on a bar, each at its own cycle: a spell is
 * ready again when its cooldown ends, and its own cast fits that cycle. Auto-
 * cast over one slot would starve the rest of a bar of bolts, but a real bar
 * casts what it holds, so each spell is priced on its own. A stutter pulse
 * frees a spell sooner than its cooldown, never later.
 */
function spellCycleRates(
  bar: readonly SpellId[],
  cooldownPct: number,
  moving: boolean,
  resetMs: number,
  zeroSpellCooldown: boolean,
): Map<SpellId, number> {
  const cut = 1 - Math.min(100, Math.max(0, cooldownPct)) / 100;
  const rates = new Map<SpellId, number>();
  for (const id of bar) {
    const def = spellById(id);
    if (!def) continue;
    const castMs = spellCastMs(def) + def.channelMs;
    const cooldownMs = zeroSpellCooldown ? 0 : def.cooldownMs * cut;
    const freeMs = resetMs > 0 ? Math.min(cooldownMs, resetMs) : cooldownMs;
    const cycleMs = Math.max(castMs, freeMs, 50);
    if (moving && spellRequiresStationary(def)) continue;
    rates.set(id, 1000 / cycleMs);
  }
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

/**
 * Cast share and spell uptime from a zero-cooldown filler that casts while
 * moving (shadow bolt), if the bar has one. It fills the fight's cast time, so
 * the weapon cannot swing during its windup. Fights spend 0.64 of the fight on
 * it (seed-2 no-spend: 56.2 casts × 0.38 s / 33.4 s), not the paper
 * 1/castMs = 1.0; the model tunes that to 0.56.
 */
function moveFillerBudget(
  bar: readonly SpellId[],
  move: ReadonlyMap<SpellId, number>,
  model: PowerModel,
): { fillerCastShare: number; spellUptime: number } {
  const moveFiller = bar.find((id) => {
    const def = spellById(id);
    return (
      def !== undefined &&
      def.cooldownMs <= FILLER_MAX_COOLDOWN_MS &&
      def.castWhileMoving === true &&
      spellCastMs(def) > 0 &&
      spellCastDamage(def) > 0
    );
  });
  const def = moveFiller === undefined ? undefined : spellById(moveFiller);
  if (def === undefined) {
    return { fillerCastShare: 0, spellUptime: model.spellUptime };
  }
  const paperShare = (move.get(def.id) ?? 0) * (spellCastMs(def) / 1000);
  return {
    fillerCastShare: Math.min(1, paperShare) * model.moveFillerCastShare,
    spellUptime: model.moveFillerSpellUptime,
  };
}

function spellBarPower(
  bar: readonly SpellId[],
  still: ReadonlyMap<SpellId, number>,
  move: ReadonlyMap<SpellId, number>,
  controlStill: ReadonlyMap<SpellId, number>,
  controlMove: ReadonlyMap<SpellId, number>,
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
    // Rates are casts per second; the still / moving shares apply once, in
    // `spellDpsFor`. Control keeps the slot-priority rotation: holding enemies
    // back is about the casts the fight leaves, not the bar's own cycles.
    const controlRate =
      model.castStillShare * (controlStill.get(id) ?? 0) +
      model.castMovingShare * (controlMove.get(id) ?? 0);
    const hit = def.onHit;
    if (hit) {
      const slowPct = hit.slowPct ?? 0;
      slow +=
        controlRate *
        ((hit.slowMs ?? 0) / 1000) *
        (slowPct <= 1 ? slowPct : slowPct / 100);
      stun += controlRate * (((hit.stunMs ?? 0) + (hit.rootMs ?? 0)) / 1000);
    }
    knockback += controlRate * blastKnockbackUptime(def, model);
    // Kindling raises only the burn part of a cast.
    const dot = ((hit?.dotDps ?? 0) * (hit?.dotMs ?? 0)) / 1000;
    const dmg = spellCastDamage(def) + dot * (dotMult - 1);
    if (dmg <= 0) continue;
    const frostAreaMult =
      def.damageType === "frost" ? controlRadiusMult ** 2 : 1;
    spells.push({
      id: def.id,
      stillDps: dmg * (still.get(id) ?? 0),
      movingDps: dmg * (move.get(id) ?? 0),
      areaWu2: spellAreaWu2(def) * frostAreaMult,
      mult: spellHitMult(def),
    });
  }
  return { spells, slow, stun, knockback };
}

/**
 * Expected crit chance and crit damage for a build, plus Sharp Edge's flat
 * weapon DPS. Combustion banks one stack per spell hit that did not crit (expected
 * (1 − c) / c); Oddsmaker rolls twice, so chance becomes 1 − (1 − c)² and its
 * double-crit bonus is priced as extra crit damage. All In's ramp is priced at
 * a quarter of its cap: half the fight below 50% HP, times the half of the cap
 * the ramp averages inside that zone. Like the other low-HP reads this is an
 * assumption, not a fit.
 */
function critProfile(
  abilities: TalentAbilities,
  baseChancePct: number,
  baseDamagePct: number,
  ccUptime: number,
  weaponCycleSec: number,
  applyCombustion: boolean,
): { chancePct: number; damagePct: number; weaponFlatDps: number } {
  const critBase = Math.min(100, Math.max(0, baseChancePct));
  const combustion =
    applyCombustion && abilities.combustion ? abilities.combustion : null;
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
 * On-crit bonus damage, priced with the gear that boosts it: Ignite burns for
 * a share of the spell hit every second until the target dies, and Powder
 * Keg's blast is fire and a blast, so it takes spell, fire and bomb gear.
 */
function critBonusDps(opts: {
  ignite: { pctPerSec: number } | null | undefined;
  keg: { damage: number; radiusWu: number } | null | undefined;
  spellCritChancePct: number;
  spellCritsPerSec: number;
  /** Average spell hit (crit and gear included), for a share-of-hit burn. */
  spellHitDamage: number;
  dotMult: number;
  bombDamageMult: number;
  bombRadiusMult: number;
}): Array<{ dps: number; areaWu2: number }> {
  const { ignite, keg } = opts;
  const out: Array<{ dps: number; areaWu2: number }> = [];
  const spellCritRate = Math.min(1, Math.max(0, opts.spellCritChancePct / 100));
  // Ignite never lapses once a spell crit lands, so it reads as full uptime
  // whenever the cast bar can roll a crit.
  const igniteUptime = spellCritRate > 0 && opts.spellCritsPerSec > 0 ? 1 : 0;
  const igniteDps = ignite
    ? opts.spellHitDamage *
      (ignite.pctPerSec / 100) *
      opts.dotMult *
      igniteUptime
    : 0;
  if (igniteDps > 0) out.push({ dps: igniteDps, areaWu2: 0 });
  if (!keg) return out;
  const kegMult =
    gearSpellDamageMult({ id: "powder_keg", mechanicType: "blast" }) *
    gearDamageTypeMult("fire", "talent");
  const kegDps =
    opts.spellCritsPerSec *
    spellCritRate *
    keg.damage *
    kegMult *
    opts.bombDamageMult;
  if (kegDps > 0) {
    out.push({
      dps: kegDps,
      areaWu2: Math.PI * (keg.radiusWu * opts.bombRadiusMult) ** 2,
    });
  }
  return out;
}

/**
 * Every heal the player receives is multiplied by Iron Stomach, so this is the
 * one place the Survivor pricing reads it.
 */
function healReceivedMult(abilities: TalentAbilities): number {
  return 1 + (abilities.healingReceived?.pct ?? 0) / 100;
}

/** Live armour the Survivor talents add on top of the gear total. */
function survivorArmour(
  abilities: TalentAbilities,
  weaponSlashes: boolean,
  model: PowerModel,
): number {
  const stacks = abilities.armourStacks;
  const slashing = abilities.slashingArmour;
  // Adaptive Armor's stacks are priced at the share of a fight they are up.
  const stackArmour = stacks
    ? stacks.armourPerRank * stacks.maxStacks * model.talentStackShare
    : 0;
  const slashArmour = slashing && weaponSlashes ? slashing.armour : 0;
  return stackArmour + slashArmour;
}

/**
 * Flat reduction the Survivor talents add after gear: hits taken (Grit),
 * planted time (Hold the Line) and low health (All In, Last Stand), each at
 * the share of a fight the model assumes it holds.
 */
function survivorFlatReduction(
  abilities: TalentAbilities,
  model: PowerModel,
): number {
  const grit = abilities.gritStacks;
  const hold = abilities.holdTheLine;
  const low = abilities.lowHpReduction;
  const cornered = abilities.cornered;
  return (
    (grit ? grit.perStack * grit.maxStacks * model.talentStackShare : 0) +
    (hold ? hold.maxSteps * model.holdLineUptime : 0) +
    (low ? low.maxBonus * model.lowHpShare : 0) +
    (cornered ? cornered.flatReduction * model.lowHpShare : 0)
  );
}

/** HP the threshold heals give back over a night, Iron Stomach included. */
function survivorWindHp(maxHp: number, abilities: TalentAbilities): number {
  const healPct = abilities.windHeals.reduce((sum, w) => sum + w.healPct, 0);
  return (maxHp * healPct * healReceivedMult(abilities)) / 100;
}

/** All-damage multiplier from low-health talents (Last Stand). */
function survivorOffenceMult(
  abilities: TalentAbilities,
  model: PowerModel,
): number {
  const cornered = abilities.cornered;
  return cornered ? 1 + (cornered.damagePct / 100) * model.lowHpShare : 1;
}

/**
 * Heals a night pays in effective HP: Regenerate's out-of-combat ticks plus
 * Nine Lives' hit buffer (the arming hit and the hits it ignores).
 */
function survivorHealHp(args: {
  power: PlayerPower;
  killSec: number;
  fightSec: number;
  count: number;
  threatDamage: number;
  model: PowerModel;
}): number {
  const { power, killSec, fightSec, count, threatDamage, model } = args;
  const mult = healReceivedMult(power.abilities);
  const uptime = Math.min(killSec, fightSec);
  const regen = power.abilities.outOfCombatRegen;
  const regenHp = regen
    ? power.maxHp *
      (regen.hpPctPerSec / 100) *
      uptime *
      model.outOfCombatShare *
      mult
    : 0;
  const lives = power.abilities.nineLives;
  const averageHit = (threatDamage * model.threatScale) / count;
  const livesHp = lives ? (1 + lives.hits) * averageHit : 0;
  return regenHp + livesHp;
}

/** DPS Thunderous Rebuke adds: one shockwave per `hits` the night lands. */
function rebukeDps(
  power: PlayerPower,
  landed: number,
  alive: number,
  crowdScale: number,
  fightSec: number,
  model: PowerModel,
): number {
  const rebuke = power.abilities.thunderousRebuke;
  if (!rebuke || landed <= 0) return 0;
  const perWave =
    (power.meleeHitDamage * rebuke.weaponDamagePct) / 100 +
    (power.maxHp * rebuke.maxHpPct) / 100;
  const area = Math.PI * rebuke.radiusWu ** 2;
  const bodies = 1 + (alive - 1) * crowdScale;
  return (
    ((landed / rebuke.hits) * perWave * crowdTargets(bodies, area, model)) /
    fightSec
  );
}

/** Incoming-damage multiplier: Stubborn's crit suppression and Shieldwall. */
function survivorIncomingMult(
  power: PlayerPower,
  rangedShare: number,
  model: PowerModel,
): number {
  const crit = power.abilities.critIgnore;
  const critMult = crit
    ? 1 - (crit.chancePct / 100) * model.enemyCritDamageShare
    : 1;
  const guard = power.abilities.mailRangedGuard;
  const guardShare =
    guard && power.allMailArmour
      ? Math.min(1, Math.max(0, (rangedShare * guard.reductionPct) / 100))
      : 0;
  return critMult * (1 - guardShare);
}

/** Chorus Master: player attack speed from each living ally. */
function chorusSpeedPct(abilities: TalentAbilities, allyCount: number): number {
  return abilities.chorusSpeed
    ? abilities.chorusSpeed.pctPerAlly * allyCount
    : 0;
}

/** Choir Initiate and Undying: max HP added per initial summon. */
function summonHpBonus(
  t: PlayerTuning,
  abilities: TalentAbilities,
  allyCount: number,
): number {
  return (
    (abilities.summonMaxHp +
      (t.maxHp * (abilities.summonedMaxHp?.pctPerAlly ?? 0)) / 100) *
    allyCount
  );
}

type AllyKindPower = {
  dps: number;
  hitRate: number;
  lifeStealPct: number;
};

/**
 * Paper DPS, hit rate and lifesteal of one risen ally kind, using the game's
 * `DefenseAllies.specFor` stat inheritance: zombies take half the player's
 * weapon stats, wraiths take them whole, both scale their own attack speed and
 * crit, and every hit is a single-target melee swing. `dps` carries the
 * model's damage calibration (it is recorded as weapon damage in fights).
 */
function allyKindPower(
  share: number,
  count: number,
  tMelee: PlayerTuning,
  stats: GearStats,
  abilities: TalentAbilities,
  model: PowerModel,
  lifeStealExtraPct: number,
): AllyKindPower {
  const speedMult =
    1 +
    (share * stats.flat.attackSpeedPct + stats.flat.allyAttackSpeedPct) / 100;
  const cycle = cycleSec(
    tMelee.meleeWindupMs / speedMult,
    tMelee.meleeActiveMs,
    tMelee.meleeRecoveryMs / speedMult,
  );
  const hit =
    tMelee.meleeDamage *
    share *
    (1 + (share * stats.flat.damagePct) / 100) *
    (1 + stats.flat.allyDamagePct / 100);
  const critChance = Math.min(
    100,
    Math.max(
      0,
      share * tMelee.critChancePct + (abilities.allyCrit?.chancePct ?? 0),
    ),
  );
  const critDamage = Math.max(
    0,
    share * tMelee.critDamagePct + (abilities.allyCrit?.damagePct ?? 0),
  );
  const critMult = 1 + (critChance / 100) * (critDamage / 100);
  const rider = 1 + Math.max(0, stats.flat.allyFrostRiderPct) / 100;
  return {
    dps:
      ((hit * critMult * rider) / cycle) *
      Math.max(0, model.damageCalibration) *
      count,
    hitRate: count / cycle,
    lifeStealPct:
      share * stats.flat.lifestealPct +
      stats.flat.allyLifeStealPct +
      lifeStealExtraPct,
  };
}

type AllyPower = {
  dps: number;
  zombieDps: number;
  wraithDps: number;
  zombieHitRate: number;
  wraithHitRate: number;
  zombieEhp: number;
  zombieLifeStealPct: number;
};

/** Bone Choir's risen roster: per-kind damage, hit rate and zombie body HP. */
function allyPower(
  t: PlayerTuning,
  tMelee: PlayerTuning,
  stats: GearStats,
  abilities: TalentAbilities,
  catalog: GearCatalog,
  armourNight: number,
  model: PowerModel,
): AllyPower {
  const zombie = allyKindPower(
    0.5,
    abilities.zombies,
    tMelee,
    stats,
    abilities,
    model,
    0,
  );
  const wraith = allyKindPower(
    1,
    abilities.wraiths,
    tMelee,
    stats,
    abilities,
    model,
    abilities.wraithLifeStealPct,
  );
  // HP and armour are snapshotted at summon, before Choir Initiate's bonus.
  const zombieMaxHp = Math.max(
    1,
    Math.round(t.maxHp * 0.5 * (1 + stats.flat.allyMaxHpPct / 100)),
  );
  const zombieArmour = Math.max(
    0,
    (stats.flat.armour * 0.5 + stats.flat.allyArmour) *
      (1 + stats.flat.allyArmourPct / 100),
  );
  return {
    dps: zombie.dps + wraith.dps,
    zombieDps: zombie.dps,
    wraithDps: wraith.dps,
    zombieHitRate: zombie.hitRate,
    wraithHitRate: wraith.hitRate,
    zombieEhp:
      (abilities.zombies * zombieMaxHp) /
      (1 - armourReduction(catalog, zombieArmour, armourNight)),
    zombieLifeStealPct: zombie.lifeStealPct,
  };
}

/** Effective spell vamp: gear/talent stats, Requiem, coin heads and low HP. */
function talentSpellVampPct(
  abilities: TalentAbilities,
  gearVampPct: number,
  zombieHitRate: number,
  wraithHitRate: number,
  coinHeadsUptime: number,
): number {
  let pct = gearVampPct;
  const requiem = abilities.allySpellVamp;
  if (requiem) {
    const window = requiem.ms / 1000;
    pct +=
      requiem.pct *
      (Math.min(abilities.zombies, zombieHitRate * window) +
        Math.min(abilities.wraiths, wraithHitRate * window));
  }
  pct += abilities.coinHeadsSpellVampPct * coinHeadsUptime;
  const low = abilities.lowHpSpellVamp;
  // Low-HP ramp: average half its cap over the low-HP share of the fight.
  if (low) pct += low.maxPct * (low.fromHpPct / 100) * 0.5;
  return pct;
}

type DeathlessState = {
  uptime: number;
  shadowDamagePct: number;
  boltPowerPct: number;
  moveSpeedMult: number;
  incomingMult: number;
};

const NO_DEATHLESS: DeathlessState = {
  uptime: 0,
  shadowDamagePct: 0,
  boltPowerPct: 0,
  moveSpeedMult: 1,
  incomingMult: 1,
};

/** Deathless's Shadowform window: only while shadowform is on the bar. */
function deathlessState(
  abilities: TalentAbilities,
  bar: readonly SpellId[],
): DeathlessState {
  const deathless = abilities.deathlessShadowform;
  if (!deathless || !bar.includes("shadowform")) return NO_DEATHLESS;
  const def = spellById("shadowform")!;
  const uptime = Math.min(1, deathless.durationMs / def.cooldownMs);
  return {
    uptime,
    shadowDamagePct: deathless.shadowDamagePct,
    boltPowerPct: deathless.boltPowerPct,
    moveSpeedMult:
      1 +
      (def.shadowformMoveSpeedMult! * (1 + deathless.moveSpeedPct / 100) - 1) *
        uptime,
    incomingMult: 1 - (1 - def.shadowformDamageTakenMult!) * uptime,
  };
}

/** Spell multiplier from Necrotic Bloom's frost rider and Deathless's shadow bonus. */
function spellTalentMult(
  def: SpellDefinition,
  abilities: TalentAbilities,
  deathless: DeathlessState,
): number {
  const frostRider =
    def.damageType === "frost"
      ? (abilities.frostShadowRiderPct / 100) *
        gearDamageTypeMult("shadow", "spell")
      : 0;
  const shadowBonus =
    def.damageType === "shadow"
      ? (deathless.shadowDamagePct / 100) * deathless.uptime
      : 0;
  return (1 + frostRider) * (1 + shadowBonus);
}

/** Paper DPS of the one fireball Deathless adds to every damaging cast. */
function boltPowerDps(
  spells: readonly SpellPower[],
  deathless: DeathlessState,
  still: ReadonlyMap<SpellId, number>,
  move: ReadonlyMap<SpellId, number>,
  stillShare: number,
  movingShare: number,
  model: PowerModel,
): number {
  let dps = 0;
  for (const s of spells) {
    const def = spellById(s.id as SpellId)!;
    const rate =
      stillShare * still.get(def.id)! + movingShare * (move.get(def.id) ?? 0);
    dps += def.baseDamage! * s.mult * rate * (deathless.boltPowerPct / 100);
  }
  return dps * Math.max(0, model.damageCalibration);
}

/** Frost casts per second that open Cold Hands' ally-slow window. */
function frostCastRate(
  controlStill: ReadonlyMap<SpellId, number>,
  controlMove: ReadonlyMap<SpellId, number>,
  model: PowerModel,
): number {
  let rate = 0;
  for (const [id, stillRate] of controlStill) {
    const def = spellById(id)!;
    if (def.damageType !== "frost") continue;
    rate +=
      model.castStillShare * stillRate +
      model.castMovingShare * (controlMove.get(id) ?? 0);
  }
  return rate;
}

/** Slow uptime from Cold Hands' window and Grave Hour's ally aura. */
function allyControlUptime(
  abilities: TalentAbilities,
  allyCount: number,
  hitRate: number,
  frostRate: number,
  model: PowerModel,
): number {
  const slow = abilities.allyOnHitSlow;
  const onHit = slow
    ? Math.min(1, frostRate * (slow.windowMs / 1000)) *
      Math.min(1, hitRate * model.meleeUptime * (slow.ms / 1000)) *
      (slow.slowPct / 100)
    : 0;
  const aura = abilities.allySlowAura;
  const auraSlow = aura ? (aura.slowPct / 100) * Math.min(1, allyCount) : 0;
  return Math.min(1, onHit + auraSlow);
}

/** Effective spell vamp for a built power, including the coin's heads uptime. */
function spellVampRate(
  power: PlayerPower,
  abilities: TalentAbilities,
  gearVampPct: number,
  ally: AllyPower,
): number {
  const coinHeads = coinHeadsState(power);
  return talentSpellVampPct(
    abilities,
    gearVampPct,
    ally.zombieHitRate,
    ally.wraithHitRate,
    coinHeads ? coinHeads.headsShare * coinHeads.uptime : 0,
  );
}

/** Lifesteal plus spell vamp and Deathless Vow's wraith heal, in HP. */
function sustainHp(args: {
  power: PlayerPower;
  weaponHit: number;
  wt: number;
  magicDps: number;
  killSec: number;
  fightSec: number;
  lifestealScale: number;
  healingMult: number;
  model: PowerModel;
}): number {
  const {
    power,
    weaponHit,
    wt,
    magicDps,
    killSec,
    fightSec,
    lifestealScale,
    healingMult,
    model,
  } = args;
  const uptime = Math.min(killSec, fightSec);
  const lifeUptime = model.lifestealUptime;
  const weaponHeal =
    (power.lifestealPct / 100) *
    lifestealScale *
    weaponHit *
    wt *
    uptime *
    lifeUptime *
    healingMult;
  const spellHeal =
    (power.spellVampPct / 100) * magicDps * uptime * lifeUptime * healingMult;
  const allyHeal =
    (power.abilities.allyDamageHealPct / 100) *
    power.wraithDps *
    model.meleeUptime *
    uptime *
    lifeUptime *
    healingMult;
  return weaponHeal + spellHeal + allyHeal;
}

/** Grave Pact: an ally death's heal and the incoming-damage window. */
function gravePactNight(
  power: PlayerPower,
  fightSec: number,
  healingMult: number,
): { healHp: number; incomingMult: number } {
  const grave = power.abilities.gravePact;
  if (!grave) return { healHp: 0, incomingMult: 1 };
  const allies = Math.min(1, power.abilities.zombies + power.abilities.wraiths);
  const windowShare = Math.min(1, grave.ms / 1000 / fightSec);
  return {
    healHp: power.maxHp * (grave.healPct / 100) * allies * healingMult,
    incomingMult: 1 - (1 - grave.damageTakenMult) * windowShare * allies,
  };
}

/** Additional effective HP from zombie bodies, their lifesteal and flat cut. */
function allyNightSupport(
  power: PlayerPower,
  killSec: number,
  fightSec: number,
  count: number,
  exposure: number,
  model: PowerModel,
): number {
  const uptime = Math.min(killSec, fightSec);
  const lifeSteal =
    power.zombieDps *
    (power.zombieLifeStealPct / 100) *
    model.meleeUptime *
    uptime *
    model.lifestealUptime;
  const flat =
    power.allyFlatReduction *
    Math.min(1, power.abilities.zombies) *
    count *
    exposure;
  // Bone Wall: each risen ally can leave one wall. The wall only stands for a
  // few seconds, so credit the share of a fight it lasts, capped at half.
  const wall = power.abilities.boneWall;
  const walls =
    wall && fightSec > 0
      ? (power.abilities.zombies + power.abilities.wraiths) *
        wall.hp *
        Math.min(0.5, (2 * wall.ms) / 1000 / fightSec)
      : 0;
  return power.allyEhp + lifeSteal + flat + walls;
}

export function playerPower(
  catalog: GearCatalog,
  gear: SaveGear,
  model: PowerModel = DEFAULT_POWER_MODEL,
  bonus?: StatBonus,
  abilities: TalentAbilities = emptyAbilities(),
  /** Spells on the bar (default: the starting bar). */
  slots: readonly SpellId[] = createDefaultSpellBarSlots(),
  armourNight = 1,
): PlayerPower {
  const stats = applyGearLoadout(gear, catalog, bonus, armourNight);
  const allMailArmour = gearArmourIsAllMail();
  const gm = gearMechanicPower(stats.mechanics, stats.actives, model);
  const allyCount = abilities.zombies + abilities.wraiths;
  const chorusPct = chorusSpeedPct(abilities, allyCount);
  const { flurryPct, momentumPct } = stackSpeedPcts(abilities, gm);
  const withStacks = (extraPct: number) => {
    const total = extraPct + momentumPct + chorusPct;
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
  // Last Stand's condition pays every damage source; Undying Will pays melee
  // swings only, so it stays out of `meleeHitDamage` (per-hit procs such as
  // Thunderous Rebuke read that).
  const offenceMult = survivorOffenceMult(abilities, model);
  const lowMeleeMult = abilities.lowHpMeleeDamage
    ? 1 + (abilities.lowHpMeleeDamage.maxBonusPct * model.lowHpShare) / 100
    : 1;
  // Calibrate outgoing damage to what the fights record (`damageCalibration`).
  const dmg = Math.max(0, model.damageCalibration);
  const meleeHitDamage = t.meleeDamage * offenceMult * dmg;
  const meleeDps =
    (meleeHitDamage * lowMeleeMult * heavyBlowMult * meleeTypeMult) /
    meleeCycle;
  const rangedDps =
    (t.rangedDamage * offenceMult * rangedTypeMult * dmg) / rangedCycle;
  const meleeBest = meleeDps >= rangedDps;
  const hitsPerSec = 1 / (meleeBest ? meleeCycle : rangedCycle);
  const procs = expectedProcs(stats, hitsPerSec);
  procs.dps *= dmg;
  let weaponDps = Math.max(meleeDps, rangedDps) + procs.dps;
  // Global cooldown reduction casts the bar proportionally more often.
  const cdCap = catalog.statCaps.spellCooldownPct ?? 100;
  const cdPct = Math.min(cdCap, Math.max(0, stats.flat.cooldownPct));
  // Price the save's own bar: every damaging spell on it, not the one filler
  // the bot's pick happens to reach.
  const bar = everySpellBar(slots);
  // Stutter: every cooldown (spell, gear active, bomb, potion) clears on the
  // pulse. Only the spell part changes this model's DPS; the bar replay lets
  // the pulse free the long cooldowns instead of waiting them out.
  const resetMs = abilities.cooldownReset?.cooldownMs ?? 0;
  const zeroCd = model.zeroSpellCooldown;
  const still = spellCycleRates(bar, cdPct, false, resetMs, zeroCd);
  const move = spellCycleRates(bar, cdPct, true, resetMs, zeroCd);
  const { fillerCastShare, spellUptime } = moveFillerBudget(bar, move, model);
  // The bar casts in the time its own rotation takes: four bolts at 0.4 s a
  // cast keep the player busy nearly every second. The fitted shares stay as
  // a floor, since they also carry the moving the fight forces on the player.
  const castShare = (
    rates: ReadonlyMap<SpellId, number>,
    floor: number,
  ): number => {
    let busy = 0;
    for (const [id, rate] of rates) {
      const def = spellById(id);
      if (def) busy += rate * ((spellCastMs(def) + def.channelMs) / 1000);
    }
    return Math.min(1, Math.max(floor, busy));
  };
  const stillShare = castShare(still, model.castStillShare);
  const movingShare = castShare(move, model.castMovingShare);
  // Spell-borne control counts too: a frost bar's slows, roots and stuns are
  // a slow/stun source for Winds of Change and Time Well.
  const controlStill = autoCastRates(bar, cdPct, false, resetMs, zeroCd);
  const controlMove = autoCastRates(bar, cdPct, true, resetMs, zeroCd);
  const controlRadiusMult = abilities.slowStrength
    ? 1 + abilities.slowStrength.aoeRadiusPct / 100
    : 1;
  const dotMult = 1 + Math.max(0, stats.flat.dotDamagePct) / 100;
  const barPower = spellBarPower(
    bar,
    still,
    move,
    controlStill,
    controlMove,
    model,
    controlRadiusMult,
    dotMult,
  );
  const deathless = deathlessState(abilities, bar);
  const spells = barPower.spells.map((s) => ({
    ...s,
    mult:
      s.mult *
      spellTalentMult(spellById(s.id as SpellId)!, abilities, deathless),
  }));
  const deathlessBolt = boltPowerDps(
    spells,
    deathless,
    still,
    move,
    stillShare,
    movingShare,
    model,
  );
  const ally = allyPower(
    t,
    tMelee,
    stats,
    abilities,
    catalog,
    armourNight,
    model,
  );
  const allySlow = allyControlUptime(
    abilities,
    allyCount,
    ally.zombieHitRate + ally.wraithHitRate,
    frostCastRate(controlStill, controlMove, model),
    model,
  );
  const spellMult = spells.length
    ? spells.reduce((a, s) => a + s.mult, 0) / spells.length
    : 1;
  const reflectMult =
    gearSpellDamageMult() * gearDamageTypeMult("arcane", "spell");
  const bombElementMult = Object.fromEntries(
    DAMAGE_TYPES.map((type) => [
      type,
      gearSpellDamageMult({ id: "", mechanicType: "blast", damageType: type }) *
        gearDamageTypeMult(type, "spell"),
    ]),
  ) as Record<DamageType, number>;
  // Spell echo: a share of casts resolves twice at reduced power.
  const echoMult = spellEchoMult(abilities, gm.echo);
  // Static Charge ramps spell damage while standing still; the model's still
  // share is the standing time it can count on.
  const stillCharge = abilities.stillness;
  const stillnessMult = stillCharge
    ? 1 + (stillCharge.maxSpellDamagePct / 100) * stillShare
    : 1;
  const spellDps =
    spells.reduce(
      (a, s) => a + spellDpsFor(s, model, stillShare, movingShare),
      0,
    ) *
    echoMult *
    stillnessMult *
    offenceMult *
    dmg;
  // Adaptive Armor's stacks and Bulwark Stance's slashing armour land as live
  // armour on top of the gear total; the stacks are priced at their average.
  const weaponSlashes = gearWeaponDamageType("melee") === "slashing";
  const talentArmour = survivorArmour(abilities, weaponSlashes, model);
  const damageReduction = armourReduction(
    catalog,
    stats.flat.armour + talentArmour,
    armourNight,
  );
  // A dodged hit deals nothing, so it multiplies effective HP. Reflection of
  // that hit needs the night's damage, so it is priced in `nightPressure`.
  const dodgePct = abilities.dodge
    ? Math.min(100, Math.max(0, abilities.dodge.chancePct))
    : 0;
  // Choir Initiate and Undying add max HP per summon, counted at the roster's
  // starting summons (a revived zombie is a manual HUD press, not priced).
  const maxHp = t.maxHp + summonHpBonus(t, abilities, allyCount);
  // Every wind pays its share of max HP once a night, Iron Stomach included.
  const windHp = survivorWindHp(maxHp, abilities);
  const ehp = (maxHp + windHp) / (1 - damageReduction) / (1 - dodgePct / 100);
  // Still Field multiplies flat mitigation while the player has stood still;
  // the model's still share is the standing time it can count on.
  const stillField = abilities.stillField;
  // Survivor's flat reduction arrives from hits taken, planted time and low
  // health; the helper prices each at its assumed share of a fight.
  const talentFlat = survivorFlatReduction(abilities, model);
  const flatDamageReduction =
    stats.flat.flatDamageReduction *
      (stillField
        ? 1 + (stillField.multiplier - 1) * model.castStillShare
        : 1) +
    talentFlat;
  const ccUptime = crowdControlUptime(
    abilities,
    {
      slow: procs.slow + barPower.slow + allySlow,
      stun: procs.stun + barPower.stun,
      knockback: barPower.knockback,
    },
    model,
  );
  const weaponCycle = meleeBest ? meleeCycle : rangedCycle;
  const weaponCrit = critProfile(
    abilities,
    t.critChancePct,
    t.critDamagePct,
    ccUptime,
    weaponCycle,
    false,
  );
  const spellCrit = critProfile(
    abilities,
    t.critChancePct,
    t.critDamagePct,
    ccUptime,
    weaponCycle,
    true,
  );
  const weaponCritChancePct = weaponCrit.chancePct;
  const weaponCritDamagePct = weaponCrit.damagePct;
  const spellCritChancePct = spellCrit.chancePct;
  const spellCritDamagePct = spellCrit.damagePct;
  // Sharp Edge's flat weapon DPS is weapon damage too, so it takes the same
  // calibration as the weapon and proc DPS above.
  weaponDps += weaponCrit.weaponFlatDps * dmg;
  const weaponCritMult =
    1 + (weaponCritChancePct / 100) * (weaponCritDamagePct / 100);
  const spellCritMult =
    1 + (spellCritChancePct / 100) * (spellCritDamagePct / 100);
  const critChancePct = spellCritChancePct;
  const critDamagePct = spellCritDamagePct;
  const critMult = spellCritMult;
  const bombDamageMult = 1 + Math.max(0, stats.flat.bombDamagePct) / 100;
  const bombRadiusMult = 1 + Math.max(0, stats.flat.bombRadiusPct) / 100;
  const bombKnockbackMult = 1 + Math.max(0, stats.flat.bombKnockbackPct) / 100;
  // Casts per second of the damaging bar (each cast rolls a crit per target).
  let spellCastsPerSec = 0;
  for (const s of spells) {
    spellCastsPerSec +=
      stillShare * (still.get(s.id as SpellId) ?? 0) +
      movingShare * (move.get(s.id as SpellId) ?? 0);
  }
  const weaponHitsPerSec = hitsPerSec;
  const critEventsPerSec = weaponHitsPerSec + spellCastsPerSec;
  const bonusDps = critBonusDps({
    ignite: abilities.spellCritBurn,
    keg: abilities.powderKeg,
    spellCritChancePct,
    spellCritsPerSec: spellCastsPerSec,
    spellHitDamage: spellCastsPerSec > 0 ? spellDps / spellCastsPerSec : 0,
    dotMult,
    bombDamageMult,
    bombRadiusMult,
  }).map((b) => ({ ...b, dps: b.dps * dmg }));
  // Sands of Time ramps while moving; a fight averages 60% of its cap (the
  // same share Flurry is priced at). Drift and Footwork are flat stats.
  const moveSpeedPct =
    stats.flat.moveSpeedPct +
    (abilities.movingSpeed ? abilities.movingSpeed.maxPct * 0.6 : 0) +
    (deathless.moveSpeedMult - 1) * 100;
  const power: PlayerPower = {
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
    reflectMult,
    bombElementMult,
    spells,
    spellDps,
    castStillShare: stillShare,
    castMovingShare: movingShare,
    fillerCastShare,
    spellUptime,
    allyDps: ally.dps,
    zombieDps: ally.zombieDps,
    wraithDps: ally.wraithDps,
    offenceDps: weaponDps + spellDps + ally.dps,
    weaponCritChancePct,
    weaponCritDamagePct,
    weaponCritMult,
    spellCritChancePct,
    spellCritDamagePct,
    spellCritMult,
    critChancePct,
    critDamagePct,
    critMult,
    weaponHitsPerSec,
    spellCastsPerSec,
    critEventsPerSec,
    bombDamageMult,
    bombRadiusMult,
    bombKnockbackMult,
    damageVsControlMult: 1 + (abilities.damageVsControlPct / 100) * ccUptime,
    bonusDps,
    maxHp,
    armour: stats.flat.armour + talentArmour,
    damageReduction,
    ehp,
    windHp,
    allyEhp: ally.zombieEhp,
    zombieLifeStealPct: ally.zombieLifeStealPct,
    allyFlatReduction: stats.flat.allyFlatReduction,
    spellVampPct: 0,
    deathlessBoltDps: deathlessBolt,
    incomingMult: deathless.incomingMult,
    meleeHitDamage,
    allMailArmour,
    // Stacks of the weapon this build actually swings (flurry is melee only).
    attackSpeedPct:
      stats.flat.attackSpeedPct +
      momentumPct +
      chorusPct +
      (meleeBest ? flurryPct : 0),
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
  power.spellVampPct = spellVampRate(
    power,
    abilities,
    stats.flat.spellVampPct,
    ally,
  );
  return power;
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

/** One carried bomb kind's blast: raw damage, its element and its radius. */
export type CarriedBomb = {
  damage: number;
  damageType: DamageType;
  radiusWu: number;
};

/** Extra power from consumables spent on a night. */
export type ConsumableBoost = {
  healHp: number;
  bombDamage: number;
  /** Carried bombs by kind, for pricing each off its own blast and radius. */
  bombs?: CarriedBomb[];
  /** Bombs carried (Detonate only pays on these). */
  bombCount?: number;
  /** Bomb knockback carried (wu), before the bomb-knockback multiplier. */
  bombKnockbackWu?: number;
  /** Kill damage fortified structures deal over the night (P11). */
  structureDamage?: number;
  /** Extra wall HP from palisades (P11). */
  structureWallHp?: number;
  /**
   * Wall-defense power for the night (wall level -> active tiers, see
   * `wallDefensePower.ts`): kill damage, extra wall HP and control.
   */
  wallDefense?: WallDefensePower;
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
      const bomb = def.bomb;
      if (!bomb) continue;
      boost.bombDamage += bomb.damage * count;
      boost.bombCount = (boost.bombCount ?? 0) + count;
      boost.bombKnockbackWu =
        (boost.bombKnockbackWu ?? 0) + bomb.knockbackWu * count;
      if (!boost.bombs) boost.bombs = [];
      boost.bombs.push({
        damage: bomb.damage * count,
        damageType: bomb.damageType,
        radiusWu: bomb.radiusWu,
      });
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
type CoinHeadsState = { headsShare: number; uptime: number };

/** Expected coin heads share and window uptime; null without a coin or flips. */
function coinHeadsState(power: PlayerPower): CoinHeadsState | null {
  const coin = power.abilities.coin;
  if (!coin) return null;
  const headsShare =
    Math.min(100, coin.winChancePct + power.abilities.coinBiasPct) / 100;
  const weaponCritRate = Math.min(
    1,
    Math.max(0, power.weaponCritChancePct / 100),
  );
  const spellCritRate = Math.min(
    1,
    Math.max(0, power.spellCritChancePct / 100),
  );
  const wildcardRate = Math.min(
    1,
    Math.max(0, (power.abilities.wildcard?.chancePct ?? 0) / 100),
  );
  const flipsPerSec = Math.min(
    COIN_FLIPS_PER_SEC,
    power.weaponHitsPerSec *
      (weaponCritRate + (1 - weaponCritRate) * wildcardRate) +
      power.spellCastsPerSec *
        (spellCritRate + (1 - spellCritRate) * wildcardRate),
  );
  if (flipsPerSec <= 0) return null;
  const windowSec =
    (headsShare * coin.payoutMs + (1 - headsShare) * coin.penaltyMs) / 1000;
  return { headsShare, uptime: Math.min(1, flipsPerSec * windowSec) };
}

function coinMult(power: PlayerPower): number {
  const state = coinHeadsState(power);
  if (!state) return 1;
  const doubleMult = power.abilities.coinDoubleMult;
  const payout =
    coinHeadsPct(power.critChancePct, power.critDamagePct, doubleMult) / 100;
  const cut =
    coinTailsPct(power.critChancePct, power.critDamagePct, doubleMult) / 100;
  // The House Always Wins hastes the swings that land while heads is up.
  const hastePct = power.abilities.coinHeadsHaste?.attackSpeedPct ?? 0;
  const headsMult = (1 + payout) * (1 + hastePct / 100);
  const up =
    state.headsShare * headsMult +
    (1 - state.headsShare) * Math.max(0, 1 - cut);
  return 1 + state.uptime * (up - 1);
}

/**
 * The log-odds calibration for a night and strategy. A strategy label with a
 * bar or school suffix (`balanced/frost`) reads its base strategy's offset
 * unless the full label was fitted itself.
 */
export function calibrationOffset(
  model: PowerModel,
  night: number,
  strategy?: string,
): number {
  const byNight = model.nightOffsets?.[String(night)] ?? 0;
  if (!strategy) return byNight;
  const byStrategy =
    model.strategyOffsets?.[strategy] ??
    model.strategyOffsets?.[strategy.split("/")[0]!] ??
    0;
  return byNight + byStrategy;
}

/**
 * Fitted log-odds steepness for a strategy (1 when none is set). A strategy
 * label with a bar or school suffix (`fire-caster/frost`) reads its base
 * strategy's steepness unless the full label was fitted itself.
 */
export function calibrationSteepness(
  model: PowerModel,
  strategy?: string,
): number {
  if (!strategy) return 1;
  return (
    model.strategySteepness?.[strategy] ??
    model.strategySteepness?.[strategy.split("/")[0]!] ??
    1
  );
}

/** Compare player power and wall HP to a night's enemy totals. */
/**
 * Bomb blast pricing for one night: total damage after Detonate and the
 * element/blast multipliers, and the blast area in wu² (clamped weights).
 * Carried bomb kinds use their own blast def; raw damage falls back to the
 * bar's average `spellMult` and a fixed 90 wu radius.
 */
function bombBlast(
  power: PlayerPower,
  boost: ConsumableBoost,
  fightSec: number,
): { damage: number; areaWu2: number } {
  const bombCount = boost.bombCount ?? 0;
  const perBomb = bombCount > 0 ? boost.bombDamage / bombCount : 0;
  const detonate = power.abilities.empoweredBomb;
  const detonations = detonate
    ? Math.min(bombCount, Math.floor((fightSec * 1000) / detonate.cooldownMs))
    : 0;
  const detonateExtra = detonate
    ? detonations * perBomb * (detonate.multiplier - 1)
    : 0;
  if (!boost.bombs?.length || boost.bombDamage <= 0) {
    return {
      damage:
        (boost.bombDamage + detonateExtra) *
        power.bombDamageMult *
        power.spellMult,
      areaWu2: Math.PI * (90 * power.bombRadiusMult) ** 2,
    };
  }
  let weightedMult = 0;
  let weightedArea = 0;
  for (const b of boost.bombs) {
    weightedMult += b.damage * power.bombElementMult[b.damageType];
    weightedArea += b.damage * Math.PI * b.radiusWu ** 2;
  }
  const ownMult = weightedMult / boost.bombDamage;
  return {
    damage: (boost.bombDamage + detonateExtra) * ownMult * power.bombDamageMult,
    areaWu2: (weightedArea / boost.bombDamage) * power.bombRadiusMult ** 2,
  };
}

export function nightPressure(
  power: PlayerPower,
  night: NightDifficulty,
  wallHpMax: number,
  model: PowerModel = DEFAULT_POWER_MODEL,
  boost: ConsumableBoost = NO_BOOST,
  strategy?: string,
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
      ? (dodge * threatDamage * model.threatScale * power.reflectMult) /
        fightSec
      : 0;
  // Thorns hit back once per hit taken; the model takes `threatScale` of one
  // hit per enemy over a night, the same count it prices damage with.
  const hitsTaken = count * model.threatScale;
  const thornsDps = (power.gear.thornsFlat * hitsTaken) / fightSec;
  const weaponHit =
    power.weaponDps *
    (power.meleeBest ? model.meleeUptime : model.rangedUptime) *
    (1 - power.fillerCastShare);
  // Allies swing single-target at their own pace; their damage is flat DPS.
  const allyDps = power.allyDps * model.meleeUptime;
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
  // Faster movement slips some hits: the same effect as taking less damage
  // (the knob is the share of damage a 100% speed bonus avoids).
  const moveAvoid = 1 + (power.moveSpeedPct / 100) * model.moveSpeedAvoidance;
  const dpsAt = (alive: number, killSec: number) => {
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
        spellDpsFor(s, model, power.castStillShare, power.castMovingShare) *
        crowdTargets(crowdAlive(alive), s.areaWu2, model);
    }
    // The bar's paper rotation is not what a fight casts: `spellUptime` is the
    // share of it the records support.
    spells *= power.spellUptime;
    let bonus = 0;
    for (const b of power.bonusDps) {
      bonus += b.dps * crowdTargets(crowdAlive(alive), b.areaWu2, model);
    }
    // Powder Keg / Ignite ride the bar's casts; price them at the same share
    // of the paper rotation that spells actually reach in a fight.
    bonus *= power.spellUptime;
    // Bombs take bomb gear and their own blast def: spell power, the blast
    // bonus and the bomb's own element, with its own radius (see `bombBlast`).
    const bomb = bombBlast(power, boost, fightSec);
    const bombs =
      (bomb.damage * crowdTargets(crowdAlive(alive), bomb.areaWu2, model)) /
      fightSec;
    const structures = (boost.structureDamage ?? 0) / fightSec;
    // Wall defenses kill like structures: extra effective DPS over the night.
    const wallDefense = (boost.wallDefense?.damage ?? 0) / fightSec;
    // Enemies that die fast hit less often, so Rebuke's wave count follows the
    // same kill time the rest of this estimate uses.
    const exposure = (killSec / fightSec) ** model.exposure;
    const landed = (hitsTaken * exposure * cc) / moveAvoid;
    const rebuke = rebukeDps(power, landed, alive, crowdScale, fightSec, model);
    // Deathless throws one fireball on every damaging cast, plus a shadow
    // bolt at a second body when the fight has one.
    const bolts =
      power.deathlessBoltDps *
      power.spellUptime *
      (1 + Math.min(1, crowdAlive(alive) - 1));
    const scaled =
      (weaponHit * wt * power.weaponCritMult +
        (spells + bonus + bombs + bolts) * power.spellCritMult) *
      coin *
      power.damageVsControlMult *
      power.gear.damageMult;
    const magic =
      (spells + bonus + bombs + bolts) *
      power.spellCritMult *
      coin *
      power.damageVsControlMult *
      power.gear.damageMult;
    return {
      wt,
      dps:
        scaled +
        allyDps +
        reflectedDps +
        thornsDps +
        structures +
        wallDefense +
        rebuke,
      magic,
    };
  };
  // Fixed point: more enemies alive → area attacks hit more → faster kills
  // → fewer alive. Kill time vs spawn window gives the share alive at once.
  let alive = count;
  // Start from a full-length fight (so the exposure term starts at 1), then
  // let kill time and crowd size settle together.
  let cur = dpsAt(alive, fightSec);
  for (let i = 0; i < 6; i++) {
    const killSec = night.totalHp / Math.max(1e-6, cur.dps);
    alive = Math.max(1, (count * killSec) / (night.spawnSpanSec + killSec));
    cur = dpsAt(alive, killSec);
  }
  let killSec = night.totalHp / Math.max(1e-6, cur.dps);
  cur = dpsAt(alive, killSec);
  killSec = night.totalHp / Math.max(1e-6, cur.dps);
  // Enemies that die fast hit less often: scale incoming damage by kill time.
  const exposure = (killSec / fightSec) ** model.exposure;
  // Lifesteal heals a share of weapon damage dealt (all targets) over the
  // fight; low-health talents raise the rate across a typical fight.
  const hangOn = power.abilities.hangOn;
  const lifestealScale = hangOn ? 1 + 0.35 * (hangOn.maxMultiplier - 1) : 1;
  // Every heal the player receives is multiplied by Iron Stomach.
  const healingMult = healReceivedMult(power.abilities);
  const sustain = sustainHp({
    power,
    weaponHit,
    wt: cur.wt,
    magicDps: cur.magic,
    killSec,
    fightSec,
    lifestealScale,
    healingMult,
    model,
  });
  const gravePact = gravePactNight(power, fightSec, healingMult);
  const allySupport = allyNightSupport(
    power,
    killSec,
    fightSec,
    count,
    exposure,
    model,
  );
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
    Math.min(killSec, fightSec) *
    healingMult;
  // Regenerate and Nine Lives pay in effective HP on top of the pool.
  const ehp =
    power.ehp +
    boost.healHp +
    gravePact.healHp +
    allySupport +
    rewindHp +
    refuseHp +
    activeHealHp +
    survivorHealHp({
      power,
      killSec,
      fightSec,
      count,
      threatDamage,
      model,
    });
  // A component with nothing to beat (no HP, no incoming damage, no wall
  // damage) is not 10x safe, it is unbound. The sentinel has to be high enough
  // that the product of ratios still reads as a certain win under the fitted
  // weights, and low enough to stay finite. No served night or stage has a
  // zero component, so this only fires on a synthetic empty night.
  const safeRatio = 1e3;
  const ratio = (have: number, need: number) =>
    need > 0 ? have / need : safeRatio;
  // Flat mitigation (Ironclad) comes off each hit after armour. A night lands at
  // least one hit per enemy, so that is the floor this prices; more hits would
  // only make it worth more.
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
  // Stubborn and Shieldwall turn part of the night's damage back; Rebuke is
  // already inside `cur.dps` (it rides the fixed point above).
  const offenceRatio = ratio(cur.dps, requiredDps);
  const incoming =
    ((threatDamage * model.threatScale * exposure * cc) / moveAvoid) *
    (1 - aegisShare) *
    survivorIncomingMult(power, rangedShare, model) *
    gravePact.incomingMult *
    power.incomingMult;
  // Undying's low-health lifesteal ramp (hangOn) over-states sustain on the
  // seed-2 corpus; recorded healing averages 0.67 of the damage taken (301 HP
  // against 446). Cap sustain for builds with that ramp.
  const sustainCapped = power.abilities.hangOn
    ? Math.min(sustain, model.sustainCapShare * incoming)
    : sustain;
  const flatSaved = power.flatDamageReduction * count * exposure;
  const defenceRatio = ratio(
    ehp + sustainCapped,
    Math.max(0, incoming - flatSaved),
  );
  // Wall defenses add Beacon Flare's effective wall HP and cut wall damage
  // by the share their slow / root / stun / knockback control buys.
  const wallDefense = boost.wallDefense;
  const wallDefenseCut = Math.max(
    0,
    Math.min(1, wallDefense?.wallDamageCut ?? 0),
  );
  const wallRatio = ratio(
    wallHpMax + (boost.structureWallHp ?? 0) + (wallDefense?.wallHp ?? 0),
    night.totalWallDamage * model.threatScale * exposure * (1 - wallDefenseCut),
  );
  const powerRatio = combinedPressureRatio(
    offenceRatio,
    defenceRatio,
    wallRatio,
    model,
  );
  const steepness = calibrationSteepness(model, strategy);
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
    winChance: winChance(
      powerRatio,
      model.steepness * steepness,
      calibrationOffset(model, night.night, strategy) * steepness,
    ),
  };
}

/**
 * Combine the three resource ratios into one power ratio. Each ratio enters
 * with its own exponent, and a surplus in one can cover a deficit in another.
 */
export function combinedPressureRatio(
  offenceRatio: number,
  defenceRatio: number,
  wallRatio: number,
  model: PowerModel,
): number {
  return (
    offenceRatio ** model.offenceWeight *
    defenceRatio ** model.defenceWeight *
    wallRatio ** model.wallWeight
  );
}

export function winChance(
  powerRatio: number,
  steepness: number,
  offset = 0,
): number {
  if (powerRatio <= 0) return offset > 0 ? 1 / (1 + Math.exp(-offset)) : 0;
  if (powerRatio === 1 && offset === 0) return 0.5;
  const logOdds = Math.log(powerRatio) * steepness + offset;
  if (logOdds >= 0) return 1 / (1 + Math.exp(-logOdds));
  const z = Math.exp(logOdds);
  return z / (1 + z);
}
