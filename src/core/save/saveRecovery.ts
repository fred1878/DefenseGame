import type { SaveReadFailure } from "./saveRepository";

/** A save blob the game could not read, kept so the player can download it. */
export type SaveReadNotice =
  | { source: "autosave"; reason: SaveReadFailure; raw: string }
  | { source: "slot"; slotIndex: number; reason: SaveReadFailure; raw: string };

let pending: SaveReadNotice | null = null;
const listeners = new Set<(notice: SaveReadNotice | null) => void>();

function publish(notice: SaveReadNotice | null): void {
  for (const listener of listeners) listener(notice);
}

/** Record an unreadable save so the next screen can tell the player. */
export function noteSaveReadFailure(notice: SaveReadNotice): void {
  pending = notice;
  publish(pending);
}

/** The notice the player has not dismissed yet, or null. */
export function pendingSaveReadFailure(): SaveReadNotice | null {
  return pending;
}

/** Clear the notice after the player saw it (or the panel closed). */
export function clearSaveReadFailure(): void {
  if (pending === null) return;
  pending = null;
  publish(null);
}

/** Subscribe to notices; returns an unsubscribe function. */
export function onSaveReadFailure(
  listener: (notice: SaveReadNotice | null) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drop pending state and listeners between test files. */
export function resetSaveRecoveryForTests(): void {
  pending = null;
  listeners.clear();
}
