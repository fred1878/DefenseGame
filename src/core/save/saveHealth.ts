/**
 * Why a save write or read failed. `quota` is the common one on phones (the
 * 5 MB localStorage cap, or Safari private mode refusing writes); the others
 * mean the browser blocked storage or the value could not be serialised.
 */
export type SaveFailure = "quota" | "unavailable" | "invalid";

let failure: SaveFailure | null = null;
const listeners = new Set<(failure: SaveFailure | null) => void>();

/** Record a failed save write and tell the HUD to show it. */
export function noteSaveFailure(reason: SaveFailure): void {
  failure = reason;
  for (const listener of listeners) listener(reason);
}

/** Clear the notice once a later write succeeds. */
export function clearSaveFailure(): void {
  if (failure === null) return;
  failure = null;
  for (const listener of listeners) listener(null);
}

/** The current failure, or null when saving works. */
export function saveFailure(): SaveFailure | null {
  return failure;
}

/** Subscribe to changes; returns an unsubscribe function. */
export function onSaveFailure(
  listener: (failure: SaveFailure | null) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** One line for the HUD, or null when there is nothing to report. */
export function saveFailureMessage(reason: SaveFailure | null): string | null {
  if (reason === null) return null;
  if (reason === "quota") {
    return "Progress not saved: storage is full.";
  }
  return "Progress not saved: this browser blocked storage.";
}
