import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import type { TownShopInteriorScene } from "./TownShopInteriorScene";
import type { TownScene } from "./TownScene";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import { activeTownUiHost } from "../e2e/townUiHost";
import { getDataStore, getSave } from "../core/registryKeys";
import { saveProgress } from "../core/save/autoSave";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  setShowHitboxes,
  setShowTouchInput,
  showHitboxes,
} from "../debug/DebugState";
import { commitLiveDebugSettings } from "../debug/saveDebugSettings";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  findText,
  tapDefense,
  tapText,
  tapTown,
  textsUnder,
  waitForDefense,
  waitForScene,
} from "../test/scene/sceneFlow";

type SetupScene = Phaser.Scene & {
  e2eGetUiTapTargets(): Record<string, { x: number; y: number }>;
  e2eIsOpen(): boolean;
};

/**
 * Count Phaser text work until `stop()`: `updateText` re-measures a label and
 * re-uploads its texture, and `measureText` is the fit check that decides
 * whether a label needs trimming. A panel that is merely shown again should
 * do neither. Real Phaser only, which is why it lives here.
 */
async function countTextWork() {
  const mod = (await import("phaser")) as unknown as {
    default?: {
      GameObjects: { Text: { prototype: { updateText: () => void } } };
    };
    GameObjects?: { Text: { prototype: { updateText: () => void } } };
  };
  const proto = (mod.GameObjects ?? mod.default!.GameObjects).Text.prototype;
  const ctxProto = Object.getPrototypeOf(
    document.createElement("canvas").getContext("2d"),
  ) as { measureText: (s: string) => { width: number } };
  const original = proto.updateText;
  const originalMeasure = ctxProto.measureText;
  const calls = { updateText: 0, measureText: 0 };
  proto.updateText = function (this: unknown) {
    calls.updateText++;
    return original.call(this);
  };
  ctxProto.measureText = function (this: unknown, s: string) {
    calls.measureText++;
    return originalMeasure.call(this, s);
  };
  return {
    stop() {
      proto.updateText = original;
      ctxProto.measureText = originalMeasure;
      return calls;
    },
  };
}

/** Town buildings, panels, setup scenes and the endless / wave planner runs. */
describe("TownScene flows (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  /** Restart Town (runs its shutdown + create again) and wait for it. */
  const restartTown = async () => {
    town.scene.restart();
    h().step(2);
    town = await waitForScene<TownScene>(h(), "Town");
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(3);
    boot = await bootToTown({ save: (s) => ({ ...s, gold: 5000 }) });
    town = boot.town;
    // Town prefetch (night assets, data, lazy scenes) done, so panels and
    // transitions open synchronously like they do for a settled player.
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("the wall upgrade panel confirms before gold moves, then relabels the building", () => {
    const gold0 = getSave(town.registry).gold;
    tapTown(h(), town, "town-building-town_special_witchlight_beacon");
    h().step(2);
    // Tapping the beacon only opens the sheet; the confirm pays for the level.
    expect(getSave(town.registry).gold).toBe(gold0);
    expect(getSave(town.registry).buildings.wall ?? 0).toBe(0);
    expect(town.e2eGetUiTapTargets()["wall-upgrade-confirm"]).toBeDefined();
    tapTown(h(), town, "wall-upgrade-confirm");
    h().step(2);
    expect(getSave(town.registry).gold).toBeLessThan(gold0);
    expect(getSave(town.registry).buildings.wall).toBe(1);
    tapTown(h(), town, "wall-upgrade-done");
    h().step(2);
    expect(town.e2eGetUiTapTargets()["wall-upgrade-confirm"]).toBeUndefined();
    const status = (
      town as unknown as { hud: { statusText: Phaser.GameObjects.Text } }
    ).hud.statusText;
    const flashed = status.text;
    h().step(60 * 10);
    expect(status.text).not.toBe(flashed);
    expect(status.text).toContain("Wall L1");
  });

  it("spell bar building opens the sort panel", async () => {
    tapTown(h(), town, "town-building-town_special_witchlight_beacon_daylit");
    h().step(2);
    expect(town.e2eIsSpellSortPanelOpen()).toBe(true);
    expect(town.e2eGetSpellSortBarSlots().length).toBe(8);
    expect(town.e2eGetSpellSortSlotHitRects().length).toBeGreaterThan(0);
    await restartTown();
    expect(town.e2eIsSpellSortPanelOpen()).toBe(false);
    town.e2eOpenSpellSortPanel();
    expect(town.e2eIsSpellSortPanelOpen()).toBe(true);
    await restartTown();
  });

  it("blacksmith and trader open shops (stocking persists via gear change)", async () => {
    tapTown(h(), town, "town-building-town_special_moon_brazier");
    await h().stepUntil(
      () =>
        activeTownUiHost(h().game)?.e2eGetUiTapTargets()["shop-close"] != null,
      { maxFrames: 120 },
    );
    // Opening a shop rolls stock and persists it through applyGearChange.
    expect(getSave(town.registry).shops.blacksmith).toBeDefined();

    const interior = h().game.scene.getScene(
      "TownShopInterior",
    ) as TownShopInteriorScene;
    const objects = interior.children.list.length;
    const textWork = await countTextWork();
    tapTown(h(), town, "shop-close");
    await h().stepUntil(() => !interior.e2eIsOpen(), { maxFrames: 120 });
    tapTown(h(), town, "town-building-town_special_moon_brazier");
    await h().stepUntil(
      () =>
        activeTownUiHost(h().game)?.e2eGetUiTapTargets()["shop-close"] != null,
      { maxFrames: 120 },
    );
    expect(interior.children.list.length).toBe(objects);
    // Reopening paints labels that are already correct: nothing re-measures
    // and nothing re-rasterises.
    expect(textWork.stop()).toEqual({ updateText: 0, measureText: 0 });
    const goldBeforeBuy = getSave(town.registry).gold;
    const targets = activeTownUiHost(h().game)!.e2eGetUiTapTargets();
    const cardId = Object.keys(targets).find((id) =>
      id.startsWith("shop-card-"),
    );
    expect(cardId).toBeDefined();
    h().tap(targets[cardId!]!.x, targets[cardId!]!.y);
    h().step(5);
    expect(getSave(town.registry).gold).toBeLessThan(goldBeforeBuy);
    tapTown(h(), town, "shop-close");
    await h().stepUntil(() => !interior.e2eIsOpen(), { maxFrames: 120 });
    tapTown(h(), town, "town-building-town_market_stall");
    await h().stepUntil(
      () =>
        activeTownUiHost(h().game)?.e2eGetUiTapTargets()["shop-close"] != null,
      { maxFrames: 120 },
    );
    tapTown(h(), town, "shop-close");
    h().step(3);
    await restartTown();
    tapTown(h(), town, "town-talents");
    h().step(2);
    await restartTown();
  });

  it("haunted well and plague clinic reopen warm: the panel is kept, not rebuilt", async () => {
    const cases = [
      {
        building: "town-building-town_special_haunted_well",
        key: "TownEndlessSetup",
        close: "endless-close",
      },
      {
        building: "town-building-town_special_plague_clinic",
        key: "TownWavePlannerSetup",
        close: "wave-planner-close",
      },
    ] as const;
    for (const c of cases) {
      tapTown(h(), town, c.building);
      const setup = await waitForScene<SetupScene>(h(), c.key);
      await h().stepUntil(() => Boolean(setup.e2eGetUiTapTargets()[c.close]), {
        maxFrames: 600,
      });
      const objects = setup.children.list.length;
      const close = setup.e2eGetUiTapTargets()[c.close]!;
      h().tap(close.x, close.y);
      h().step(3);
      // Closed panels are parked (scene asleep), not destroyed: Town is back.
      expect(h().game.scene.isActive(c.key)).toBe(false);
      const textWork = await countTextWork();
      tapTown(h(), town, c.building);
      await h().stepUntil(
        () =>
          h().game.scene.isActive(c.key) &&
          Boolean(setup.e2eGetUiTapTargets()[c.close]),
        { maxFrames: 600 },
      );
      // Same panel, same objects: a reopen paints what is already correct, so
      // no label is measured or re-rasterised.
      expect(setup.children.list.length).toBe(objects);
      expect(textWork.stop()).toEqual({ updateText: 0, measureText: 0 });
      const closeAgain = setup.e2eGetUiTapTargets()[c.close]!;
      h().tap(closeAgain.x, closeAgain.y);
      h().step(3);
      expect(h().game.scene.isActive(c.key)).toBe(false);
    }
    await restartTown();
  });

  it("save menu: start a fresh run in a slot, then load the earlier save", async () => {
    const goldBefore = getSave(town.registry).gold;
    // The scene harness clears storage after each test, so mirror the run now
    // (what any progress persist does) before opening the menu.
    setShowHitboxes(town.registry, true);
    commitLiveDebugSettings(town.registry);
    saveProgress(getSave(town.registry));
    tapTown(h(), town, "town-building-town_market_stall_daylit");
    h().step(2);
    const targets = () => town.e2eGetUiTapTargets();
    // The live run autosaves into Slot 1, so Slot 2 is blank.
    expect(targets()["save-menu-slot-0"]).toBeDefined();
    tapTown(h(), town, "save-menu-slot-0");
    expect(targets()["save-menu-save"]).toBeDefined();
    tapTown(h(), town, "save-menu-slot-1");
    tapTown(h(), town, "save-menu-start-new");
    h().step(5);
    town = await waitForScene<TownScene>(h(), "Town");
    const fresh = getSave(town.registry);
    expect(fresh.night).toBe(1);
    expect(fresh.gold).toBe(0);
    expect(fresh.debug).not.toHaveProperty("showHitboxes");
    expect(showHitboxes(town.registry)).toBe(true);

    tapTown(h(), town, "town-building-town_market_stall_daylit");
    h().step(2);
    tapTown(h(), town, "save-menu-slot-0");
    tapTown(h(), town, "save-menu-load");
    tapTown(h(), town, "save-menu-confirm");
    h().step(5);
    town = await waitForScene<TownScene>(h(), "Town");
    expect(getSave(town.registry).gold).toBe(goldBefore);
    expect(getSave(town.registry).debug).not.toHaveProperty("showHitboxes");
    expect(showHitboxes(town.registry)).toBe(true);
    setShowHitboxes(town.registry, false);
  });

  it("touch-input debug overlay draws town hit rects", () => {
    setShowTouchInput(town.registry, true);
    h().step(3);
    expect(town.e2eTownTouchDebugRectCount()).toBeGreaterThan(0);
    expect(town.e2eTownBuildingDebugRectCount()).toBeGreaterThan(0);
    expect(town.e2eIsTouchButtonPressed("start-night")).toBe(false);
    setShowTouchInput(town.registry, false);
    h().step(1);
  });

  it("closed building menus drop out of the touch debug overlay", async () => {
    await restartTown();
    setShowTouchInput(town.registry, true);
    h().step(2);
    const townOnly = town.e2eTownTouchDebugRectCount();
    expect(townOnly).toBeGreaterThan(0);

    const openAndClose = (buildingId: string, closeId: string) => {
      tapTown(h(), town, buildingId);
      h().step(2);
      const open = town.e2eTownTouchDebugRectCount();
      expect(open).not.toBe(townOnly);
      tapTown(h(), town, closeId);
      h().step(2);
      expect(town.e2eTownTouchDebugRectCount()).toBe(townOnly);
    };

    // Each menu stays built after close. A later menu must not resurrect the
    // earlier ones' hit rects on the town. Shops live on TownShopInteriorScene,
    // so use spell-sort and inventory panels on Town here.
    openAndClose(
      "town-building-town_special_witchlight_beacon_daylit",
      "spell-sort-done",
    );
    const openAndCloseTarget = (openId: string, closeId: string) => {
      tapTown(h(), town, openId);
      h().step(2);
      const open = town.e2eTownTouchDebugRectCount();
      expect(open).not.toBe(townOnly);
      tapTown(h(), town, closeId);
      h().step(2);
      expect(town.e2eTownTouchDebugRectCount()).toBe(townOnly);
    };
    openAndCloseTarget("town-gear", "inv-close");

    setShowTouchInput(town.registry, false);
    h().step(1);
    await restartTown();
  });

  it("Debug header button opens the DebugMenu over Town", async () => {
    tapTown(h(), town, "town-debug");
    const menu = await waitForScene(h(), "DebugMenu");
    tapText(h(), menu, "Close");
    await h().stepUntil(() => !h().game.scene.isActive("DebugMenu"));
    expect(h().game.scene.isActive("Town")).toBe(true);
  });

  it("gear panel: the Uniques tab opens the codex and pages it", () => {
    tapTown(h(), town, "town-gear");
    h().step(2);
    tapTown(h(), town, "inv-tab-uniques");
    h().step(2);
    // The chip row heads the page; the pager reads 1/6 over the uniques.
    expect(town.e2eGetUiTapTargets()["inv-codex-group-all"]).toBeDefined();
    expect(findText(town, "1/6")).not.toBeNull();
    // Page 1 has no page back; the forward arrow turns the page.
    expect(town.e2eGetUiTapTargets()["inv-codex-prev"]).toBeUndefined();
    tapTown(h(), town, "inv-codex-next");
    h().step(2);
    expect(findText(town, "2/6")).not.toBeNull();
    expect(findText(town, "1/6")).toBeNull();
    expect(town.e2eGetUiTapTargets()["inv-codex-prev"]).toBeDefined();
    tapTown(h(), town, "inv-codex-prev");
    h().step(2);
    expect(findText(town, "1/6")).not.toBeNull();
    // Close returns the town's own buttons.
    tapTown(h(), town, "inv-close");
    h().step(2);
    expect(town.e2eGetUiTapTargets()["inv-tab-uniques"]).toBeUndefined();
    expect(town.e2eGetUiTapTargets()["town-gear"]).toBeDefined();
  });

  it("endless training: start from the setup scene, respawn, leave back to Town", async () => {
    tapTown(h(), town, "town-building-town_special_haunted_well");
    const setup = await waitForScene<SetupScene>(h(), "TownEndlessSetup");
    await h().stepUntil(
      () => Boolean(setup.e2eGetUiTapTargets()["endless-start"]),
      { maxFrames: 600 },
    );
    const start = setup.e2eGetUiTapTargets()["endless-start"];
    if (!start) throw new Error("no endless-start");
    h().tap(start.x, start.y);
    const defense = await waitForDefense(h());
    const e2e = defense.e2e as DefenseSceneE2eHost;
    expect(e2e.isEndlessMode()).toBe(true);
    h().step(60);
    const n = e2e.enemyCount();
    expect(n).toBeGreaterThan(0);
    e2e.killAllEnemies();
    h().step(10);
    expect(e2e.enemyCount()).toBeGreaterThan(0);
    tapDefense(h(), defense, "defense-leave-endless");
    h().step(5);
    if (e2e.hasReturnButton())
      tapDefense(h(), defense, "defense-return-to-town");
    town = await waitForScene<TownScene>(h(), "Town");
  });

  it("endless run ends when the player dies", async () => {
    town.e2eStartEndless("grunt");
    const defense = await waitForDefense(h());
    const e2e = defense.e2e as DefenseSceneE2eHost;
    e2e.setManualReturn(true);
    e2e.damagePlayer(1_000_000);
    h().step(5);
    expect(e2e.nightEnded()).toBe(true);
    defense.leaveTrainingRun(); // no-op once ended
    defense.endEndlessRun("quit"); // no-op once ended
    tapDefense(h(), defense, "defense-return-to-town");
    town = await waitForScene<TownScene>(h(), "Town");
  });

  it("wave planner: start a planned wave from the setup scene, then leave", async () => {
    tapTown(h(), town, "town-building-town_special_plague_clinic");
    const setup = await waitForScene<SetupScene>(h(), "TownWavePlannerSetup");
    await h().stepUntil(
      () => Boolean(setup.e2eGetUiTapTargets()["wave-planner-start"]),
      { maxFrames: 600 },
    );
    const start = setup.e2eGetUiTapTargets()["wave-planner-start"];
    if (!start) throw new Error("no wave-planner-start");
    h().tap(start.x, start.y);
    const defense: DefenseScene = await waitForDefense(h());
    expect(defense.isWavePlannerMode()).toBe(true);
    h().step(120);
    defense.leaveTrainingRun();
    h().step(5);
    if ((defense.e2e as DefenseSceneE2eHost).hasReturnButton()) {
      tapDefense(h(), defense, "defense-return-to-town");
    }
    town = await waitForScene<TownScene>(h(), "Town");
    expect(
      textsUnder(town.children.list[0] as Phaser.GameObjects.GameObject),
    ).toBeDefined();
  });

  it("a building that cannot be built yet flashes its reason", () => {
    // The yard unlocks at night 3; at night 1 its tap only reports that.
    tapTown(h(), town, "town-building-town_special_gravewright_yard");
    h().step(2);
    const status = (
      town as unknown as { hud: { statusText: Phaser.GameObjects.Text } }
    ).hud.statusText;
    expect(status.text).toContain("unlocks at night");
    expect(town.e2eGetUiTapTargets()["fortify-close"]).toBeUndefined();
  });

  it("e2eStartNight goes straight to the Defense scene", async () => {
    town.e2eStartNight();
    await waitForDefense(h());
  });

  it("a fully upgraded town reads as the max growth stage", async () => {
    const save = getSave(town.registry);
    save.buildings = {
      ...save.buildings,
      wall: 8,
      trader: 3,
      blacksmith: 3,
      yard: 3,
    };
    await restartTown();
    const texts = town.children.list.flatMap(textsUnder);
    expect(texts).toContain("Town Lv 6");
    expect(texts.some((t) => t.includes("Max stage"))).toBe(false);
  });

  it("Witchlight Beacon spends heartwood to raise the wall cap, then gold to use it", async () => {
    const save = getSave(town.registry);
    save.buildings = { ...save.buildings, wall: 10 };
    save.materials = { ...save.materials, heartwood: 1 };
    save.gold = 1000;
    delete save.caps;
    await restartTown();
    tapTown(h(), town, "town-building-town_special_witchlight_beacon");
    h().step(2);
    tapTown(h(), town, "wall-upgrade-confirm");
    h().step(2);
    const raised = getSave(town.registry);
    expect(raised.buildings.wall).toBe(10);
    expect(raised.materials?.heartwood).toBe(0);
    expect(raised.caps?.buildings?.wall).toBe(1);
    tapTown(h(), town, "wall-upgrade-confirm");
    h().step(2);
    const bought = getSave(town.registry);
    expect(bought.buildings.wall).toBe(11);
    expect(bought.gold).toBe(320);
  });

  it("Witchlight Beacon picks a wall tier and saves it in wallDefenseChoices", async () => {
    const save = getSave(town.registry);
    save.buildings = { ...save.buildings, wall: 10 };
    save.materials = { ...save.materials, heartwood: 0 };
    save.gold = 500;
    delete save.wallDefenseChoices;
    delete save.caps;
    await restartTown();
    tapTown(h(), town, "town-building-town_special_witchlight_beacon");
    h().step(2);
    tapTown(h(), town, "wall-upgrade-tier-wall_sentry-1");
    h().step(2);
    const picked = getSave(town.registry);
    expect(picked.wallDefenseChoices).toEqual({ wall_sentry: 1 });
    expect(picked.gold).toBe(500);
    // The sheet repaints with the picked tier listed in force.
    expect(town.children.list.flatMap(textsUnder)).toContain(
      "Twin Sentries (chosen)",
    );
  });
});
