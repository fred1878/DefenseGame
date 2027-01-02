import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  UI_AUDIO_KEYS,
} from "../../test/fakeScene";
import { clearPlayedUiSfx, playedUiSfx } from "../../test/uiSound";
import {
  noteSaveReadFailure,
  pendingSaveReadFailure,
  resetSaveRecoveryForTests,
  type SaveReadNotice,
} from "../../core/save/saveRecovery";
import {
  SaveRecoveryPanel,
  attachSaveRecovery,
  saveReadFailureDetail,
  saveRecoveryMessage,
} from "./SaveRecoveryPanel";

type PanelInternals = { buttons: Array<{ container: FakeGameObject }> };

function tap(scene: ReturnType<typeof fakeScene>, c: FakeGameObject): void {
  c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
  scene.input.hitTestPointer.mockReturnValueOnce([c]);
  scene.input.emit("pointerup", fakePointer(0, 0, 1));
}

function modalRoots(scene: ReturnType<typeof fakeScene>): FakeGameObject[] {
  return scene
    .made("container")
    .filter((c) => c.callsTo("setDepth").some(([depth]) => depth === 930));
}

const AUTOSAVE_NOTICE: SaveReadNotice = {
  source: "autosave",
  reason: "corrupt",
  raw: "{bad",
};
const SLOT_NOTICE: SaveReadNotice = {
  source: "slot",
  slotIndex: 2,
  reason: "invalidShape",
  raw: "{}",
};

beforeEach(() => {
  resetSaveRecoveryForTests();
});

afterEach(() => {
  resetSaveRecoveryForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("save recovery messages", () => {
  it("explains each read failure and names corrupt slots", () => {
    expect(saveReadFailureDetail("corrupt")).toBe("The saved data is damaged.");
    expect(saveReadFailureDetail("newerVersion")).toBe(
      "This save was made by a newer version of the game.",
    );
    expect(saveReadFailureDetail("unknownVersion")).toBe(
      "The saved data is not in a format this version can read.",
    );
    expect(saveRecoveryMessage(AUTOSAVE_NOTICE)).toBe(
      "The saved data is damaged. The game started a new save. You can download the old data to keep a copy.",
    );
    expect(saveRecoveryMessage(SLOT_NOTICE)).toBe(
      "Slot 3: The saved data is not in a format this version can read. The slot was cleared. You can download the saved data to keep a copy.",
    );
  });
});

describe("SaveRecoveryPanel", () => {
  it("downloads the unreadable data and continues on a new save", () => {
    noteSaveReadFailure(AUTOSAVE_NOTICE);
    const scene = fakeScene();
    const onClose = vi.fn();
    const click = vi.fn();
    const link = { href: "", download: "", click, remove: vi.fn() };
    vi.stubGlobal("document", { createElement: vi.fn(() => link) });
    const createObjectURL = vi.fn(() => "blob:save");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

    const panel = new SaveRecoveryPanel(
      asScene(scene),
      AUTOSAVE_NOTICE,
      onClose,
    );
    const texts = scene.made("text").map((t) => t.args[2]);
    expect(texts).toContain("Save could not be read");
    expect(texts).toContain(saveRecoveryMessage(AUTOSAVE_NOTICE));

    const buttons = (panel as unknown as PanelInternals).buttons;
    expect(buttons).toHaveLength(2);
    tap(scene, buttons[0]!.container);
    expect(click).toHaveBeenCalledTimes(1);
    expect(link.download).toBe("defensegame-save-backup.json");
    expect(panel.isOpen).toBe(true);
    expect(pendingSaveReadFailure()).toEqual(AUTOSAVE_NOTICE);

    tap(scene, buttons[1]!.container);
    expect(pendingSaveReadFailure()).toBeNull();
    expect(panel.isOpen).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    // A second tap after the panel closed does nothing.
    tap(scene, buttons[1]!.container);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("plays open on show, close on Continue, and stays quiet on teardown", () => {
    const scene = fakeScene({ audio: UI_AUDIO_KEYS });
    const onClose = vi.fn();
    const panel = new SaveRecoveryPanel(
      asScene(scene),
      AUTOSAVE_NOTICE,
      onClose,
    );
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    scene.time.now += 200;

    const buttons = (panel as unknown as PanelInternals).buttons;
    tap(scene, buttons[1]!.container);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    expect(onClose).toHaveBeenCalledTimes(1);
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);

    // Scene shutdown of an open recovery panel is silent.
    const tornScene = fakeScene({ audio: UI_AUDIO_KEYS });
    const torn = new SaveRecoveryPanel(asScene(tornScene), SLOT_NOTICE);
    clearPlayedUiSfx(tornScene);
    tornScene.time.now += 200;
    tornScene.events.emit("shutdown");
    expect(torn.isOpen).toBe(false);
    expect(playedUiSfx(tornScene)).toEqual([]);
  });

  it("closes on destroy, skips already-inactive buttons and is idempotent", () => {
    const scene = fakeScene();
    const panel = new SaveRecoveryPanel(asScene(scene), SLOT_NOTICE);
    const buttons = (panel as unknown as PanelInternals).buttons;
    buttons[0]!.container.active = false;
    panel.destroy();
    panel.destroy();
    expect(panel.isOpen).toBe(false);
    expect(buttons[0]!.container.destroyed).toBe(false);
    expect(buttons[1]!.container.destroyed).toBe(true);
    const root = (panel as unknown as { modal: { root: FakeGameObject } }).modal
      .root;
    expect(root.destroyed).toBe(true);
  });

  it("shows a pending notice and replaces it when a new one arrives", () => {
    noteSaveReadFailure(AUTOSAVE_NOTICE);
    const scene = fakeScene();
    attachSaveRecovery(asScene(scene));
    expect(modalRoots(scene)).toHaveLength(1);
    expect(modalRoots(scene)[0]!.destroyed).toBe(false);

    noteSaveReadFailure(SLOT_NOTICE);
    expect(modalRoots(scene)).toHaveLength(2);
    expect(modalRoots(scene)[0]!.destroyed).toBe(true);
    expect(modalRoots(scene)[1]!.destroyed).toBe(false);

    const continueButton = scene
      .made("container")
      .filter(
        (c) =>
          !c.destroyed &&
          c
            .callsTo("setData")
            .some(
              ([key, value]) =>
                key === "testid" && value === "save-recovery-continue",
            ),
      )
      .at(-1)!;
    tap(scene, continueButton);
    expect(pendingSaveReadFailure()).toBeNull();

    // After Continue the listener still opens a panel for a later failure.
    noteSaveReadFailure(AUTOSAVE_NOTICE);
    expect(modalRoots(scene)).toHaveLength(3);
    expect(modalRoots(scene)[2]!.destroyed).toBe(false);
  });

  it("cleans up on scene shutdown and closes an open panel", () => {
    const scene = fakeScene();
    attachSaveRecovery(asScene(scene));
    scene.events.emit("shutdown");
    // No panel was open, and a notice after shutdown is ignored.
    noteSaveReadFailure(AUTOSAVE_NOTICE);
    expect(modalRoots(scene)).toHaveLength(0);

    const second = fakeScene();
    noteSaveReadFailure(AUTOSAVE_NOTICE);
    attachSaveRecovery(asScene(second));
    expect(modalRoots(second)).toHaveLength(1);
    second.events.emit("shutdown");
    expect(modalRoots(second)[0]!.destroyed).toBe(true);
    // The notice stays pending so the next screen offers it again.
    expect(pendingSaveReadFailure()).toEqual(AUTOSAVE_NOTICE);
  });
});
