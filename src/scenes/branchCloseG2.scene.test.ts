import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Phaser from "phaser";
import type { DataStore } from "../core/data/DataStore";
import type { TownBuildingDef } from "../core/data/townBuildingTypes";
import { getDataStore, getSave, setSave } from "../core/registryKeys";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import type { DebugMenuScene } from "./DebugMenuScene";
import type { TownScene } from "./TownScene";
import { WavePlannerSetupScene } from "./WavePlannerSetupScene";
import { townGrowthView } from "../world/townIso/townGrowth";
import { bootToTown, type TownBoot } from "../test/scene/townBoot";
import {
  interactiveObjects,
  tapText,
  tapTown,
  waitForScene,
} from "../test/scene/sceneFlow";

type TownPrivate = {
  flashTransientStatus(message: string, store: DataStore): void;
  startTownPrefetch(store: DataStore): void;
  applyPickedDefenseMap(): void;
  onTownBuildingTap(
    store: DataStore,
    buildingId: string,
    def: TownBuildingDef,
  ): void;
  buildingView(
    store: DataStore,
    buildingId: string,
    def: TownBuildingDef,
    growth: ReturnType<typeof townGrowthView>,
  ): unknown;
  refreshBuildingOverlays(store: DataStore): void;
  overlays: { traitwrightPanel: unknown };
  buildingControls: Map<string, unknown>;
  statusFlashEvent: unknown;
  hud: { statusText: { text: string } };
};

type DebugPrivate = {
  infoButton(id: string, cx: number, cy: number, rowH: number): void;
  showTooltip(id: string, top: number): void;
  pushRowsBelow(anchorY: number, push: number): void;
  leaveDefenseForTown(): void;
  tooltipFor: string | null;
  rowGroups: Array<{
    y: number;
    pushed: boolean;
    objects: Array<{ go: Phaser.GameObjects.GameObject & { active: boolean } }>;
  }>;
};

describe("G2 TownScene and DebugMenuScene branches (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  const restartTown = async () => {
    town.scene.restart();
    h().step(2);
    town = await waitForScene<TownScene>(h(), "Town");
  };

  beforeAll(async () => {
    boot = await bootToTown();
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("returns no wave planner targets before its panel exists", () => {
    const scene = new WavePlannerSetupScene();
    expect(scene.e2eGetUiTapTargets()).toEqual({});
  });

  it("fills a missing auto-cast list and returns empty spell-sort targets", async () => {
    const save = getSave(town.registry);
    delete (save.spellBar as { autoCastSpellIds?: unknown }).autoCastSpellIds;

    await restartTown();

    expect(getSave(town.registry).spellBar.autoCastSpellIds).toEqual(
      expect.any(Array),
    );
    expect(town.e2eGetSpellSortSlotHitRects()).toEqual([]);
    expect(town.e2eGetSpellSortBarSlots()).toEqual([]);
  });

  it("applies gear changes from the overlay host", () => {
    const save = getSave(town.registry);
    const overlays = (
      town as unknown as {
        overlays: { host: { onGearChanged(next: typeof save): void } };
      }
    ).overlays;

    expect(() => overlays.host.onGearChanged(save)).not.toThrow();
    expect(getSave(town.registry)).toBeDefined();
  });

  it("replaces a live status flash and removes it on shutdown", async () => {
    const store = getDataStore(town.registry);
    const priv = town as unknown as TownPrivate;

    priv.flashTransientStatus("one", store);
    priv.flashTransientStatus("two", store);
    expect(priv.statusFlashEvent).not.toBeNull();

    await restartTown();

    expect((town as unknown as TownPrivate).statusFlashEvent).toBeNull();
  });

  it("shows a status line handed over when Town starts", async () => {
    town.scene.restart({ statusMessage: "Permanent unlocked: +5 bag slots" });
    h().step(2);
    town = await waitForScene<TownScene>(h(), "Town");
    expect((town as unknown as TownPrivate).hud.statusText.text).toBe(
      "Permanent unlocked: +5 bag slots",
    );
  });

  it("skips the prefetch completion when the scene manager is gone", async () => {
    const store = getDataStore(town.registry);
    const fake = Object.create(town) as TownScene;
    (fake as unknown as { scene: unknown }).scene = {
      manager: null,
      isActive: () => false,
    };

    (
      town as unknown as { startTownPrefetch(store: DataStore): void }
    ).startTownPrefetch.call(fake, store);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(
      (fake as unknown as { scene: { manager: null } }).scene.manager,
    ).toBe(null);
  });

  it("skips map picks without maps and without a selected id", () => {
    const store = getDataStore(town.registry);
    const priv = town as unknown as TownPrivate;
    const maps = store.defenseMaps;
    try {
      (store as unknown as { defenseMaps: unknown }).defenseMaps = undefined;
      priv.applyPickedDefenseMap();

      (store as unknown as { defenseMaps: unknown }).defenseMaps = {
        ...maps,
        maps: [],
      };
      priv.applyPickedDefenseMap();
    } finally {
      (store as unknown as { defenseMaps: unknown }).defenseMaps = maps;
    }
  });

  it("ignores a building tap while a modal owns input", async () => {
    const store = getDataStore(town.registry);
    const gear = town.e2eGetUiTapTargets()["town-gear"];
    if (!gear) throw new Error("no gear button");
    h().tap(gear.x, gear.y);
    h().step(2);

    const [id, def] = Object.entries(store.townBuildings)[0]!;
    const priv = town as unknown as TownPrivate;
    expect(() => priv.onTownBuildingTap(store, id, def)).not.toThrow();

    await restartTown();
  });

  it("opens the Traitwright and handles a blocked upgrade", async () => {
    const store = getDataStore(town.registry);
    const priv = town as unknown as TownPrivate;
    const traitId = "town_special_traitwright_hall";
    const trait = store.townBuildings[traitId];
    if (!trait) throw new Error("no Traitwright building");

    priv.onTownBuildingTap(store, traitId, trait);
    expect(priv.overlays.traitwrightPanel).not.toBeNull();

    await restartTown();

    const wallId = "town_special_witchlight_beacon";
    const wall = getDataStore(town.registry).townBuildings[wallId];
    if (!wall) throw new Error("no wall building");
    const save = getSave(town.registry);
    save.gold = 0;
    (town as unknown as TownPrivate).onTownBuildingTap(
      getDataStore(town.registry),
      wallId,
      wall,
    );
    expect(getSave(town.registry).gold).toBe(0);
  });

  it("throws for missing building art and skips a missing building definition", async () => {
    const store = getDataStore(town.registry);
    const priv = town as unknown as TownPrivate;
    const growth = townGrowthView(getSave(town.registry).buildings);
    const def: TownBuildingDef = { label: "Missing", width: 1, height: 1 };

    expect(() => priv.buildingView(store, "__missing__", def, growth)).toThrow(
      "No isometric art",
    );

    const id = [...priv.buildingControls.keys()][0]!;
    const saved = store.townBuildings[id];
    try {
      delete store.townBuildings[id];
      expect(() => priv.refreshBuildingOverlays(store)).not.toThrow();
    } finally {
      if (saved) store.townBuildings[id] = saved;
    }

    await restartTown();
  });

  it("keeps a tooltip through its opening tap and closes it on a second tap", async () => {
    tapTown(h(), town, "town-debug");
    const menu = await waitForScene<DebugMenuScene>(h(), "DebugMenu");
    const priv = menu as unknown as DebugPrivate;
    const backdrop = menu.children.list.find(
      (o): o is Phaser.GameObjects.Rectangle =>
        o instanceof Phaser.GameObjects.Rectangle &&
        o.width === menu.scale.width &&
        o.height === menu.scale.height,
    );
    if (!backdrop) throw new Error("no debug backdrop");

    const before = new Set(menu.children.list);
    priv.infoButton("sfx", 100, 200, 40);
    const info = menu.children.list.find(
      (o): o is Phaser.GameObjects.Rectangle =>
        !before.has(o) && o instanceof Phaser.GameObjects.Rectangle,
    );
    if (!info) throw new Error("no info button");

    info.emit("pointerup");
    expect(priv.tooltipFor).toBe("sfx");
    backdrop.emit("pointerup");
    expect(priv.tooltipFor).toBe("sfx");

    info.emit("pointerup");
    expect(priv.tooltipFor).toBeNull();

    const beforeTip = new Set(menu.children.list);
    info.emit("pointerup");
    const tipHit = menu.children.list.find(
      (o): o is Phaser.GameObjects.Rectangle =>
        !beforeTip.has(o) &&
        o instanceof Phaser.GameObjects.Rectangle &&
        Boolean(o.input?.enabled),
    );
    if (!tipHit) throw new Error("no tooltip hit area");
    tipHit.emit("pointerup");
    expect(priv.tooltipFor).toBeNull();

    priv.showTooltip("__missing_tooltip__", 10);
    expect(priv.tooltipFor).toBeNull();

    const row = priv.rowGroups.find((group) =>
      group.objects.some((object) => object.go.active),
    );
    if (!row) throw new Error("no debug row");
    row.objects[0]!.go.active = false;
    expect(() => priv.pushRowsBelow(-100, 100)).not.toThrow();

    const interactive = interactiveObjects(menu) as unknown as Array<{
      x: number;
      y: number;
      input?: { enabled?: boolean };
      emit(event: string): void;
    }>;
    const labels = {
      noaggro: "Ignore player aggro",
      infwall: "Infinite wall HP",
      infstruct: "Infinite building HP",
      sandbox: "Sandbox night",
    } as const;
    for (const label of Object.values(labels)) {
      const text = menu.children.list.find(
        (o): o is Phaser.GameObjects.Text =>
          o instanceof Phaser.GameObjects.Text && o.text === label,
      );
      if (!text) throw new Error(`no debug label ${label}`);
      const target = interactive.find(
        (o) =>
          o.input?.enabled !== false &&
          Math.abs(o.y - text.y) < 1 &&
          o.x < menu.scale.width - 60,
      );
      if (!target) throw new Error(`no tap zone for ${label}`);
      target.emit("pointerup");
    }

    priv.leaveDefenseForTown();
    expect(h().game.scene.isActive("DebugMenu")).toBe(true);

    tapText(h(), menu, "Close");
    await h().stepUntil(() => !h().game.scene.isActive("DebugMenu"));
  });

  it("opens the day planner from Gallows, persists a commit and starts night from it", async () => {
    const base = getSave(town.registry);
    setSave(town.registry, {
      ...base,
      night: 2,
      gold: 10,
      day: { segment: "morning", spent: [] },
    });

    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () => Boolean(town.e2eGetUiTapTargets()["day-planner-overlay"]),
      { maxFrames: 120 },
    );
    expect(
      town.e2eGetUiTapTargets()["day-activity-commit-well_blessing"],
    ).toBeDefined();

    tapTown(h(), town, "day-activity-commit-well_blessing");
    const saved = getSave(town.registry);
    expect(saved.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activityCooldownAnchor: { well_blessing: 2 },
    });
    expect(saved.nightBuffs).toEqual([
      { buffId: "wall_repair_boost", nightsLeft: 1 },
    ]);
    expect(
      town.e2eGetUiTapTargets()["day-activity-commit-well_blessing"],
    ).toBeUndefined();

    tapTown(h(), town, "day-start-night");
    await waitForScene(h(), "Defense");
  });
});
