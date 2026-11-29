import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Phaser from "phaser";
import type { TownScene } from "./TownScene";
import { getSave } from "../core/registryKeys";
import { TOWN_ISO_ATLAS } from "../content/townIsoAssets";
import { blocksBaseLayerInput } from "../input/inputModality";
import type { HeadlessGame } from "../test/scene/phaserHarness";
import type { StaticServer } from "../test/scene/staticServer";
import { bootToTown, type TownBoot } from "../test/scene/townBoot";

/** Private fields read through a structural view (tests only). */
type TownInternals = {
  debugButton: { container: Phaser.GameObjects.Container };
  gearButton: { container: Phaser.GameObjects.Container };
  fullscreenButton: { container: Phaser.GameObjects.Container };
  statusText: Phaser.GameObjects.Text;
};

function textsUnder(obj: Phaser.GameObjects.GameObject): string[] {
  if (obj instanceof Phaser.GameObjects.Text) return [obj.text];
  if (obj instanceof Phaser.GameObjects.Container) {
    return obj.list.flatMap(textsUnder);
  }
  return [];
}

describe("TownScene (real Phaser, jsdom + canvas)", () => {
  let server: StaticServer;
  let h: HeadlessGame;
  let town: TownScene;
  let internals: TownInternals;
  let boot: TownBoot;

  beforeAll(async () => {
    boot = await bootToTown();
    ({ h, server } = boot);
    town = boot.town;
    internals = boot.town as unknown as TownInternals;
  });

  afterAll(() => boot?.teardown());

  it("boots Boot -> Town with shipped data and textures over HTTP", () => {
    expect(h.game.scene.isActive("Boot")).toBe(false);
    expect(internals.statusText.text).toContain("Wall L0");
    expect(server.requests).toContain("/data/town_buildings.json");
    // A real texture decoded by the loader (not Phaser's __MISSING).
    const keys = h.game.textures.getTextureKeys();
    expect(keys.length).toBeGreaterThan(3);
    // The isometric town atlas (building art is packed, not one image per building).
    const key = keys.find((k) => k === TOWN_ISO_ATLAS.lit);
    expect(key).toBeDefined();
    const src = h.game.textures
      .get(key as string)
      .getSourceImage() as HTMLImageElement;
    expect(src.width).toBeGreaterThan(0);
    expect(src.height).toBeGreaterThan(0);
  });

  it("header: night plate, wall / build status, all inside the top bar's framed box", () => {
    const headerTexts = town.children.list.filter(
      (o): o is Phaser.GameObjects.Text =>
        o instanceof Phaser.GameObjects.Text && o.depth > 150 && o.y < 164,
    );
    const byText = (t: string) => headerTexts.find((o) => o.text === t);
    expect(byText("Night")).toBeDefined();
    expect(byText("1")).toBeDefined();
    expect(byText("Town — Day")).toBeDefined();
    expect(internals.statusText.text).toContain("Wall L");
    expect(internals.statusText.text).not.toMatch(/Night|Gold/);
    // Framed box of the 164 px bar: x 23-515, y 20-129.
    for (const t of headerTexts) {
      if (!t.text) continue;
      const b = t.getBounds();
      expect(b.left, t.text).toBeGreaterThanOrEqual(23);
      expect(b.right, t.text).toBeLessThanOrEqual(515);
      expect(b.top, t.text).toBeGreaterThanOrEqual(20);
      expect(b.bottom, t.text).toBeLessThanOrEqual(129);
    }
    // "Night" and the number sit centred on the plate (x 34, width 136), 4 px
    // below the plate body's geometric centre.
    const label = byText("Night") as Phaser.GameObjects.Text;
    const num = byText("1") as Phaser.GameObjects.Text;
    const mid = (label.getBounds().left + num.getBounds().right) / 2;
    expect(Math.abs(mid - (34 + 136 / 2))).toBeLessThanOrEqual(2);
    expect(label.y).toBe(70 + 15 + (46 - 21) / 2 + 4);
    expect(num.y).toBe(label.y);
  });

  it("menu buttons: no reset save; icon buttons keep a vector frame on Canvas", () => {
    const labels = town.children.list.flatMap(textsUnder);
    expect(labels).not.toContain("Reset save");
    expect(textsUnder(internals.gearButton.container)).toContain("Gear");
    for (const b of [
      internals.debugButton,
      internals.gearButton,
      internals.fullscreenButton,
    ]) {
      const bg = b.container
        .list[0] as unknown as Phaser.GameObjects.Components.Alpha;
      expect(bg.alpha).toBe(1);
      expect(
        b.container.list.some((o) => o instanceof Phaser.GameObjects.Image),
      ).toBe(true);
    }
    expect(Object.keys(town.e2eGetUiTapTargets())).toEqual(
      expect.arrayContaining(["town-gear", "town-talents", "town-debug"]),
    );
  });

  it("tapping the Gear header button opens the gear panel (modal blocks base input)", () => {
    const gear = town.e2eGetUiTapTargets()["town-gear"];
    if (!gear) throw new Error("no gear button");
    const { x, y } = gear;
    h.tap(x, y);
    h.step(2);
    expect(blocksBaseLayerInput(town)).toBe(true);
    // Gear panel targets now merged into the tap map.
    expect(Object.keys(town.e2eGetUiTapTargets()).length).toBeGreaterThan(11);
    expect(getSave(town.registry).gold).toBe(0);
  });

  it("renders a real frame through Phaser's Canvas renderer", async () => {
    await h.stepUntil(() => !town.load.isLoading(), { maxFrames: 3000 });
    const png = h.renderPng();
    // PNG signature + a frame with real art and text is far above a blank one.
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.length).toBeGreaterThan(50_000);
    const out = process.env.SCENE_SNAPSHOT_DIR;
    if (out) {
      const fs = await import("node:fs");
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(`${out}/town.png`, png);
    }
  });
});
