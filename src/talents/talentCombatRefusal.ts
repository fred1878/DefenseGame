import { gameplayRandom } from "../core/rng";
import { queueTalentHudEvent } from "./talentCombatHudEvents";
import { combatAbilities, combatClockMs } from "./talentCombatState";
import { talentPlayer } from "./talentCombatScene";
import type { TalentAbility } from "./talentTypes";

/**
 * The night's one refusal and what it pays: the fatal hit is refused at an HP
 * floor, a ward makes the next hits miss, and Rewind restores health from a
 * short sample of the recent past. Nine Lives is the same idea in smaller
 * pieces — a lethal hit is survived once, then a few more hits are absorbed.
 */

/** Refused-death charge spent this night (Second Chance and Rewind share it). */
let refusalUsed = false;
/** Ward from a refused death; player hits are ignored until it ends. */
let wardUntilMs = 0;
/** Nine Lives: armed, and the hits it still ignores. */
let nineLivesArmed = false;
let nineLivesCharges = 0;
/** Recent HP samples, oldest first (Rewind). */
const hpHistory: Array<{ at: number; hp: number }> = [];
/** Rewind samples HP this often; the window itself is the node's. */
const HP_SAMPLE_MS = 250;

/** The refusal that paid a ward: Rewind, Second Chance, or Fate's Favour. */
export function wardSource(): TalentAbility | null {
  const abilities = combatAbilities();
  const rewind = abilities.rewind;
  if (rewind) return { kind: "rewind", ...rewind };
  const secondChance = abilities.refuseDeath;
  if (secondChance) return { kind: "refuseDeath", ...secondChance };
  const fate = abilities.fateRoll;
  return fate ? { kind: "fateRoll", ...fate } : null;
}

/** When the live ward ends, in ms on the scene clock (0 = none). */
export function wardUntilMsNow(): number {
  return wardUntilMs;
}

/**
 * The night's one refusal. Rewind supersedes Second Chance: a build that has
 * both refuses through Rewind's payload, and Second Chance's guard adds
 * nothing on top of it.
 */
function activeRefusal(): { hpFloor: number; wardMs: number } | null {
  const abilities = combatAbilities();
  const rewind = abilities.rewind;
  if (rewind) return { hpFloor: 1, wardMs: rewind.wardMs };
  return abilities.refuseDeath;
}

/**
 * HP floor a lethal hit is refused at, or null when no charge is left.
 * Fate's Favour has to roll a crit first; the unconditional refusals
 * (Second Chance, Rewind) do not.
 */
export function refuseLethal(critChancePct: number): number | null {
  if (refusalUsed) return null;
  const fate = combatAbilities().fateRoll;
  if (fate && gameplayRandom() * 100 < critChancePct) {
    refusalUsed = true;
    return 1;
  }
  const refusal = activeRefusal();
  if (!refusal) return null;
  refusalUsed = true;
  return Math.max(1, refusal.hpFloor);
}

/** Payload of a refused death: the ward, then Rewind's health restore. */
export function deathRefused(): void {
  const abilities = combatAbilities();
  const wardMs = Math.max(
    activeRefusal()?.wardMs ?? 0,
    abilities.fateRoll?.wardMs ?? 0,
  );
  if (wardMs > 0) wardUntilMs = combatClockMs() + wardMs;
  const rewind = abilities.rewind;
  const player = talentPlayer();
  if (!rewind || !player) return;
  const snapshot = hpAt(combatClockMs() - rewind.windowMs);
  if (snapshot === null) return;
  player.hp = Math.max(player.hp, Math.min(player.maxHp, snapshot));
}

/** A ward is up: player hits are ignored while it runs. */
export function playerWarding(): boolean {
  return wardUntilMs > 0 && combatClockMs() < wardUntilMs;
}

/** Arm Nine Lives once the player sits at 1 HP (a refused death lands there). */
export function armNineLives(): void {
  const lives = combatAbilities().nineLives;
  const player = talentPlayer();
  if (!lives || nineLivesArmed || !player?.alive) return;
  if (player.hp > 1) return;
  nineLivesArmed = true;
  nineLivesCharges = lives.hits;
}

/**
 * Nine Lives: ignore this hit while charges remain. Every hit that would deal
 * damage spends one; a sub-1 tick is left to land instead of buying a free
 * pass (there is no size floor).
 */
export function nineLivesAbsorb(dealt: number): boolean {
  if (nineLivesCharges <= 0) return false;
  if (!combatAbilities().nineLives || dealt < 1) return false;
  nineLivesCharges -= 1;
  return true;
}

/** A lethal hit Nine Lives has not armed on yet: survive it and arm. */
export function nineLivesSave(): boolean {
  const lives = combatAbilities().nineLives;
  if (!lives || nineLivesArmed) return false;
  nineLivesArmed = true;
  nineLivesCharges = lives.hits;
  queueTalentHudEvent({ kind: "saved" });
  return true;
}

/** Nine Lives' buffer for the HUD pips (null when the tree did not learn it). */
export function nineLivesState(): {
  armed: boolean;
  charges: number;
  max: number;
} | null {
  const lives = combatAbilities().nineLives;
  if (!lives) return null;
  return { armed: nineLivesArmed, charges: nineLivesCharges, max: lives.hits };
}

/** Keep a few seconds of HP so Rewind has something to restore. */
export function sampleRewindHp(now: number): void {
  const player = talentPlayer();
  if (!player) return;
  const last = hpHistory[hpHistory.length - 1];
  if (last && now - last.at < HP_SAMPLE_MS) return;
  hpHistory.push({ at: now, hp: player.hp });
  const keepMs = (combatAbilities().rewind?.windowMs ?? 0) + 1000;
  while (hpHistory.length > 1 && now - hpHistory[0]!.at > keepMs) {
    hpHistory.shift();
  }
}

/** Newest HP sample at or before `at` (the oldest sample when none is that old). */
function hpAt(at: number): number | null {
  let found: number | null = null;
  for (const sample of hpHistory) {
    if (sample.at > at) break;
    found = sample.hp;
  }
  return found ?? hpHistory[0]?.hp ?? null;
}

/** Drop the night's refusal, ward, Nine Lives and HP history. */
export function resetRefusal(): void {
  refusalUsed = false;
  wardUntilMs = 0;
  nineLivesArmed = false;
  nineLivesCharges = 0;
  hpHistory.length = 0;
}
