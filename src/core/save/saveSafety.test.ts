import { afterEach, describe, expect, it, vi } from "vitest";
import { saveProgress } from "./autoSave";
import { createNewSave } from "./GameState";
import { loadSave, persistSave, unreadableSaveKey } from "./saveRepository";
import { clearSaveFailure, saveFailure } from "./saveHealth";
import { SAVE_VERSION } from "./saveTypes";
import { saveStorageKey } from "./storageKeys";

type Store = Map<string, string>;

function stubStorage(setItem?: (key: string, value: string) => void): Store {
  const map: Store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      setItem?.(key, value);
      map.set(key, value);
    },
    removeItem: (key: string) => map.delete(key),
  });
  return map;
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearSaveFailure();
});

describe("save writes that the browser refuses", () => {
  it("does not throw, and records the failure", () => {
    stubStorage(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => persistSave(createNewSave())).not.toThrow();
    expect(persistSave(createNewSave())).toBe(false);
    expect(saveFailure()).toBe("quota");
  });

  it("keeps the night running when only the slot write fails", () => {
    stubStorage((key) => {
      if (key.includes("slot")) {
        throw new DOMException("full", "QuotaExceededError");
      }
    });
    const save = createNewSave();
    let saved: boolean | null = null;
    expect(() => {
      saved = saveProgress(save);
    }).not.toThrow();
    expect(saved).toBe(false);
    expect(saveFailure()).toBe("quota");
  });
});

describe("unreadable autosaves", () => {
  it("copies a corrupt blob aside before starting fresh", () => {
    const map = stubStorage();
    map.set(saveStorageKey(), "{nope");
    expect(loadSave().night).toBe(1);
    expect(map.get(unreadableSaveKey())).toBe("{nope");
  });

  it("keeps the first copy when a later load is corrupt too", () => {
    const map = stubStorage();
    map.set(unreadableSaveKey(), "older");
    map.set(saveStorageKey(), "{nope");
    loadSave();
    expect(map.get(unreadableSaveKey())).toBe("older");
  });

  it("does not copy a blob from a newer build", () => {
    const map = stubStorage();
    const blob = JSON.stringify({
      version: SAVE_VERSION + 1,
      save: createNewSave(),
    });
    map.set(saveStorageKey(), blob);
    expect(loadSave().night).toBe(1);
    expect(map.get(saveStorageKey())).toBe(blob);
    expect(map.has(unreadableSaveKey())).toBe(false);
  });

  it("gives a save without a run seed one on load", () => {
    const map = stubStorage();
    const save = createNewSave() as Record<string, unknown>;
    delete save.runSeed;
    map.set(saveStorageKey(), JSON.stringify({ version: SAVE_VERSION, save }));
    expect(typeof loadSave().runSeed).toBe("number");
  });
});
