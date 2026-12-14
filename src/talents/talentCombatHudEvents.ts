/**
 * The HUD's callout queue: the runtime queues an event, the defense scene
 * drains the queue once a frame and turns each one into a callout. This queue
 * is the HUD layer's only state.
 */

/**
 * Notifications the HUD shows for a moment (wind callouts, the Nine Lives
 * save that arms the buffer, a turned crit, a rebuke wave). Spending a charge
 * is already visible as a pip going dark, so it is not a second full-screen
 * beat.
 */
export type TalentHudEvent =
  | { kind: "wind"; label: string; healPct: number }
  | { kind: "saved" }
  | { kind: "critTurned" }
  | { kind: "rebuke" }
  | { kind: "staticSurge" };

const hudEvents: TalentHudEvent[] = [];

/** Queue one callout for the next drain. */
export function queueTalentHudEvent(event: TalentHudEvent): void {
  hudEvents.push(event);
}

/** Take every event queued since the last call (empty when nothing happened). */
export function drainTalentHudEvents(): TalentHudEvent[] {
  if (hudEvents.length === 0) return [];
  const out = hudEvents.slice();
  hudEvents.length = 0;
  return out;
}

/** Drop any queued callout (the runtime resets between nights). */
export function clearTalentHudEvents(): void {
  hudEvents.length = 0;
}
