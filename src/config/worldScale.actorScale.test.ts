import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import {
  adventureActorScale,
  clearAdventureActorScale,
  setAdventureActorScale,
  worldDisplayPx,
  worldUnit,
} from "./worldScale";
import {
  normalizeAdventureMaps,
  type AdventureMapDef,
} from "../core/data/normalizeAdventureMaps";

function fakeRegistry(): Phaser.Data.DataManager {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => data.get(key),
    set: (key: string, value: unknown) => {
      data.set(key, value);
      return undefined;
    },
  } as unknown as Phaser.Data.DataManager;
}

const BASE_MAP: AdventureMapDef = {
  id: "fixture-open",
  locationLabel: "Fixture Open",
  spawnZones: ["north"],
};

describe("adventure actor scale", () => {
  it("defaults to 1 and scales world lengths and sprite sizes", () => {
    const reg = fakeRegistry();
    expect(adventureActorScale(reg)).toBe(1);
    expect(worldUnit(100, reg)).toBe(100);
    setAdventureActorScale(reg, 0.5);
    expect(adventureActorScale(reg)).toBe(0.5);
    // Speeds, ranges and radii all pass through worldUnit.
    expect(worldUnit(100, reg)).toBe(50);
    expect(worldDisplayPx(64, reg)).toBe(32);
    clearAdventureActorScale(reg);
    expect(worldUnit(100, reg)).toBe(100);
  });

  it("ignores invalid stored scales", () => {
    const reg = fakeRegistry();
    for (const bad of [0, -1, Number.NaN, "0.5"]) {
      reg.set("adventureActorScale", bad);
      expect(adventureActorScale(reg)).toBe(1);
    }
  });

  it("keeps time to cross a distance measured in actor sizes equal", () => {
    const reg = fakeRegistry();
    const heroSide = 64;
    const speed = 100;
    const crossAt = (scale: number) => {
      setAdventureActorScale(reg, scale);
      // Seconds to travel one hero-height: hero size and speed scale alike.
      return worldDisplayPx(heroSide, reg) / worldUnit(speed, reg);
    };
    const full = crossAt(1);
    expect(crossAt(0.5)).toBeCloseTo(full, 6);
    expect(crossAt(0.75)).toBeCloseTo(full, 6);
  });

  it("normalizes optional actorScale on adventure map rows", () => {
    const parsed = normalizeAdventureMaps({
      maps: [
        BASE_MAP,
        { ...BASE_MAP, id: "fixture-half", actorScale: 0.5 },
        { ...BASE_MAP, id: "fixture-mid", actorScale: 0.75 },
      ],
    });
    expect(parsed.maps[0]?.actorScale).toBeUndefined();
    expect(parsed.maps[0]?.actorScale ?? 1).toBe(1);
    expect(parsed.maps[1]?.actorScale).toBe(0.5);
    expect(parsed.maps[2]?.actorScale).toBe(0.75);
  });

  it("rejects actorScale outside 0.25..1 or non-numeric", () => {
    for (const bad of [0.1, 1.5, 0, "half", null]) {
      expect(() =>
        normalizeAdventureMaps({
          maps: [{ ...BASE_MAP, actorScale: bad }],
        }),
      ).toThrow(/actorScale/);
    }
  });
});
