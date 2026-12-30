import { gameplayRandom } from "../core/rng";
import { gearArmourIsAllMail } from "../gear/gearRuntime";
import { noteArmourStack } from "./talentArmour";
import { noteLoadedDeckHitTaken } from "./talentCombatCritChance";
import { gravePactDamageTakenMult } from "./talentBoneChoir";
import { queueTalentHudEvent } from "./talentCombatHudEvents";
import { holdStepsNow } from "./talentCombatMovement";
import { playerHpPct, talentSceneHooks } from "./talentCombatScene";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/**
 * What happens to a hit the player takes: the stacks it banks (Grit, Adaptive
 * Armor, Thunderous Rebuke), and every multiplier and flat value the resolver
 * asks for after armour — Hold the Line, Last Stand, Shieldwall,
 * Stubborn, De-sync and the cast guards.
 */

/** When each hit taken landed, for Grit's stacks. */
const hitTakenAt: number[] = [];
/** When the player last took a hit (null = not yet this night). */
let lastHitAt: number | null = null;
/** Thunderous Rebuke: hits taken since the last shockwave. */
let rebukeHits = 0;
/** Spell cast phase the scene last reported (null = idle). */
let castPhase: "windup" | "channeling" | null = null;

/** The scene reports the player's spell phase each frame (Still Hour, Due Time). */
export function noteTalentCastPhase(
  phase: "windup" | "channeling" | null,
): void {
  castPhase = phase;
}

/** When the player last took a hit (null before the first one this night). */
export function lastHitAtNow(): number | null {
  return lastHitAt;
}

/** Hits taken since the last Thunderous Rebuke shockwave. */
export function rebukeHitsNow(): number {
  return rebukeHits;
}

/** When the newest hit taken landed (undefined before the first one). */
export function newestHitTakenAt(): number | undefined {
  return hitTakenAt[hitTakenAt.length - 1];
}

/** Grit's banked stacks: hits taken inside the window, dropped after the hold. */
export function gritStacks(): number {
  const grit = combatAbilities().gritStacks;
  if (!grit) return 0;
  while (
    hitTakenAt.length > 0 &&
    combatClockMs() - hitTakenAt[0]! > grit.holdMs
  ) {
    hitTakenAt.shift();
  }
  return Math.min(grit.maxStacks, hitTakenAt.length);
}

/** Scene hook: a hit taken landed (Grit and Adaptive Armor bank a stack). */
export function noteTalentPlayerHitTaken(): void {
  const abilities = combatAbilities();
  const now = combatClockMs();
  lastHitAt = now;
  noteArmourStack();
  noteLoadedDeckHitTaken();
  const grit = abilities.gritStacks;
  if (grit) {
    hitTakenAt.push(now);
    while (hitTakenAt.length > 0 && now - hitTakenAt[0]! > grit.holdMs) {
      hitTakenAt.shift();
    }
  }
  const rebuke = abilities.thunderousRebuke;
  if (rebuke) {
    rebukeHits += 1;
    if (rebukeHits >= rebuke.hits) {
      rebukeHits = 0;
      queueTalentHudEvent({ kind: "rebuke" });
      talentSceneHooks()?.rebuke?.(
        rebuke.weaponDamagePct,
        rebuke.maxHpPct,
        rebuke.knockbackWu,
        rebuke.radiusWu,
      );
    }
  }
}

/** Flat reduction from the Survivor pieces, added after the gear total. */
export function flatReductionBonus(): number {
  const ctx = talentFlatReductionContext();
  return ctx.holdSteps + ctx.lowHp + ctx.cornered + ctx.grit;
}

function talentFlatReductionContext(): {
  holdSteps: number;
  lowHp: number;
  cornered: number;
  grit: number;
} {
  const abilities = combatAbilities();
  const line = abilities.holdTheLine;
  const low = abilities.lowHpReduction;
  const cornered = abilities.cornered;
  const grit = abilities.gritStacks;
  const hpPct = playerHpPct();
  let lowHp = 0;
  if (low && hpPct !== null && low.fromHpPct > 0) {
    const fall = Math.max(
      0,
      Math.min(1, (low.fromHpPct - hpPct) / low.fromHpPct),
    );
    lowHp = low.maxBonus * fall;
  }
  const corneredBonus =
    cornered && hpPct !== null && hpPct <= cornered.hpPct
      ? cornered.flatReduction
      : 0;
  return {
    holdSteps: line ? holdStepsNow() : 0,
    lowHp,
    cornered: corneredBonus,
    grit: grit ? grit.perStack * gritStacks() : 0,
  };
}

/** Iron Stomach: every heal the player receives is this much larger. */
export function healingReceivedMult(): number {
  const heal = combatAbilities().healingReceived;
  return heal ? 1 + heal.pct / 100 : 1;
}

/** Shieldwall: ranged hits land softer while every armour slot is mail. */
export function rangedHitMult(): number {
  const guard = combatAbilities().mailRangedGuard;
  if (!guard || !gearArmourIsAllMail()) return 1;
  return Math.max(0, 1 - guard.reductionPct / 100);
}

/** Undying Will: melee damage rising as health falls below `fromHpPct`. */
export function meleeDamageMult(): number {
  const low = combatAbilities().lowHpMeleeDamage;
  const hpPct = playerHpPct();
  if (!low || hpPct === null || low.fromHpPct <= 0) return 1;
  const missing = Math.min(
    1,
    Math.max(0, (low.fromHpPct - hpPct) / low.fromHpPct),
  );
  return 1 + (low.maxBonusPct * missing) / 100;
}

/** Stubborn: a chance to shrug off an enemy crit. */
export function ignoreEnemyCrit(): boolean {
  const ignore = combatAbilities().critIgnore;
  if (!ignore) return false;
  const turned = gameplayRandom() * 100 < ignore.chancePct;
  if (turned) queueTalentHudEvent({ kind: "critTurned" });
  return turned;
}

/**
 * Every multiplier that lands on damage taken after armour and flat reduction
 * (Grave Pact, Still Hour's channel guard, Due Time's cast guard).
 */
export function damageTakenMult(): number {
  const abilities = combatAbilities();
  let mult = gravePactDamageTakenMult();
  if (castPhase === "channeling" && abilities.channelGuard) {
    mult *= abilities.channelGuard.damageTakenMult;
  }
  // Due Time covers the cast windup (`castMs`) only; the channel belongs to
  // Still Hour.
  if (castPhase === "windup" && abilities.castGuard) {
    mult *= Math.max(0, 1 - abilities.castGuard.pct / 100);
  }
  return mult;
}

/** De-sync: a hit taken deals no damage. */
export function dodgePlayerHit(): boolean {
  const dodge = combatAbilities().dodge;
  return Boolean(
    dodge && dodge.chancePct > 0 && gameplayRandom() * 100 < dodge.chancePct,
  );
}

/** Stolen Frame: return an ignored hit to its attacker. */
export function reflectIgnoredHit(amount: number, attackerId?: string): void {
  const reflect = combatAbilities().reflectIgnoredHit;
  if (!reflect || !attackerId) return;
  talentSceneHooks()?.reflectHit(attackerId, amount, reflect.stunMs);
}

/** Drop the hit stacks, the rebuke counter and the reported cast phase. */
export function resetDefence(): void {
  hitTakenAt.length = 0;
  lastHitAt = null;
  rebukeHits = 0;
  castPhase = null;
}
