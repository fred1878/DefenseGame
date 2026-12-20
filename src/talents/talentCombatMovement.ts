import {
  combatAbilities,
  combatClockMs,
  noteCombatClock,
} from "./talentCombatState";
import { sampleRewindHp } from "./talentCombatRefusal";

/**
 * Movement state: how long the player has stood still, how long it has moved,
 * and the Hold the Line steps that follow from it. The scene reports movement
 * once a frame, so the ramps here are read rather than computed per tick.
 */

/** When the player last moved (0 = not tracked yet). */
let stillSince = 0;
/** When the current run of movement started (-1 = standing still). */
let movingSince = -1;
/** Hold the Line's planted steps and the clock they decay on. */
let holdSteps = 0;
let holdAt = 0;
let holdCarryMs = 0;

export function noteTalentMovement(now: number, moving: boolean): void {
  noteCombatClock(now);
  updateHoldSteps(now, moving);
  if (moving || stillSince <= 0) stillSince = now;
  if (moving) {
    if (movingSince < 0) movingSince = now;
  } else {
    movingSince = -1;
  }
  sampleRewindHp(now);
}

/** Hold the Line: one step per `stepMs` planted, one lost per `decayMs` moving. */
function updateHoldSteps(now: number, moving: boolean): void {
  const line = combatAbilities().holdTheLine;
  const dt = holdAt > 0 ? Math.max(0, now - holdAt) : 0;
  holdAt = now;
  if (!line) {
    holdSteps = 0;
    holdCarryMs = 0;
    return;
  }
  if (!moving) {
    holdCarryMs = 0;
    const planted = Math.max(0, now - stillSince);
    holdSteps = Math.min(line.maxSteps, Math.floor(planted / line.stepMs));
    return;
  }
  holdCarryMs += dt;
  const drop = Math.floor(holdCarryMs / line.decayMs);
  if (drop > 0) {
    holdSteps = Math.max(0, holdSteps - drop);
    holdCarryMs -= drop * line.decayMs;
  }
}

/** Hold the Line's planted steps right now (0 when it is not learned). */
export function holdStepsNow(): number {
  return holdSteps;
}

/**
 * Hold the Line's planted ring: the share (0…1) of its steps banked right now.
 * It fills over `stepMs` while still and gives the current step back over
 * `decayMs` while moving, so the ring drains at the rate the reduction does.
 * Null when the tree did not learn the talent.
 */
export function holdTheLineRing(): number | null {
  const line = combatAbilities().holdTheLine;
  if (!line) return null;
  const max = Math.max(1, line.maxSteps);
  let filled = holdSteps / max;
  if (movingSince >= 0) {
    const losing = Math.min(holdSteps, holdCarryMs / Math.max(1, line.decayMs));
    filled -= losing / max;
  } else if (holdSteps < line.maxSteps) {
    const into = Math.max(
      0,
      combatClockMs() - stillSince - holdSteps * line.stepMs,
    );
    filled += Math.min(1, into / Math.max(1, line.stepMs)) / max;
  }
  return Math.min(1, Math.max(0, filled));
}

/**
 * Static Charge's ramp, 0…1: how far it has built since the player last moved.
 * 0 when the talent is not learned, which is also what the aura and the HUD
 * tile show as "off".
 */
export function stillnessRamp(): number {
  const still = combatAbilities().stillness;
  if (!still || stillSince <= 0 || still.rampMs <= 0) return 0;
  return Math.min(
    1,
    Math.max(0, (combatClockMs() - stillSince) / still.rampMs),
  );
}

/** Extra lightning knockback percent from a full Static Charge. */
export function stillnessLightningKnockbackPct(): number {
  const still = combatAbilities().stillness;
  return still ? stillnessRamp() * still.lightningKnockbackPct : 0;
}

/** Sands of Time: live move-speed percent while moving (0 = off or still). */
export function movingSpeedPctNow(): number {
  const speed = combatAbilities().movingSpeed;
  if (!speed || movingSince < 0 || speed.rampMs <= 0) return 0;
  const ramp = Math.min(
    1,
    Math.max(0, (combatClockMs() - movingSince) / speed.rampMs),
  );
  return speed.minPct + (speed.maxPct - speed.minPct) * ramp;
}

/** Move speed multiplier from Sands of Time: ramps while the player moves. */
export function movingSpeedMult(): number {
  const pct = movingSpeedPctNow();
  return pct > 0 ? 1 + pct / 100 : 1;
}

/** Still Field: flat reduction once the player has stood still long enough. */
export function flatReductionMult(): number {
  const field = combatAbilities().stillField;
  if (!field || stillSince <= 0) return 1;
  return combatClockMs() - stillSince >= field.stillMs ? field.multiplier : 1;
}

/** Drop the tracked movement and the planted steps. */
export function resetMovement(): void {
  stillSince = 0;
  movingSince = -1;
  holdSteps = 0;
  holdAt = 0;
  holdCarryMs = 0;
}
