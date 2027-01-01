import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { ADVENTURE_MAP_RECT as MAP } from "./adventureLayout";
import {
  ADVENTURE_NAV_REDRAW_MS,
  AdventureNavigationHud,
  avoidMinimapOverlap,
  clusterOffscreenTargets,
  computeAdventureMinimapLayout,
  computeOffscreenArrow,
  worldToAdventureMinimap,
} from "./adventureNavigationHud";
import {
  adventureVergeMarginTiles,
  adventureWorldRect,
  isMultiScreenAdventureMap,
} from "./adventureWorld";

function makeFakeNavScene() {
  const graphicsList: Array<{
    clear: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    fillTriangle: ReturnType<typeof vi.fn>;
    fillCircle: ReturnType<typeof vi.fn>;
    fillRect: ReturnType<typeof vi.fn>;
    strokePath: ReturnType<typeof vi.fn>;
  }> = [];
  const texts: Array<{
    text: string;
    visible: boolean;
    destroy: ReturnType<typeof vi.fn>;
  }> = [];

  const scene = {
    add: {
      graphics: () => {
        const g = {
          setDepth: () => g,
          setScrollFactor: () => g,
          fillStyle: () => g,
          fillRoundedRect: () => g,
          lineStyle: () => g,
          strokeRoundedRect: () => g,
          strokeRect: () => g,
          beginPath: () => g,
          moveTo: () => g,
          lineTo: () => g,
          strokePath: vi.fn(() => g),
          clear: vi.fn(() => g),
          fillCircle: vi.fn(() => g),
          fillRect: vi.fn(() => g),
          fillTriangle: vi.fn(() => g),
          destroy: vi.fn(),
        };
        graphicsList.push(g);
        return g;
      },
      text: (_x: number, _y: number, initial: string) => {
        const rec = {
          text: initial,
          visible: true,
          destroy: vi.fn(),
        };
        texts.push(rec);
        const obj = {
          setOrigin: () => obj,
          setScrollFactor: () => obj,
          setDepth: () => obj,
          setPosition: () => obj,
          setText: (v: string) => {
            rec.text = v;
            return obj;
          },
          setColor: () => obj,
          setVisible: (v: boolean) => {
            rec.visible = v;
            return obj;
          },
          destroy: rec.destroy,
        };
        return obj;
      },
    },
    scale: { width: 540, height: 1200 },
    game: { renderer: { type: 0 } },
    registry: { get: () => undefined },
  } as unknown as Phaser.Scene;

  return { scene, graphicsList, texts };
}

describe("adventure world helpers", () => {
  it("identifies multi-screen maps and computes verge margin tiles", () => {
    const wide = adventureWorldRect({
      id: "wide-road",
      locationLabel: "Wide Road",
      spawnZones: [],
      size: { cols: 72, rows: 12 },
    });
    expect(isMultiScreenAdventureMap(wide)).toBe(true);
    expect(adventureVergeMarginTiles(wide)).toEqual({ padCols: 0, padRows: 6 });

    const tall = adventureWorldRect({
      id: "tall-tunnel",
      locationLabel: "Tall Tunnel",
      spawnZones: [],
      size: { cols: 12, rows: 56 },
    });
    expect(isMultiScreenAdventureMap(tall)).toBe(true);
    expect(adventureVergeMarginTiles(tall)).toEqual({ padCols: 3, padRows: 0 });

    const smallRoom = adventureWorldRect({
      id: "small-room",
      locationLabel: "Small Room",
      spawnZones: [],
      size: { cols: 12, rows: 14 },
    });
    expect(isMultiScreenAdventureMap(smallRoom)).toBe(false);
    expect(adventureVergeMarginTiles(smallRoom)).toEqual({
      padCols: 3,
      padRows: 5,
    });

    const bigField = adventureWorldRect({
      id: "big-field",
      locationLabel: "Big Field",
      spawnZones: [],
      size: { cols: 50, rows: 52 },
    });
    expect(isMultiScreenAdventureMap(bigField)).toBe(true);
    expect(adventureVergeMarginTiles(bigField)).toEqual({
      padCols: 0,
      padRows: 0,
    });
  });
});

describe("adventureNavigationHud pure geometry", () => {
  it("sizes the minimap proportionally for wide, tall, and square maps", () => {
    const wide = adventureWorldRect({
      id: "w",
      locationLabel: "W",
      spawnZones: [],
      size: { cols: 72, rows: 12 },
    });
    const wideRect = computeAdventureMinimapLayout(wide);
    expect(wideRect.w).toBe(104);
    expect(wideRect.h).toBe(24);

    const tall = adventureWorldRect({
      id: "t",
      locationLabel: "T",
      spawnZones: [],
      size: { cols: 12, rows: 60 },
    });
    const tallRect = computeAdventureMinimapLayout(tall);
    expect(tallRect.h).toBe(84);
    expect(tallRect.w).toBe(24);

    const square = adventureWorldRect({
      id: "s",
      locationLabel: "S",
      spawnZones: [],
      size: { cols: 40, rows: 40 },
    });
    const sqRect = computeAdventureMinimapLayout(square);
    expect(sqRect.h).toBe(84);
    expect(sqRect.w).toBe(84);
    expect(sqRect.x + sqRect.w).toBe(MAP.x + MAP.w - 10);
    expect(sqRect.y).toBe(MAP.y + 10);
  });

  it("maps and clamps world points into the minimap rect", () => {
    const world = { x: 100, y: 200, w: 400, h: 200, cols: 12, rows: 6 };
    const rect = { x: 300, y: 174, w: 100, h: 50 };
    const mid = worldToAdventureMinimap(world, rect, { x: 300, y: 300 });
    expect(mid.x).toBeCloseTo(350, 5);
    expect(mid.y).toBeCloseTo(199, 5);
    const clampedLow = worldToAdventureMinimap(world, rect, { x: -50, y: -50 });
    expect(clampedLow).toEqual({ x: 303, y: 177 });
  });

  it("computes offscreen arrows and returns null for onscreen targets", () => {
    const view = { x: 0, y: 0, w: 492, h: 672 };
    expect(computeOffscreenArrow(view, { x: 200, y: 300 })).toBeNull();

    const east = computeOffscreenArrow(view, { x: 900, y: 336 });
    expect(east).not.toBeNull();
    expect(east!.x).toBeCloseTo(MAP.x + MAP.w - 16, 4);
    expect(east!.angle).toBeCloseTo(0, 4);

    const north = computeOffscreenArrow(view, { x: 246, y: -400 });
    expect(north).not.toBeNull();
    expect(north!.y).toBeCloseTo(MAP.y + 16, 4);
    expect(north!.angle).toBeCloseTo(-Math.PI / 2, 4);
  });

  it("clusters offscreen points by compass sector and caps arrow count", () => {
    const view = { x: 0, y: 0, w: 492, h: 672 };
    const clusters = clusterOffscreenTargets(
      view,
      [
        { x: 100, y: 100 }, // onscreen, ignored
        { x: 900, y: 330 },
        { x: 950, y: 340 },
        { x: -300, y: 336 },
        { x: 246, y: -400 },
        { x: 246, y: 1200 },
        { x: 900, y: -400 },
      ],
      3,
    );
    expect(clusters).toHaveLength(3);
    expect(clusters[0]!.count).toBe(2);
  });

  it("nudges edge arrows clear of the minimap box", () => {
    const minimap = { x: 400, y: 174, w: 84, h: 84 };
    const untouched = { x: 100, y: 500, angle: 1 };
    expect(avoidMinimapOverlap(untouched, minimap)).toEqual(untouched);

    const leftNudge = avoidMinimapOverlap(
      { x: 405, y: 200, angle: -0.5 },
      minimap,
    );
    expect(leftNudge.x).toBe(388);
    expect(leftNudge.y).toBe(200);

    const belowNudge = avoidMinimapOverlap(
      { x: 460, y: 255, angle: 0.2 },
      minimap,
    );
    expect(belowNudge.x).toBe(460);
    expect(belowNudge.y).toBe(270);
  });
});

describe("AdventureNavigationHud class", () => {
  it("draws trails, throttles updates, renders exits/enemies/badges, and destroys cleanly", () => {
    const { scene, graphicsList, texts } = makeFakeNavScene();
    const map: AdventureMapDef = {
      id: "nav-test",
      locationLabel: "Nav Test",
      spawnZones: [],
      size: { cols: 40, rows: 40 },
      buildingBlocks: [{ col: 0, row: 0, cols: 4, rows: 6 }],
      trails: [
        [{ x: 0.5, y: 0.5 }], // too short, skipped
        [
          { x: 0.1, y: 0.9 },
          { x: 0.5, y: 0.5 },
          { x: 0.9, y: 0.1 },
        ],
      ],
      landmarks: [
        {
          sprite: "assets/adventure/landmarks/military_camp_tent.webp",
          x: 0.3,
          y: 0.3,
          w: 140,
          h: 120,
          solid: true,
          poi: true,
        },
        {
          sprite: "assets/adventure/landmarks/standing_stone_circle.webp",
          x: 0.6,
          y: 0.6,
          w: 160,
          h: 160,
          solid: false,
          poi: true,
        },
        {
          sprite: "assets/adventure/landmarks/fallen_log.webp",
          x: 0.8,
          y: 0.8,
          w: 96,
          h: 64,
          solid: false,
        },
      ],
    };
    const world = adventureWorldRect(map);
    const hud = new AdventureNavigationHud(scene, map, world);
    expect(graphicsList[0]!.strokePath).toHaveBeenCalledTimes(1);
    expect(graphicsList[0]!.fillRect).toHaveBeenCalledTimes(2);
    expect(graphicsList[0]!.fillTriangle).toHaveBeenCalledTimes(4);

    const snap = {
      scroll: { x: 0, y: 0 },
      player: { x: MAP.x + 200, y: MAP.y + 300 },
      enemies: [
        { x: MAP.x + 220, y: MAP.y + 310 }, // onscreen
        { x: MAP.x + 900, y: MAP.y + 300 }, // offscreen east (2)
        { x: MAP.x + 940, y: MAP.y + 310 },
        { x: MAP.x - 400, y: MAP.y + 300 }, // offscreen west (1, no badge)
      ],
      exits: [
        { x: MAP.x + 120, y: MAP.y + 200, remaining: 0 }, // onscreen
        { x: MAP.x + 200, y: MAP.y - 400, remaining: 3 }, // offscreen with badge
        { x: MAP.x + 200, y: MAP.y + 1200, remaining: 0 }, // offscreen without badge
      ],
    };

    // First update draws immediately
    hud.update(16, snap);
    expect(graphicsList[1]!.clear).toHaveBeenCalledTimes(1);
    expect(texts.map((t) => t.text)).toEqual(["3", "2"]);

    // Throttled when elapsed < ADVENTURE_NAV_REDRAW_MS: snapshot is not built
    const buildSnap = vi.fn(() => ({
      ...snap,
      exits: [{ x: MAP.x + 200, y: MAP.y - 400, remaining: 1 }],
      enemies: [],
    }));
    hud.update(16, buildSnap);
    expect(graphicsList[1]!.clear).toHaveBeenCalledTimes(1);
    expect(buildSnap).not.toHaveBeenCalled();

    // Second redraw reuses existing badge text objects
    hud.update(ADVENTURE_NAV_REDRAW_MS, buildSnap);
    expect(buildSnap).toHaveBeenCalledTimes(1);
    expect(graphicsList[1]!.clear).toHaveBeenCalledTimes(2);
    expect(texts[0]!.text).toBe("1");
    expect(texts[0]!.visible).toBe(true);
    expect(texts[1]!.visible).toBe(false);

    // Also covers a map with no trails
    const bareHud = new AdventureNavigationHud(
      scene,
      {
        id: "bare",
        locationLabel: "Bare",
        spawnZones: [],
        size: { cols: 30, rows: 30 },
      },
      world,
    );
    bareHud.destroy();

    hud.destroy();
    expect(graphicsList[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(graphicsList[1]!.destroy).toHaveBeenCalledTimes(1);
    expect(texts[0]!.destroy).toHaveBeenCalledTimes(1);
  });
});
