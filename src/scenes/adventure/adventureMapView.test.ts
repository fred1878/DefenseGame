import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { fakeScene } from "../../test/fakeScene";
import {
  ADVENTURE_MAP_RECT as MAP,
  adventureMapLayout,
} from "./adventureLayout";
import {
  ADVENTURE_BAKED_GROUND_CACHE_BUDGET_BYTES,
  adventureBakedGroundKey,
  adventureBakedVergeKey,
  adventureMapArtKey,
  adventurePreloadEntries,
  adventurePropKey,
  adventureTilesetKey,
  drawAdventureMap,
  keepAdventureBakedGroundOnRestart,
  maskAdventureMapArt,
} from "./adventureMapView";
import { buildAdventureWangGrid } from "./adventureWangGrid";

function mapScene(opts?: Parameters<typeof fakeScene>[0]) {
  const s = fakeScene(opts);
  (s.cameras.main as unknown as Record<string, unknown>).setBackgroundColor =
    vi.fn();
  return s;
}

function makeBoot(
  over: Partial<AdventureBootstrapOk["map"]> = {},
  routeObjective?: string,
): AdventureBootstrapOk {
  return {
    ok: true,
    activityId: "mist_hunt",
    activity: { id: "mist_hunt", label: "Mist hunt" },
    map: {
      id: "adv-test",
      locationLabel: "Test Grove",
      spawnZones: ["north"],
      zonePositions: { north: { x: 0.5, y: 0.12 } },
      playerStart: { x: 0.16, y: 0.86 },
      props: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.08 }],
      ground: "#14231b",
      accent: "#3f6b52",
      ...over,
    },
    encounter: {} as AdventureBootstrapOk["encounter"],
    playerHp: 100,
    playerHpMax: 100,
    ...(routeObjective
      ? {
          route: {
            def: {} as NonNullable<AdventureBootstrapOk["route"]>["def"],
            legIndex: 0,
            objective: routeObjective,
          },
        }
      : {}),
  } as AdventureBootstrapOk;
}

describe("maskAdventureMapArt", () => {
  it("clips with a context-focused Mask filter under WebGL", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("fillRoundedRect")[0]).toEqual([
      MAP.x,
      MAP.y,
      MAP.w,
      MAP.h,
      28,
    ]);
    expect(img.callsTo("enableFilters")).toHaveLength(1);
    expect(img.filtersFocusContext).toBe(true);
    expect(img.callsTo("setMask")).toHaveLength(0);
  });

  it("falls back to a geometry mask when filters are unavailable", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    img.filters = null;
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("createGeometryMask")).toHaveLength(1);
    expect(img.callsTo("setMask")).toHaveLength(1);
  });
});

describe("adventure texture keys", () => {
  it("produces stable texture keys for backdrops, tilesets, props and baked ground", () => {
    expect(adventureMapArtKey("adv-mist-grove")).toBe("adv_art_adv_mist_grove");
    expect(adventureTilesetKey("assets/adventure/tilesets/forest.webp")).toBe(
      "adv_ts_assets_adventure_tilesets_forest_webp",
    );
    expect(adventurePropKey("assets/adventure/props/mossy_boulder.webp")).toBe(
      "adv_prop_assets_adventure_props_mossy_boulder_webp",
    );
    expect(adventureBakedGroundKey("adv-mist-grove")).toBe(
      "adv_ground_adv_mist_grove",
    );
    expect(
      adventurePreloadEntries({
        id: "adv-empty",
        locationLabel: "Empty",
        spawnZones: [],
      }),
    ).toEqual([]);
    expect(
      adventurePreloadEntries({
        id: "adv-full",
        locationLabel: "Full",
        spawnZones: [],
        artImage: "assets/adventure/a.webp",
        tileset: "assets/adventure/tilesets/forest.webp",
        propSprites: ["assets/adventure/props/mossy_boulder.webp"],
      }),
    ).toEqual([
      ["adv_art_adv_full", "assets/adventure/a.webp"],
      [
        "adv_ts_assets_adventure_tilesets_forest_webp",
        "assets/adventure/tilesets/forest.webp",
      ],
      [
        "adv_ts_assets_adventure_tilesets_forest_patch_webp",
        "assets/adventure/tilesets/forest_patch.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_grass_tuft_webp",
        "assets/adventure/decor/grass_tuft.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_grass_tuft_2_webp",
        "assets/adventure/decor/grass_tuft_2.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_fern_webp",
        "assets/adventure/decor/fern.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_mushroom_webp",
        "assets/adventure/decor/mushroom.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_mushroom_2_webp",
        "assets/adventure/decor/mushroom_2.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_leaves_webp",
        "assets/adventure/decor/leaves.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_roots_webp",
        "assets/adventure/decor/roots.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_flowers_webp",
        "assets/adventure/decor/flowers.webp",
      ],
      [
        "adv_prop_assets_adventure_decor_flowers_2_webp",
        "assets/adventure/decor/flowers_2.webp",
      ],
      [
        "adv_prop_assets_adventure_props_mossy_boulder_webp",
        "assets/adventure/props/mossy_boulder.webp",
      ],
      [
        "adv_prop_assets_adventure_props_mossy_boulder_2_webp",
        "assets/adventure/props/mossy_boulder_2.webp",
      ],
    ]);
  });
});

describe("buildAdventureWangGrid", () => {
  it("marks upper-terrain trail tiles along start -> center -> spawnZone", () => {
    const map = {
      id: "adv-test",
      locationLabel: "Test",
      spawnZones: ["north"],
      zonePositions: { north: { x: 0.5, y: 0.12 } },
      playerStart: { x: 0.16, y: 0.86 },
    };
    const layout = adventureMapLayout(map);
    const grid = buildAdventureWangGrid(map, layout, 16, 21);
    expect(grid).toHaveLength(21);
    expect(grid[0]).toHaveLength(16);
    expect(grid.flat().some((tile) => tile === 15)).toBe(true);
    expect(grid[0]![0]).toBe(0);
  });

  it("handles empty spawnZones and a zero-length segment (start at map center)", () => {
    const map = {
      id: "adv-empty",
      locationLabel: "Empty",
      spawnZones: [],
      playerStart: { x: 0.5, y: 0.5 },
    };
    const layout = adventureMapLayout(map);
    const grid = buildAdventureWangGrid(map, layout, 8, 10);
    expect(grid).toHaveLength(10);
    expect(grid[0]).toHaveLength(8);
  });
});

describe("drawAdventureMap", () => {
  it("draws fallback ground plate, procedural trail, and ellipse props when no tileset/props exist", () => {
    const scene = mapScene({ textures: [] });
    const handle = drawAdventureMap(
      scene as unknown as Phaser.Scene,
      makeBoot({ spawnZones: [] }),
    );
    expect(handle.playerHpText).toBeDefined();
  });

  it("bakes Wang tileset ground and renders map-object prop sprites when textures are loaded", () => {
    const tsPath = "assets/adventure/tilesets/forest.webp";
    const propPath = "assets/adventure/props/mossy_boulder.webp";
    const tsKey = adventureTilesetKey(tsPath);
    const propKey = adventurePropKey(propPath);
    const bakedKey = adventureBakedGroundKey("adv-test");

    const drawImage = vi.fn();
    const refresh = vi.fn();
    const existing = new Set([tsKey, propKey]);
    const scene = mapScene();
    (scene.textures as unknown as Record<string, unknown>).exists = (
      k: string,
    ) => existing.has(k);
    (scene.textures as unknown as Record<string, unknown>).get = () => ({
      getSourceImage: () => ({}),
    });
    (scene.textures as unknown as Record<string, unknown>).createCanvas = (
      k: string,
    ) => {
      existing.add(k);
      return {
        getContext: () => ({ imageSmoothingEnabled: true, drawImage }),
        refresh,
      };
    };

    const boot = makeBoot(
      { tileset: tsPath, propSprites: [propPath] },
      "Clear the ambush",
    );
    drawAdventureMap(scene as unknown as Phaser.Scene, boot);
    expect(drawImage).toHaveBeenCalledTimes(16 * 21);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(existing.has(bakedKey)).toBe(true);

    // Calling again reuses the cached baked texture without re-baking.
    drawAdventureMap(scene as unknown as Phaser.Scene, boot);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly when tileset texture is missing or createCanvas/ctx is unavailable", () => {
    const tsPath = "assets/adventure/tilesets/missing.webp";
    const tsKey = adventureTilesetKey(tsPath);
    const boot = makeBoot({ tileset: tsPath });

    // Missing tileset texture
    const s1 = mapScene({ textures: [] });
    drawAdventureMap(s1 as unknown as Phaser.Scene, boot);

    // createCanvas unavailable
    const s2 = mapScene();
    (s2.textures as unknown as Record<string, unknown>).exists = (k: string) =>
      k === tsKey;
    drawAdventureMap(s2 as unknown as Phaser.Scene, boot);

    // createCanvas returns null ctx
    const s3 = mapScene();
    (s3.textures as unknown as Record<string, unknown>).exists = (k: string) =>
      k === tsKey;
    (s3.textures as unknown as Record<string, unknown>).get = () => ({
      getSourceImage: () => ({}),
    });
    (s3.textures as unknown as Record<string, unknown>).createCanvas = () => ({
      getContext: () => null,
      refresh: vi.fn(),
    });
    drawAdventureMap(s3 as unknown as Phaser.Scene, boot);

    // getSourceImage returns null
    const s4 = mapScene();
    (s4.textures as unknown as Record<string, unknown>).exists = (k: string) =>
      k === tsKey;
    (s4.textures as unknown as Record<string, unknown>).get = () => ({
      getSourceImage: () => null,
    });
    (s4.textures as unknown as Record<string, unknown>).createCanvas = () => ({
      getContext: () => ({}),
      refresh: vi.fn(),
    });
    drawAdventureMap(s4 as unknown as Phaser.Scene, boot);
  });
});

describe("baked ground texture cache", () => {
  const TILE = 32;
  /** Ground-only map: about 10 MiB, so two fit the budget and three do not. */
  const BIG = { cols: 64, rows: 40 };
  const BIG_BYTES = BIG.cols * TILE * BIG.rows * TILE * 4;
  /** Long narrow map: ground plus verge is about 8.5 MiB. */
  const NARROW = { cols: 64, rows: 10 };

  function cachedScene() {
    const tileset = "assets/adventure/tilesets/forest.webp";
    const existing = new Set([adventureTilesetKey(tileset)]);
    const removed: string[] = [];
    const scene = mapScene();
    const textures = scene.textures as unknown as Record<string, unknown>;
    textures.exists = (k: string) => existing.has(k);
    textures.get = () => ({ getSourceImage: () => ({}) });
    textures.createCanvas = (k: string) => {
      existing.add(k);
      return {
        getContext: () => ({
          imageSmoothingEnabled: true,
          drawImage: () => undefined,
        }),
        refresh: () => undefined,
      };
    };
    textures.remove = (k: string) => {
      removed.push(k);
      existing.delete(k);
    };
    return { scene, existing, removed, tileset };
  }

  const draw = (
    scene: ReturnType<typeof mapScene>,
    id: string,
    tileset: string,
    size?: { cols: number; rows: number },
  ) =>
    drawAdventureMap(
      scene as unknown as Phaser.Scene,
      makeBoot({ id, tileset, ...(size ? { size } : {}) }),
    );

  it("fits two large maps in the memory budget but three", () => {
    expect(BIG_BYTES * 2).toBeLessThanOrEqual(
      ADVENTURE_BAKED_GROUND_CACHE_BUDGET_BYTES,
    );
    expect(BIG_BYTES * 3).toBeGreaterThan(
      ADVENTURE_BAKED_GROUND_CACHE_BUDGET_BYTES,
    );
  });

  it("releases the oldest baked ground texture when the cache exceeds its memory budget", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    for (let i = 1; i <= 3; i++) {
      draw(scene, `cache-${i}`, tileset, BIG);
    }
    expect(removed).toEqual([adventureBakedGroundKey("cache-1")]);
    expect(existing.has(adventureBakedGroundKey("cache-1"))).toBe(false);
    expect(existing.has(adventureBakedGroundKey("cache-2"))).toBe(true);
    expect(existing.has(adventureBakedGroundKey("cache-3"))).toBe(true);
  });

  it("keeps a reused map recent and releases the map it passed", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    draw(scene, "cache-a", tileset, BIG);
    draw(scene, "cache-b", tileset, BIG);
    draw(scene, "cache-a", tileset, BIG);
    draw(scene, "cache-c", tileset, BIG);
    expect(removed).toEqual([adventureBakedGroundKey("cache-b")]);
    expect(existing.has(adventureBakedGroundKey("cache-a"))).toBe(true);
    expect(existing.has(adventureBakedGroundKey("cache-c"))).toBe(true);
  });

  it("defers eviction while a baked ground texture is still drawn on the scene", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    draw(scene, "cache-a", tileset, BIG);
    draw(scene, "cache-b", tileset, BIG);
    (scene as unknown as { children: { list: unknown[] } }).children = {
      list: [
        {},
        { texture: { key: "other" } },
        { texture: { key: adventureBakedGroundKey("cache-a") } },
      ],
    };
    draw(scene, "cache-c", tileset, BIG);
    expect(removed).toEqual([adventureBakedGroundKey("cache-b")]);
    expect(existing.has(adventureBakedGroundKey("cache-a"))).toBe(true);
  });

  it("keeps all textures when every older texture is still drawn", () => {
    const { scene, removed, tileset } = cachedScene();
    draw(scene, "locked-a", tileset, BIG);
    draw(scene, "locked-b", tileset, BIG);
    (scene as unknown as { children: { list: unknown[] } }).children = {
      list: [
        { texture: { key: adventureBakedGroundKey("locked-a") } },
        { texture: { key: adventureBakedGroundKey("locked-b") } },
      ],
    };
    draw(scene, "locked-c", tileset, BIG);
    expect(removed).toEqual([]);
  });

  it("releases both the ground and verge textures of an old narrow map", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    for (let i = 1; i <= 3; i++) {
      draw(scene, `narrow-${i}`, tileset, NARROW);
    }
    expect(removed).toEqual([
      adventureBakedVergeKey("narrow-1"),
      adventureBakedGroundKey("narrow-1"),
    ]);
    expect(existing.has(adventureBakedVergeKey("narrow-1"))).toBe(false);
    expect(existing.has(adventureBakedGroundKey("narrow-1"))).toBe(false);
  });

  it("releases every baked texture when the scene shuts down to leave adventure mode", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    draw(scene, "leave-a", tileset, BIG);
    draw(scene, "leave-b", tileset, BIG);
    scene.events.emit("shutdown");
    expect(removed).toEqual([
      adventureBakedGroundKey("leave-a"),
      adventureBakedGroundKey("leave-b"),
    ]);
    expect(existing.has(adventureBakedGroundKey("leave-a"))).toBe(false);
    expect(existing.has(adventureBakedGroundKey("leave-b"))).toBe(false);
  });

  it("keeps baked textures across a map restart, then releases them on shutdown", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    draw(scene, "keep-a", tileset, BIG);
    keepAdventureBakedGroundOnRestart(scene as unknown as Phaser.Scene);
    scene.events.emit("shutdown");
    expect(removed).toEqual([]);
    expect(existing.has(adventureBakedGroundKey("keep-a"))).toBe(true);
    draw(scene, "keep-b", tileset, BIG);
    scene.events.emit("shutdown");
    expect(removed).toEqual([
      adventureBakedGroundKey("keep-a"),
      adventureBakedGroundKey("keep-b"),
    ]);
  });

  it("skips removal when the texture manager has no remove method", () => {
    const { scene, existing, removed, tileset } = cachedScene();
    delete (scene.textures as unknown as Record<string, unknown>).remove;
    for (let i = 1; i <= 3; i++) {
      draw(scene, `no-remove-${i}`, tileset, BIG);
    }
    expect(existing.has(adventureBakedGroundKey("no-remove-1"))).toBe(true);
    scene.events.emit("shutdown");
    expect(existing.has(adventureBakedGroundKey("no-remove-1"))).toBe(true);
    expect(removed).toEqual([]);
  });
});

describe("patch and edge texture branches", () => {
  it("bakes a tileset whose path has no theme patch and skips missing edge sprites", () => {
    const tsPath = "assets/adventure/custom.webp";
    const tsKey = adventureTilesetKey(tsPath);
    const existing = new Set([tsKey]);
    const scene = mapScene();
    (scene.textures as unknown as Record<string, unknown>).exists = (
      k: string,
    ) => existing.has(k);
    (scene.textures as unknown as Record<string, unknown>).get = () => ({
      getSourceImage: () => ({}),
    });
    (scene.textures as unknown as Record<string, unknown>).createCanvas = (
      k: string,
    ) => {
      existing.add(k);
      return {
        getContext: () => ({
          imageSmoothingEnabled: true,
          drawImage: () => undefined,
        }),
        refresh: () => undefined,
      };
    };
    const boot = makeBoot({
      tileset: tsPath,
      propSprites: ["assets/adventure/props/missing.webp"],
    });
    expect(
      drawAdventureMap(scene as unknown as Phaser.Scene, boot).playerHpText,
    ).toBeDefined();
  });

  it("falls back to Wang tiles with patch variation when pixels cannot be read", () => {
    const tsPath = "assets/adventure/tilesets/forest.webp";
    const tsKey = adventureTilesetKey(tsPath);
    const patchKey = adventureTilesetKey(
      "assets/adventure/tilesets/forest_patch.webp",
    );
    const existing = new Set([tsKey, patchKey]);
    const scene = mapScene();
    (scene.textures as unknown as Record<string, unknown>).exists = (
      k: string,
    ) => existing.has(k);
    (scene.textures as unknown as Record<string, unknown>).get = () => ({
      getSourceImage: () => ({}),
    });
    const drawImage = vi.fn();
    (scene.textures as unknown as Record<string, unknown>).createCanvas = (
      k: string,
    ) => {
      existing.add(k);
      return {
        getContext: () => ({ imageSmoothingEnabled: true, drawImage }),
        refresh: () => undefined,
      };
    };
    const boot = makeBoot({ id: "adv-patch-fallback", tileset: tsPath });
    drawAdventureMap(scene as unknown as Phaser.Scene, boot);
    expect(drawImage.mock.calls.length).toBeGreaterThan(0);
  });
});

describe("adventure landmarks", () => {
  it("preloads landmark sprites and adds obstacle hitboxes only for solid landmarks", () => {
    const fixtureMap: AdventureMapDef = {
      id: "fixture-landmark-map",
      locationLabel: "Fixture Landmark",
      spawnZones: ["north"],
      playerStart: { x: 0.2, y: 0.85 },
      zonePositions: { north: { x: 0.8, y: 0.15 } },
      props: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.08 }],
      landmarks: [
        {
          sprite: "assets/adventure/landmarks/ancient_oak_tree.webp",
          x: 0.75,
          y: 0.65,
          w: 144,
          h: 144,
          solid: true,
        },
        {
          sprite: "assets/adventure/landmarks/river_stepping_stones.webp",
          x: 0.5,
          y: 0.4,
          w: 160,
          h: 96,
          solid: false,
        },
      ],
    };
    const entries = adventurePreloadEntries(fixtureMap);
    expect(entries.some(([, p]) => p.endsWith("ancient_oak_tree.webp"))).toBe(
      true,
    );
    expect(
      entries.some(([, p]) => p.endsWith("river_stepping_stones.webp")),
    ).toBe(true);
    const layout = adventureMapLayout(fixtureMap);
    // 1 regular prop + 1 solid landmark (walkable landmark is excluded)
    expect(layout.props.length).toBe(2);
    expect(layout.props[1]!.w).toBeCloseTo(144 * 0.65, 5);
    expect(layout.props[1]!.h).toBeCloseTo(144 * 0.55, 5);
  });
});

describe("drawAdventureMap landmarks", () => {
  it("renders both solid and walkable landmarks and skips missing textures", () => {
    const added: Array<{ depth: number }> = [];
    const graphicsObj = {
      setDepth: () => graphicsObj,
      setScrollFactor: () => graphicsObj,
      fillStyle: () => graphicsObj,
      fillRect: () => graphicsObj,
      fillRoundedRect: () => graphicsObj,
      fillEllipse: () => graphicsObj,
      fillCircle: () => graphicsObj,
      lineStyle: () => graphicsObj,
      strokeRoundedRect: () => graphicsObj,
      strokeEllipse: () => graphicsObj,
      strokeCircle: () => graphicsObj,
      beginPath: () => graphicsObj,
      moveTo: () => graphicsObj,
      lineTo: () => graphicsObj,
      strokePath: () => graphicsObj,
    };
    const fakeScene = {
      cameras: { main: { setBackgroundColor: () => undefined } },
      textures: {
        exists: (k: string) =>
          k.includes("ancient_oak_tree") || k.includes("river_stepping_stones"),
      },
      add: {
        graphics: () => graphicsObj,
        image: () => {
          const item = {
            depth: 0,
            setDisplaySize: () => item,
            setFlipX: () => item,
            setTint: () => item,
            setDepth: (d: number) => {
              item.depth = d;
              return item;
            },
          };
          added.push(item);
          return item;
        },
        text: () => ({
          width: 40,
          height: 14,
          setOrigin: function () {
            return this;
          },
          setDepth: function () {
            return this;
          },
          setScrollFactor: function () {
            return this;
          },
          setPosition: function () {
            return this;
          },
        }),
      },
      scale: { width: 540, height: 1200 },
      game: { renderer: { type: 0 } },
      registry: { get: () => undefined },
    } as never;

    const fixtureMap: AdventureMapDef = {
      id: "fixture-draw-lm",
      locationLabel: "Fixture Draw LM",
      spawnZones: [],
      landmarks: [
        {
          sprite: "assets/adventure/landmarks/ancient_oak_tree.webp",
          x: 0.3,
          y: 0.4,
          w: 120,
          h: 120,
          solid: true,
        },
        {
          sprite: "assets/adventure/landmarks/river_stepping_stones.webp",
          x: 0.6,
          y: 0.5,
          w: 140,
          h: 90,
          solid: false,
        },
        {
          sprite: "assets/adventure/landmarks/missing_tex.webp",
          x: 0.5,
          y: 0.5,
          w: 80,
          h: 80,
          solid: true,
        },
      ],
    };
    drawAdventureMap(fakeScene, {
      ok: true,
      activityId: "fixture",
      activity: {
        id: "fixture",
        label: "Fixture",
        kind: "adventure",
        durationSegments: 1,
      },
      map: fixtureMap,
      encounter: {
        id: "enc",
        adventureMapId: fixtureMap.id,
        enemyGroups: [],
        objective: { kind: "clearGroups" },
      },
      playerHp: 100,
      route: null,
    } as never);
    expect(added.map((a) => a.depth)).toContain(2.3);
    expect(added.map((a) => a.depth)).toContain(1.3);
  });
});

describe("narrow and small map verge backdrop", () => {
  it("produces stable verge texture keys and renders shaded verge scenery on narrow maps", () => {
    expect(adventureBakedVergeKey("adv-west-path")).toBe(
      "adv_verge_adv_west_path",
    );

    const drawImage = vi.fn();
    const refresh = vi.fn();
    const existing = new Set<string>([
      adventureTilesetKey("assets/adventure/tilesets/road.webp"),
      adventurePropKey("assets/adventure/props/pine_stump.webp"),
      adventurePropKey("assets/adventure/props/hedgerow_bush.webp"),
      adventurePropKey("assets/adventure/landmarks/ancient_oak_tree.webp"),
      adventurePropKey("assets/adventure/landmarks/burned_cottage_ruin.webp"),
      adventurePropKey("assets/adventure/landmarks/overturned_coach.webp"),
      adventurePropKey("assets/adventure/landmarks/fallen_log.webp"),
      adventurePropKey("assets/adventure/landmarks/roadside_gallows_sign.webp"),
      adventurePropKey("assets/adventure/decor/grass_tuft.webp"),
    ]);
    const narrowPreload = adventurePreloadEntries({
      id: "fixture-narrow-preload",
      locationLabel: "Narrow Preload",
      spawnZones: [],
      size: { cols: 24, rows: 10 },
      tileset: "assets/adventure/tilesets/road.webp",
      propSprites: ["assets/adventure/props/pine_stump.webp"],
    });
    expect(
      narrowPreload.some(([, p]) => p.endsWith("hedgerow_bush.webp")),
    ).toBe(true);
    const images: Array<{ key: string; depth?: number }> = [];
    const graphicsFillRects: number[][] = [];
    const makeG = () => {
      const g = {
        setDepth: () => g,
        setScrollFactor: () => g,
        fillStyle: () => g,
        fillRect: (...args: number[]) => {
          graphicsFillRects.push(args);
          return g;
        },
        fillRoundedRect: () => g,
        fillEllipse: () => g,
        fillCircle: () => g,
        lineStyle: () => g,
        strokeRect: () => g,
        strokeRoundedRect: () => g,
        strokeEllipse: () => g,
        strokeCircle: () => g,
        beginPath: () => g,
        moveTo: () => g,
        lineTo: () => g,
        strokePath: () => g,
      };
      return g;
    };
    const scene = {
      cameras: { main: { setBackgroundColor: vi.fn() } },
      textures: {
        exists: (k: string) => existing.has(k),
        get: () => ({ getSourceImage: () => ({}) }),
        createCanvas: (key: string) => {
          existing.add(key);
          return {
            getContext: () => ({ imageSmoothingEnabled: true, drawImage }),
            refresh,
          };
        },
      },
      add: {
        graphics: makeG,
        image: (_x: number, _y: number, key: string) => {
          const rec: { key: string; depth?: number } = { key };
          images.push(rec);
          const obj = {
            setDepth: (d: number) => {
              rec.depth = d;
              return obj;
            },
            setDisplaySize: () => obj,
            setScale: () => obj,
            setFlipX: () => obj,
            setTint: () => obj,
            setAlpha: () => obj,
          };
          return obj;
        },
        text: () => {
          const obj = {
            width: 60,
            height: 14,
            setOrigin: () => obj,
            setScrollFactor: () => obj,
            setDepth: () => obj,
            setPosition: () => obj,
          };
          return obj;
        },
      },
      scale: { width: 540, height: 1200 },
      game: { renderer: { type: 0 } },
      registry: { get: () => undefined },
    } as unknown as Phaser.Scene;

    const narrowBoot = makeBoot({
      id: "narrow-both",
      size: { cols: 10, rows: 10 },
      tileset: "assets/adventure/tilesets/road.webp",
      propSprites: ["assets/adventure/props/pine_stump.webp"],
    });
    drawAdventureMap(scene, narrowBoot);
    expect(
      images.some((i) => i.key === "adv_verge_narrow_both" && i.depth === 0.8),
    ).toBe(true);
    expect(drawImage).toHaveBeenCalled();

    // Second call hits the cached verge texture branch
    drawAdventureMap(scene, narrowBoot);
    expect(images.filter((i) => i.key === "adv_verge_narrow_both").length).toBe(
      2,
    );

    // Narrow map without tileset or createCanvas skips verge gracefully
    const noCanvasScene = {
      ...scene,
      textures: {
        exists: (k: string) =>
          k === adventureTilesetKey("assets/adventure/tilesets/road.webp"),
        get: () => ({ getSourceImage: () => null }),
        createCanvas: undefined,
      },
    } as unknown as Phaser.Scene;
    drawAdventureMap(
      noCanvasScene,
      makeBoot({
        id: "narrow-nocanvas",
        size: { cols: 10, rows: 10 },
        tileset: "assets/adventure/tilesets/road.webp",
      }),
    );
    drawAdventureMap(
      noCanvasScene,
      makeBoot({
        id: "narrow-notileset",
        size: { cols: 10, rows: 10 },
      }),
    );

    // Null ctx / missing tileset / single-axis pads / patch tileset
    const nullCtxScene = {
      ...scene,
      textures: {
        exists: (k: string) =>
          k === adventureTilesetKey("assets/adventure/tilesets/road.webp"),
        get: () => ({ getSourceImage: () => ({}) }),
        createCanvas: () => ({ getContext: () => null, refresh: vi.fn() }),
      },
    } as unknown as Phaser.Scene;
    drawAdventureMap(
      nullCtxScene,
      makeBoot({
        id: "narrow-nullctx",
        size: { cols: 10, rows: 24 },
        tileset: "assets/adventure/tilesets/road.webp",
      }),
    );

    // Missing tileset texture
    const missingTsScene = {
      ...scene,
      textures: {
        exists: () => false,
        get: () => ({ getSourceImage: () => null }),
        createCanvas: () => ({ getContext: () => null, refresh: vi.fn() }),
      },
    } as unknown as Phaser.Scene;
    drawAdventureMap(
      missingTsScene,
      makeBoot({
        id: "narrow-missingts",
        size: { cols: 24, rows: 10 },
        tileset: "assets/adventure/tilesets/road.webp",
      }),
    );

    // With patch tileset + smooth ground path (mocked 128x128 sheet pixels via document)
    const patchExisting = new Set<string>([
      adventureTilesetKey("assets/adventure/tilesets/road.webp"),
      adventureTilesetKey("assets/adventure/tilesets/road_patch.webp"),
    ]);
    const sheetPx = new Uint8ClampedArray(128 * 128 * 4);
    const origDoc = globalThis.document;
    (globalThis as unknown as Record<string, unknown>).document = {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => ({
          drawImage: () => undefined,
          getImageData: () => ({ data: sheetPx }),
        }),
      }),
    };
    try {
      const smoothScene = {
        ...scene,
        textures: {
          exists: (k: string) => patchExisting.has(k),
          get: () => ({ getSourceImage: () => ({ width: 128, height: 128 }) }),
          createCanvas: (key: string, w: number, h: number) => {
            patchExisting.add(key);
            return {
              getContext: () => ({
                createImageData: (iw: number, ih: number) => ({
                  width: iw,
                  height: ih,
                  data: new Uint8ClampedArray(iw * ih * 4),
                }),
                putImageData: () => undefined,
                drawImage: () => undefined,
              }),
              refresh: vi.fn(),
              width: w,
              height: h,
            };
          },
        },
      } as unknown as Phaser.Scene;
      drawAdventureMap(
        smoothScene,
        makeBoot({
          id: "narrow-smooth-h",
          size: { cols: 20, rows: 10 },
          tileset: "assets/adventure/tilesets/road.webp",
        }),
      );
      drawAdventureMap(
        smoothScene,
        makeBoot({
          id: "narrow-smooth-v",
          size: { cols: 10, rows: 24 },
          tileset: "assets/adventure/tilesets/stone_underground.webp",
        }),
      );
      // Non-theme tileset path (patchPath === null) + unloaded prop sprite
      patchExisting.add(adventureTilesetKey("custom/plain.png"));
      drawAdventureMap(
        smoothScene,
        makeBoot({
          id: "narrow-custom-ts",
          size: { cols: 10, rows: 10 },
          tileset: "custom/plain.png",
          propSprites: ["assets/adventure/props/unloaded_prop.webp"],
        }),
      );
    } finally {
      if (origDoc === undefined) {
        delete (globalThis as unknown as Record<string, unknown>).document;
      } else {
        (globalThis as unknown as Record<string, unknown>).document = origDoc;
      }
    }
  });
});

describe("drawAdventureMap buildingBlocks", () => {
  it("bakes crisp Wang rooftop blocks with alternating patch bays and solid rooftop verge", () => {
    const drawImageCalls: Array<{ sx: number; sy: number; sheet: unknown }> =
      [];
    const baseSheet = { id: "base" };
    const patchSheet = { id: "patch" };
    const fakeCtx = {
      imageSmoothingEnabled: true,
      drawImage: (sheet: unknown, sx: number, sy: number) => {
        drawImageCalls.push({ sx, sy, sheet });
      },
    };
    const createdCanvases = new Map<string, boolean>();
    const graphicsObj = {
      setDepth: () => graphicsObj,
      setScrollFactor: () => graphicsObj,
      fillStyle: () => graphicsObj,
      fillRect: () => graphicsObj,
      fillRoundedRect: () => graphicsObj,
      lineStyle: () => graphicsObj,
      strokeRoundedRect: () => graphicsObj,
      fillCircle: () => graphicsObj,
      strokeCircle: () => graphicsObj,
      beginPath: () => graphicsObj,
      moveTo: () => graphicsObj,
      lineTo: () => graphicsObj,
      strokePath: () => graphicsObj,
    };
    const fakeScene = {
      cameras: { main: { setBackgroundColor: () => undefined } },
      textures: {
        exists: (k: string) =>
          k.includes("cinderford_rooftops") || createdCanvases.has(k),
        get: (k: string) => ({
          getSourceImage: () =>
            k.includes("_patch_") ? patchSheet : baseSheet,
        }),
        createCanvas: (k: string) => {
          createdCanvases.set(k, true);
          return { getContext: () => fakeCtx, refresh: () => undefined };
        },
        remove: (k: string) => {
          createdCanvases.delete(k);
        },
      },
      add: {
        graphics: () => graphicsObj,
        image: () => {
          const item = {
            setDisplaySize: () => item,
            setFlipX: () => item,
            setTint: () => item,
            setDepth: () => item,
            setScale: () => item,
            setAlpha: () => item,
          };
          return item;
        },
        text: () => ({
          width: 40,
          height: 14,
          setOrigin: function () {
            return this;
          },
          setDepth: function () {
            return this;
          },
          setScrollFactor: function () {
            return this;
          },
          setPosition: function () {
            return this;
          },
        }),
      },
      scale: { width: 540, height: 1200 },
      game: { renderer: { type: 0 } },
      registry: { get: () => undefined },
    } as never;

    const blockMap: AdventureMapDef = {
      id: "fixture-city-blocks",
      locationLabel: "Fixture City",
      spawnZones: [],
      tileset: "assets/adventure/tilesets/cinderford_rooftops.webp",
      size: { cols: 10, rows: 10 },
      props: [],
      buildingBlocks: [{ col: 0, row: 0, cols: 6, rows: 8 }],
    };
    drawAdventureMap(fakeScene, {
      map: blockMap,
      locationLabel: blockMap.locationLabel,
      activity: { label: "Patrol" },
      encounter: { id: "e", label: "E", groups: [] },
      playerHp: 100,
      playerHpMax: 100,
    } as never);
    expect(drawImageCalls.some((c) => c.sheet === baseSheet)).toBe(true);
    expect(drawImageCalls.some((c) => c.sheet === patchSheet)).toBe(true);
  });
});
