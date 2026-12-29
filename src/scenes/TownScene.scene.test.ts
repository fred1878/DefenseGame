import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Phaser from "phaser";
import type { TownScene } from "./TownScene";
import { getDataStore, getSave, setSave } from "../core/registryKeys";
import type { DaySegment } from "../core/save/saveTypes";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { TOWN_ISO_ATLAS } from "../content/townIsoAssets";
import { uiPartKey } from "../content/uiParts";
import { TOWN_NIGHT_COUNTER } from "../ui/hud/townHudLayout";
import { blocksBaseLayerInput } from "../input/inputModality";
import type { HeadlessGame } from "../test/scene/phaserHarness";
import type { StaticServer } from "../test/scene/staticServer";
import { bootToTown, type TownBoot } from "../test/scene/townBoot";

/** Private fields read through a structural view (tests only). */
type TownInternals = {
  debugButton: { container: Phaser.GameObjects.Container };
  gearButton: { container: Phaser.GameObjects.Container };
  fullscreenButton: { container: Phaser.GameObjects.Container };
  hud: { statusText: Phaser.GameObjects.Text };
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
    expect(internals.hud.statusText.text).toContain("Wall L0");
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

  it("header: night sigil, wall / build status, all inside the top bar's framed box", () => {
    const headerTexts = town.children.list.filter(
      (o): o is Phaser.GameObjects.Text =>
        o instanceof Phaser.GameObjects.Text && o.depth > 150 && o.y < 164,
    );
    const byText = (t: string) => headerTexts.find((o) => o.text === t);
    expect(byText("NIGHT")).toBeDefined();
    expect(byText("1")).toBeDefined();
    // No title line: the NIGHT column and its moon are the night readout.
    expect(byText("Town — Day")).toBeUndefined();
    expect(internals.hud.statusText.text).toContain("Wall L");
    expect(internals.hud.statusText.text).not.toMatch(/Night|Gold/);
    // Framed box of the 164 px bar: x 23-515, y 20-129.
    for (const t of headerTexts) {
      if (!t.text) continue;
      const b = t.getBounds();
      expect(b.left, t.text).toBeGreaterThanOrEqual(23);
      expect(b.right, t.text).toBeLessThanOrEqual(515);
      expect(b.top, t.text).toBeGreaterThanOrEqual(20);
      expect(b.bottom, t.text).toBeLessThanOrEqual(129);
    }
    // Text column left, moon right; the pair is centred on the framed box.
    const label = byText("NIGHT") as Phaser.GameObjects.Text;
    const num = byText("1") as Phaser.GameObjects.Text;
    const moon = town.children.list.find(
      (o): o is Phaser.GameObjects.Image =>
        o instanceof Phaser.GameObjects.Image &&
        o.texture.key === uiPartKey("ed-moon") &&
        o.y < 164,
    );
    expect(moon).toBeDefined();
    expect(moon!.getBounds().left).toBeGreaterThan(label.getBounds().right);
    const mid = (label.getBounds().left + moon!.getBounds().right) / 2;
    expect(Math.abs(mid - (23 + 515) / 2)).toBeLessThanOrEqual(2);
    const labelMid = (label.getBounds().left + label.getBounds().right) / 2;
    const numMid = (num.getBounds().left + num.getBounds().right) / 2;
    expect(Math.abs(numMid - labelMid)).toBeLessThanOrEqual(2);
    expect(label.y).toBe(TOWN_NIGHT_COUNTER.labelY);
    expect(num.y).toBe(TOWN_NIGHT_COUNTER.numY);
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
      expect.arrayContaining([
        "town-gear",
        "town-talents",
        "town-settings",
        "town-debug",
      ]),
    );
  });

  it("tapping Settings opens the sound panel and its Close button dismisses it", () => {
    const settings = town.e2eGetUiTapTargets()["town-settings"];
    if (!settings) throw new Error("no settings button");
    h.tap(settings.x, settings.y);
    h.step(2);
    const close = town.e2eGetUiTapTargets()["settings-close-button"];
    if (!close) throw new Error("no settings close button");
    expect(blocksBaseLayerInput(town)).toBe(true);
    h.tap(close.x, close.y);
    h.step(2);
    expect(town.e2eGetUiTapTargets()["settings-close-button"]).toBeUndefined();
    expect(blocksBaseLayerInput(town)).toBe(false);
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
    const blank = document.createElement("canvas");
    const frame = h.game.canvas;
    blank.width = frame.width;
    blank.height = frame.height;
    const blankUrl = blank.toDataURL("image/png");
    const blankPng = Buffer.from(
      blankUrl.slice(blankUrl.indexOf(",") + 1),
      "base64",
    );
    expect(png.length).toBeGreaterThan(blankPng.length * 5);
    const out = process.env.SCENE_SNAPSHOT_DIR;
    if (out) {
      const fs = await import("node:fs");
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(`${out}/town.png`, png);
    }
  });

  it("activates an available story quest when Town opens", async () => {
    const store = getDataStore(town.registry);
    const originalQuests = store.quests;
    store.quests = normalizeQuests({
      quests: [
        {
          id: "quest_story_test",
          label: "Story Test",
          giver: "gallows",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "story",
          steps: [
            {
              id: "s1",
              kind: "collectFlag",
              flagId: "quest_mark",
              rewards: [],
            },
          ],
        },
      ],
    });
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      night: 3,
      day: { segment: "morning", spent: [] },
      quests: { progress: {} },
    });
    try {
      town.scene.restart();
      await h.stepUntil(
        () =>
          getSave(town.registry).quests?.progress.quest_story_test?.status ===
          "active",
        { maxFrames: 600 },
      );
      expect(getSave(town.registry).quests?.progress.quest_story_test).toEqual({
        status: "active",
        stepIndex: 0,
        startedNight: 3,
      });
    } finally {
      store.quests = originalQuests;
    }
  });

  it("starts a committed reverse siege from the planner callback", () => {
    const overlays = town as unknown as {
      overlays: {
        host: { onStartAdventure: () => void; onStartDefense: () => void };
      };
      save: ReturnType<typeof getSave>;
    };
    const current = getSave(town.registry);
    const committed = {
      ...current,
      night: 6,
      day: {
        segment: "afternoon" as const,
        spent: ["morning"] as DaySegment[],
        activeRun: { activityId: "reverse_siege" },
      },
    };
    setSave(town.registry, committed);
    overlays.save = committed;
    overlays.overlays.host.onStartDefense();
    expect(town.scene.isActive()).toBe(true);

    const noRun = {
      ...committed,
      day: {
        segment: "afternoon" as const,
        spent: ["morning"] as DaySegment[],
      },
    };
    setSave(town.registry, noRun);
    overlays.save = noRun;
    overlays.overlays.host.onStartAdventure();
    overlays.overlays.host.onStartDefense();
    setSave(town.registry, committed);
    overlays.save = committed;
    overlays.overlays.host.onStartAdventure();
    expect(town.scene.isActive()).toBe(true);
  });
});
