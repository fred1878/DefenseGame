import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GROUND_NIGHT_GRASS_B_TEXTURE,
  GROUND_NIGHT_GRASS_TEXTURE,
  GROUND_NIGHT_ROAD_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_TEXTURE,
  GROUND_NIGHT_ROAD_TEXTURE,
  GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
  GROUND_NIGHT_ROAD_GUTTER_TEXTURE,
  GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
  GROUND_TILE_ASSETS,
  WALL_GATE_SETS,
} from "../../src/content/assets";
import type { DefenseMapArtLayer } from "../../src/config/defense";
import {
  floorTileHash,
  planMapArt,
  stripTileHash,
  type MapArtPlan,
  type MapArtPlanInput,
} from "../../src/world/mapArtPlan";

type MapArtPreview = {
  groundTiles: { key: string; file: string }[];
  gateSets: string[];
  plan: (input: MapArtPlanInput) => MapArtPlan;
  floorTileHash: (tx: number, ty: number) => number;
  stripTileHash: (tx: number, ty: number) => number;
  groundFile: (key: string) => string | null;
};

/** The editor ships a classic script that assigns `window.MAP_ART_PREVIEW`. */
function loadPreview(): MapArtPreview {
  const source = fs.readFileSync(
    path.join(
      process.cwd(),
      "tools/config-editor/public/map-art-preview.js",
    ),
    "utf8",
  );
  new Function(source)();
  const preview = (
    window as unknown as { MAP_ART_PREVIEW?: MapArtPreview }
  ).MAP_ART_PREVIEW;
  if (!preview)
    throw new Error("map-art-preview.js did not assign MAP_ART_PREVIEW");
  return preview;
}

const nightRoadLayers: DefenseMapArtLayer[] = [
  {
    kind: "scatter",
    area: { x: 0, y: 0, w: 9, h: 22 },
    textureKeys: [
      GROUND_NIGHT_GRASS_TEXTURE,
      GROUND_NIGHT_GRASS_B_TEXTURE,
    ],
  },
  {
    kind: "strip",
    axis: "v",
    x: 2.5,
    y: 0,
    lengthTiles: 22,
    widthTiles: 4,
    textureKeys: [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_B_TEXTURE],
    edgeTextureKeys: [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
      GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
    ],
    tracksTextureKey: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
  },
];

const fixtures: DefenseMapArtLayer[][] = [
  nightRoadLayers,
  [
    {
      kind: "scatter",
      area: { x: 1, y: 2, w: 4, h: 3 },
      textureKeys: [
        GROUND_NIGHT_GRASS_TEXTURE,
        GROUND_NIGHT_GRASS_B_TEXTURE,
      ],
    },
    {
      kind: "strip",
      axis: "h",
      x: 1,
      y: 4,
      lengthTiles: 7,
      widthTiles: 3,
      textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
      edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
      tracksTextureKey: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
    },
  ],
  [
    {
      kind: "strip",
      axis: "v",
      x: 2,
      y: 0,
      lengthTiles: 6,
      widthTiles: 3,
      textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
      edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
    },
    {
      kind: "strip",
      axis: "h",
      x: 1,
      y: 4,
      lengthTiles: 6,
      widthTiles: 3,
      textureKeys: [GROUND_NIGHT_ROAD_B_TEXTURE],
      edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_B_TEXTURE],
    },
  ],
  [
    {
      kind: "strip",
      axis: "v",
      x: 2,
      y: 0,
      lengthTiles: 8,
      widthTiles: 5,
      textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
      edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
    },
    {
      kind: "strip",
      axis: "h",
      x: 0,
      y: 2,
      lengthTiles: 9,
      widthTiles: 4,
      textureKeys: [GROUND_NIGHT_ROAD_B_TEXTURE],
      edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_B_TEXTURE],
    },
  ],
  [
    {
      kind: "place",
      tiles: [
        {
          x: 1.5,
          y: 2,
          textureKey: GROUND_NIGHT_GRASS_TEXTURE,
          angle: 90,
          flipX: true,
        },
        { x: -2, y: 0, textureKey: GROUND_NIGHT_ROAD_TEXTURE },
      ],
    },
  ],
];

describe("Config Studio map-art preview", () => {
  const preview = loadPreview();

  it("lists exactly the ground tiles and gate sets the game loads", () => {
    expect(preview.groundTiles).toEqual(
      GROUND_TILE_ASSETS.map(({ key, file }) => ({ key, file })),
    );
    expect(preview.gateSets).toEqual(Object.keys(WALL_GATE_SETS));
  });

  it("ships a byte-identical copy of every tile it previews", () => {
    for (const { file } of GROUND_TILE_ASSETS) {
      const game = fs.readFileSync(
        path.join(process.cwd(), "public/assets/tilesets/ground", file),
      );
      const editor = fs.readFileSync(
        path.join(
          process.cwd(),
          "tools/config-editor/public/assets/tilesets/ground",
          file,
        ),
      );
      expect(editor.equals(game), file).toBe(true);
    }
  });

  it("hashes tiles exactly like the game", () => {
    for (let ty = 0; ty < 24; ty++) {
      for (let tx = 0; tx < 12; tx++) {
        expect(preview.floorTileHash(tx, ty)).toBe(floorTileHash(tx, ty));
        expect(preview.stripTileHash(tx, ty)).toBe(stripTileHash(tx, ty));
      }
    }
  });

  it("plans scatter, bend, horizontal strip and place layers identically", () => {
    for (const layers of fixtures) {
      for (const [cols, rows] of [
        [9, 22],
        [8, 8],
        [3, 4],
      ] as const) {
        const input = { layers, cols, rows };
        expect(preview.plan(input), JSON.stringify(input)).toEqual(
          planMapArt(input),
        );
      }
    }
  });

  it("plans segmented ruts and authored overlays identically", () => {
    const input = {
      layers: [
        {
          kind: "strip" as const,
          axis: "v" as const,
          x: 2,
          y: 0,
          lengthTiles: 12,
          widthTiles: 4,
          textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
          edgeTextureKeys: [GROUND_NIGHT_ROAD_EDGE_TEXTURE],
          tracksTextureKey: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
          tracksSpanTiles: 4,
          tracksGapTiles: 2,
        },
      ],
      overlays: [
        {
          textureKey: GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
          cx: 4,
          cy: 11,
          widthTiles: 5,
          heightTiles: 5,
          angle: 270,
        },
        {
          textureKey: GROUND_NIGHT_ROAD_GUTTER_TEXTURE,
          cx: 6.5,
          cy: 6,
          widthTiles: 0.75,
          heightTiles: 12,
          flipX: true,
        },
      ],
      cols: 9,
      rows: 12,
    };
    expect(preview.plan(input)).toEqual(planMapArt(input));
  });

  it("drops missing textures and clips the field exactly like the game", () => {
    const input = {
      layers: fixtures[1]!,
      cols: 4,
      rows: 5,
      textureExists: (key: string) => key !== GROUND_NIGHT_ROAD_EDGE_TEXTURE,
    };
    expect(preview.plan(input)).toEqual(planMapArt(input));
  });

  it("mirrors a vertical strip's right shoulder and rotates a horizontal one's", () => {
    const vertical = preview.plan({
      layers: [nightRoadLayers[1]!],
      cols: 9,
      rows: 2,
    });
    const verticalTiles = vertical.features.flatMap((item) =>
      item.kind === "tile" ? [item.tile] : [],
    );
    expect(verticalTiles[0]?.role).toBe("edge");
    expect(verticalTiles[0]?.flipX).toBe(false);
    expect(verticalTiles[3]?.role).toBe("edge");
    expect(verticalTiles[3]?.flipX).toBe(true);

    const horizontal = preview.plan({
      layers: [fixtures[1]![1]!],
      cols: 9,
      rows: 9,
    });
    const top = horizontal.features
      .flatMap((item) => (item.kind === "tile" ? [item.tile] : []))
      .find((tile) => tile.x === 1 && tile.y === 4);
    expect(top?.angle).toBe(90);
  });
});
