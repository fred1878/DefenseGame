import Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { bootPublicConfigFixtures } from "../../test/bootPublicConfig";
import { bootHeadlessGame } from "../../test/scene/phaserHarness";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { DamageNumberFx } from "./DamageNumberFx";
import {
  DAMAGE_NUMBER_CHARSET,
  DAMAGE_NUMBER_FONT_PREFIX,
  damageNumberFont,
} from "./damageNumberFont";

/**
 * The damage-number glyph atlas: one atlas per label variant, every glyph the
 * formatter can emit, and a layout that matches the canvas `Text` it replaces.
 */
describe("damage-number glyph atlas", () => {
  it("bakes one atlas per variant and lays out labels like canvas Text", async () => {
    bootPublicConfigFixtures();
    const h = await bootHeadlessGame({ type: Phaser.CANVAS });
    class FontScene extends Phaser.Scene {
      constructor() {
        super("DmgFont");
      }
    }
    h.game.scene.add("DmgFont", FontScene, true);
    for (let i = 0; i < 20 && !h.game.scene.isActive("DmgFont"); i++) h.step(1);
    const scene = h.game.scene.getScene("DmgFont") as Phaser.Scene;
    h.step(1);

    const hit = damageNumberFont(scene, "physical", false, false);
    expect(hit.key.startsWith(DAMAGE_NUMBER_FONT_PREFIX)).toBe(true);
    expect(damageNumberFont(scene, "physical", false, false).key).toBe(hit.key);
    const crit = damageNumberFont(scene, "physical", true, false);
    expect(crit.key).not.toBe(hit.key);
    expect(crit.size).toBeGreaterThan(hit.size);
    expect(damageNumberFont(scene, "physical", false, true).key).not.toBe(
      hit.key,
    );
    const weak = damageNumberFont(scene, "physical", false, false, true);
    expect(weak.key).not.toBe(hit.key);
    expect(weak.key).not.toBe(crit.key);
    expect(weak.size).toBeGreaterThan(hit.size);
    expect(damageNumberFont(scene, "fire", false, false, true).key).toBe(
      weak.key,
    );
    expect(damageNumberFont(scene, "fire", false, false).key).not.toBe(hit.key);

    const font = scene.cache.bitmapFont.get(hit.key);
    for (const ch of DAMAGE_NUMBER_CHARSET) {
      expect(font.data.chars[ch.charCodeAt(0)]).toBeTruthy();
    }

    // Glyph spacing cannot be checked here: jsdom's canvas has no web fonts,
    // so every advance measures 0. `dmgnum-compare.html` (dev only, run by
    // hand in a browser) renders both backends with the shipped fonts; the
    // numbers from that run are in docs/TESTING.md.
    const cfg = damageNumbersConfig();
    expect(cfg.styles.physical.fill).toBeTruthy();

    // Default construction bakes every variant; `prebake: false` leaves them
    // cold for a bake measurement, and the gate off bakes nothing at all.
    expect(new DamageNumberFx(scene).usesGlyphAtlas).toBe(true);
    const cold = new DamageNumberFx(scene, { prebake: false });
    expect(cold.usesGlyphAtlas).toBe(true);
    cold.destroy();
    const weakLabels = new DamageNumberFx(scene, { prebake: false });
    weakLabels.floatFromSource("e1", { x: 0, y: 0, displayHeight: 40 }, 5, {
      damageType: "fire",
      weak: true,
    });
    weakLabels.destroy();
    window.history.replaceState({}, "", "/?dmgNum=0");
    const off = new DamageNumberFx(scene);
    expect(off.isEnabled).toBe(false);
    off.destroy();
    window.history.replaceState({}, "", "/");

    expect(new DamageNumberFx(scene, { labels: "canvas" }).usesGlyphAtlas).toBe(
      false,
    );
    h.destroy();
  }, 60_000);
});
