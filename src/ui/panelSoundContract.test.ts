import { afterEach, describe, expect, it, vi } from "vitest";
import { setSave } from "../core/registryKeys";
import { createNewSave } from "../core/save/GameState";
import { fakeEventData, fakePointer } from "../test/fakeInput";
import { restoreFontLoading, stubFontLoading } from "../test/fontLoading";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  UI_AUDIO_KEYS,
} from "../test/fakeScene";
import { panelSave } from "../test/gearPanelFixture";
import { rosterStore } from "../test/rosterStore";
import { clearPlayedUiSfx, playedUiSfx } from "../test/uiSound";
import { AdventurePauseOverlay } from "./panels/AdventurePauseOverlay";
import { EndlessModePanel } from "./panels/EndlessModePanel";
import { LayoutPicker } from "./panels/LayoutPicker";
import { MapPicker } from "./panels/MapPicker";
import { SaveMenuPanel } from "./panels/SaveMenuPanel";
import { SettingsOverlay } from "./panels/SettingsOverlay";
import { SpellBarSortPanel } from "./panels/SpellBarSortPanel";
import { WavePlannerPanel } from "./panels/WavePlannerPanel";

function soundScene() {
  return fakeScene({ audio: UI_AUDIO_KEYS });
}

/** Move the fake scene clock past the repeat cooldown between user actions. */
function tick(scene: ReturnType<typeof fakeScene>): void {
  scene.time.now += 200;
}

function tapTarget(
  scene: ReturnType<typeof fakeScene>,
  targets: Record<string, { x: number; y: number }>,
  id: string,
): void {
  const at = targets[id];
  if (!at) throw new Error(`no tap target ${id}`);
  const zone = scene
    .made("rectangle")
    .filter(
      (z) =>
        z.x === at.x &&
        z.y === at.y &&
        (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
    )
    .at(-1);
  if (!zone) throw new Error(`no zone behind ${id}`);
  zone.emit("pointerup");
}

/** Press and release a touch button container, like a real pointer tap. */
function tapButton(
  scene: ReturnType<typeof fakeScene>,
  container: FakeGameObject,
): void {
  container.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
  scene.input.hitTestPointer.mockReturnValueOnce([container]);
  scene.input.emit("pointerup", fakePointer(0, 0, 1));
}

afterEach(async () => {
  await restoreFontLoading();
});

describe("panel sound contract", () => {
  it("Settings: one open, one click, one close, then quiet", async () => {
    const fonts = stubFontLoading();
    const scene = soundScene();
    const onDismiss = vi.fn();
    const panel = new SettingsOverlay(asScene(scene), onDismiss);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapTarget(scene, panel.e2eTapTargets(), "settings-sfx-50");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_click"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapTarget(scene, panel.e2eTapTargets(), "settings-close-button");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    clearPlayedUiSfx(scene);

    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
    await fonts.settle();
  });

  it("Adventure pause: one open, click on confirm prompts, one close; teardown is quiet", async () => {
    const fonts = stubFontLoading();
    const scene = soundScene();
    const onResume = vi.fn();
    const panel = new AdventurePauseOverlay(asScene(scene), {
      onResume,
      onAbandon: vi.fn(),
      onSettings: vi.fn(),
    });
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapTarget(scene, panel.e2eTapTargets(), "adventure-abandon");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_click"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapTarget(scene, panel.e2eTapTargets(), "adventure-abandon-stay");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_click"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapTarget(scene, panel.e2eTapTargets(), "adventure-resume");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    expect(onResume).toHaveBeenCalledTimes(1);
    clearPlayedUiSfx(scene);

    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);

    // Scene teardown of an open pause menu makes no close sound.
    const torn = new AdventurePauseOverlay(asScene(soundScene()), {
      onResume: vi.fn(),
      onAbandon: vi.fn(),
      onSettings: vi.fn(),
    });
    const quietScene = (
      torn as unknown as { root: { scene: ReturnType<typeof fakeScene> } }
    ).root.scene;
    clearPlayedUiSfx(quietScene);
    torn.destroy();
    expect(playedUiSfx(quietScene)).toEqual([]);
    await fonts.settle();
  });

  it("Save menu: open, close, reopen, and quiet teardown after close", async () => {
    const fonts = stubFontLoading();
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
    const scene = soundScene();
    const onDismiss = vi.fn();
    const panel = new SaveMenuPanel(
      asScene(scene),
      () => createNewSave(),
      vi.fn(),
      vi.fn(),
      onDismiss,
    );
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.close();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.reopen();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.close();
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
    vi.unstubAllGlobals();
    await fonts.settle();
  });

  it("Endless mode: open, close, reopen; destroying a closed panel is quiet", () => {
    const scene = soundScene();
    const panel = new EndlessModePanel(
      asScene(scene),
      rosterStore(["grunt"]),
      vi.fn(),
      vi.fn(),
    );
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    const closeBtn = (
      panel as unknown as { closeBtn: { container: FakeGameObject } }
    ).closeBtn.container;
    tapButton(scene, closeBtn);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.reopen();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);
    panel.close();
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
  });

  it("Wave planner: open, close, reopen; destroying a closed panel is quiet", () => {
    const scene = soundScene();
    const panel = new WavePlannerPanel(
      asScene(scene),
      rosterStore(["grunt"]),
      vi.fn(),
      vi.fn(),
    );
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    const closeBtn = (
      panel as unknown as { closeBtn: { container: FakeGameObject } }
    ).closeBtn.container;
    tapButton(scene, closeBtn);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.reopen();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);
    panel.close();
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
  });

  it("Layout picker: cycle and Edit each click; Map picker: cycle clicks", () => {
    const scene = soundScene();
    const save = panelSave(1, 0);
    save.buildings.yard = 2;
    setSave(scene.registry as never, save);
    const root = asScene(scene).add.container(0, 0);
    const onEdit = vi.fn();
    const layout = new LayoutPicker(
      asScene(scene),
      root,
      "layout-pick",
      onEdit,
    );
    expect(playedUiSfx(scene)).toEqual([]);
    const picker = layout as unknown as {
      button: { container: FakeGameObject };
      editButton: { container: FakeGameObject };
    };
    tapButton(scene, picker.button.container);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_click"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    tapButton(scene, picker.editButton.container);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_click"]);
    expect(onEdit).toHaveBeenCalledTimes(1);

    const mapScene = soundScene();
    const mapRoot = asScene(mapScene).add.container(0, 0);
    const map = new MapPicker(
      asScene(mapScene),
      mapRoot,
      "map-pick",
      ["night-road", "river"],
      "night-road",
    );
    expect(playedUiSfx(mapScene)).toEqual([]);
    const mapButton = (
      map as unknown as { button: { container: FakeGameObject } }
    ).button.container;
    tapButton(mapScene, mapButton);
    expect(playedUiSfx(mapScene)).toEqual(["sfx_ui_click"]);
  });

  it("Spell bar sort: open, close, reopen; destroying an open sheet is quiet", async () => {
    const fonts = stubFontLoading();
    const scene = soundScene();
    const bar = {
      slots: Array<string>(4).fill(""),
      autoCastSpellIds: [],
    };
    const panel = new SpellBarSortPanel(asScene(scene), bar, vi.fn());
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.close();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    clearPlayedUiSfx(scene);
    tick(scene);

    panel.reopen(bar, null);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);

    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
    await fonts.settle();
  });
});
