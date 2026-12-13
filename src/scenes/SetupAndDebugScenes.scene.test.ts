import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Phaser from "phaser";
import type { TownScene } from "./TownScene";
import type { EndlessModeSetupScene } from "./EndlessModeSetupScene";
import type { FortifyScene } from "./FortifyScene";
import type { WavePlannerSetupScene } from "./WavePlannerSetupScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import { getDataStore, peekSave, setSave } from "../core/registryKeys";
import { readLayoutPick } from "../core/defenseLayoutPick";
import { createLayout } from "../structures/layouts";
import { getStructuresConfig } from "../structures/structuresConfig";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import { setShowTouchInput, showHitboxes } from "../debug/DebugState";
import { layoutDebugMenu } from "../debug/debugMenuLayout";
import { interactiveObjectScreenRect } from "../ui/touch/touchButton";
import { readSafeInsets } from "../ui/layout/screenLayout";
import { debugMenuItems } from "./debugMenu/debugMenuTheme";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  findText,
  interactiveObjects,
  startNightFromTown,
  tapDefense,
  tapText,
  tapTown,
  waitForScene,
} from "../test/scene/sceneFlow";

const ENDLESS = "TownEndlessSetup";
const PLANNER = "TownWavePlannerSetup";

/** Headless Phaser may report 0×0 `getBounds()` until a render; use transform + size. */
function labelScreenBounds(t: Phaser.GameObjects.Text): Phaser.Geom.Rectangle {
  const b = t.getBounds();
  if (b.width > 0 && b.height > 0) return b;
  const w = t.displayWidth;
  const h = t.displayHeight;
  return new Phaser.Geom.Rectangle(
    t.x - t.originX * w,
    t.y - t.originY * h,
    w,
    h,
  );
}

type ScreenRect = { x: number; y: number; width: number; height: number };

function screenRectsOverlap(a: ScreenRect, b: ScreenRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/** Wide band so footer taps are skipped even when text metrics are not laid out yet. */
function footerSkipBands(
  scene: Phaser.Scene,
  labels: Phaser.GameObjects.Text[],
): Phaser.Geom.Rectangle[] {
  const pad = 60;
  return labels.map(
    (t) => new Phaser.Geom.Rectangle(0, t.y - pad, scene.scale.width, pad * 2),
  );
}

/** Tap every interactive object in `scene` except ones covering `skip` labels. */
function tapEveryControl(
  boot: TownBoot,
  scene: Phaser.Scene,
  skip: Phaser.GameObjects.Text[],
  footerY: number,
): number {
  const avoid = [
    ...skip.map((t) => labelScreenBounds(t)),
    ...footerSkipBands(scene, skip),
  ];
  const footerCutoff = footerY - 44;
  let tapped = 0;
  for (const obj of interactiveObjects(scene)) {
    if (!obj.active) continue;
    const r = interactiveObjectScreenRect(obj);
    if (!r || r.width <= 0 || r.height <= 0) continue;
    if (r.y + r.height / 2 > footerCutoff) continue;
    const hit = r;
    const covers = avoid.some((b) =>
      screenRectsOverlap(
        { x: b.x, y: b.y, width: b.width, height: b.height },
        hit,
      ),
    );
    if (covers) continue;
    // Skip full-screen backdrops: tapping them only dismisses tooltips.
    if (r.width >= scene.scale.width && r.height >= scene.scale.height)
      continue;
    boot.h.tap(r.x + r.width / 2, r.y + r.height / 2);
    tapped++;
  }
  return tapped;
}

describe("Setup scenes + DebugMenu (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;
  const ready = () =>
    isTownReachableReady(h().game, getDataStore(town.registry));
  let releaseRosterData: (status?: number) => void = () => {};

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    // Hold the roster's defense data (not the night sprites: the roster no
    // longer waits for those) so the loading-skeleton test is deterministic.
    boot = await bootToTown({
      beforeBoot: (server) => {
        releaseRosterData = server.hold(/\/data\/enemies\.json/);
      },
    });
    town = boot.town;
  });

  afterAll(async () => {
    releaseRosterData();
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("endless setup shows a loading skeleton until the roster data lands; its close works and a late load mounts nothing", async () => {
    expect(ready()).toBe(false);
    town.e2eOpenEndlessPanel();
    const setup = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    expect(setup.e2eIsLoading()).toBe(true);
    const close = setup.e2eGetUiTapTargets()["endless-close"];
    if (!close) throw new Error("no skeleton close");
    h().tap(close.x, close.y);
    h().step(3);
    expect(h().game.scene.isActive(ENDLESS)).toBe(false);
    // Dismissed from code while the data is still in flight (no close-button
    // cancel flag): the load that lands afterwards must mount nothing.
    town.e2eOpenEndlessPanel();
    const late = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    expect(late.e2eIsLoading()).toBe(true);
    late.e2eDismiss();
    h().step(3);
    expect(h().game.scene.isActive(ENDLESS)).toBe(false);
    releaseRosterData();
    await h().stepUntil(ready, { maxFrames: 3000 });
    expect(late.e2eIsOpen()).toBe(false);
    expect(late.e2eGetUiTapTargets()).toEqual({});
  });

  it("endless panel: roster, selection, caps, infinite HP, scroll, touch debug, close", async () => {
    town.e2eOpenEndlessPanel();
    const setup = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    expect(setup.e2eIsOpen()).toBe(true);
    expect(setup.e2eIsLoading()).toBe(false);
    const roster = setup.e2eEndlessRosterEnemyIds();
    expect(roster.length).toBeGreaterThan(1);
    const [a, b] = roster as [string, string];
    setup.e2eToggleEndlessEnemy(b);
    expect(setup.e2eEndlessSelectedEnemyIds()).toContain(b);
    setup.e2eSetEndlessEnemyCap(b, 3);
    expect(setup.e2eEndlessEnemyConcurrentCap(b)).toBe(3);
    setup.e2eToggleEndlessEnemy(b);
    expect(setup.e2eEndlessSelectedEnemyId()).toBe(a);
    setup.e2eSetEndlessInfiniteHp(true);
    expect(setup.e2eEndlessInfiniteHpEnabled()).toBe(true);
    setup.e2eSetEndlessInfiniteHp(false);
    setup.e2eScrollEndlessEnemyList(400);
    expect(setup.e2eEndlessEnemyListScrollState()).not.toBeNull();
    setShowTouchInput(setup.registry, true);
    h().step(2);
    expect(setup.e2eTouchDebugRectCount()).toBeGreaterThan(0);
    setShowTouchInput(setup.registry, false);
    h().step(1);
    // Real taps on the panel's own controls.
    const t = setup.e2eGetUiTapTargets();
    for (const id of Object.keys(t)) {
      if (id === "endless-start" || id === "endless-close") continue;
      const p = setup.e2eGetUiTapTargets()[id];
      if (p) h().tap(p.x, p.y);
    }
    const close = setup.e2eGetUiTapTargets()["endless-close"];
    if (!close) throw new Error("no endless-close");
    h().tap(close.x, close.y);
    h().step(3);
    expect(h().game.scene.isActive(ENDLESS)).toBe(false);
  });

  it("endless panel dismissed from code, then started with infinite HP", async () => {
    town.e2eOpenEndlessPanel();
    let setup = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    setup.e2eDismiss();
    h().step(3);
    town.e2eOpenEndlessPanel();
    setup = await waitForScene<EndlessModeSetupScene>(h(), ENDLESS);
    const [first] = setup.e2eEndlessRosterEnemyIds();
    setup.e2eStartEndless(first as string, true);
    await h().stepUntil(() => h().game.scene.isActive("Defense"));
    const defense = h().game.scene.getScene("Defense") as Phaser.Scene & {
      e2e: DefenseSceneE2eHost;
    };
    await h().stepUntil(() => defense.e2e.isReady());
    expect(defense.e2e.isEndlessInfiniteHp()).toBe(true);
    defense.e2e.damagePlayer(1_000_000);
    h().step(5);
    expect(defense.e2e.nightEnded()).toBe(false);
    tapDefense(h(), defense as never, "defense-leave-endless");
    h().step(5);
    if (defense.e2e.hasReturnButton()) {
      tapDefense(h(), defense as never, "defense-return-to-town");
    }
    town = await waitForScene<TownScene>(h(), "Town");
  });

  it("wave planner panel: touch debug, controls, close", async () => {
    tapTown(h(), town, "town-building-town_special_plague_clinic");
    const setup = await waitForScene<WavePlannerSetupScene>(h(), PLANNER);
    expect(setup.e2eIsOpen()).toBe(true);
    setShowTouchInput(setup.registry, true);
    h().step(2);
    expect(setup.e2eTouchDebugRectCount()).toBeGreaterThan(0);
    setShowTouchInput(setup.registry, false);
    const close = setup.e2eGetUiTapTargets()["wave-planner-close"];
    if (!close) throw new Error("no wave-planner-close");
    h().tap(close.x, close.y);
    h().step(3);
    expect(h().game.scene.isActive(PLANNER)).toBe(false);
  });

  it("the layout picker on the wave planner cycles Current -> saved layouts -> Current", async () => {
    const save = peekSave(town.registry)!;
    const cfg = getStructuresConfig();
    const made = createLayout(
      cfg,
      { ...save, buildings: { ...save.buildings, yard: 1 } },
      "Maze",
      [],
    );
    setSave(town.registry, made.save);
    tapTown(h(), town, "town-building-town_special_plague_clinic");
    const setup = await waitForScene<WavePlannerSetupScene>(h(), PLANNER);
    const tapPicker = () => {
      const t = setup.e2eGetUiTapTargets()["wave-planner-layout"];
      if (!t) throw new Error("no layout picker");
      h().tap(t.x, t.y);
      h().step(1);
    };
    tapPicker();
    expect(readLayoutPick(town.registry, peekSave(town.registry))).toEqual({
      kind: "saved",
      id: made.save.defense.layouts[0]?.id,
    });
    tapPicker();
    expect(readLayoutPick(town.registry, peekSave(town.registry))).toEqual({
      kind: "base",
    });
    const close = setup.e2eGetUiTapTargets()["wave-planner-close"];
    if (!close) throw new Error("no wave-planner-close");
    h().tap(close.x, close.y);
    h().step(3);
    setSave(town.registry, save);
  });

  it("the Edit button on the endless and wave planner panels opens the Fortify Sandbox", async () => {
    const save = peekSave(town.registry)!;
    setSave(town.registry, {
      ...save,
      buildings: { ...save.buildings, yard: 1 },
    });
    const edit = async (
      open: () => void,
      key: string,
      id: string,
    ): Promise<void> => {
      open();
      const setup = await waitForScene<EndlessModeSetupScene>(h(), key);
      await h().stepUntil(() => setup.e2eIsOpen(), { maxFrames: 600 });
      const t = setup.e2eGetUiTapTargets()[id];
      if (!t) throw new Error(`no ${id}`);
      h().tap(t.x, t.y);
      const fortify = await waitForScene<FortifyScene>(h(), "TownFortify");
      await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
      expect(h().game.scene.isActive(key)).toBe(false);
      expect(fortify.e2eSandbox().open).toBe(true);
      const close = fortify.e2eGetUiTapTargets().close!;
      h().tap(close.x, close.y);
      await h().stepUntil(() => !h().game.scene.isActive("TownFortify"), {
        maxFrames: 300,
      });
    };
    await edit(
      () => town.e2eOpenEndlessPanel(),
      ENDLESS,
      "endless-layout-edit",
    );
    tapTown(h(), town, "town-building-town_special_plague_clinic");
    await edit(() => undefined, PLANNER, "wave-planner-layout-edit");
    setSave(town.registry, save);
  });

  it("DebugMenu from Town: every toggle / segment / info button responds", async () => {
    tapTown(h(), town, "town-debug");
    const menu = await waitForScene(h(), "DebugMenu");
    const footerY = layoutDebugMenu(
      menu.scale.width,
      menu.scale.height,
      readSafeInsets(),
      debugMenuItems(),
    ).footerY;
    const footer = ["Close", "Go to town"]
      .map((label) => findText(menu, label))
      .filter((t): t is Phaser.GameObjects.Text => t !== null);
    const before = showHitboxes(menu.registry);
    setShowTouchInput(menu.registry, true);
    h().step(2);
    setShowTouchInput(menu.registry, false);
    // Every toggle flips, segments switch, info buttons open tooltips.
    expect(tapEveryControl(boot, menu, footer, footerY)).toBeGreaterThan(10);
    expect(showHitboxes(menu.registry)).toBe(!before);
    // Second pass (tooltips toggle closed, settings flip back).
    tapEveryControl(boot, menu, footer, footerY);
    tapText(h(), menu, "Close");
    await h().stepUntil(() => !h().game.scene.isActive("DebugMenu"));
  });

  it("DebugMenu from a paused night: Go to town leaves the night", async () => {
    const defense = await startNightFromTown(h(), town);
    tapDefense(h(), defense, "defense-debug");
    const menu = await waitForScene(h(), "DebugMenu");
    expect(h().game.scene.isPaused("Defense")).toBe(true);
    tapText(h(), menu, "Go to town");
    town = await waitForScene<TownScene>(h(), "Town");
    expect(h().game.scene.isActive("DebugMenu")).toBe(false);
  });
});
