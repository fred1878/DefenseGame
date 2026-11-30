import { noteSaveFailure } from "./saveHealth";

/** True for the browser's "storage is full" error (Safari and Chrome differ). */
export function isQuotaError(err: unknown): boolean {
  if (typeof DOMException !== "undefined" && err instanceof DOMException) {
    return (
      err.name === "QuotaExceededError" ||
      err.name === "NS_ERROR_DOM_QUOTA_REACHED"
    );
  }
  return err instanceof Error && /quota/i.test(err.message);
}

/**
 * Write a string to localStorage. Never throws: a failed write is recorded in
 * `saveHealth` so the HUD can say progress was not saved, and the night keeps
 * running instead of blowing up inside a scene update.
 */
export function writeStoredRaw(key: string, raw: string): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(key, raw);
    return true;
  } catch (err) {
    noteSaveFailure(isQuotaError(err) ? "quota" : "unavailable");
    return false;
  }
}

/** Serialise and write; a value that cannot be stringified is a failed write. */
export function writeStoredJson(key: string, value: unknown): boolean {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    noteSaveFailure("invalid");
    return false;
  }
  return writeStoredRaw(key, raw);
}

/** Remove a key; a failure here cannot lose progress, so it is ignored. */
export function removeStored(key: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to do: the key is gone from the game's point of view either way.
  }
}

/** Read a key without throwing, or null when storage is unavailable. */
export function readStored(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
