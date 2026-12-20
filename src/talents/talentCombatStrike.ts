import type { DamageHit } from "../combat/rules/DamageSystem";
import { gameplayRandom } from "../core/rng";
import { bankReviveKill } from "./talentBoneChoir";
import { noteLoadedDeckKill } from "./talentCombatCritChance";
import { noteMeleeCritKill, noteSpellCritKill } from "./talentCombatCritDamage";
import {
  isMeleeWeaponHit,
  talentPlayer,
  talentSceneHooks,
} from "./talentCombatScene";
import {
  combatAbilities,
  combatClockMs,
  noteCombatClock,
} from "./talentCombatState";

/**
 * Weapon-hit and kill talents: the wide-arc stacks, the heavy-blow roll,
 * Crushing Blow's push, the riposte window, Second Cut's haste, and what a kill
 * pays (Bloodthirsty's health, Bone Guard's stacks, Gravecall's revive count).
 */

/** When each recent melee hit landed, oldest first (wide-arc stacks). */
let stackTimes: number[] = [];
/** Whether the last `meleeHitMultiplier` roll was a heavy blow. */
let heavyLanded = false;
let riposteArmedUntil = 0;
let riposteCooldownUntil = 0;
/** Second Cut: when the melee-hit haste window ends. */
let meleeHasteUntil = 0;
/** Bone Guard: ally kills banked this fight, each worth weapon damage. */
let allyKillStacks = 0;
/** Bloodthirsty: kills that added max HP this fight. */
let bloodthirstKills = 0;

function pruneStacks(now: number): void {
  const wide = combatAbilities().wideArc;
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
  rng: () => number = gameplayRandom,
): number {
  const abilities = combatAbilities();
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
  const crushing = combatAbilities().crushingBlow;
  if (!crushing || !heavyLanded) return 1;
  return 1 + crushing.knockbackPct / 100;
}

/** An enemy hit the player: open the riposte window unless still cooling. */
export function notePlayerHit(now: number): void {
  const riposte = combatAbilities().riposte;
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
  const abilities = combatAbilities();
  // Second Cut: a melee hit opens a short attack and move speed window.
  const haste = abilities.meleeHaste;
  if (haste) meleeHasteUntil = now + haste.ms;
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
  return {
    riposteStunMs: riposte.stunMs,
    wardMs: abilities.riposteWardMs,
  };
}

const NO_MELEE_HASTE = { attackSpeedPct: 0, moveSpeedPct: 0 };

/**
 * Second Cut: attack and move speed for a moment after a melee hit. Read per
 * frame by the defense scene; zeros once the window lapses or is not learned.
 */
export function meleeHastePct(): {
  attackSpeedPct: number;
  moveSpeedPct: number;
} {
  const haste = combatAbilities().meleeHaste;
  if (!haste || combatClockMs() >= meleeHasteUntil) return NO_MELEE_HASTE;
  return {
    attackSpeedPct: haste.attackSpeedPct,
    moveSpeedPct: haste.moveSpeedPct,
  };
}

/** When the Second Cut window ends, in ms on the scene clock (0 = none). */
export function meleeHasteUntilMs(): number {
  return meleeHasteUntil;
}

/** Bone Guard: weapon damage multiplier bought by ally kills this fight. */
export function weaponDamageMult(): number {
  const stack = combatAbilities().allyKillWeaponDamage;
  return stack ? 1 + (allyKillStacks * stack.pctPerKill) / 100 : 1;
}

/** Bone Guard: ally kills banked this fight (for the HUD). */
export function allyKillStacksNow(): number {
  return allyKillStacks;
}

/** Bloodthirsty: kills that added max HP this fight (for the HUD). */
export function bloodthirstKillsNow(): number {
  return bloodthirstKills;
}

/**
 * An enemy died: Bloodthirsty adds current and max HP to the player for the
 * rest of the fight (the scene hands back a fresh player every night). Momentum
 * stacks are the shared stack runtime's job, fed from the same kill.
 */
export function noteTalentKill(now: number, hit?: DamageHit): void {
  const abilities = combatAbilities();
  const hooks = talentSceneHooks();
  noteCombatClock(now);
  // Reckless Spellweaving: every kill of the night adds spell crit damage.
  noteSpellCritKill();
  // Loaded Deck: every kill loads one more card for the night.
  noteLoadedDeckKill();
  // Gambler's Edge: a melee kill banks a crit damage stack, capped and timed.
  if (hit !== undefined && isMeleeWeaponHit(hit)) noteMeleeCritKill(now);
  // Every death banks toward Gravecall's revive; an ally's killing blow adds
  // one more from `noteAllyKillingBlow`.
  if (abilities.zombieRevive) bankReviveKill(1);
  // Bone Guard: an ally's kill banks weapon damage for the fight, and the
  // player's own melee killing blow heals the allies.
  if (abilities.allyKillWeaponDamage && hit?.origin === "ally") {
    allyKillStacks += 1;
  }
  const allyHeal = abilities.meleeKillHealAlliesPct;
  if (allyHeal > 0 && hit !== undefined && isMeleeWeaponHit(hit)) {
    hooks?.healAllies?.(allyHeal);
  }
  const thirst = abilities.bloodthirst;
  const player = talentPlayer();
  if (!thirst || !player?.alive) return;
  bloodthirstKills += 1;
  player.maxHp += thirst.hpPerKill;
  player.hp = Math.min(player.maxHp, player.hp + thirst.hpPerKill);
  player.onHealed?.(thirst.hpPerKill);
}

/** Drop the wide-arc stacks, the windows and the ally-kill stacks. */
export function resetStrike(): void {
  stackTimes = [];
  heavyLanded = false;
  riposteArmedUntil = 0;
  riposteCooldownUntil = 0;
  meleeHasteUntil = 0;
  allyKillStacks = 0;
  bloodthirstKills = 0;
}
