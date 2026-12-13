import type { DamageHit } from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { setTalentHooks } from "../combat/rules/talentHooks";
import { gameplayRandom } from "../core/rng";
import type { TalentAbilities } from "./talentAbilities";
import {
  adaptiveArmourBonus,
  armourWindowRemainingMs,
  resetArmourState,
} from "./talentArmour";
import {
  coinDamageMult as coinWindowDamageMult,
  coinIsHeads,
  coinWindowRemainingMs,
} from "./talentCoin";
import {
  coinBasis,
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
  damageTakenMult,
  dodgePlayerHit,
  flatReductionBonus,
  gritStacks,
  healingReceivedMult,
  ignoreEnemyCrit,
  lastHitAtNow,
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
  queueTalentHudEvent,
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
import {
  armNineLives,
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
  isControlled,
  isInMeleeRange,
  isMeleeWeaponHit,
  maxHpShare,
  playerHpPct,
  setTalentPlayer,
  setTalentSceneHooks,
  talentLiveArmour,
  talentPlayer,
  talentSceneHooks,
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
import {
  resetWindHeals,
  tickOutOfCombatRegen,
  tickWindHeals,
  triggerWinds,
} from "./talentWinds";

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
 *
 * This file stays the face every caller imports. It wires the learned talents
 * into the shared hook registry, and it owns what is left: the damage and
 * control multipliers, the stat rows, the night tick and the HUD snapshot.
 * Each family is re-exported below, so the old path still works.
 */

/**
 * What is left in this module: the night tick and its one-shot low-health
 * casts, the damage and control multipliers the resolver asks for, and the
 * lifesteal and radius rows.
 *
 * Flurry and momentum are *not* here: they are stacking buffs, so they ride the
 * shared `StackBuffs` runtime that gear mechanics use. `talentStackBuffDefs`
 * hands their defs to `gearRuntime`; the ids are source-scoped, so a talent's
 * stacks never merge with an item's.
 *
 * The learned abilities and the frame clock live in `talentCombatState`, so a
 * split module such as `talentBoneChoir` reads them without importing this one.
 */

/** Last clock `talentNightTick` saw, for the frame delta. */
let lastTickAt = 0;
/** Borrowed Time: the low-health nova has already fired this night. */
let lowHpNovaFired = false;
/** Last Ember: the low-health free cast fires once a night. */
let lowHpCastsFired = false;

/** "Second Wind" … "Sixth Wind" for a threshold; the tree's own order. */
export function windName(hpPct: number): string {
  const names: Record<number, string> = {
    10: "Second Wind",
    20: "Third Wind",
    30: "Fourth Wind",
    40: "Fifth Wind",
    50: "Sixth Wind",
  };
  return names[hpPct] ?? "Wind";
}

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
export { setTalentPlayer, setTalentSceneHooks, talentLiveArmour };
export { noteTalentKill, noteTalentPlayerHitTaken };
export { stillnessRamp };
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

/**
 * One frame of Survivor upkeep: arm Nine Lives, fire any wind whose threshold
 * the player has reached, and pay out the heals and out-of-combat regeneration.
 * The scene calls it after reporting movement, so `nowMs` is current.
 */
export function talentNightTick(now: number): void {
  const deltaMs =
    lastTickAt > 0 ? Math.min(250, Math.max(0, now - lastTickAt)) : 0;
  lastTickAt = now;
  armNineLives();
  const player = talentPlayer();
  if (!player?.alive) return;
  maybeFireLowHpCasts();
  maybeFireLowHpNova();
  const hpPct = playerHpPct();
  if (hpPct !== null) {
    for (const wind of triggerWinds(now, player, hpPct)) {
      queueTalentHudEvent({
        kind: "wind",
        label: windName(wind.hpPct),
        healPct: wind.healPct,
      });
    }
  }
  tickWindHeals(now, deltaMs, player);
  tickOutOfCombatRegen(now, deltaMs, player, lastHitAtNow());
}

/**
 * Last Ember: once a night, below its health threshold, the spell casts itself
 * a few times in a row for free. The scene owns the spacing.
 */
function maybeFireLowHpCasts(): void {
  const burst = combatAbilities().lowHpFreeCasts;
  if (!burst || lowHpCastsFired) return;
  const hpPct = playerHpPct();
  if (hpPct === null || hpPct > burst.hpPct) return;
  lowHpCastsFired = true;
  talentSceneHooks()?.castFreeSpellBurst?.(
    burst.spellId,
    burst.casts,
    burst.intervalMs,
  );
}

/**
 * Borrowed Time: the first time health reaches its threshold, a free cast goes
 * off at a multiple radius. Once a night, and no cooldown is touched.
 */
function maybeFireLowHpNova(): void {
  const nova = combatAbilities().lowHpNova;
  if (!nova || lowHpNovaFired) return;
  const hpPct = playerHpPct();
  if (hpPct === null || hpPct > nova.hpPct) return;
  // A refused cast (mid-channel, between actions) is not spent, so the nova
  // goes off at the first opening instead of vanishing.
  if (
    talentSceneHooks()?.castFreeSpell?.(nova.spellId, nova.radiusMult) === false
  ) {
    return;
  }
  lowHpNovaFired = true;
}

export function resetTalentCombat(): void {
  resetSpells();
  noteCombatClock(0);
  resetMovement();
  resetDefence();
  resetRefusal();
  resetCrit();
  resetStrike();
  resetArmourState();
  resetWindHeals();
  lastTickAt = 0;
  lowHpNovaFired = false;
  lowHpCastsFired = false;
  clearTalentHudEvents();
}

/**
 * Every damage multiplier a learned talent adds to one landed hit: the shared
 * control bonus, the melee-only control and fire-DoT bonuses, the spell bonus
 * inside melee reach, then the coin and Last Stand.
 */
function talentDamageMult(targetId: string, hit?: DamageHit): number {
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
    coinWindowDamageMult(coinBasis()) *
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
function controlDurationMult(): number {
  const pct = combatAbilities().controlDurationPct;
  return pct > 0 ? 1 + pct / 100 : 1;
}

function slowStrength(): number {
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
function stunAfterRoll(ms: number): number {
  const dbl = combatAbilities().stunDouble;
  if (!dbl || dbl.chancePct <= 0) return ms;
  return gameplayRandom() * 100 < dbl.chancePct ? ms * dbl.multiplier : ms;
}

/** Kairos' Due: a weapon hit may stun the target and the line behind it. */
function lineStunOnHit(targetId: string): void {
  const line = combatAbilities().lineStun;
  if (!line || gameplayRandom() * 100 >= line.chancePct) return;
  talentSceneHooks()?.stunLine(
    targetId,
    line.stunMs,
    line.widthWu,
    line.lengthWu,
  );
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
