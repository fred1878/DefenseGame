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
  formatExitLabel,
  linkedMapRemainingSummary,
  reachableRemainingForExit,
  resolveEntryPosition,
  shortLinkedMapLabel,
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

describe("linked map remaining-enemy counters", () => {
  it("shortens long labels and builds compact objective summaries", () => {
    expect(shortLinkedMapLabel("Barrow Deep")).toBe("Barrow Deep");
    expect(shortLinkedMapLabel("Blackwater Jetty")).toBe("Jetty");
    expect(shortLinkedMapLabel("Cinderford Forum")).toBe("Forum");

    const counts = new Map([
      ["m-cur", 2],
      ["m-jetty", 3],
      ["m-zero", 0],
      ["m-raw", 1],
    ]);
    const summary = linkedMapRemainingSummary("m-cur", counts, (id) =>
      id === "m-jetty" ? "Blackwater Jetty" : undefined,
    );
    expect(summary).toBe("Jetty 3 left · m-raw 1 left");
    expect(
      linkedMapRemainingSummary("m-cur", new Map([["m-cur", 4]]), () => "Cur"),
    ).toBe("");
  });

  it("sums reachable remaining enemies across multi-map chains without looping", () => {
    const chain: AdventureMapDef[] = [
      {
        id: "gate",
        locationLabel: "Gate",
        spawnZones: [],
        exits: [{ x: 0.5, y: 0.1, w: 0.1, h: 0.1, toMap: "forum" }],
      },
      {
        id: "forum",
        locationLabel: "Forum",
        spawnZones: [],
        exits: [
          { x: 0.5, y: 0.9, w: 0.1, h: 0.1, toMap: "gate" },
          { x: 0.5, y: 0.1, w: 0.1, h: 0.1, toMap: "reliquary" },
        ],
      },
      {
        id: "reliquary",
        locationLabel: "Reliquary",
        spawnZones: [],
        exits: [{ x: 0.5, y: 0.9, w: 0.1, h: 0.1, toMap: "forum" }],
      },
    ];
    const counts = new Map([
      ["gate", 1],
      ["forum", 2],
      ["reliquary", 3],
    ]);
    expect(reachableRemainingForExit("gate", "forum", chain, counts)).toBe(5);
    expect(reachableRemainingForExit("forum", "gate", chain, counts)).toBe(1);
    expect(reachableRemainingForExit("forum", "reliquary", chain, counts)).toBe(
      3,
    );
    // Fallback when allMaps is empty
    expect(reachableRemainingForExit("gate", "forum", [], counts)).toBe(2);
    expect(reachableRemainingForExit("gate", "missing", [], counts)).toBe(0);
    expect(formatExitLabel("→", "Forum", 0)).toBe("→ Forum");
    expect(formatExitLabel("→", "Forum", 4)).toBe("→ Forum (4)");
  });

  it("renders initial counts on exit labels and refreshes live when counts change", () => {
    const rendered: string[] = [];
    const graphicsObj = {
      setDepth: () => graphicsObj,
      fillStyle: () => graphicsObj,
      fillRoundedRect: () => graphicsObj,
      lineStyle: () => graphicsObj,
      strokeRoundedRect: () => graphicsObj,
      clear: () => graphicsObj,
    };
    const fakeScene = {
      add: {
        graphics: () => graphicsObj,
        text: (_x: number, _y: number, label: string) => {
          const idx = rendered.push(label) - 1;
          return {
            width: 80,
            height: 16,
            setOrigin: function () {
              return this;
            },
            setDepth: function () {
              return this;
            },
            setText: function (next: string) {
              rendered[idx] = next;
              return this;
            },
          };
        },
      },
      scale: { width: 540, height: 1200 },
      game: { renderer: { type: 0 } },
      registry: { get: () => undefined },
    } as never;

    const world = adventureWorldRect(LINKED_GATE);
    const handle = drawAdventureExits(
      fakeScene,
      LINKED_GATE,
      world,
      () => undefined,
      {
        allMaps: [LINKED_GATE],
        initialCounts: new Map([["fixture-forum", 3]]),
      },
    );
    expect(rendered).toEqual(["↑ Forum (3)"]);

    // Same count is a no-op
    handle.refresh(new Map([["fixture-forum", 3]]));
    expect(rendered).toEqual(["↑ Forum (3)"]);

    // Count drops to 0
    handle.refresh(new Map());
    expect(rendered).toEqual(["↑ Forum"]);
  });
});
