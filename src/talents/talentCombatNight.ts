import { lastHitAtNow } from "./talentCombatDefence";
import { queueTalentHudEvent } from "./talentCombatHudEvents";
import { armNineLives } from "./talentCombatRefusal";
import {
  playerHpPct,
  talentPlayer,
  talentSceneHooks,
} from "./talentCombatScene";
import { combatAbilities } from "./talentCombatState";
import {
  tickOutOfCombatRegen,
  tickWindHeals,
  triggerWinds,
} from "./talentWinds";

/**
 * Night upkeep: what runs once a frame whether or not a hit lands, and the two
 * once-a-night low-health casts that ride on it.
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

/**
 * One frame of Survivor upkeep: arm Nine Lives, fire any wind whose threshold
 * the player has reached, and pay out the heals and out-of-combat regeneration.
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

/** Clear the tick clock and the two once-a-night casts. */
export function resetNight(): void {
  lastTickAt = 0;
  lowHpNovaFired = false;
  lowHpCastsFired = false;
}
