import { describe, expect, it } from "vitest";
import {
  GROUND_NIGHT_GRASS_B_TEXTURE,
  GROUND_NIGHT_GRASS_TEXTURE,
  GROUND_NIGHT_ROAD_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_D_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_TEXTURE,
  GROUND_NIGHT_ROAD_TEXTURE,
  GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
  GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
  GROUND_TILE_SIZE,
  GROUND_TILE_TEXTURE,
  type GroundTextureKey,
} from "../content/assets";
import type { DefenseMapArtLayer } from "../config/defense";
import { asScene, fakeScene, type FakeGameObject } from "../test/fakeScene";
import { buildGroundArtLayers } from "./buildGroundArtLayers";
import { buildGroundLayer } from "./buildGroundLayer";
import {
  floorTileHash,
  planMapArt,
  stripTileHash,
  type PlannedArtFeature,
  type PlannedArtTile,
} from "./mapArtPlan";

const GRASS: GroundTextureKey[] = [
  GROUND_NIGHT_GRASS_TEXTURE,
  GROUND_NIGHT_GRASS_B_TEXTURE,
];
const ROAD: GroundTextureKey[] = [
  GROUND_NIGHT_ROAD_TEXTURE,
  GROUND_NIGHT_ROAD_B_TEXTURE,
];

function featureTiles(features: PlannedArtFeature[]): PlannedArtTile[] {
  return features.flatMap((item) => (item.kind === "tile" ? [item.tile] : []));
}

function tileAt(tiles: PlannedArtTile[], x: number, y: number) {
  return tiles.find((tile) => tile.x === x && tile.y === y);
}

const nightRoadLayers: DefenseMapArtLayer[] = [
  {
    kind: "scatter",
    area: { x: 0, y: 0, w: 9, h: 22 },
    textureKeys: GRASS,
  },
  {
    kind: "strip",
    axis: "v",
    x: 2.5,
    y: 0,
    lengthTiles: 22,
    widthTiles: 4,
    textureKeys: ROAD,
    edgeTextureKeys: [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
      GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
    ],
    tracksTextureKey: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
  },
];

describe("planMapArt", () => {
  it("keeps the old floor and road hashes stable", () => {
    expect([
      floorTileHash(8, 0),
      floorTileHash(0, 21),
      floorTileHash(8, 21),
    ]).toEqual([1553555865, 2084655425, 729277847]);
    expect([
      stripTileHash(3, 0),
      stripTileHash(0, 21),
      stripTileHash(3, 21),
    ]).toEqual([2738994725, 735069576, 1576300468]);
  });

  it("scatters the same floor tiles as the old floor builder", () => {
    const scene = fakeScene({ textures: [...GRASS] });
    const halfW = (9 * 64) / 2;
    const halfH = (22 * 64) / 2;
    buildGroundLayer(asScene(scene), halfW, halfH, GRASS);
    const oldImages = scene.made("image").slice(0, 9 * 22);

    const plan = planMapArt({
      layers: [nightRoadLayers[0]!],
      cols: 9,
      rows: 22,
    });
    expect(plan.ground).toHaveLength(9 * 22);
    plan.ground.forEach((tile, index) => {
      const old = oldImages[index]!;
      expect(tile.x).toBe(index % 9);
      expect(tile.y).toBe(Math.floor(index / 9));
      expect(old.args[0]).toBe(-halfW + (tile.x + 0.5) * 64);
      expect(old.args[1]).toBe(-halfH + (tile.y + 0.5) * 64);
      expect(old.args[2]).toBe(tile.textureKey);
      const angle = old.last("setAngle")?.[0] ?? 0;
      expect(angle).toBe(tile.angle);
    });
  });

  it("draws night-road's vertical strip exactly as the old lane did", () => {
    const scene = fakeScene({
      textures: [
        ...GRASS,
        ...ROAD,
        GROUND_NIGHT_ROAD_EDGE_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
        GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
      ],
    });
    const halfW = (9 * 64) / 2;
    const halfH = (22 * 64) / 2;
    const art = buildGroundArtLayers(
      asScene(scene),
      halfW,
      halfH,
      9,
      22,
      nightRoadLayers,
    );
    const ground = art.ground as unknown as FakeGameObject;
    const features = art.features as unknown as FakeGameObject;
    expect(ground.last("setDepth")).toEqual([-10]);
    expect(features.last("setDepth")).toEqual([-8]);

    const images = scene.made("image");
    const groundCount = 9 * 22;
    const roadImages = images.slice(groundCount, groundCount + 4 * 22);
    expect(roadImages).toHaveLength(4 * 22);
    // The first row: left shoulder, two surface tiles, mirrored right shoulder.
    const edges = [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
      GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
    ];
    expect(roadImages.slice(0, 4).map((image) => image.args[2])).toEqual([
      edges[stripTileHash(0, 0) % edges.length],
      ROAD[stripTileHash(1, 0) % ROAD.length],
      ROAD[stripTileHash(2, 0) % ROAD.length],
      edges[stripTileHash(3, 0) % edges.length],
    ]);
    expect(roadImages[0]!.last("setFlipX")).toBeUndefined();
    expect(roadImages[3]!.last("setFlipX")).toEqual([true]);
    // Centred on the field: 4 tiles wide, the left edge sits at x = 2.5.
    expect(roadImages[0]!.args[0]).toBe(
      -halfW + (2.5 + 0.5) * GROUND_TILE_SIZE,
    );

    const overlay = images.at(-1)!;
    expect(overlay.args.slice(0, 3)).toEqual([
      0,
      0,
      GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
    ]);
    expect(overlay.last("setDisplaySize")).toEqual([
      2 * GROUND_TILE_SIZE,
      22 * GROUND_TILE_SIZE,
    ]);
    expect(art.features.list).toHaveLength(4 * 22 + 1);
  });

  it("matches the old lane plan for every night-road tile", () => {
    const plan = planMapArt({
      layers: [nightRoadLayers[1]!],
      cols: 9,
      rows: 22,
    });
    const tiles = featureTiles(plan.features);
    const edges = [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
      GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
    ];
    for (let ty = 0; ty < 22; ty++) {
      for (let tx = 0; tx < 4; tx++) {
        const hash = stripTileHash(tx, ty);
        const edge = tx === 0 || tx === 3;
        expect(tileAt(tiles, 2.5 + tx, ty), `${tx},${ty}`).toMatchObject({
          textureKey: edge
            ? edges[hash % edges.length]
            : ROAD[hash % ROAD.length],
          angle: 0,
          flipX: tx === 3 || (!edge && (hash & 16) !== 0),
          flipY: (hash & 32) !== 0,
        });
      }
    }
  });

  it("uses the shared floor when no scatter layer exists", () => {
    const scene = fakeScene({
      textures: [GROUND_TILE_TEXTURE, GROUND_NIGHT_ROAD_TEXTURE],
    });
    const art = buildGroundArtLayers(
      asScene(scene),
      (9 * 64) / 2,
      (22 * 64) / 2,
      9,
      22,
      [nightRoadLayers[1]!],
    );
    expect(art.ground.list).toHaveLength(9 * 22);
    const floor = art.ground as unknown as FakeGameObject;
    const tiles = floor.list as FakeGameObject[];
    expect(new Set(tiles.map((image) => image.args[2]))).toEqual(
      new Set([GROUND_TILE_TEXTURE]),
    );
    expect(art.features.list).toHaveLength(4 * 22);
  });

  it("uses the shared floor for an empty layer list", () => {
    const scene = fakeScene({ textures: [GROUND_TILE_TEXTURE] });
    const art = buildGroundArtLayers(
      asScene(scene),
      (9 * 64) / 2,
      (22 * 64) / 2,
      9,
      22,
      [],
    );
    expect(art.ground.list).toHaveLength(9 * 22);
    expect(art.features.list).toHaveLength(0);
  });

  it("suppresses shoulders where a joining strip covers the outside tile", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "strip",
        axis: "v",
        x: 2,
        y: 0,
        lengthTiles: 6,
        widthTiles: 3,
        textureKeys: ROAD,
        edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
      },
      {
        kind: "strip",
        axis: "h",
        x: 2,
        y: 4,
        lengthTiles: 5,
        widthTiles: 3,
        textureKeys: ROAD,
        edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
      },
    ];
    const plan = planMapArt({ layers, cols: 9, rows: 9 });
    const tiles = featureTiles(plan.features);
    // The vertical right shoulder at (4,4) meets the horizontal strip: skip it.
    expect(tileAt(tiles, 4, 4)?.role).not.toBe("edge");
    // The same shoulder just above the join is still drawn.
    expect(tileAt(tiles, 4, 3)?.role).toBe("edge");
    expect(tileAt(tiles, 4, 3)?.flipX).toBe(true);
    // The horizontal top shoulder at (4,4) meets the vertical strip: skip it.
    expect(tileAt(tiles, 4, 4)?.role).not.toBe("edge");
    // But it is drawn where the vertical strip does not reach.
    expect(tileAt(tiles, 5, 4)?.role).toBe("edge");
    expect(tileAt(tiles, 5, 4)?.angle).toBe(90);
  });

  it("fills crossing corners with surface tiles when both shoulders are suppressed", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "strip",
        axis: "v",
        x: 2,
        y: 0,
        lengthTiles: 8,
        widthTiles: 5,
        textureKeys: ROAD,
        edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
      },
      {
        kind: "strip",
        axis: "h",
        x: 0,
        y: 2,
        lengthTiles: 9,
        widthTiles: 4,
        textureKeys: ROAD,
        edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
      },
    ];
    const tiles = featureTiles(
      planMapArt({ layers, cols: 9, rows: 9 }).features,
    );
    for (const [x, y] of [
      [2, 2],
      [6, 2],
      [2, 5],
      [6, 5],
    ] as const) {
      expect(tileAt(tiles, x, y), `${x},${y}`).toMatchObject({
        role: "strip",
      });
    }
    // Edges away from the crossing still draw normally.
    expect(tileAt(tiles, 2, 0)?.role).toBe("edge");
    expect(tileAt(tiles, 0, 2)?.role).toBe("edge");
  });

  it("rotates a horizontal strip's shoulders to the top and bottom", () => {
    const plan = planMapArt({
      layers: [
        {
          kind: "strip",
          axis: "h",
          x: 1,
          y: 2,
          lengthTiles: 4,
          widthTiles: 3,
          textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
          edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
        },
      ],
      cols: 8,
      rows: 8,
    });
    const tiles = featureTiles(plan.features);
    expect(tiles.filter((tile) => tile.role === "edge")).toHaveLength(8);
    expect(tileAt(tiles, 1, 2)?.angle).toBe(90);
    expect(tileAt(tiles, 1, 4)?.angle).toBe(270);
    expect(tileAt(tiles, 1, 3)?.role).toBe("strip");
  });

  it("places explicit tiles with an angle and flips, and clips outside the field", () => {
    const plan = planMapArt({
      layers: [
        {
          kind: "place",
          tiles: [
            {
              x: 1.5,
              y: 2,
              textureKey: GROUND_NIGHT_ROAD_TEXTURE,
              angle: 270,
              flipX: true,
              flipY: false,
            },
            { x: -1, y: 0, textureKey: GROUND_NIGHT_ROAD_TEXTURE },
          ],
        },
      ],
      cols: 4,
      rows: 4,
    });
    const tiles = featureTiles(plan.features);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      x: 1.5,
      y: 2,
      angle: 270,
      flipX: true,
      flipY: false,
      role: "place",
    });
  });

  it("drops missing texture keys before choosing a variant", () => {
    const plan = planMapArt({
      layers: [
        {
          kind: "scatter",
          area: { x: 0, y: 0, w: 3, h: 2 },
          textureKeys: [
            GROUND_NIGHT_GRASS_TEXTURE,
            GROUND_NIGHT_GRASS_B_TEXTURE,
          ],
        },
      ],
      cols: 3,
      rows: 2,
      textureExists: (key) => key !== GROUND_NIGHT_GRASS_B_TEXTURE,
    });
    expect(new Set(plan.ground.map((tile) => tile.textureKey))).toEqual(
      new Set([GROUND_NIGHT_GRASS_TEXTURE]),
    );
  });

  it("varies the shoulder key per row and splits the ruts into segments", () => {
    const layer: DefenseMapArtLayer = {
      kind: "strip",
      axis: "v",
      x: 2,
      y: 0,
      lengthTiles: 12,
      widthTiles: 4,
      textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
      edgeTextureKeys: [
        GROUND_NIGHT_ROAD_EDGE_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_D_TEXTURE,
      ],
      tracksTextureKey: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
      tracksSpanTiles: 4,
      tracksGapTiles: 2,
    };
    const input = { layers: [layer], cols: 9, rows: 12 };
    const plan = planMapArt(input);
    const tiles = featureTiles(plan.features);
    for (let ty = 0; ty < 12; ty++) {
      expect(
        tiles.filter((tile) => tile.y === ty),
        `row ${ty}`,
      ).toHaveLength(4);
    }
    const shoulders = new Set(
      tiles.filter((tile) => tile.role === "edge").map((t) => t.textureKey),
    );
    expect(shoulders.size).toBeGreaterThan(1);
    for (const key of shoulders) {
      expect([
        GROUND_NIGHT_ROAD_EDGE_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_D_TEXTURE,
      ]).toContain(key);
    }

    const overlays = plan.features.flatMap((item) =>
      item.kind === "overlay" ? [item.overlay] : [],
    );
    expect(overlays.map((o) => o.cy)).toEqual([2, 8]);
    expect(overlays.every((o) => o.heightTiles === 4)).toBe(true);
    expect(planMapArt(input)).toEqual(plan);
  });

  it("draws authored overlays after the layers, with their angle and flips", () => {
    const plan = planMapArt({
      layers: [nightRoadLayers[0]!],
      overlays: [
        {
          textureKey: GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
          cx: 4,
          cy: 11,
          widthTiles: 5,
          heightTiles: 5,
          angle: 270,
          flipY: true,
        },
      ],
      cols: 9,
      rows: 22,
    });
    expect(plan.features.at(-1)).toEqual({
      kind: "overlay",
      overlay: {
        textureKey: GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
        cx: 4,
        cy: 11,
        widthTiles: 5,
        heightTiles: 5,
        angle: 270,
        flipX: false,
        flipY: true,
        layer: 1,
      },
    });
  });

  it("hashes field and strip tiles deterministically", () => {
    expect(floorTileHash(3, 4)).toBe(floorTileHash(3, 4));
    expect(floorTileHash(3, 4)).not.toBe(floorTileHash(4, 3));
    expect(stripTileHash(3, 4)).toBe(stripTileHash(3, 4));
    expect(stripTileHash(3, 4)).not.toBe(stripTileHash(4, 3));
    expect(stripTileHash(3, 4)).toBeGreaterThanOrEqual(0);
  });
});
