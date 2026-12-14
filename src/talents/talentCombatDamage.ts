import type { DamageHit } from "../combat/rules/DamageSystem";
import { gameplayRandom } from "../core/rng";
import { coinBasis } from "./talentCombatCritCoin";
import {
  isControlled,
  isInMeleeRange,
  isMeleeWeaponHit,
  playerHpPct,
  talentSceneHooks,
} from "./talentCombatScene";
import { combatAbilities } from "./talentCombatState";
import { coinDamageMult } from "./talentCoin";

/**
 * How hard one landed hit strikes and how long a control holds. The resolver
 * reads every multiplier in here; nothing else in the runtime does.
 */

/**
 * Every damage multiplier a learned talent adds to one landed hit: the shared
 * control bonus, the melee-only control and fire-DoT bonuses, the spell bonus
 * inside melee reach, then the coin and Last Stand.
 */
export function talentDamageMult(targetId: string, hit?: DamageHit): number {
  const abilities = combatAbilities();
  const controlled = isControlled(targetId);
  let pct = controlled ? abilities.damageVsControlPct : 0;
  if (hit !== undefined && isMeleeWeaponHit(hit)) {
    if (controlled) pct += abilities.meleeDamageVsControlPct;
    if (
      abilities.meleeDamageVsBurningPct > 0 &&
      (talentSceneHooks()?.isBurning(targetId) ?? false)
    ) {
      pct += abilities.meleeDamageVsBurningPct;
    }
  }
  if (
    hit !== undefined &&
    hit.cause === "spell" &&
    abilities.spellDamageInMeleeRangePct > 0 &&
    isInMeleeRange(targetId, 0)
  ) {
    pct += abilities.spellDamageInMeleeRangePct;
  }
  return (
    (pct > 0 ? 1 + pct / 100 : 1) *
    coinDamageMult(coinBasis()) *
    corneredDamageMult()
  );
}

/** Last Stand: more damage while cornered. */
function corneredDamageMult(): number {
  const cornered = combatAbilities().cornered;
  const hpPct = playerHpPct();
  if (!cornered || hpPct === null || hpPct > cornered.hpPct) return 1;
  return 1 + cornered.damagePct / 100;
}

/** Warlock: every control the player applies lasts this much longer. */
export function controlDurationMult(): number {
  const pct = combatAbilities().controlDurationPct;
  return pct > 0 ? 1 + pct / 100 : 1;
}

export function slowStrength(): number {
  const abilities = combatAbilities();
  return abilities.slowStrength ? 1 + abilities.slowStrength.pct / 100 : 1;
}

/** Radius multiplier for every area the player casts, and Echo Step's trail. */
export function aoeRadiusMult(): number {
  const abilities = combatAbilities();
  return abilities.slowStrength
    ? 1 + abilities.slowStrength.aoeRadiusPct / 100
    : 1;
}

/** Time Well: a stun may last twice as long. */
export function stunAfterRoll(ms: number): number {
  const dbl = combatAbilities().stunDouble;
  if (!dbl || dbl.chancePct <= 0) return ms;
  return gameplayRandom() * 100 < dbl.chancePct ? ms * dbl.multiplier : ms;
}

/** Kairos' Due: a weapon hit may stun the target and the line behind it. */
export function lineStunOnHit(targetId: string): void {
  const line = combatAbilities().lineStun;
  if (!line || gameplayRandom() * 100 >= line.chancePct) return;
  talentSceneHooks()?.stunLine(
    targetId,
    line.stunMs,
    line.widthWu,
    line.lengthWu,
  );
}
