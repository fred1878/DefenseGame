/** Beat after the last kill before the win screen, so its death is visible. */
export const WIN_HOLD_MS = 800;

/**
 * The beat between the last kill and the win screen. It becomes active on the
 * first clear frame and blocks player damage until it has played out, so an
 * in-flight enemy shot cannot turn the last kill into a loss.
 */
export class DefenseWinHold {
  private remainingMs = 0;

  /** The last-kill beat is playing: the player cannot be hurt. */
  get active(): boolean {
    return this.remainingMs > 0;
  }

  /** Tick once per clear frame; true once the beat has fully played. */
  advance(deltaMs: number): boolean {
    if (this.remainingMs <= 0) this.remainingMs = WIN_HOLD_MS;
    this.remainingMs -= deltaMs;
    return this.remainingMs <= 0;
  }

  /** Drop the beat (a new run, or the night stopped being clear). */
  reset(): void {
    this.remainingMs = 0;
  }
}
