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

/** Install the learned talents' behaviours; clears any live combat state. */
export function setTalentAbilities(next: TalentAbilities): void {
  abilities = next;
  resetTalentCombat();
  // Gear owns lifesteal and enemies own the death, so they reach these two
  // behaviours through the shared hook registry instead of importing talents.
  setTalentHooks({
    lifestealScale: lifestealMultiplier,
    onEnemyKilled: noteTalentKill,
    spellEchoPowerPct,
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

export function resetTalentCombat(): void {
  stackTimes = [];
  heavyLanded = false;
  riposteArmedUntil = 0;
  riposteCooldownUntil = 0;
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

/**
 * Echo power for a cast from the learned talents: 0 when the roll fails or no
 * echo talent is learned, otherwise the percent of power the repeat keeps.
 */
export function spellEchoPowerPct(rng: () => number = Math.random): number {
  const echo = abilities.spellEcho;
  if (!echo || echo.chancePct <= 0) return 0;
  return rng() * 100 < echo.chancePct ? echo.powerPct : 0;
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
