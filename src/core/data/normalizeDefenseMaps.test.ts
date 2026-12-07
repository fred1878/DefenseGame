import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import {
  normalizeDefenseMaps,
  resolveDefenseMap,
} from "./normalizeDefenseMaps";

describe("normalizeDefenseMaps", () => {
  it("rejects empty input", () => {
    expect(() => normalizeDefenseMaps({})).toThrow(ConfigLoadError);
  });

  it("resolves default and named map ids", () => {
    const reg = normalizeDefenseMaps({
      defaultMapId: "b",
      maps: [
        {
          id: "a",
          field: { cols: 10, rows: 12 },
          obstacles: [{ tileX: 1, tileY: 2, textureKey: "obstacle_wide_slab" }],
        },
        {
          id: "b",
          field: { cols: 11, rows: 13 },
          obstacles: [{ tileX: 3, tileY: 4, textureKey: "obstacle_tall_rock" }],
        },
      ],
    });
    expect(resolveDefenseMap(reg).id).toBe("b");
    expect(resolveDefenseMap(reg, "a").field.cols).toBe(10);
  });
});

describe("normalizeDefenseMaps validation", () => {
  const validObstacle = {
    tileX: 1,
    tileY: 2,
    textureKey: "obstacle_wide_slab",
  };

  function validMaps(overrides: Record<string, unknown> = {}) {
    return {
      defaultMapId: "a",
      maps: [
        {
          id: "a",
          field: { cols: 10, rows: 12 },
          obstacles: [validObstacle],
        },
      ],
      ...overrides,
    };
  }

  it("rejects an unknown obstacle texture", () => {
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "a",
              field: { cols: 10, rows: 12 },
              obstacles: [{ ...validObstacle, textureKey: "not_a_texture" }],
            },
          ],
        }),
      ),
    ).toThrow(/textureKey/);
  });

  it("rejects a blank map id and a zero-size field, and accepts an empty obstacle list", () => {
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "  ",
              field: { cols: 10, rows: 12 },
              obstacles: [validObstacle],
            },
          ],
        }),
      ),
    ).toThrow(/id/);
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "a",
              field: { cols: 0, rows: 12 },
              obstacles: [validObstacle],
            },
          ],
        }),
      ),
    ).toThrow(/field/);
    const open = normalizeDefenseMaps(
      validMaps({
        maps: [{ id: "a", field: { cols: 10, rows: 12 }, obstacles: [] }],
      }),
    );
    expect(open.maps[0]!.obstacles).toEqual([]);
  });

  it("rejects a map with no obstacles array", () => {
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [{ id: "a", field: { cols: 10, rows: 12 } }],
        }),
      ),
    ).toThrow(/obstacles/);
  });

  it("normalizes optional floor, road and gate art", () => {
    const reg = normalizeDefenseMaps(
      validMaps({
        maps: [
          {
            id: "a",
            field: { cols: 10, rows: 12 },
            obstacles: [],
            art: {
              floorTextureKeys: ["ground_night_grass", "ground_night_grass_b"],
              roadTextureKeys: ["ground_night_road"],
              roadEdgeTextureKeys: [
                "ground_night_road_edge",
                "ground_night_road_edge_b",
              ],
              roadTracksTextureKey: "ground_night_road_tracks",
              roadTilesWide: 4,
              gateTextureKey: "wall_gate_night",
              gateTilesWide: 4,
            },
          },
        ],
      }),
    );
    expect(reg.maps[0]!.art).toEqual({
      floorTextureKeys: ["ground_night_grass", "ground_night_grass_b"],
      roadTextureKeys: ["ground_night_road"],
      roadEdgeTextureKeys: [
        "ground_night_road_edge",
        "ground_night_road_edge_b",
      ],
      roadTracksTextureKey: "ground_night_road_tracks",
      roadTilesWide: 4,
      gateTextureKey: "wall_gate_night",
      gateTilesWide: 4,
    });
  });

  it("rejects unknown art keys and a road without a tile width", () => {
    const withArt = (art: Record<string, unknown>) =>
      validMaps({
        maps: [{ id: "a", field: { cols: 10, rows: 12 }, obstacles: [], art }],
      });
    expect(() =>
      normalizeDefenseMaps(withArt({ floorTextureKeys: ["not_a_floor"] })),
    ).toThrow(/texture key/);
    expect(() =>
      normalizeDefenseMaps(withArt({ floorTextureKeys: [] })),
    ).toThrow(/texture keys/);
    expect(() =>
      normalizeDefenseMaps(withArt({ gateTextureKey: "not_a_gate" })),
    ).toThrow(/gate key/);
    expect(() =>
      normalizeDefenseMaps(withArt({ roadTextureKeys: ["ground_night_road"] })),
    ).toThrow(/roadTilesWide/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({ roadEdgeTextureKeys: ["ground_night_road_edge"] }),
      ),
    ).toThrow(/requires roadTextureKeys/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({ roadTracksTextureKey: "ground_night_road_tracks" }),
      ),
    ).toThrow(/requires roadTextureKeys/);
  });

  it("rejects a missing or unknown default map id", () => {
    expect(() =>
      normalizeDefenseMaps(validMaps({ defaultMapId: "  " })),
    ).toThrow(/defaultMapId/);
    expect(() =>
      normalizeDefenseMaps(validMaps({ defaultMapId: "missing" })),
    ).toThrow(/not found/);
  });

  it("throws when resolving an id that is not in the registry", () => {
    const reg = normalizeDefenseMaps(validMaps());
    expect(() => resolveDefenseMap(reg, "nope")).toThrow(/not found/);
  });
});
