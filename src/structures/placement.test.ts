import { describe, expect, it } from "vitest";
import { defenseFieldTiles } from "../config/defense";
import {
  buildBand,
  clampYardLevel,
  type PlacementError,
  placementErrorText,
  footprintTiles,
  isTypeUnlocked,
  maxAllowedLevelForType,
  maxTier,
  placementMap,
  rockReservedTiles,
  structureCap,
  terrainPlacementMap,
  tileKey,
  validatePlacement,
  type PlacementRules,
} from "./placement";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";
import { useDefenseMap } from "../test/defenseMapFixture";

const cfg = () => getStructuresConfig();
const yard = (yardLevel: number): PlacementRules => ({
  yardLevel,
  sandbox: false,
});
const SANDBOX: PlacementRules = { yardLevel: 1, sandbox: true };

/** First free tile on the given row for a 1x1 draft. */
function freeTileOnRow(row: number, skip: number[] = []): number {
  const reserved = rockReservedTiles();
  for (let x = 0; x < defenseFieldTiles().cols; x++) {
    if (skip.includes(x)) continue;
    if (!reserved.has(tileKey(x, row))) return x;
  }
  throw new Error("no free tile");
}

useStructuresFixture();

useDefenseMap();

describe("placement rules", () => {
  it("accepts a legal palisade inside the band", () => {
    const x = freeTileOnRow(6);
    expect(
      validatePlacement(cfg(), yard(1), [], {
        typeId: "palisade",
        tileX: x,
        tileY: 6,
      }),
    ).toBeNull();
  });

  it("rejects tiles outside the field and outside the band", () => {
    const c = cfg();
    expect(
      validatePlacement(c, yard(1), [], {
        typeId: "palisade",
        tileX: -1,
        tileY: 6,
      }),
    ).toBe("outOfField");
    expect(
      validatePlacement(c, yard(1), [], {
        typeId: "palisade",
        tileX: 0,
        tileY: defenseFieldTiles().rows,
      }),
    ).toBe("outOfField");
    const x = freeTileOnRow(c.buildRowMin - 1);
    expect(
      validatePlacement(c, yard(1), [], {
        typeId: "palisade",
        tileX: x,
        tileY: c.buildRowMin - 1,
      }),
    ).toBe("outOfBand");
  });

  it("widens the band at Yard 3 and in the sandbox", () => {
    const c = cfg();
    expect(buildBand(c, yard(2)).rowMin).toBe(c.buildRowMin);
    expect(buildBand(c, yard(3)).rowMin).toBe(c.buildRowMinYard3);
    expect(buildBand(c, SANDBOX).rowMax).toBe(c.buildRowMaxYard3);
    const row = c.buildRowMinYard3;
    const x = freeTileOnRow(row);
    expect(
      validatePlacement(c, yard(3), [], {
        typeId: "palisade",
        tileX: x,
        tileY: row,
      }),
    ).toBeNull();
  });

  it("keeps the hero clearing free", () => {
    const c = cfg();
    expect(
      validatePlacement(c, yard(3), [], {
        typeId: "palisade",
        tileX: c.heroClearingColMin,
        tileY: c.heroClearingRowMin,
      }),
    ).toBe("heroClearing");
  });

  it("reserves rock tiles and a halo around them", () => {
    const reserved = rockReservedTiles();
    // night-field has a boulder at (4, 2); a sandbox row-1 tile just above is in its halo.
    expect(reserved.has(tileKey(4, 2))).toBe(true);
    const c = cfg();
    expect(
      validatePlacement(c, SANDBOX, [], {
        typeId: "palisade",
        tileX: 4,
        tileY: 2,
      }),
    ).toBe("rock");
  });

  it("rejects overlaps, including a multi-tile footprint", () => {
    const c = cfg();
    const x = freeTileOnRow(6);
    const placed = [{ typeId: "palisade" as const, tileX: x, tileY: 6 }];
    expect(
      validatePlacement(c, yard(2), placed, {
        typeId: "palisade",
        tileX: x,
        tileY: 6,
      }),
    ).toBe("overlap");
    // 2x2 ballista whose bottom-right tile hits the palisade.
    expect(
      validatePlacement(c, yard(2), placed, {
        typeId: "ballista",
        tileX: x - 1,
        tileY: 5,
      }),
    ).toMatch(/overlap|rock|outOfField/);
    expect(footprintTiles(c, "ballista", 2, 3)).toHaveLength(4);
  });

  it("enforces the Yard unlocks, tier cap and structure caps", () => {
    const c = cfg();
    const x = freeTileOnRow(6);
    expect(isTypeUnlocked(c, "ballista", yard(1))).toBe(false);
    expect(isTypeUnlocked(c, "ballista", yard(2))).toBe(true);
    expect(isTypeUnlocked(c, "ballista", SANDBOX)).toBe(true);
    expect(maxAllowedLevelForType(c, "ballista", yard(2))).toBe(1);
    expect(maxAllowedLevelForType(c, "ballista", yard(3))).toBe(2);
    expect(maxAllowedLevelForType(c, "ballista", yard(1))).toBe(0);
    expect(
      validatePlacement(c, yard(1), [], {
        typeId: "ballista",
        tileX: x,
        tileY: 6,
      }),
    ).toBe("locked");
    expect(
      validatePlacement(c, yard(1), [], {
        typeId: "palisade",
        tileX: x,
        tileY: 6,
        level: 2,
      }),
    ).toBe("badLevel");
    expect(maxTier(c, yard(2))).toBe(2);
    expect(maxTier(c, SANDBOX)).toBe(3);

    const full = Array.from({ length: structureCap(c, yard(1)) }, (_, i) => ({
      typeId: "palisade" as const,
      tileX: 100 + i,
      tileY: 6,
    }));
    expect(
      validatePlacement(c, yard(1), full, {
        typeId: "palisade",
        tileX: x,
        tileY: 6,
      }),
    ).toBe("totalCap");
  });

  it("caps powder kegs per layout", () => {
    const c = cfg();
    const kegCap = c.types.powder_keg.maxPerLayout;
    expect(kegCap).toBeGreaterThan(0);
    const kegs = Array.from({ length: kegCap }, (_, i) => ({
      typeId: "powder_keg" as const,
      tileX: 100 + i,
      tileY: 6,
    }));
    const x = freeTileOnRow(6);
    expect(
      validatePlacement(c, yard(3), kegs, {
        typeId: "powder_keg",
        tileX: x,
        tileY: 6,
      }),
    ).toBe("typeCap");
  });

  it("has no lane rule: a full row can be sealed edge to edge", () => {
    const c = cfg();
    const { cols } = defenseFieldTiles();
    const row = 12;
    const reserved = rockReservedTiles();
    const placed: Array<{ typeId: "palisade"; tileX: number; tileY: number }> =
      [];
    for (let x = 0; x < cols; x++) {
      if (reserved.has(tileKey(x, row))) continue;
      expect(
        validatePlacement(c, SANDBOX, placed, {
          typeId: "palisade",
          tileX: x,
          tileY: row,
        }),
      ).toBeNull();
      placed.push({ typeId: "palisade", tileX: x, tileY: row });
    }
    // Every tile that is not a rock took a palisade, whatever the rocks are.
    let rocks = 0;
    for (let x = 0; x < cols; x++) if (reserved.has(tileKey(x, row))) rocks++;
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.length).toBe(cols - rocks);
  });
});

describe("placement edge cases", () => {
  it("clamps odd Yard levels and sandbox rules ignore them", () => {
    expect(clampYardLevel(Number.NaN)).toBe(1);
    expect(clampYardLevel(0)).toBe(1);
    expect(clampYardLevel(9)).toBe(3);
    expect(clampYardLevel(9, 5)).toBe(5);
    expect(maxTier(cfg(), SANDBOX)).toBe(3);
    expect(structureCap(cfg(), SANDBOX)).toBe(cfg().sandboxMaxStructures);
  });

  it("every placement error has its own message", () => {
    const all: PlacementError[] = [
      "outOfField",
      "outOfBand",
      "heroClearing",
      "rock",
      "overlap",
      "typeCap",
      "totalCap",
      "locked",
      "badLevel",
    ];
    const texts = all.map(placementErrorText);
    expect(new Set(texts).size).toBe(all.length);
    for (const t of texts) expect(t.length).toBeGreaterThan(3);
  });
});

describe("placementMap (Fortify's unbuildable-tile overlay)", () => {
  const { cols, rows } = defenseFieldTiles();

  it("matches validatePlacement on every tile, so the overlay never disagrees with a tap", () => {
    const existing = [{ typeId: "palisade" as const, tileX: 0, tileY: 6 }];
    for (const typeId of ["palisade", "ballista"] as const) {
      const map = placementMap(cfg(), SANDBOX, existing, typeId);
      expect(map).toHaveLength(cols * rows);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          expect(map[y * cols + x]).toBe(
            validatePlacement(cfg(), SANDBOX, existing, {
              typeId,
              tileX: x,
              tileY: y,
              level: 1,
            }),
          );
        }
      }
    }
  });

  it("marks rocks, the hero clearing and the band edge in the terrain map", () => {
    const map = terrainPlacementMap(cfg(), yard(1));
    const band = buildBand(cfg(), yard(1));
    const c = cfg();
    for (const key of rockReservedTiles()) {
      const x = key % 1000;
      const y = Math.floor(key / 1000);
      if (y < band.rowMin || y > band.rowMax || x >= cols) continue;
      // The hero clearing is checked first where the two overlap.
      expect(["rock", "heroClearing"]).toContain(map[y * cols + x]);
    }
    expect(map[c.heroClearingRowMin * cols + c.heroClearingColMin]).toBe(
      "heroClearing",
    );
    expect(map[0]).toBe("outOfBand");
    // Yard 3 widens the band: row buildRowMinYard3 opens up.
    const wide = terrainPlacementMap(c, yard(3));
    const row = c.buildRowMinYard3;
    expect(map.slice(row * cols, (row + 1) * cols)).not.toContain(null);
    expect(wide.slice(row * cols, (row + 1) * cols)).toContain(null);
  });

  it("a 2x2 ballista is refused where its footprint would cross a rock or the band edge", () => {
    const map = placementMap(cfg(), SANDBOX, [], "ballista");
    const band = buildBand(cfg(), SANDBOX);
    // Anchored on the last band row its lower half falls outside.
    expect(map[band.rowMax * cols + 0]).toBe("outOfBand");
    // Anchored one tile left of a rock tile, its right column hits the rock.
    const rock = [...rockReservedTiles()].find((k) => {
      const x = k % 1000;
      const y = Math.floor(k / 1000);
      return x > 0 && y >= band.rowMin && y < band.rowMax;
    })!;
    const rx = rock % 1000;
    const ry = Math.floor(rock / 1000);
    expect(map[ry * cols + rx - 1]).not.toBeNull();
  });
});
