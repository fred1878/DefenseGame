import { createNewSave, normalizeSave } from "./GameState";
import { migrateRawSave, type RawSave } from "./migrations";
import { SAVE_VERSION, type SaveGame } from "./saveTypes";
import { noteSaveReadFailure } from "./saveRecovery";
import { saveStorageKey } from "./storageKeys";
import { readStored, writeStoredJson, writeStoredRaw } from "./storageWrite";

/**
 * Why a stored save could not be read. `newerVersion` blobs are kept in storage
 * (a newer build wrote them); the other failures are unrecoverable.
 */
export type SaveReadFailure =
  | "corrupt"
  | "invalidShape"
  | "unknownVersion"
  | "newerVersion"
  | "noMigration";

export type SaveReadResult =
  | { ok: true; save: SaveGame; savedAt: number | null }
  | { ok: false; reason: SaveReadFailure };

/** Minimum shape every save version shares (night and gold counters). */
export function isSaveShape(value: unknown): value is RawSave {
  if (typeof value !== "object" || value === null) return false;
  const save = value as Record<string, unknown>;
  return typeof save.night === "number" && typeof save.gold === "number";
}

/**
 * The one validator for stored saves (autosave and slots): parse the
 * `{ version, save, savedAt? }` envelope, check the shape, run the migration
 * chain up to the current version, then normalize.
 */
export function parseStoredSave(raw: string): SaveReadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "corrupt" };
  }
  if (typeof parsed !== "object" || parsed === null) {
    return { ok: false, reason: "corrupt" };
  }
  const blob = parsed as {
    version?: unknown;
    save?: unknown;
    savedAt?: unknown;
  };
  if (!isSaveShape(blob.save)) return { ok: false, reason: "invalidShape" };
  const migrated = migrateRawSave(blob.version, blob.save);
  if (!migrated.ok) return { ok: false, reason: migrated.reason };
  const savedAt =
    typeof blob.savedAt === "number" && Number.isFinite(blob.savedAt)
      ? blob.savedAt
      : null;
  return {
    ok: true,
    save: normalizeSave(migrated.save as unknown as SaveGame),
    savedAt,
  };
}

/** True when a failed read should leave the stored blob in place. */
export function keepUnreadableSave(reason: SaveReadFailure): boolean {
  return reason === "newerVersion";
}

/**
 * Where an autosave that failed to parse is copied before it is replaced, so a
 * corrupt save can still be recovered by hand instead of vanishing on boot.
 */
export function unreadableSaveKey(): string {
  return `${saveStorageKey()}.unreadable`;
}

/** Keep one copy of an unreadable autosave (never overwrite an earlier one). */
function keepUnreadableAutosave(raw: string): void {
  if (readStored(unreadableSaveKey()) !== null) return;
  writeStoredRaw(unreadableSaveKey(), raw);
}

/**
 * Read the autosave. Older versions are migrated; an empty autosave starts a
 * new game. A corrupt one is copied to {@link unreadableSaveKey} first, and a
 * newer-version blob is left alone until the next `persistSave`.
 */
export function loadSave(): SaveGame {
  const raw = readStored(saveStorageKey());
  if (!raw) return createNewSave();
  const read = parseStoredSave(raw);
  if (read.ok) return read.save;
  if (!keepUnreadableSave(read.reason)) keepUnreadableAutosave(raw);
  noteSaveReadFailure({ source: "autosave", reason: read.reason, raw });
  return createNewSave();
}

/** Write the autosave; false when the browser refused the write (see saveHealth). */
export function persistSave(save: SaveGame): boolean {
  return writeStoredJson(saveStorageKey(), { version: SAVE_VERSION, save });
}
