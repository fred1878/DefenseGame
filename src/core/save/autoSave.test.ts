import { afterEach, describe, expect, it, vi } from "vitest";
import { readActiveSaveSlot, setActiveSaveSlot } from "./activeSlot";
import { saveProgress } from "./autoSave";
import { createNewSave } from "./GameState";
import { loadSave } from "./saveRepository";
import { clearSaveFailure } from "./saveHealth";
import { listSaveSlots, loadSaveSlot, writeSaveSlot } from "./saveSlots";
import { SAVE_VERSION } from "./saveTypes";
import {
  activeSaveSlotStorageKey,
  saveSlotStorageKey,
  saveStorageKey,
} from "./storageKeys";

function stubStorage(): Map<string, string> {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      items.set(k, v);
    },
    removeItem: (k: string) => {
      items.delete(k);
    },
  });
  return items;
}

function stubStorageFailing(fail: (key: string) => boolean): void {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (fail(k)) throw new Error("quota exceeded");
      items.set(k, v);
    },
    removeItem: (k: string) => {
      items.delete(k);
    },
  });
}

function saveWith(patch: Partial<ReturnType<typeof createNewSave>>) {
  return Object.assign(createNewSave(), patch);
}

describe("saveProgress", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // A failing write records a save failure in module state; the shared
    // worker would carry it into the next file (saveHealth.test.ts).
    clearSaveFailure();
  });

  it("claims the first slot for a run that has none", () => {
    stubStorage();
    saveProgress(saveWith({ night: 2, gold: 42 }));

    expect(readActiveSaveSlot()).toBe(0);
    expect(loadSave()?.gold).toBe(42);
    expect(loadSaveSlot(0)?.night).toBe(2);
    expect(listSaveSlots()[1]?.empty).toBe(true);
  });

  it("keeps autosaving the run into its active slot", () => {
    stubStorage();
    setActiveSaveSlot(3);
    saveProgress(saveWith({ night: 4 }));
    saveProgress(saveWith({ night: 5, gold: 9 }));

    expect(loadSaveSlot(3)?.night).toBe(5);
    expect(loadSaveSlot(3)?.gold).toBe(9);
    expect(listSaveSlots()[0]?.empty).toBe(true);
  });

  it("skips a slot that holds a save from a newer build", () => {
    const items = stubStorage();
    setActiveSaveSlot(2);
    items.set(
      saveSlotStorageKey(2),
      JSON.stringify({ version: SAVE_VERSION + 1, save: createNewSave() }),
    );
    saveProgress(saveWith({ night: 9 }));

    expect(loadSave()?.night).toBe(9);
    expect(JSON.parse(items.get(saveSlotStorageKey(2)) ?? "{}").version).toBe(
      SAVE_VERSION + 1,
    );
  });

  it("stays slotless when every slot is taken", () => {
    stubStorage();
    for (let index = 0; index < 5; index++) {
      writeSaveSlot(index, createNewSave());
    }
    saveProgress(saveWith({ night: 7 }));

    expect(readActiveSaveSlot()).toBeNull();
    expect(loadSave()?.night).toBe(7);
  });

  it("reports a failed autosave even when the slot write landed", () => {
    // The HUD must not say "saved" when the autosave the next boot reads is gone.
    stubStorageFailing((key) => key === saveStorageKey());
    expect(saveProgress(saveWith({ night: 3 }))).toBe(false);
    expect(loadSaveSlot(0)?.night).toBe(3);
  });

  it("reports a failed slot write even when the autosave landed", () => {
    stubStorageFailing((key) => key === saveSlotStorageKey(0));
    setActiveSaveSlot(0);
    expect(saveProgress(saveWith({ night: 3 }))).toBe(false);
    expect(loadSave()?.night).toBe(3);
  });

  it("ignores a malformed or out-of-range active slot", () => {
    const items = stubStorage();
    items.set(activeSaveSlotStorageKey(), "9");
    expect(readActiveSaveSlot()).toBeNull();
    items.set(activeSaveSlotStorageKey(), "abc");
    expect(readActiveSaveSlot()).toBeNull();
    items.set(activeSaveSlotStorageKey(), "");
    expect(readActiveSaveSlot()).toBeNull();
  });
});
