import type { NightEndOutcome } from "../../systems/nightEndRules";

/** Beat between the deciding moment and the end screen, so it is visible. */
export const NIGHT_END_HOLD_MS = 800;

/**
 * The beat between the moment a night is decided and the end screen: on a win
 * the last kills play out, on a loss the player's death does. The first decided
 * result is latched, so enemies that die while the beat plays cannot change it.
 */
export class DefenseNightEndHold {
  /** The latched result while its beat plays, or null. */
  outcome: NightEndOutcome | null = null;
  private remainingMs = 0;

  /** A result is settled and its beat is playing. */
  get active(): boolean {
    return this.outcome !== null;
  }

  /** Latch the first decided result, then tick; true once the beat has played. */
  advance(outcome: NightEndOutcome, deltaMs: number): boolean {
    this.outcome ??= outcome;
    if (this.remainingMs <= 0) this.remainingMs = NIGHT_END_HOLD_MS;
    this.remainingMs -= deltaMs;
    return this.remainingMs <= 0;
  }

  /** Drop the beat (a new run, or a win that stopped applying). */
  reset(): void {
    this.outcome = null;
    this.remainingMs = 0;
  }
}
