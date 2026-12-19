import type { TalentAbilities } from "./talentAbilities";
import { combatAbilities } from "./talentCombatState";

export {
  drainTalentHudEvents,
  gearMechanicBuffViews,
  gearRampBuffViews,
  gearStackBuffViews,
  gearStackBuffWarmIcons,
} from "./talentCombatHud";
export { buffDefinitionWarmIcons, buffIconKey } from "./buffDefinitions";
export type {
  TalentControlStatus,
  TalentSceneHooks,
} from "./talentCombatScene";

/**
 * The talent combat runtime, in rule families:
 *
 * - `talentCombatScene` — the player body, the night's hooks, control queries.
 * - `talentCombatInstall` — the shared hook table, and the reset of every
 *   family's live state.
 * - `talentCombatBuffRows` — the live rows the HUD strip and the gear stack
 *   buffs read.
 * - `talentCombatMovement` — stillness and movement, Hold the Line's steps.
 * - `talentCombatDefence` — hit stacks and damage-taken multipliers.
 * - `talentCombatRefusal` — the night's refusal, its ward, Rewind, Nine Lives.
 * - `talentCombatCrit` — crit chance and damage, Fate's Clock, the wager coin.
 * - `talentCombatStrike` — weapon hits, riposte, Second Cut, kill payouts.
 * - `talentCombatSpells` — Burning Effigy, spell damage, Fury of Flames riders.
 * - `talentCombatDamage` — the damage and control multipliers, stuns included.
 * - `talentCombatNight` — one frame of upkeep: Nine Lives, winds, regen, casts.
 *
 * This file stays the face every caller imports: it reads the learned
 * abilities for a caller, and re-exports every family below, so the old path
 * still works. The hook wiring, the reset and the HUD snapshot moved out of
 * here, so the face holds no state of its own.
 *
 * Flurry and momentum are *not* in a family: they are stacking buffs, so they
 * ride the shared `StackBuffs` runtime that gear mechanics use.
 * `talentStackBuffDefs` hands their defs to `gearRuntime`; the ids are
 * source-scoped, so a talent's stacks never merge with an item's.
 *
 * The learned abilities and the frame clock live in `talentCombatState`, so a
 * split module such as `talentBoneChoir` reads them without importing this one.
 */

export function talentCombatAbilities(): TalentAbilities {
  return combatAbilities();
}

export {
  lifestealMultiplier,
  resetTalentCombat,
  setTalentAbilities,
} from "./talentCombatInstall";
export {
  talentBuffViews,
  talentBuffWarmIcons,
  talentStackBuffDefs,
} from "./talentCombatBuffRows";

// The rule families, re-exported on the old path so no caller changes.
export { aoeRadiusMult } from "./talentCombatDamage";
export {
  setTalentPlayer,
  setTalentSceneHooks,
  talentLiveArmour,
} from "./talentCombatScene";
export { noteTalentPlayerHitTaken } from "./talentCombatDefence";
export { noteTalentKill } from "./talentCombatStrike";
export {
  holdTheLineRing,
  movingSpeedMult,
  noteTalentMovement,
  stillnessRamp,
} from "./talentCombatMovement";
export { talentNightTick, windName } from "./talentCombatNight";
export {
  deathlessShadowformMoveSpeedPct,
  noteTalentShadowform,
  noteTalentSpellCast,
} from "./talentCombatSpells";
export { noteTalentCastPhase } from "./talentCombatDefence";
export { nineLivesState } from "./talentCombatRefusal";
export {
  critHastePct,
  critMoveSpeedPct,
  wagerCoinPct,
} from "./talentCombatCrit";
export {
  wideArcStacks,
  meleeHitMultiplier,
  crushingBlowKnockbackMul,
  notePlayerHit,
  noteMeleeHit,
  meleeHastePct,
} from "./talentCombatStrike";

/** "Sweeping Strikes" chance for this build (0 = off). */
export function sweepingStrikeChance(): number {
  return combatAbilities().sweeping?.chancePct ?? 0;
}
