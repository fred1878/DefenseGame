import { describe, expect, it } from "vitest";
import {
  normalizeAdventureMaps,
  type AdventureMapDef,
} from "../../core/data/normalizeAdventureMaps";
import { adventureWorldRect } from "./adventureWorld";
import {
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
