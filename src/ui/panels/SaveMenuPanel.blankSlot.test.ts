import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readActiveSaveSlot,
  setActiveSaveSlot,
} from "../../core/save/activeSlot";
import { saveProgress } from "../../core/save/autoSave";
import { createNewSave } from "../../core/save/GameState";
import { clearSaveFailure } from "../../core/save/saveHealth";
import { loadSave } from "../../core/save/saveRepository";
import { loadSaveSlot, writeSaveSlot } from "../../core/save/saveSlots";
import type { SaveGame } from "../../core/save/saveTypes";
import { restoreFontLoading } from "../../test/fontLoading";
import { asScene, fakeScene, UI_AUDIO_KEYS } from "../../test/fakeScene";
import type { Button, Tap } from "../gearPanel/dgPanelKit";
import type { SaveMenuCommand } from "../saveMenu/saveMenuLogic";
import { saveMenuLayout } from "../saveMenu/saveMenuLayout";
import { SaveMenuPanel } from "./SaveMenuPanel";

type Internals = {
  saveBtn: Button;
  loadBtn: Button;
  deleteBtn: Button;
  startNewBtn: Button;
  confirmBtn: Button;
  rows: Array<{ tap: Tap }>;
  dispatch(command: SaveMenuCommand): void;
};

const run = (night: number, gold: number): SaveGame =>
  Object.assign(createNewSave(), { night, gold });

let failWrites = false;

beforeEach(() => {
  const items = new Map<string, string>();
  failWrites = false;
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites) throw new DOMException("full", "QuotaExceededError");
      items.set(k, v);
    },
    removeItem: (k: string) => {
      items.delete(k);
    },
  });
});

afterEach(async () => {
  failWrites = false;
  clearSaveFailure();
  await restoreFontLoading();
  vi.unstubAllGlobals();
});

function open(getSave: () => SaveGame | null) {
  const onStartNew = vi.fn();
  const panel = new SaveMenuPanel(
    asScene(fakeScene({ audio: UI_AUDIO_KEYS })),
    getSave,
    vi.fn(),
    onStartNew,
  );
  const ui = panel as unknown as Internals;
  const select = (i: number) => ui.rows[i]!.tap.zone.emit("pointerup");
  const tap = (b: Button) => b.tap.zone.emit("pointerup");
  return { panel, ui, select, tap, onStartNew };
}

describe("SaveMenuPanel blank slots", () => {
  it("saves the current run into a blank slot and moves later autosaves there", () => {
    const current = run(6, 842);
    saveProgress(current);
    const { panel, ui, select, tap, onStartNew } = open(() => current);

    select(1);
    expect(ui.saveBtn.visible).toBe(true);
    expect(ui.saveBtn.enabled).toBe(true);
    expect(ui.startNewBtn.visible).toBe(true);
    expect(ui.loadBtn.visible).toBe(false);
    expect(ui.deleteBtn.visible).toBe(false);
    expect(ui.startNewBtn.box.x).toBeGreaterThanOrEqual(
      ui.saveBtn.box.x + ui.saveBtn.box.w,
    );

    tap(ui.saveBtn);
    expect(onStartNew).not.toHaveBeenCalled();
    expect(loadSaveSlot(1)).toMatchObject({ night: 6, gold: 842 });
    expect(readActiveSaveSlot()).toBe(1);
    expect(panel.e2eSlotBadge(0)).toBe("");
    expect(panel.e2eSlotBadge(1)).toBe("LIVE · AUTOSAVE");
    expect(ui.startNewBtn.visible).toBe(false);
    expect(ui.loadBtn.visible).toBe(true);

    saveProgress(run(7, 900));
    expect(loadSaveSlot(1)).toMatchObject({ night: 7, gold: 900 });
    expect(loadSaveSlot(0)).toMatchObject({ night: 6, gold: 842 });
    expect(loadSave()).toMatchObject({ night: 7, gold: 900 });

    panel.close();
    panel.reopen();
    expect(panel.e2eSlotBadge(1)).toBe("LIVE · AUTOSAVE");
  });

  it("saves a brand-new run from the first game start", () => {
    const initial = createNewSave();
    saveProgress(initial);
    const { ui, select, tap } = open(() => initial);
    select(2);
    expect(ui.saveBtn.visible).toBe(true);
    tap(ui.saveBtn);
    expect(loadSaveSlot(2)).toMatchObject({
      night: initial.night,
      gold: initial.gold,
    });
    expect(readActiveSaveSlot()).toBe(2);
  });

  it("claims a blank slot when the run has no active slot yet", () => {
    const current = run(3, 21);
    const { panel, ui, select, tap } = open(() => current);
    select(3);
    tap(ui.saveBtn);
    expect(readActiveSaveSlot()).toBe(3);
    expect(loadSave()).toMatchObject({ night: 3, gold: 21 });
    expect(panel.e2eSlotBadge(3)).toBe("LIVE · AUTOSAVE");
  });

  it("keeps the previous live slot and the blank slot when saving fails", () => {
    const current = run(4, 70);
    saveProgress(current);
    const { panel, ui, select, tap } = open(() => current);
    select(1);
    failWrites = true;
    tap(ui.saveBtn);
    expect(loadSaveSlot(1)).toBeNull();
    expect(readActiveSaveSlot()).toBe(0);
    expect(panel.e2eSlotBadge(0)).toBe("LIVE · AUTOSAVE");
    expect(panel.e2eSlotBadge(1)).toBe("");
    expect(ui.saveBtn.visible).toBe(true);
    expect(ui.startNewBtn.visible).toBe(true);
  });

  it("makes an occupied slot live only after the overwrite is confirmed", () => {
    const current = run(4, 70);
    saveProgress(current);
    writeSaveSlot(2, run(9, 10));
    const { panel, ui, select, tap } = open(() => current);
    select(2);
    tap(ui.saveBtn);
    expect(readActiveSaveSlot()).toBe(0);
    tap(ui.confirmBtn);
    expect(readActiveSaveSlot()).toBe(2);
    expect(panel.e2eSlotBadge(2)).toBe("LIVE · AUTOSAVE");
    expect(loadSaveSlot(2)).toMatchObject({ night: 4, gold: 70 });
  });

  it("offers only Start New Save on a blank slot when there is no current run", () => {
    writeSaveSlot(1, run(2, 5));
    setActiveSaveSlot(1);
    let current: SaveGame | null = null;
    const { ui, select, tap, onStartNew } = open(() => current);

    select(0);
    expect(ui.saveBtn.visible).toBe(false);
    expect(ui.startNewBtn.visible).toBe(true);
    const full = saveMenuLayout().buttons.find((b) => b.id === "startNew")!;
    expect(ui.startNewBtn.box.x).toBe(full.x);
    expect(ui.startNewBtn.box.w).toBe(full.width);

    ui.dispatch({ type: "requestSave" });
    expect(loadSaveSlot(0)).toBeNull();
    expect(readActiveSaveSlot()).toBe(1);

    select(1);
    expect(ui.saveBtn.visible).toBe(false);
    expect(ui.loadBtn.visible).toBe(true);

    current = run(3, 8);
    select(0);
    expect(ui.saveBtn.visible).toBe(true);

    tap(ui.startNewBtn);
    expect(onStartNew).toHaveBeenCalledExactlyOnceWith(0);
  });
});
