import type Phaser from "phaser";
import { isHitFeelOptionEnabled } from "../../core/render/hitFeelSettings";
import { afterEach, describe, expect, it } from "vitest";
import { stopMusic } from "../../audio/music";
import {
  getMusicVolumePercent,
  setMusicVolumePercent,
} from "../../audio/musicVolume";
import {
  getSfxVolumePercent,
  setSfxVolumePercent,
} from "../../audio/sfxVolume";
import { createNewSave } from "../../core/save/GameState";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { SettingsOverlay } from "./SettingsOverlay";

function open() {
  return openPanel(createNewSave(), (scene, _getSave, _onChange, onDismiss) => {
    return new SettingsOverlay(scene, onDismiss);
  });
}

afterEach(async () => {
  await restoreFontLoading();
  stopMusic();
  setSfxVolumePercent(100);
  setMusicVolumePercent(100);
});

describe("SettingsOverlay", () => {
  it("shows both volumes and applies each button at once", async () => {
    const fonts = stubFontLoading();
    const h = open();
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "settings-panel",
        "settings-close",
        "settings-close-button",
        "settings-sfx-0",
        "settings-sfx-25",
        "settings-sfx-50",
        "settings-sfx-75",
        "settings-sfx-100",
        "settings-music-0",
        "settings-music-25",
        "settings-music-50",
        "settings-music-75",
        "settings-music-100",
      ]),
    );
    expect(h.texts()).toEqual(expect.arrayContaining(["100%"]));

    h.tap("settings-sfx-50");
    expect(getSfxVolumePercent()).toBe(50);
    h.tap("settings-music-25");
    expect(getMusicVolumePercent()).toBe(25);
    expect(h.texts()).toEqual(expect.arrayContaining(["50%", "25%"]));
    await fonts.settle();
  });

  it("closes once and dismisses itself", () => {
    const fonts = stubFontLoading();
    const h = open();
    const panel = h.panel;
    h.tap("settings-close-button");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    void fonts.settle();
  });

  it("also dismisses from the header close button", async () => {
    const fonts = stubFontLoading();
    const h = open();
    h.tap("settings-close");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("skips destroying an already inactive root and allows no dismiss hook", () => {
    const fonts = stubFontLoading();
    const h = open();
    const panel = h.panel as unknown as {
      root: { active: boolean };
      destroy(): void;
    };
    panel.root.active = false;
    panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);

    const bare = openPanel(
      createNewSave(),
      (scene) => new SettingsOverlay(scene),
    );
    expect(() => bare.tap("settings-close-button")).not.toThrow();
    expect(bare.onDismiss).not.toHaveBeenCalled();
    void fonts.settle();
  });

  it("ignores a non-finite stored value when painting", () => {
    const fonts = stubFontLoading();
    setSfxVolumePercent(Number.NaN);
    setMusicVolumePercent(Number.NaN);
    const h = open();
    expect(getSfxVolumePercent()).toBe(100);
    expect(getMusicVolumePercent()).toBe(100);
    expect(h.texts()).toEqual(expect.arrayContaining(["100%"]));
    void fonts.settle();
  });
  it("turns screen shake and hit-stop off and back on", () => {
    const fonts = stubFontLoading();
    const h = open();
    const panel = h.panel as unknown as {
      root: { scene: Phaser.Scene };
    };
    const scene = panel.root.scene;
    expect(isHitFeelOptionEnabled(scene, "screenShake")).toBe(true);
    expect(isHitFeelOptionEnabled(scene, "hitStop")).toBe(true);
    h.tap("settings-screenShake-off");
    h.tap("settings-hitStop-off");
    expect(isHitFeelOptionEnabled(scene, "screenShake")).toBe(false);
    expect(isHitFeelOptionEnabled(scene, "hitStop")).toBe(false);
    h.tap("settings-screenShake-on");
    h.tap("settings-hitStop-on");
    expect(isHitFeelOptionEnabled(scene, "screenShake")).toBe(true);
    expect(isHitFeelOptionEnabled(scene, "hitStop")).toBe(true);
    h.tap("settings-close");

    void fonts.settle();
  });
});
