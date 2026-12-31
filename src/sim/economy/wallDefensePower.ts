import {
  activeWallDefensesAtLevel,
  type WallDefenseChoices,
} from "../../systems/wallDefenses";
import type {
  WallDefensesConfig,
  WallDefenseTier,
} from "../../wallDefenses/wallDefenseTypes";
import type { NightDifficulty } from "./simData";

/**
 * Wall-defense power for the economy sim (follow-up 10).
 *
 * Wall defenses are unlocked by the wall level (`public/data/wall_defenses.json`,
 * `src/systems/wallDefenses.ts`). The sim has no field, so each defense is a
 * night average from the same tier numbers the game uses:
 *
 * - Cooldown defenses (Wall Sentry, Pitch Spouts, Wall Scorpion, Witchfire
 *   Braziers) fire for `reachShare` of the active window (spawn span +
 *   `firingGraceSec`), at their own cadence, and Rallying Cry cuts their
 *   cooldown for `rallyUptime` of that window.
 * - One area pulse (Pitch Spouts, Witchfire Braziers) hits `bandTargets`
 *   enemies; an area bolt (Scatter / Shatter) adds `aoeTargets − 1`; a
 *   piercing bolt adds `pierceHitShare` per pierce slot past the first.
 * - Burn ticks, the Pitch Spouts mark bonus on Wall Sentry and Wall Scorpion
 *   hits, and Scorched Ground's terrain slow come straight from the tier
 *   values.
 * - Control (slow, root, stun, knockback) is the share of the night's
 *   enemy-seconds removed: each application counts its slowed share or its
 *   full duration, and a knockback counts the walk back in
 *   (`knockbackWu / knockbackSpeedWu`). Control cuts wall damage by
 *   `controlWallCut` of its uptime, capped at `controlMaxCut`.
 * - Beacon Flare saves `beaconSaveShare` of its trigger window
 *   (`triggerPct` of max wall HP) as effective wall HP.
 * - Wall defenses never kill more than `maxKillShare` of the night's enemy HP.
 *
 * The result enters `nightPressure` through `ConsumableBoost.wallDefense`:
 * kill damage is added to effective DPS (like `structureDamage`), extra wall
 * HP is added to the wall pool, and `wallDamageCut` lowers wall damage before
 * the ratio. A wall level with no unlocked defenses returns all zeros, so
 * every existing strategy without wall levels is unchanged.
 */
export type WallDefenseModel = {
  /** Share of the night's enemies that come into wall-defense range. */
  reachShare: number;
  /** Enemies one area band pulse (Pitch Spouts, Witchfire Braziers) hits. */
  bandTargets: number;
  /** Enemies one area bolt burst (Scatter / Shatter) hits, first target included. */
  aoeTargets: number;
  /** Extra enemies a piercing bolt catches per pierce slot beyond the first. */
  pierceHitShare: number;
  /** Share of the fight the Rallying Cry cooldown window is up on an average night. */
  rallyUptime: number;
  /** Share of the fight enemies spend on Scorched Ground rows. */
  scorchedShare: number;
  /** Wall hits a night lands per enemy, for Ward Stones procs. */
  wallHitsPerEnemy: number;
  /** Share of wall hits that are ranged (stun) rather than melee (knockback). */
  rangedHitShare: number;
  /** Enemy walk speed (wu/s) a knockback undoes. */
  knockbackSpeedWu: number;
  /** Share of control uptime that turns into less wall damage. */
  controlWallCut: number;
  /** Largest share of wall damage control can remove. */
  controlMaxCut: number;
  /** Largest share of the night's enemy HP wall defenses can kill. */
  maxKillShare: number;
  /** Share of the Beacon Flare trigger window bought back as effective wall HP. */
  beaconSaveShare: number;
  /** Seconds wall defenses keep firing after the last spawn (stragglers, the walk in). */
  firingGraceSec: number;
};

export const DEFAULT_WALL_DEFENSE_MODEL: WallDefenseModel = {
  reachShare: 0.8,
  bandTargets: 2.5,
  aoeTargets: 1.8,
  pierceHitShare: 0.3,
  rallyUptime: 0.25,
  scorchedShare: 0.6,
  wallHitsPerEnemy: 1,
  rangedHitShare: 0.4,
  knockbackSpeedWu: 75,
  controlWallCut: 0.5,
  controlMaxCut: 0.4,
  maxKillShare: 0.45,
  beaconSaveShare: 0.5,
  firingGraceSec: 8,
};

export type WallDefensePower = {
  /** Enemy HP the wall defenses are modelled to kill over the night. */
  damage: number;
  /** Uncapped damage before `maxKillShare` (absent for an empty defense set). */
  rawDamage?: number;
  /** Extra effective wall HP from Beacon Flare. */
  wallHp: number;
  /** Share (0..1) of wall damage removed by control at the wall. */
  wallDamageCut: number;
  /** Share (0..1) of the night's enemy-seconds spent controlled. */
  control: number;
};

export const NO_WALL_DEFENSE_POWER: WallDefensePower = {
  damage: 0,
  rawDamage: 0,
  wallHp: 0,
  wallDamageCut: 0,
  control: 0,
};

/** One numeric field of a tier; a missing key counts as zero. */
const value = (tier: WallDefenseTier, key: string): number =>
  tier.values[key] ?? 0;

/** Total burn damage one pulse adds to one enemy. */
function burnPerTarget(tier: WallDefenseTier): number {
  const burnMs = value(tier, "burnMs");
  if (!(burnMs > 0)) return 0;
  const interval = Math.max(1, value(tier, "burnIntervalMs"));
  return value(tier, "burnTickDamage") * (burnMs / interval);
}

/**
 * Night-average wall-defense power for `wallLevel` against `night`, with
 * optional tier choices (`save.wallDefenseChoices`).
 */
export function wallDefensePower(
  cfg: WallDefensesConfig,
  wallLevel: number,
  night: NightDifficulty,
  wallHpMax: number,
  model: WallDefenseModel = DEFAULT_WALL_DEFENSE_MODEL,
  choices?: WallDefenseChoices,
): WallDefensePower {
  const active = activeWallDefensesAtLevel(wallLevel, cfg, choices);
  const enemyCount = Math.max(0, night.enemyCount);
  if (active.length === 0 || enemyCount <= 0) {
    return { ...NO_WALL_DEFENSE_POWER };
  }
  // Defenses only fire while enemies are on the field: the spawn span plus a
  // short tail for the last bodies to walk in and die, not the model's 45 s
  // post-wave grace.
  const activeSec = Math.max(1, night.spawnSpanSec + model.firingGraceSec);
  const enemySeconds = enemyCount * activeSec;
  const cooldownMult = (tier: WallDefenseTier): number =>
    (activeSec * 1000) / Math.max(1, value(tier, "cooldownMs"));

  let rawDamage = 0;
  let sentryAndScorpion = 0;
  let markBonusPct = 0;
  let controlSeconds = 0;
  let wallHp = 0;

  // Rallying Cry speeds up every cooldown defense for a window once a night.
  const rally = active.find((d) => d.id === "rallying_cry");
  const rallyWindow = rally
    ? Math.min(
        model.rallyUptime,
        value(rally.tier, "buffMs") / (activeSec * 1000),
      )
    : 0;
  const rallyMult = rally
    ? 1 + (value(rally.tier, "buffPct") / 100) * rallyWindow
    : 1;

  for (const { id, tier } of active) {
    switch (id) {
      case "wall_sentry": {
        const shots =
          Math.max(0, cfg.wall_sentry.count) *
          cooldownMult(tier) *
          rallyMult *
          model.reachShare;
        const targets = value(tier, "aoeRadiusWu") > 0 ? model.aoeTargets : 1;
        const dealt = shots * targets * value(tier, "damage");
        rawDamage += dealt;
        sentryAndScorpion += dealt;
        controlSeconds +=
          shots *
          targets *
          (value(tier, "slowPct") / 100) *
          (value(tier, "slowMs") / 1000);
        break;
      }
      case "pitch_spouts": {
        const pulses = cooldownMult(tier) * rallyMult * model.reachShare;
        const targets = model.bandTargets;
        rawDamage +=
          pulses * targets * (value(tier, "damage") + burnPerTarget(tier));
        controlSeconds +=
          pulses *
          targets *
          (value(tier, "slowPct") / 100) *
          (value(tier, "slowMs") / 1000);
        const mark = value(tier, "markBonusPct");
        if (mark > 0) {
          markBonusPct =
            mark *
            Math.min(
              1,
              value(tier, "slowMs") / Math.max(1, value(tier, "cooldownMs")),
            );
        }
        break;
      }
      case "wall_scorpion": {
        const shots =
          Math.max(0, cfg.wall_scorpion.count) *
          cooldownMult(tier) *
          rallyMult *
          model.reachShare;
        const pierce = Math.max(1, value(tier, "pierce"));
        const burst = value(tier, "aoeRadiusWu") > 0 ? model.aoeTargets - 1 : 0;
        const targets = 1 + (pierce - 1) * model.pierceHitShare + burst;
        const dealt = shots * targets * value(tier, "damage");
        rawDamage += dealt;
        sentryAndScorpion += dealt;
        const elite = Math.min(1, Math.max(0, night.eliteHpShare ?? 0));
        const knockback =
          (value(tier, "knockbackWu") * (1 - elite) +
            value(tier, "bossKnockbackWu") * elite) /
          Math.max(1, model.knockbackSpeedWu);
        controlSeconds +=
          shots * targets * (value(tier, "rootMs") / 1000 + knockback);
        break;
      }
      case "ward_stones": {
        const procs =
          enemyCount *
          model.wallHitsPerEnemy *
          model.reachShare *
          (value(tier, "procChancePct") / 100);
        const stun = value(tier, "stunMs") / 1000;
        const knockback =
          value(tier, "knockbackWu") / Math.max(1, model.knockbackSpeedWu);
        controlSeconds +=
          procs *
          ((1 - model.rangedHitShare) * knockback +
            model.rangedHitShare * stun);
        break;
      }
      case "witchfire_braziers": {
        const pulses = cooldownMult(tier) * rallyMult * model.reachShare;
        const burn = (value(tier, "burnDps") * value(tier, "burnMs")) / 1000;
        rawDamage +=
          pulses * model.bandTargets * (value(tier, "damage") + burn);
        break;
      }
      case "scorched_ground":
        controlSeconds +=
          enemySeconds * model.scorchedShare * (value(tier, "slowPct") / 100);
        break;
      case "beacon_flare": {
        // One save per night below `triggerPct` of max wall HP.
        wallHp =
          Math.max(0, wallHpMax) *
          (value(tier, "triggerPct") / 100) *
          model.beaconSaveShare;
        controlSeconds +=
          enemyCount * model.reachShare * (value(tier, "stunMs") / 1000);
        break;
      }
      default:
        // Rallying Cry only changes the cooldown multiplier above.
        break;
    }
  }
  // Boiling Pitch marks pulse targets so Wall Sentry and Scorpion hit harder.
  if (markBonusPct > 0) {
    rawDamage += sentryAndScorpion * (markBonusPct / 100);
  }
  const damage = Math.min(
    rawDamage,
    Math.max(0, night.totalHp) * model.maxKillShare,
  );
  const control = Math.min(1, controlSeconds / enemySeconds);
  const wallDamageCut = Math.min(
    model.controlMaxCut,
    control * model.controlWallCut,
  );
  return { damage, rawDamage, wallHp, wallDamageCut, control };
}
