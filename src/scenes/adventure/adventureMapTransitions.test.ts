import { describe, expect, it } from "vitest";
import {
  normalizeAdventureMaps,
  type AdventureMapDef,
} from "../../core/data/normalizeAdventureMaps";
import { adventureWorldRect } from "./adventureWorld";
import {
  drawAdventureExits,
  exitWorldRect,
  findTriggeredExit,
  resolveEntryPosition,
} from "./adventureMapTransitions";

const LINKED_GATE: AdventureMapDef = {
  id: "fixture-gate",
  locationLabel: "Fixture Gate",
  spawnZones: ["north"],
  size: { cols: 20, rows: 20 },
  playerStart: { x: 0.2, y: 0.85 },
  entries: {
    from_forum: { x: 0.75, y: 0.2 },
  },
  exits: [
    {
      x: 0.75,
      y: 0.08,
      w: 0.16,
      h: 0.08,
      toMap: "fixture-forum",
      toEntry: "from_gate",
      label: "Forum",
    },
  ],
};

describe("adventure map transitions", () => {
  it("validates entries and exits via normalizeAdventureMaps", () => {
    const parsed = normalizeAdventureMaps({
      maps: [LINKED_GATE],
    });
    expect(parsed.maps[0]?.entries?.from_forum).toEqual({ x: 0.75, y: 0.2 });
    expect(parsed.maps[0]?.exits?.[0]?.toMap).toBe("fixture-forum");
    expect(parsed.maps[0]?.exits?.[0]?.toEntry).toBe("from_gate");

    expect(() =>
      normalizeAdventureMaps({
        maps: [
          {
            ...LINKED_GATE,
            exits: [{ x: 0.5, y: 0.1, w: 0, h: 0.1, toMap: "fixture-forum" }],
          },
        ],
      }),
    ).toThrow(/positive exit size/);
  });

  it("detects when the player steps inside an exit trigger rect", () => {
    const world = adventureWorldRect(LINKED_GATE);
    const rect = exitWorldRect(world, LINKED_GATE.exits![0]!);
    expect(
      findTriggeredExit(LINKED_GATE, world, { x: rect.x, y: rect.y }),
    ).toEqual(LINKED_GATE.exits![0]);
    expect(
      findTriggeredExit(LINKED_GATE, world, {
        x: world.x + 10,
        y: world.y + world.h - 10,
      }),
    ).toBeNull();
  });

  it("resolves named entry positions and falls back to playerStart", () => {
    const world = adventureWorldRect(LINKED_GATE);
    const named = resolveEntryPosition(LINKED_GATE, world, "from_forum");
    expect(named.x).toBeCloseTo(world.x + 0.75 * world.w, 5);
    expect(named.y).toBeCloseTo(world.y + 0.2 * world.h, 5);

    const fallback = resolveEntryPosition(LINKED_GATE, world, "missing");
    expect(fallback.x).toBeCloseTo(world.x + 0.2 * world.w, 5);
    expect(fallback.y).toBeCloseTo(world.y + 0.85 * world.h, 5);
  });
});

describe("landmark and exit validation + exit drawing", () => {
  it("validates landmark sizes and optional fields", () => {
    const ok = normalizeAdventureMaps({
      maps: [
        {
          ...LINKED_GATE,
          landmarks: [
            { sprite: "a.webp", x: 0.5, y: 0.5, w: 64, h: 64 },
            { sprite: "b.webp", x: 0.3, y: 0.3, w: 96, h: 80, solid: true },
          ],
          exits: [{ x: 0.9, y: 0.5, w: 0.1, h: 0.1, toMap: "dest-only" }],
        },
      ],
    });
    expect(ok.maps[0]?.landmarks?.[0]?.solid).toBeUndefined();
    expect(ok.maps[0]?.landmarks?.[1]?.solid).toBe(true);
    expect(ok.maps[0]?.exits?.[0]?.toEntry).toBeUndefined();
    expect(ok.maps[0]?.exits?.[0]?.label).toBeUndefined();

    expect(() =>
      normalizeAdventureMaps({
        maps: [
          {
            ...LINKED_GATE,
            landmarks: [{ sprite: "bad.webp", x: 0.5, y: 0.5, w: 12, h: 64 }],
          },
        ],
      }),
    ).toThrow(/landmark pixel size/);
  });

  it("draws exit markers in all four directions with label fallbacks", () => {
    const texts: string[] = [];
    const graphicsObj = {
      setDepth: () => graphicsObj,
      fillStyle: () => graphicsObj,
      fillRoundedRect: () => graphicsObj,
      lineStyle: () => graphicsObj,
      strokeRoundedRect: () => graphicsObj,
    };
    const fakeScene = {
      add: {
        graphics: () => graphicsObj,
        text: (_x: number, _y: number, label: string) => {
          texts.push(label);
          return {
            width: 80,
            height: 16,
            setOrigin: function () {
              return this;
            },
            setDepth: function () {
              return this;
            },
          };
        },
      },
      scale: { width: 540, height: 1200 },
      game: { renderer: { type: 0 } },
      registry: { get: () => undefined },
    } as never;

    const mapAllDirs: AdventureMapDef = {
      id: "all-dirs",
      locationLabel: "All Dirs",
      spawnZones: [],
      size: { cols: 20, rows: 20 },
      exits: [
        { x: 0.95, y: 0.5, w: 0.08, h: 0.1, toMap: "m-east", label: "East" },
        { x: 0.05, y: 0.5, w: 0.08, h: 0.1, toMap: "m-west" },
        { x: 0.5, y: 0.05, w: 0.1, h: 0.08, toMap: "m-north" },
        { x: 0.5, y: 0.95, w: 0.1, h: 0.08, toMap: "m-south" },
      ],
    };
    const world = adventureWorldRect(mapAllDirs);
    drawAdventureExits(fakeScene, mapAllDirs, world, (id) =>
      id === "m-west" ? "West Hall" : undefined,
    );
    expect(texts).toEqual(["→ East", "← West Hall", "↑ m-north", "↓ m-south"]);

    // No-op when map has no exits & resolveEntryPosition with undefined key
    drawAdventureExits(
      fakeScene,
      { id: "no-exits", locationLabel: "None", spawnZones: [] },
      world,
      () => undefined,
    );
    expect(
      findTriggeredExit(
        { id: "no-exits", locationLabel: "None", spawnZones: [] },
        world,
        { x: world.x + 10, y: world.y + 10 },
      ),
    ).toBeNull();
    expect(resolveEntryPosition(LINKED_GATE, world)).toEqual({
      x: world.x + 0.2 * world.w,
      y: world.y + 0.85 * world.h,
    });
  });
});
