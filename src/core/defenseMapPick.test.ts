import { describe, expect, it } from "vitest";
import {
  DEFENSE_MAP_PICK_KEY,
  mapPickLabel,
  nextMapPick,
  readMapPick,
  setMapPick,
} from "./defenseMapPick";

function fakeRegistry(initial?: unknown): Phaser.Data.DataManager {
  const values = new Map<string, unknown>();
  if (initial !== undefined) values.set(DEFENSE_MAP_PICK_KEY, initial);
  return {
    get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => {
      values.set(key, value);
    },
  } as unknown as Phaser.Data.DataManager;
}

const maps = ["night-road", "night-crossroads"];

describe("defense map pick", () => {
  it("defaults to the campaign map when nothing is picked", () => {
    expect(readMapPick(fakeRegistry(), maps, "night-road")).toBe("night-road");
  });

  it("reads a picked map", () => {
    const registry = fakeRegistry();
    setMapPick(registry, "night-crossroads");
    expect(readMapPick(registry, maps, "night-road")).toBe("night-crossroads");
  });

  it("falls back when the picked map is gone or not a string", () => {
    const gone = fakeRegistry();
    setMapPick(gone, "night-plaza");
    expect(readMapPick(gone, maps, "night-crossroads")).toBe(
      "night-crossroads",
    );
    expect(readMapPick(fakeRegistry(42), maps, "night-road")).toBe(
      "night-road",
    );
  });

  it("falls back to the first map when the campaign map is gone too", () => {
    expect(readMapPick(fakeRegistry(), maps, "removed")).toBe("night-road");
  });

  it("cycles through every map and wraps", () => {
    expect(nextMapPick(maps, "night-road")).toBe("night-crossroads");
    expect(nextMapPick(maps, "night-crossroads")).toBe("night-road");
    expect(nextMapPick(maps, "unknown")).toBe("night-road");
    expect(nextMapPick([], "night-road")).toBe("");
  });

  it("titles the id and shortens long names", () => {
    expect(mapPickLabel("night-crossroads")).toBe("Map: Night crossroads");
    expect(mapPickLabel("night_field")).toBe("Map: Night field");
    expect(mapPickLabel("a-very-long-map-identifier", 10)).toBe(
      "Map: A very lo…",
    );
    expect(mapPickLabel("")).toBe("Map:");
  });
});
