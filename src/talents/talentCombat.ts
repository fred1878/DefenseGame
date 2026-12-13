import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { setTalentHooks } from "../combat/rules/talentHooks";
import type { TalentAbilities } from "./talentAbilities";
import {
  adaptiveArmourBonus,
  armourWindowRemainingMs,
  resetArmourState,
} from "./talentArmour";
import { coinIsHeads, coinWindowRemainingMs } from "./talentCoin";
import {
  controlCritMult,
  critChanceBonus,
  critDamageBonus,
  critRerollPct,
  doubleCritBonusPct,
  incomingHitDamage,
  meleeKillStacks,
  negatePlayerHit,
  newestMeleeKillAt,
  noteCrit,
  noteNonCrit,
  resetCrit,
  weaponFlatDamage,
} from "./talentCombatCrit";
import {
  aoeRadiusMult,
  controlDurationMult,
  lineStunOnHit,
  slowStrength,
  stunAfterRoll,
  talentDamageMult,
} from "./talentCombatDamage";
import {
  damageTakenMult,
  dodgePlayerHit,
  flatReductionBonus,
  gritStacks,
  healingReceivedMult,
  ignoreEnemyCrit,
  meleeDamageMult,
  newestHitTakenAt,
  noteTalentPlayerHitTaken,
  rangedHitMult,
  rebukeHitsNow,
  reflectIgnoredHit,
  resetDefence,
} from "./talentCombatDefence";
import {
  buffViewsFrom,
  clearTalentHudEvents,
  type TalentBuffIcon,
  type TalentBuffView,
  warmIconsFor,
} from "./talentCombatHud";
import {
  flatReductionMult,
  holdStepsNow,
  resetMovement,
  stillnessLightningKnockbackPct,
  stillnessRamp,
} from "./talentCombatMovement";
import { resetNight } from "./talentCombatNight";
import {
  deathRefused,
  nineLivesAbsorb,
  nineLivesSave,
  playerWarding,
  refuseLethal,
  resetRefusal,
  wardSource,
  wardUntilMsNow,
} from "./talentCombatRefusal";
import {
  maxHpShare,
  setTalentPlayer,
  setTalentSceneHooks,
  talentLiveArmour,
} from "./talentCombatScene";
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
  combatClockMs,
  noteCombatClock,
  setCombatAbilities,
} from "./talentCombatState";
import {
  meleeHasteUntilMs,
  noteTalentKill,
  resetStrike,
  weaponDamageMult,
} from "./talentCombatStrike";
import { resetWindHeals } from "./talentWinds";

export type { TalentBuffIcon, TalentBuffView } from "./talentCombatHud";
export { drainTalentHudEvents, gearRampBuffViews } from "./talentCombatHud";
export type {
  TalentControlStatus,
  TalentSceneHooks,
} from "./talentCombatScene";

/**
 * The talent combat runtime, in rule families:
 *
 * - `talentCombatScene` — the player body, the night's hooks, control queries.
 * - `talentCombatMovement` — stillness and movement, Hold the Line's steps.
 * - `talentCombatDefence` — hit stacks and damage-taken multipliers.
 * - `talentCombatRefusal` — the night's refusal, its ward, Rewind, Nine Lives.
 * - `talentCombatCrit` — crit chance and damage, Fate's Clock, the wager coin.
 * - `talentCombatStrike` — weapon hits, riposte, Second Cut, kill payouts.
 * - `talentCombatSpells` — Burning Effigy, spell damage, Fury of Flames riders.
 * - `talentCombatDamage` — the damage and control multipliers, stuns included.
 * - `talentCombatNight` — one frame of upkeep: Nine Lives, winds, regen, casts.
 *
 * This file stays the face every caller imports. It wires the learned talents
 * into the shared hook registry, hands the stack buffs to gear, clears the live
 * state, and owns what is left: the lifesteal and sweeping rows and the HUD
 * snapshot. Each family is re-exported below, so the old path still works.
 *
 * Flurry and momentum are *not* here: they are stacking buffs, so they ride the
 * shared `StackBuffs` runtime that gear mechanics use. `talentStackBuffDefs`
 * hands their defs to `gearRuntime`; the ids are source-scoped, so a talent's
 * stacks never merge with an item's.
 *
 * The learned abilities and the frame clock live in `talentCombatState`, so a
 * split module such as `talentBoneChoir` reads them without importing this one.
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
    onWeaponHitTalent: lineStunOnHit,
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

export function talentCombatAbilities(): TalentAbilities {
  return combatAbilities();
}

/**
 * Stack buffs the learned talents grant, in the gear-mechanic vocabulary so
 * both sources share one runtime (`StackBuffs`). Blade's flurry is melee only,
 * and its `@talent` source keeps it out of every item's melee flurry buff.
 */
export function talentStackBuffDefs(learned: TalentAbilities): StackBuffDef[] {
  const defs: StackBuffDef[] = [];
  if (learned.flurry) {
    defs.push({
      id: "flurryMelee@talent",
      perStackPct: learned.flurry.pctPerStack,
      maxStacks: learned.flurry.maxStacks,
      durationMs: learned.flurry.ms,
      trigger: "meleeHit",
    });
  }
  if (learned.momentum) {
    defs.push({
      id: "momentum@talent",
      perStackPct: learned.momentum.pctPerStack,
      maxStacks: learned.momentum.maxStacks,
      durationMs: learned.momentum.ms,
      trigger: "kill",
    });
  }
  return defs;
}

// The rule families, re-exported on the old path so no caller changes.
export { aoeRadiusMult };
export { setTalentPlayer, setTalentSceneHooks, talentLiveArmour };
export { noteTalentKill, noteTalentPlayerHitTaken };
export { stillnessRamp };
export { talentNightTick, windName } from "./talentCombatNight";
export {
  noteTalentShadowform,
  noteTalentSpellCast,
} from "./talentCombatSpells";
export {
  holdTheLineRing,
  movingSpeedMult,
  noteTalentMovement,
} from "./talentCombatMovement";
export { noteTalentCastPhase } from "./talentCombatDefence";
export { nineLivesState } from "./talentCombatRefusal";
export { critMoveSpeedPct, wagerCoinPct } from "./talentCombatCrit";
export {
  wideArcStacks,
  meleeHitMultiplier,
  crushingBlowKnockbackMul,
  notePlayerHit,
  noteMeleeHit,
  meleeHastePct,
} from "./talentCombatStrike";

/**
 * Every buff the HUD strip shows right now, in the runtime's stable order.
 * The tiles themselves live in `talentCombatHud`: this gathers the live state
 * into one snapshot and hands it over, so the strip reads no globals.
 */
export function talentBuffViews(): TalentBuffView[] {
  return buffViewsFrom({
    abilities: combatAbilities(),
    clockMs: combatClockMs(),
    armourBonus: adaptiveArmourBonus(),
    armourRemainingMs: armourWindowRemainingMs(),
    gritStacks: gritStacks(),
    newestHitTakenAt: newestHitTakenAt(),
    holdSteps: holdStepsNow(),
    stillnessRamp: stillnessRamp(),
    rebukeHits: rebukeHitsNow(),
    wardUntilMs: wardUntilMsNow(),
    wardSource: wardSource(),
    meleeHasteUntil: meleeHasteUntilMs(),
    meleeKillStacks: meleeKillStacks(),
    newestMeleeKillAt: newestMeleeKillAt(),
    coinRemainingMs: coinWindowRemainingMs(),
    coinHeads: coinIsHeads(),
  });
}

/** Icons the HUD may need this night — baked during load, not on first hit. */
export function talentBuffWarmIcons(): TalentBuffIcon[] {
  return warmIconsFor(combatAbilities());
}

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

/** "Sweeping Strikes" chance for this build (0 = off). */
export function sweepingStrikeChance(): number {
  return combatAbilities().sweeping?.chancePct ?? 0;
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
