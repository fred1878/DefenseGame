import { afterEach, describe, expect, it, vi } from "vitest";
import { setActiveSaveSlot } from "../../core/save/activeSlot";
import { createNewSave } from "../../core/save/GameState";
import { clearSaveFailure } from "../../core/save/saveHealth";
import { deleteSaveSlot, writeSaveSlot } from "../../core/save/saveSlots";
import { asScene, fakeScene, UI_AUDIO_KEYS } from "../../test/fakeScene";
import type { Box, Button, Tap } from "../gearPanel/dgPanelKit";
import { SaveMenuPanel } from "./SaveMenuPanel";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";

type Internals = {
  state: { selected: number; confirm: string | null; status: string };
  saveBtn: Button;
  loadBtn: Button;
  deleteBtn: Button;
  startNewBtn: Button;
  confirmBtn: Button;
  cancelBtn: Button;
  closeTap: Tap;
  rows: Array<{ index: number; bg: Box; meta: Box; tap: Tap }>;
  root: { active: boolean };
};

/** Flip on to make every later write fail like a full / private-mode store. */
let failWrites = false;

function stubStorage(): void {
  const items = new Map<string, string>();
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
}

function openPanel(save = createNewSave()) {
  const scene = fakeScene({ audio: UI_AUDIO_KEYS });
  const onLoad = vi.fn();
  const onStartNew = vi.fn();
  const onDismiss = vi.fn();
  const panel = new SaveMenuPanel(
    asScene(scene),
    () => save,
    onLoad,
    onStartNew,
    onDismiss,
  );
  const ui = panel as unknown as Internals;
  // dg tap zones fire their action on pointerup while input stays enabled.
  const tapZone = (tap: Tap) => tap.zone.emit("pointerup");
  const tapButton = (btn: Button) => tapZone(btn.tap);
  return {
    scene,
    panel,
    ui,
    onLoad,
    onStartNew,
    onDismiss,
    tapZone,
    tapButton,
  };
}

describe("SaveMenuPanel", () => {
  afterEach(async () => {
    failWrites = false;
    clearSaveFailure();
    await restoreFontLoading();
  });

  it("close and reopen refresh without rebuilding rows", () => {
    stubStorage();
    const { panel, ui, tapZone } = openPanel(createNewSave());
    const rowsBefore = ui.rows.length;
    panel.close();
    expect(panel.e2eTapTargets()).toEqual({});
    panel.reopen();
    expect(panel.e2eTapTargets()["save-menu-close"]).toBeTruthy();
    expect((panel as unknown as Internals).rows).toHaveLength(rowsBefore);
    tapZone(ui.closeTap);
    expect(panel.e2eTapTargets()).toEqual({});
  });

  it("plays one click when a row is selected", () => {
    stubStorage();
    const { scene, ui, tapZone } = openPanel();
    const play = vi.mocked(scene.sound.play);
    play.mockClear();
    tapZone(ui.rows[1]!.tap);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith("sfx_ui_click", expect.anything());
  });

  it("offers Start New Save on a blank slot and starts the run there", () => {
    stubStorage();
    const save = createNewSave();
    save.night = 5;
    save.gold = 33;
    const { panel, ui, onStartNew, tapButton } = openPanel(save);
    expect(ui.rows).toHaveLength(5);
    expect(panel.e2eSlotMeta(0)).toBe("Empty");
    // Nothing is autosaving yet, so no slot claims the live badge.
    expect(panel.e2eSlotBadge(0)).toBe("");
    expect(ui.saveBtn.visible).toBe(false);
    expect(ui.loadBtn.visible).toBe(false);
    expect(ui.startNewBtn.visible).toBe(true);
    expect(panel.e2eTapTargets()["save-menu-start-new"]).toBeTruthy();
    expect(panel.e2eTapTargets()["save-menu-save"]).toBeUndefined();
    expect(panel.e2eTapTargets()["save-menu-close"]).toBeTruthy();

    tapButton(ui.startNewBtn);
    expect(onStartNew).toHaveBeenCalledExactlyOnceWith(0);
    // Town writes the fresh save; the panel never copies the current game.
    expect(panel.e2eSlotMeta(0)).toBe("Empty");
  });

  it("confirms overwrite, load and delete; the header close dismisses", () => {
    stubStorage();
    const current = createNewSave();
    current.night = 2;
    current.gold = 10;
    writeSaveSlot(
      1,
      Object.assign(createNewSave(), { night: 8, gold: 200 }),
      50,
    );
    const { panel, ui, onLoad, onDismiss, tapZone, tapButton } =
      openPanel(current);

    tapZone(ui.rows[1]!.tap);
    expect(ui.state.selected).toBe(1);
    expect(panel.e2eSlotMeta(1)).toContain("Night 8 · 200g");

    tapButton(ui.saveBtn);
    expect(ui.state.confirm).toBe("overwrite");
    expect(ui.confirmBtn.visible).toBe(true);
    tapButton(ui.confirmBtn);
    expect(panel.e2eSlotMeta(1)).toContain("Night 2 · 10g");

    tapButton(ui.loadBtn);
    expect(ui.state.confirm).toBe("load");
    tapButton(ui.confirmBtn);
    expect(onLoad).toHaveBeenCalledOnce();
    expect(onLoad.mock.calls[0]?.[0]).toMatchObject({ night: 2, gold: 10 });
    expect(onLoad.mock.calls[0]?.[1]).toBe(1);
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("cancels a pending overwrite without writing", () => {
    stubStorage();
    writeSaveSlot(
      1,
      Object.assign(createNewSave(), { night: 8, gold: 200 }),
      50,
    );
    const current = Object.assign(createNewSave(), { night: 2, gold: 10 });
    const { ui, tapZone, tapButton } = openPanel(current);
    tapZone(ui.rows[1]!.tap);
    tapButton(ui.saveBtn);
    expect(ui.state.confirm).toBe("overwrite");
    tapButton(ui.cancelBtn);
    expect(ui.state.confirm).toBeNull();
  });

  it("shows the failure instead of a saved slot when the write is refused", () => {
    stubStorage();
    writeSaveSlot(
      1,
      Object.assign(createNewSave(), { night: 8, gold: 200 }),
      50,
    );
    const current = Object.assign(createNewSave(), { night: 2, gold: 10 });
    const { panel, ui, tapZone, tapButton } = openPanel(current);

    failWrites = true;
    tapZone(ui.rows[1]!.tap);
    tapButton(ui.saveBtn);
    tapButton(ui.confirmBtn);

    // The menu says the write failed and keeps showing the save it did not replace.
    expect(ui.state.status).toContain("storage is full");
    expect(panel.e2eSlotMeta(1)).toContain("Night 8 · 200g");
    expect(panel.e2eSlotMeta(1)).not.toContain("Night 2");
  });

  it("restarts the run when deleting the slot it autosaves into", () => {
    stubStorage();
    writeSaveSlot(0, Object.assign(createNewSave(), { night: 3, gold: 1 }), 1);
    setActiveSaveSlot(0);
    const { panel, ui, onStartNew, tapButton } = openPanel();
    expect(panel.e2eSlotBadge(0)).toBe("LIVE · AUTOSAVE");
    expect(panel.e2eSlotBadge(1)).toBe("");
    tapButton(ui.deleteBtn);
    expect(ui.state.confirm).toBe("deleteActive");
    tapButton(ui.confirmBtn);
    expect(onStartNew).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("opens on the live autosave slot", () => {
    stubStorage();
    writeSaveSlot(1, Object.assign(createNewSave(), { night: 4, gold: 12 }), 1);
    setActiveSaveSlot(1);
    const { panel, ui } = openPanel();
    expect(ui.state.selected).toBe(1);
    expect(panel.e2eSlotBadge(1)).toBe("LIVE · AUTOSAVE");
    expect(ui.saveBtn.visible).toBe(true);
    expect(ui.loadBtn.visible).toBe(true);
    expect(ui.startNewBtn.visible).toBe(false);
  });

  it("deletes an occupied slot after confirm and closes from the header", () => {
    stubStorage();
    writeSaveSlot(0, Object.assign(createNewSave(), { night: 3, gold: 1 }), 1);
    const { panel, ui, onDismiss, tapZone, tapButton } = openPanel();
    expect(panel.e2eSlotMeta(0)).toContain("Night 3 · 1g");
    tapButton(ui.deleteBtn);
    expect(ui.state.confirm).toBe("delete");
    tapButton(ui.confirmBtn);
    expect(panel.e2eSlotMeta(0)).toBe("Empty");
    expect(ui.state.status).toBe("Deleted Slot 1");
    tapZone(ui.closeTap);
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe("SaveMenuPanel leftover branches", () => {
  afterEach(async () => {
    failWrites = false;
    clearSaveFailure();
    await restoreFontLoading();
  });

  it("reports an empty meta line for a missing slot index", () => {
    stubStorage();
    const { panel } = openPanel();
    expect(panel.e2eSlotMeta(99)).toBe("");
  });

  it("refreshes with a warning when a slot vanishes mid-load", () => {
    stubStorage();
    writeSaveSlot(0, Object.assign(createNewSave(), { night: 4, gold: 7 }), 1);
    const { panel, ui, onLoad, tapButton } = openPanel();
    tapButton(ui.loadBtn);
    expect(ui.state.confirm).toBe("load");
    deleteSaveSlot(0);
    tapButton(ui.confirmBtn);
    expect(onLoad).not.toHaveBeenCalled();
    expect(ui.state.status).toBe("That save is no longer available.");
    expect(panel.e2eSlotMeta(0)).toBe("Empty");
  });

  it("re-fits once the title font loads, and not after a teardown", async () => {
    stubStorage();
    // The panel re-fits its labels when the web font arrives on a cold cache.
    const { settle } = stubFontLoading({ canvas: true });
    const refresh = vi.spyOn(
      SaveMenuPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );

    const live = openPanel();
    // The hook re-rasterises each live Text through `style.update` first.
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const atOpen = refresh.mock.calls.length;
    expect(await settle()).toBeGreaterThan(1);
    expect(refresh.mock.calls.length).toBe(atOpen + 1);

    // A panel gone before the font lands must not refresh itself again.
    const late = openPanel();
    for (const t of late.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    late.panel.destroy();
    const beforeLate = refresh.mock.calls.length;
    await settle();
    expect(refresh.mock.calls.length).toBe(beforeLate);
  });

  it("destroy dismisses once when open and is a no-op the second time", () => {
    stubStorage();
    const { panel, onDismiss } = openPanel();
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("destroy after close does not dismiss again", () => {
    stubStorage();
    const { panel, onDismiss } = openPanel();
    panel.close();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("SaveMenuPanel refresh leftover branches", () => {
  it("skips a row whose slot is missing from the current state", () => {
    stubStorage();
    const { ui } = openPanel();
    const box = ui as unknown as {
      state: { slots: unknown[] };
      refresh: () => void;
    };
    box.state.slots = [];
    box.refresh();
  });
});
