import { describe, expect, it, vi } from "vitest";
import { UI_SFX_ASSETS } from "../content/audioAssets";
import { sfxVolumes } from "../config/audio";
import { fakeScene } from "../test/fakeScene";
import { playUiSfx, UI_SFX_REPEAT_MS, type UiSfx } from "./uiSfx";

function mockScene(play = vi.fn(), exists = true) {
  return {
    cache: { audio: { exists: vi.fn(() => exists) } },
    sound: { play },
  } as unknown as Phaser.Scene;
}

const IDS: UiSfx[] = [
  "panelOpen",
  "panelClose",
  "click",
  "tab",
  "sell",
  "equip",
  "upgrade",
  "error",
];

const CLIP_KEYS: Record<UiSfx, string> = {
  panelOpen: "sfx_ui_panel_open",
  panelClose: "sfx_ui_panel_close",
  click: "sfx_ui_click",
  tab: "sfx_ui_tab",
  sell: "sfx_ui_sell",
  equip: "sfx_ui_equip",
  upgrade: "sfx_ui_upgrade",
  error: "sfx_ui_error",
};

const EXPECTED_VOLUME: Record<
  UiSfx,
  (v: ReturnType<typeof sfxVolumes>) => number
> = {
  panelOpen: (v) => v.uiPanelVolume,
  panelClose: (v) => v.uiPanelVolume,
  click: (v) => v.uiClickVolume,
  tab: (v) => v.uiClickVolume,
  sell: (v) => v.uiSellVolume,
  equip: (v) => v.uiEquipVolume,
  upgrade: (v) => v.uiUpgradeVolume,
  error: (v) => v.uiErrorVolume,
};

describe("playUiSfx", () => {
  it("plays every menu sound at its configured clip and volume", () => {
    const volumes = sfxVolumes();
    for (const id of IDS) {
      const play = vi.fn();
      playUiSfx(mockScene(play), id);
      expect(play).toHaveBeenCalledExactlyOnceWith(CLIP_KEYS[id], {
        volume: EXPECTED_VOLUME[id](volumes),
      });
    }
  });

  it("covers every shipped UI clip exactly once", () => {
    expect(IDS.map((id) => CLIP_KEYS[id]).sort()).toEqual(
      UI_SFX_ASSETS.map((a) => a.key).sort(),
    );
  });

  it("is silent when the clip is not loaded", () => {
    const play = vi.fn();
    playUiSfx(mockScene(play, false), "sell");
    expect(play).not.toHaveBeenCalled();
  });

  it("plays a rapid repeat of one sound only once", () => {
    const scene = fakeScene({ audio: UI_SFX_ASSETS.map((a) => a.key) });
    const play = vi.mocked(scene.sound.play);
    playUiSfx(scene as unknown as Phaser.Scene, "click");
    scene.time.now = UI_SFX_REPEAT_MS - 1;
    playUiSfx(scene as unknown as Phaser.Scene, "click");
    expect(play).toHaveBeenCalledTimes(1);
    // A different sound in the same frame still plays.
    playUiSfx(scene as unknown as Phaser.Scene, "tab");
    expect(play).toHaveBeenCalledTimes(2);
    // After the cooldown the same sound plays again.
    scene.time.now = UI_SFX_REPEAT_MS;
    playUiSfx(scene as unknown as Phaser.Scene, "click");
    expect(play).toHaveBeenCalledTimes(3);
  });

  it("plays again when the scene clock starts over", () => {
    const scene = fakeScene({ audio: UI_SFX_ASSETS.map((a) => a.key) });
    const play = vi.mocked(scene.sound.play);
    scene.time.now = 5000;
    playUiSfx(scene as unknown as Phaser.Scene, "click");
    scene.time.now = 0;
    playUiSfx(scene as unknown as Phaser.Scene, "click");
    expect(play).toHaveBeenCalledTimes(2);
  });
});
