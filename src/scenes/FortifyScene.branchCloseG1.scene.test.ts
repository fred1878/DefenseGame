import type Phaser from "phaser";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { defenseFieldTiles } from "../config/defense";
import { setLayoutPick } from "../core/defenseLayoutPick";
import { getDataStore, peekSave } from "../core/registryKeys";
import type { SaveGame } from "../core/save/saveTypes";
import {
  getStructuresConfig,
  setStructuresConfig,
} from "../structures/structuresConfig";
import { rockReservedTiles, tileKey } from "../structures/placement";
import { structuresFixture } from "../test/structuresFixture";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { tapTown, waitForScene } from "../test/scene/sceneFlow";
import { ensureFortifyScene } from "./loading/lazyScenes";
import {
  isFortifyReady,
  isTownReachableReady,
  resetGameAssetLoaderForTests,
} from "./loading/GameAssetLoader";
import type { FortifyScene } from "./FortifyScene";
import type { TownScene } from "./TownScene";
import { TOWN_FORTIFY_SCENE_KEY } from "./town/townSetupSceneLifecycle";

const YARD_ID = "town-building-town_special_gravewright_yard";

function freeTileOnRow(row: number, skip: number[] = []): number {
  const reserved = rockReservedTiles();
  for (let x = 0; x < defenseFieldTiles().cols; x++) {
    if (!skip.includes(x) && !reserved.has(tileKey(x, row))) return x;
  }
  throw new Error("no free tile");
}

type FortifyInner = {
  ctl: {
    movingUid: string | null;
    beginDragMove(uid: string): boolean;
    replaceSave(save: SaveGame): void;
    save: SaveGame;
  };
  downLayer: string;
  dragging: boolean;
  structureDrag: unknown;
  sandboxId: string | null;
  layouts: {
    open(): void;
    clearAll(): void;
  } | null;
  copyBase(): void;
  clearLayout(): void;
  toggleMode(): void;
  buyYardLevel(): void;
  sandboxName(): { name: string } | null;
  dragStructure(p: Phaser.Input.Pointer): void;
  onDown(p: Phaser.Input.Pointer): void;
  onMove(p: Phaser.Input.Pointer): void;
  onUp(p: Phaser.Input.Pointer): void;
};

describe("FortifyScene branch edges (real Phaser)", () => {
  let boot: TownBoot;
  let town: TownScene;
  let fortify: FortifyScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(12);
    const night = getStructuresConfig().yardUnlockNight;
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night,
        gold: 500,
        buildings: { ...s.buildings, yard: 1 },
        defense: {
          ...s.defense,
          layouts: [{ id: "l1", name: "Saved", structures: [] }],
        },
      }),
    });
    town = boot.town;
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(town.registry)),
      { maxFrames: 3000 },
    );
    tapTown(h(), town, YARD_ID);
    fortify = await waitForScene<FortifyScene>(h(), TOWN_FORTIFY_SCENE_KEY);
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("covers the field, drag, layout and yard edge paths", () => {
    const inner = fortify as unknown as FortifyInner;
    const ptr = fortify.input.activePointer;
    const setDown = (on: boolean): void => {
      Object.defineProperty(ptr, "isDown", { value: on, configurable: true });
    };

    fortify.e2eArm("palisade");
    const x = freeTileOnRow(6);
    fortify.e2eTapTile(x, 6);
    fortify.e2eArm(null);
    const uid = fortify.e2eState().structures[0]!.uid;

    // A tap on empty ground with a selection deselects and clears the hint.
    fortify.e2eTapTile(x, 6);
    fortify.e2eTapTile(freeTileOnRow(6, [x]), 6);
    expect(fortify.e2eState().hint).toBe("");

    // Hovering the same tile twice returns before repainting.
    fortify.e2eHoverTile(x, 6);
    fortify.e2eHoverTile(x, 6);

    // A press and release on a structure without travel is a tap.
    const at = fortify.e2eTileScreenPoint(x, 6);
    ptr.x = at.x;
    ptr.y = at.y;
    setDown(false);
    inner.downLayer = "main";
    inner.onDown(ptr);
    inner.onUp(ptr);
    expect(fortify.e2eState().selected).toBe(uid);

    // A new press cancels a move that was already in progress.
    inner.ctl.beginDragMove(uid);
    inner.onDown(ptr);
    expect(inner.ctl.movingUid).toBeNull();

    // A pan below the drag threshold does nothing.
    const empty = fortify.e2eTileScreenPoint(freeTileOnRow(6, [x]), 6);
    ptr.x = empty.x;
    ptr.y = empty.y;
    setDown(true);
    inner.onDown(ptr);
    inner.onMove(ptr);
    expect(inner.dragging).toBe(false);
    setDown(false);

    // A direct drag call without a grab returns.
    inner.structureDrag = null;
    inner.dragStructure(ptr);

    // A stale grab cannot begin a move.
    inner.structureDrag = {
      uid: "missing",
      tileX: 0,
      tileY: 6,
      offX: 0,
      offY: 0,
      x: 0,
      y: 0,
    };
    ptr.x = 100;
    ptr.y = 100;
    setDown(true);
    inner.dragStructure(ptr);
    expect(inner.structureDrag).toBeNull();
    setDown(false);

    // A release on a panel layer cancels a move.
    inner.downLayer = "layouts";
    inner.ctl.beginDragMove(uid);
    inner.onUp(ptr);
    expect(inner.ctl.movingUid).toBeNull();
    inner.downLayer = "main";

    // A move without a grab also cancels.
    inner.ctl.beginDragMove(uid);
    inner.structureDrag = null;
    inner.onUp(ptr);
    expect(inner.ctl.movingUid).toBeNull();

    // A release outside the field with nothing moving is a no-op.
    const zone = fortify.children.list.find((o) => o.type === "Zone")!;
    zone.emit("pointerupoutside");
    expect(inner.ctl.movingUid).toBeNull();

    // Copy and clear do nothing on the base layout.
    inner.copyBase();
    inner.clearLayout();

    // Enter the Sandbox with no layouts, then leave it.
    inner.toggleMode();
    expect(fortify.e2eSandbox().open).toBe(true);
    inner.toggleMode();
    expect(fortify.e2eSandbox().open).toBe(false);

    // With a saved layout and the base pick, the Sandbox opens that layout.
    setLayoutPick(fortify.registry, { kind: "base" });
    inner.toggleMode();
    expect(fortify.e2eSandbox().layoutId).toBe("l1");

    // Clear every layout, then a zero-layout limit leaves the editor on base.
    inner.layouts!.open();
    inner.layouts!.clearAll();
    inner.layouts!.clearAll();
    const original = getStructuresConfig();
    setStructuresConfig(structuresFixture({ maxSavedLayouts: 0 }));
    try {
      inner.toggleMode();
      expect(fortify.e2eSandbox().open).toBe(false);
    } finally {
      setStructuresConfig(original);
    }

    // The Yard button does nothing in the Sandbox.
    inner.sandboxId = "missing";
    inner.buyYardLevel();
    expect(inner.sandboxId).toBe("missing");

    // A failed Yard upgrade leaves the level alone.
    inner.sandboxId = null;
    const save = inner.ctl.save;
    inner.ctl.replaceSave({ ...save, gold: 0 });
    const level = fortify.e2eState().yardLevel;
    inner.buyYardLevel();
    expect(fortify.e2eState().yardLevel).toBe(level);

    // A dangling Sandbox id falls back to a generic name.
    inner.sandboxId = "missing";
    expect(inner.sandboxName()).toEqual({ name: "Layout" });
    inner.sandboxId = null;

    // A missing layouts manager reports the panel as closed.
    const layouts = inner.layouts;
    inner.layouts = null;
    expect(fortify.e2eSandbox().panelOpen).toBe(false);
    inner.layouts = layouts;

    const close = fortify.e2eGetUiTapTargets().close!;
    h().tap(close.x, close.y);
  });

  it("publishes the E2E Town state when E2E mode is on", async () => {
    vi.stubEnv("VITE_E2E", "true");
    tapTown(h(), town, YARD_ID);
    fortify = await waitForScene<FortifyScene>(h(), TOWN_FORTIFY_SCENE_KEY);
    await h().stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
    const state = (
      window as unknown as { __DEFENSEGAME_E2E__?: { scene?: string } }
    ).__DEFENSEGAME_E2E__;
    expect(state?.scene).toBe("Town");
    const close = fortify.e2eGetUiTapTargets().close!;
    h().tap(close.x, close.y);
    vi.stubEnv("VITE_E2E", "false");
  });
});

describe("FortifyScene before the prefetch settles", () => {
  let boot: TownBoot;
  let town: TownScene;
  let releaseArt: (() => void) | undefined;

  beforeAll(async () => {
    seedMathRandom(13);
    resetGameAssetLoaderForTests();
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        gold: 500,
        buildings: { ...s.buildings, yard: 1 },
      }),
      beforeBoot: (server) => {
        releaseArt = server.hold(/\/assets\/sprites\/player_s\.png/);
      },
    });
    town = boot.town;
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("returns empty hooks before build and skips a stopped scene", async () => {
    const h = boot.h;
    expect(isFortifyReady(h.game, getDataStore(town.registry))).toBe(false);
    await ensureFortifyScene(h.game);
    expect(isFortifyReady(h.game, getDataStore(town.registry))).toBe(false);
    town.scene.launch(TOWN_FORTIFY_SCENE_KEY, {
      getSave: () => peekSave(town.registry)!,
      onSaveChanged: () => undefined,
      onClose: () => undefined,
    });
    const fortify = await waitForScene<FortifyScene>(h, TOWN_FORTIFY_SCENE_KEY);
    h.step(1);
    expect(fortify.e2eGetUiTapTargets()).toEqual({});
    fortify.scene.stop();
    releaseArt?.();
    await h.stepUntil(
      () => isTownReachableReady(h.game, getDataStore(town.registry)),
      { maxFrames: 4000 },
    );
    h.step(2);
    expect(fortify.e2eIsOpen()).toBe(false);
    // After shutdown there is no Town reference left to pump.
    expect(() => fortify.update()).not.toThrow();
  });
});

describe("FortifyScene while the sounds are still loading", () => {
  let boot: TownBoot;
  let town: TownScene;
  let releaseSfx: (() => void) | undefined;

  beforeAll(async () => {
    seedMathRandom(14);
    resetGameAssetLoaderForTests();
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        gold: 500,
        buildings: { ...s.buildings, yard: 1 },
      }),
      beforeBoot: (server) => {
        releaseSfx = server.hold(/\/assets\/audio\/sfx\//);
      },
    });
    town = boot.town;
  });

  afterAll(async () => {
    releaseSfx?.();
    await boot?.teardown();
  });

  it("opens the Yard without waiting for the SFX decode", async () => {
    const h = boot.h;
    await h.stepUntil(
      () => isFortifyReady(h.game, getDataStore(town.registry)),
      { maxFrames: 4000 },
    );
    // The full prefetch still waits on the held sounds, as it used to.
    expect(isTownReachableReady(h.game, getDataStore(town.registry))).toBe(
      false,
    );
    tapTown(h, town, YARD_ID);
    const fortify = await waitForScene<FortifyScene>(h, TOWN_FORTIFY_SCENE_KEY);
    await h.stepUntil(() => fortify.e2eIsOpen(), { maxFrames: 600 });
    const close = fortify.e2eGetUiTapTargets().close!;
    h.tap(close.x, close.y);
  });
});
