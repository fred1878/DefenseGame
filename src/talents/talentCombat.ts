import type { Damageable } from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { setTalentHooks } from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentLogic";

/**
 * Combat state for the talent behaviours a flat stat cannot express: wide-arc
 * stacks, the riposte window, the heavy-blow roll and the health a Bloodthirsty
 * kill adds.
 *
 * Flurry and momentum are *not* here: they are stacking buffs, so they ride the
 * shared `StackBuffs` runtime that gear mechanics use. `talentStackBuffDefs`
 * hands their defs to `gearRuntime`, where they merge with item stacks of the
 * same id and stack on the same weapon hit / kill.
 */
let abilities: TalentAbilities = emptyAbilities();
/** When each recent melee hit landed, oldest first (wide-arc stacks). */
let stackTimes: number[] = [];
/** Whether the last `meleeHitMultiplier` roll was a heavy blow. */
let heavyLanded = false;
let riposteArmedUntil = 0;
let riposteCooldownUntil = 0;
/** The player a Bloodthirsty kill grants HP to (set by the defense scene). */
let playerRef: Damageable | null = null;
/** Combustion stacks: hits that could crit and did not, since the last crit. */
let nonCritStacks = 0;
/** Last clock the scene reported, for the stillness ramp. */
let nowMs = 0;
/** When the player last moved (0 = not tracked yet). */
let stillSince = 0;

export type TalentControlStatus = {
  rooted: boolean;
  stunned: boolean;
  slowed: boolean;
};

/** Scene behaviour the talent runtime cannot reach itself (null before/after a night). */
export type TalentSceneHooks = {
  controlStatus: (enemyId: string) => TalentControlStatus;
  spawnKeg: (targetId: string) => void;
  applyBurn: (targetId: string, dps: number) => void;
};

let sceneHooks: TalentSceneHooks | null = null;

/** Install the learned talents' behaviours; clears any live combat state. */
export function setTalentAbilities(next: TalentAbilities): void {
  abilities = next;
  resetTalentCombat();
  // Gear owns lifesteal and enemies own the death, so they reach these two
  // behaviours through the shared hook registry instead of importing talents.
  setTalentHooks({
    lifestealScale: lifestealMultiplier,
    onEnemyKilled: noteTalentKill,
    spellEcho: () => abilities.spellEcho,
    spellDamageMult: stillnessSpellDamageMult,
    lightningKnockbackPct: stillnessLightningKnockbackPct,
    critChanceBonusPct: critChanceBonus,
    critDamageBonusPct: critDamageBonus,
    onPlayerCrit: noteCrit,
    onPlayerNonCrit: noteNonCrit,
    damageDealtMult: damageAgainstControlled,
  });
}

export function talentCombatAbilities(): TalentAbilities {
  return abilities;
}

/**
 * Stack buffs the learned talents grant, in the gear-mechanic vocabulary so
 * both sources share one runtime (`StackBuffs` merges the ids). Blade's flurry
 * is melee only, so it merges with melee item flurry and never with a shot's.
 */
export function talentStackBuffDefs(learned: TalentAbilities): StackBuffDef[] {
  const defs: StackBuffDef[] = [];
  if (learned.flurry) {
    defs.push({
      id: "flurryMelee",
      perStackPct: learned.flurry.pctPerStack,
      maxStacks: learned.flurry.maxStacks,
      durationMs: learned.flurry.ms,
    });
  }
  if (learned.momentum) {
    defs.push({
      id: "momentum",
      perStackPct: learned.momentum.pctPerStack,
      maxStacks: learned.momentum.maxStacks,
      durationMs: learned.momentum.ms,
    });
  }
  return defs;
}

/** Scene hook: the player Bloodthirsty heals on a kill (null when gone). */
export function setTalentPlayer(player: Damageable | null): void {
  playerRef = player;
}

/** Install the scene hooks for one night (null on teardown). */
export function setTalentSceneHooks(next: TalentSceneHooks | null): void {
  sceneHooks = next;
}

/** Scene hook: report whether the player moved this frame. */
export function noteTalentMovement(now: number, moving: boolean): void {
  nowMs = now;
  if (moving || stillSince <= 0) stillSince = now;
}

export function resetTalentCombat(): void {
  stackTimes = [];
  heavyLanded = false;
  riposteArmedUntil = 0;
  riposteCooldownUntil = 0;
  nonCritStacks = 0;
  stillSince = 0;
  nowMs = 0;
}

function pruneStacks(now: number): void {
  const wide = abilities.wideArc;
  if (!wide) {
    stackTimes = [];
    return;
  }
  stackTimes = stackTimes.filter((at) => now - at < wide.ms);
}

/** Wide-arc stacks alive at `now` (prunes expired ones). */
export function wideArcStacks(now: number): number {
  pruneStacks(now);
  return stackTimes.length;
}

/**
 * Multiplier on one melee hit: the wide-arc stacks already banked, times a
 * heavy-blow roll. Call once per enemy hit.
 */
export function meleeHitMultiplier(
  now: number,
  rng: () => number = Math.random,
): number {
  const wide = abilities.wideArc;
  let mult =
    1 + ((wide ? wideArcStacks(now) : 0) * (wide?.pctPerStack ?? 0)) / 100;
  const heavy = abilities.heavyBlow;
  heavyLanded = Boolean(heavy && rng() * 100 < heavy.chancePct);
  if (heavy && heavyLanded) mult *= heavy.multiplier;
  return mult;
}

/**
 * Knockback multiplier for the current hit: Crushing Blow doubles the push of
 * a heavy blow (100% extra), and is 1 for every other hit.
 */
export function crushingBlowKnockbackMul(): number {
  const crushing = abilities.crushingBlow;
  if (!crushing || !heavyLanded) return 1;
  return 1 + crushing.knockbackPct / 100;
}

/** An enemy hit the player: open the riposte window unless still cooling. */
export function notePlayerHit(now: number): void {
  const riposte = abilities.riposte;
  if (!riposte || now < riposteCooldownUntil) return;
  riposteArmedUntil = now + riposte.windowMs;
  riposteCooldownUntil = now + riposte.cooldownMs;
}

/**
 * A melee hit landed: bank a wide-arc stack and, if a riposte window is open,
 * spend it. Returns the stun and invulnerability the answer grants.
 */
export function noteMeleeHit(now: number): {
  riposteStunMs: number;
  wardMs: number;
} {
  const wide = abilities.wideArc;
  if (wide) {
    pruneStacks(now);
    stackTimes.push(now);
    if (stackTimes.length > wide.maxStacks) stackTimes.shift();
  }
  const riposte = abilities.riposte;
  if (!riposte || now > riposteArmedUntil) {
    return { riposteStunMs: 0, wardMs: 0 };
  }
  riposteArmedUntil = 0;
  return { riposteStunMs: riposte.stunMs, wardMs: abilities.riposteWardMs };
}

/**
 * An enemy died: Bloodthirsty adds current and max HP to the player for the
 * rest of the fight (the scene hands back a fresh player every night). Momentum
 * stacks are the shared stack runtime's job, fed from the same kill.
 */
export function noteTalentKill(_now: number): void {
  const thirst = abilities.bloodthirst;
  const player = playerRef;
  if (!thirst || !player?.alive) return;
  player.maxHp += thirst.hpPerKill;
  player.hp = Math.min(player.maxHp, player.hp + thirst.hpPerKill);
  player.onHealed?.(thirst.hpPerKill);
}

/** 0..1: how far the stillness ramp has built since the player last moved. */
function stillnessRamp(): number {
  const still = abilities.stillness;
  if (!still || stillSince <= 0 || still.rampMs <= 0) return 0;
  return Math.min(1, Math.max(0, (nowMs - stillSince) / still.rampMs));
}

function stillnessSpellDamageMult(): number {
  const still = abilities.stillness;
  return still ? 1 + (stillnessRamp() * still.maxSpellDamagePct) / 100 : 1;
}

function stillnessLightningKnockbackPct(): number {
  const still = abilities.stillness;
  return still ? stillnessRamp() * still.lightningKnockbackPct : 0;
}

function controlOf(enemyId: string): TalentControlStatus | null {
  return sceneHooks ? sceneHooks.controlStatus(enemyId) : null;
}

function isControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned || s.slowed);
}

function isHardControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned);
}

function critChanceBonus(targetId: string): number {
  const comb = abilities.combustion;
  let bonus = comb ? nonCritStacks * comb.critChancePct : 0;
  if (abilities.critVsControlPct > 0 && isHardControlled(targetId)) {
    bonus += abilities.critVsControlPct;
  }
  return bonus;
}

function critDamageBonus(): number {
  const comb = abilities.combustion;
  return comb ? nonCritStacks * comb.critDamagePct : 0;
}

/** A hit that names a spell id (not a weapon swing, shot or gear proc). */
function isSpellSource(source?: string): boolean {
  return (
    source !== undefined &&
    source !== "melee" &&
    source !== "ranged" &&
    source !== "proc" &&
    source !== "thorns"
  );
}

function noteCrit(targetId: string, source?: string): void {
  if (abilities.combustion) nonCritStacks = 0;
  if (abilities.powderKeg) sceneHooks?.spawnKeg(targetId);
  const burn = abilities.spellCritBurn;
  if (burn && isSpellSource(source)) sceneHooks?.applyBurn(targetId, burn.dps);
}

function noteNonCrit(): void {
  if (abilities.combustion) nonCritStacks += 1;
}

function damageAgainstControlled(targetId: string): number {
  const pct = abilities.damageVsControlPct;
  return pct > 0 && isControlled(targetId) ? 1 + pct / 100 : 1;
}

/** "Sweeping Strikes" chance for this build (0 = off). */
export function sweepingStrikeChance(): number {
  return abilities.sweeping?.chancePct ?? 0;
}

/**
 * Lifesteal multiplier from "Hang On": flat at full health, rising to
 * `maxMultiplier` on the last hit point.
 */
export function lifestealMultiplier(hp: number, maxHp: number): number {
  const hang = abilities.hangOn;
  if (!hang || maxHp <= 0) return 1;
  const missing = Math.min(1, Math.max(0, 1 - hp / maxHp));
  return 1 + missing * (hang.maxMultiplier - 1);
}
