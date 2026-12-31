import { setTalentHooks } from "../combat/rules/talentHooks";
import type { TalentAbilities } from "./talentAbilities";
import { resetArmourState } from "./talentArmour";
import {
  controlCritMult,
  critChanceBonus,
  critDamageBonus,
  critRerollPct,
  doubleCritBonusPct,
  incomingHitDamage,
  negatePlayerHit,
  noteCrit,
  noteNonCrit,
  resetCrit,
  weaponFlatDamage,
} from "./talentCombatCrit";
import {
  aoeRadiusMult,
  controlDurationMult,
  slowStrength,
  stunProcFromTalent,
  stunAfterRoll,
  talentDamageMult,
} from "./talentCombatDamage";
import {
  damageTakenMult,
  dodgePlayerHit,
  flatReductionBonus,
  healingReceivedMult,
  ignoreEnemyCrit,
  meleeDamageMult,
  noteTalentPlayerHitTaken,
  rangedHitMult,
  reflectIgnoredHit,
  resetDefence,
} from "./talentCombatDefence";
import { clearTalentHudEvents } from "./talentCombatHud";
import {
  flatReductionMult,
  resetMovement,
  stillnessLightningKnockbackPct,
} from "./talentCombatMovement";
import { resetNight } from "./talentCombatNight";
import {
  deathRefused,
  nineLivesAbsorb,
  nineLivesSave,
  playerWarding,
  refuseLethal,
  resetRefusal,
} from "./talentCombatRefusal";
import { maxHpShare, talentSceneHooks } from "./talentCombatScene";
import {
  meleeElementalRiderPct,
  noteTalentEnemyDied,
  noteTalentSpellHit,
  resetSpells,
  spellDamageMult,
  spellPhysicalRiderPct,
} from "./talentCombatSpells";
import {
  combatAbilities,
  noteCombatClock,
  setCombatAbilities,
} from "./talentCombatState";
import {
  noteTalentKill,
  resetStrike,
  weaponDamageMult,
} from "./talentCombatStrike";
import { resetWindHeals } from "./talentWinds";

/**
 * Installing and clearing the talent combat runtime: the hook table the gear
 * layer and the scene reach talents through, and the reset that drops every
 * family's state.
 *
 * The hook registry lives in `combat/rules/talentHooks`, so this file is the
 * one place that must agree with it. A hook it forgets is a talent that is
 * learned and never fires, and nothing else can see that.
 */

/** Install the learned talents' behaviours; clears any live combat state. */
export function setTalentAbilities(next: TalentAbilities): void {
  setCombatAbilities(next);
  resetTalentCombat();
  // Gear owns lifesteal and enemies own the death, so they reach these two
  // behaviours through the shared hook registry instead of importing talents.
  setTalentHooks({
    lifestealScale: lifestealMultiplier,
    onEnemyKilled: noteTalentKill,
    onEnemyDied: noteTalentEnemyDied,
    onSpellHit: noteTalentSpellHit,
    spellEcho: () => combatAbilities().spellEcho,
    spellDamageMult,
    lightningKnockbackPct: stillnessLightningKnockbackPct,
    critChanceBonusPct: critChanceBonus,
    critDamageBonusPct: critDamageBonus,
    controlDurationMult,
    controlCritMult,
    onPlayerCrit: noteCrit,
    onPlayerNonCrit: noteNonCrit,
    critRerollPct,
    weaponFlatDamage,
    incomingHitDamage,
    negatePlayerHit,
    doubleCritBonusPct,
    damageDealtMult: talentDamageMult,
    refuseLethal,
    onDeathRefused: deathRefused,
    playerWarding,
    flatReductionMult,
    slowStrengthMult: slowStrength,
    aoeRadiusMult,
    stunDurationMs: stunAfterRoll,
    dodgePlayerHit,
    onPlayerHitIgnored: reflectIgnoredHit,
    applyStunFromProc: stunProcFromTalent,
    onSpellDirectHitProcs: (targetId) =>
      talentSceneHooks()?.applySpellDirectHitProcs?.(targetId),
    brittleDamageTakenMult: (enemyId, type) =>
      talentSceneHooks()?.brittleDamageTakenMult?.(enemyId, type) ?? 1,
    incomingDamageMult: damageTakenMult,
    flatReductionBonus,
    healingReceivedMult,
    rangedHitMult,
    meleeDamageMult,
    ignoreEnemyCrit,
    nineLivesAbsorb,
    nineLivesSave,
    onPlayerHitTaken: noteTalentPlayerHitTaken,
    frostShadowRiderPct: () => combatAbilities().frostShadowRiderPct,
    meleeElementalRiderPct,
    spellPhysicalRiderPct,
    lifestealBonusPct,
    weaponDamageMult,
  });
}

/**
 * Every family's live state back to the start of a night, in one list. A new
 * family with state must add its `reset*` here.
 */
export function resetTalentCombat(): void {
  resetSpells();
  noteCombatClock(0);
  resetMovement();
  resetDefence();
  resetRefusal();
  resetCrit();
  resetStrike();
  resetNight();
  resetArmourState();
  resetWindHeals();
  clearTalentHudEvents();
}

/** Sentinel: lifesteal worth a share of the player's max HP. */
function lifestealBonusPct(): number {
  return maxHpShare(combatAbilities().lifestealFromMaxHpPct);
}

/**
 * Lifesteal multiplier from "Hang On": flat at full health, rising to
 * `maxMultiplier` on the last hit point.
 */
export function lifestealMultiplier(hp: number, maxHp: number): number {
  const hang = combatAbilities().hangOn;
  if (!hang || maxHp <= 0) return 1;
  const missing = Math.min(1, Math.max(0, 1 - hp / maxHp));
  return 1 + missing * (hang.maxMultiplier - 1);
}
