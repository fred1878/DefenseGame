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

  it("normalizes ordered scatter, strip and place layers plus a gate", () => {
    const reg = normalizeDefenseMaps(
      validMaps({
        maps: [
          {
            id: "a",
            field: { cols: 10, rows: 12 },
            obstacles: [],
            art: {
              layers: [
                {
                  kind: "scatter",
                  area: { x: 0, y: 0, w: 10, h: 12 },
                  textureKeys: ["ground_night_grass", "ground_night_grass_b"],
                },
                {
                  kind: "strip",
                  axis: "v",
                  x: 2.5,
                  y: 0,
                  lengthTiles: 12,
                  widthTiles: 4,
                  textureKeys: ["ground_night_road"],
                  edgeTextureKeys: [
                    "ground_night_road_edge",
                    "ground_night_road_edge_b",
                  ],
                  tracksTextureKey: "ground_night_road_tracks",
                },
                {
                  kind: "place",
                  tiles: [
                    {
                      x: 1.5,
                      y: 2,
                      textureKey: "ground_night_grass",
                      angle: 90,
                      flipX: true,
                    },
                  ],
                },
              ],
              gate: { textureKey: "wall_gate_night", tilesWide: 4 },
            },
          },
        ],
      }),
    );
    expect(reg.maps[0]!.art).toEqual({
      layers: [
        {
          kind: "scatter",
          area: { x: 0, y: 0, w: 10, h: 12 },
          textureKeys: ["ground_night_grass", "ground_night_grass_b"],
        },
        {
          kind: "strip",
          axis: "v",
          x: 2.5,
          y: 0,
          lengthTiles: 12,
          widthTiles: 4,
          textureKeys: ["ground_night_road"],
          edgeTextureKeys: [
            "ground_night_road_edge",
            "ground_night_road_edge_b",
          ],
          tracksTextureKey: "ground_night_road_tracks",
        },
        {
          kind: "place",
          tiles: [
            {
              x: 1.5,
              y: 2,
              textureKey: "ground_night_grass",
              angle: 90,
              flipX: true,
            },
          ],
        },
      ],
      gate: { textureKey: "wall_gate_night", tilesWide: 4 },
    });
  });

  it("rejects retired art keys and invalid layer fields", () => {
    const withArt = (art: Record<string, unknown>) =>
      validMaps({
        maps: [{ id: "a", field: { cols: 10, rows: 12 }, obstacles: [], art }],
      });
    const scatter = {
      kind: "scatter",
      area: { x: 0, y: 0, w: 4, h: 4 },
      textureKeys: ["ground_night_grass"],
    };
    const strip = {
      kind: "strip",
      axis: "v",
      x: 0,
      y: 0,
      lengthTiles: 4,
      widthTiles: 4,
      textureKeys: ["ground_night_road"],
    };
    expect(() =>
      normalizeDefenseMaps(
        withArt({ floorTextureKeys: ["ground_night_grass"] }),
      ),
    ).toThrow(/Retired/);
    expect(() =>
      normalizeDefenseMaps(withArt({ gateTextureKey: "wall_gate_night" })),
    ).toThrow(/Retired/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({ layers: [{ ...scatter, textureKeys: ["not_a_floor"] }] }),
      ),
    ).toThrow(/texture key/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({ layers: [{ ...scatter, textureKeys: [] }] }),
      ),
    ).toThrow(/texture keys/);
    expect(() =>
      normalizeDefenseMaps(withArt({ layers: [{ kind: "mystery" }] })),
    ).toThrow(/kind/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({ layers: [{ ...strip, axis: "diagonal" }] }),
      ),
    ).toThrow(/axis/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({
          layers: [
            {
              ...strip,
              widthTiles: 2,
              edgeTextureKeys: ["ground_night_road_edge"],
            },
          ],
        }),
      ),
    ).toThrow(/3 tiles wide/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({
          layers: [
            {
              kind: "place",
              tiles: [
                {
                  x: 0,
                  y: 0,
                  textureKey: "ground_night_grass",
                  angle: 45,
                },
              ],
            },
          ],
        }),
      ),
    ).toThrow(/0, 90, 180 or 270/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({
          layers: [],
          gate: { textureKey: "not_a_gate", tilesWide: 4 },
        }),
      ),
    ).toThrow(/gate key/);
    expect(() => normalizeDefenseMaps(withArt({ layers: "floor" }))).toThrow(
      /layers/,
    );
    expect(() =>
      normalizeDefenseMaps(
        withArt({ layers: [{ ...strip, tracksGapTiles: 2 }] }),
      ),
    ).toThrow(/tracksSpanTiles/);
    expect(() =>
      normalizeDefenseMaps(
        withArt({
          layers: [],
          overlays: [
            {
              textureKey: "ground_night_road_gutter",
              cx: 2.5,
              cy: 2,
              widthTiles: 0,
              heightTiles: 4,
            },
          ],
        }),
      ),
    ).toThrow(/overlay size/);
  });

  it("normalizes segmented ruts and authored overlays", () => {
    const reg = normalizeDefenseMaps(
      validMaps({
        maps: [
          {
            id: "a",
            field: { cols: 10, rows: 12 },
            obstacles: [],
            art: {
              layers: [
                {
                  kind: "strip",
                  axis: "v",
                  x: 2.5,
                  y: 0,
                  lengthTiles: 12,
                  widthTiles: 4,
                  textureKeys: ["ground_night_road"],
                  tracksTextureKey: "ground_night_road_tracks",
                  tracksSpanTiles: 4,
                  tracksGapTiles: 2,
                },
              ],
              overlays: [
                {
                  textureKey: "ground_night_road_gutter",
                  cx: 2.5,
                  cy: 6,
                  widthTiles: 0.75,
                  heightTiles: 12,
                },
                {
                  textureKey: "ground_night_corner_tracks",
                  cx: 4,
                  cy: 11,
                  widthTiles: 5,
                  heightTiles: 5,
                  angle: 270,
                },
              ],
            },
          },
        ],
      }),
    );
    const art = reg.maps[0]!.art!;
    expect(art.layers[0]).toMatchObject({
      tracksSpanTiles: 4,
      tracksGapTiles: 2,
    });
    expect(art.overlays).toEqual([
      {
        textureKey: "ground_night_road_gutter",
        cx: 2.5,
        cy: 6,
        widthTiles: 0.75,
        heightTiles: 12,
      },
      {
        textureKey: "ground_night_corner_tracks",
        cx: 4,
        cy: 11,
        widthTiles: 5,
        heightTiles: 5,
        angle: 270,
      },
    ]);
  });

  it("accepts an empty layer list (a gate-only map)", () => {
    const reg = normalizeDefenseMaps(
      validMaps({
        maps: [
          {
            id: "a",
            field: { cols: 10, rows: 12 },
            obstacles: [],
            art: {
              layers: [],
              gate: { textureKey: "wall_gate_night", tilesWide: 4 },
            },
          },
        ],
      }),
    );
    expect(reg.maps[0]!.art?.layers).toEqual([]);
  });

  it("normalizes per-map gameplay switches and rejects unknown values", () => {
    const reg = normalizeDefenseMaps(
      validMaps({
        maps: [
          {
            id: "a",
            field: { cols: 15, rows: 18 },
            obstacles: [],
            gameplay: {
              enemySpawn: "roads",
              playerStart: "gate",
              wallTarget: "gate",
              gateOnlyWallDamage: true,
              wallSide: "south",
            },
          },
        ],
      }),
    );
    expect(reg.maps[0]!.gameplay).toEqual({
      enemySpawn: "roads",
      playerStart: "gate",
      wallTarget: "gate",
      gateOnlyWallDamage: true,
      wallSide: "south",
    });
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "a",
              field: { cols: 15, rows: 18 },
              obstacles: [],
              gameplay: { wallSide: "east" },
            },
          ],
        }),
      ),
    ).toThrow(/wallSide/);
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "a",
              field: { cols: 15, rows: 18 },
              obstacles: [],
              gameplay: { enemySpawn: "top" },
            },
          ],
        }),
      ),
    ).toThrow(/enemySpawn/);
    expect(() =>
      normalizeDefenseMaps(
        validMaps({
          maps: [
            {
              id: "a",
              field: { cols: 15, rows: 18 },
              obstacles: [],
              gameplay: { gateOnlyWallDamage: "yes" },
            },
          ],
        }),
      ),
    ).toThrow(/gateOnlyWallDamage/);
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
