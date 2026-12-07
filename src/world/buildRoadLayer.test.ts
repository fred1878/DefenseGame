import { describe, expect, it } from "vitest";
import {
  GROUND_NIGHT_ROAD_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
  GROUND_NIGHT_ROAD_EDGE_TEXTURE,
  GROUND_NIGHT_ROAD_TEXTURE,
  GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
  GROUND_TILE_SIZE,
} from "../content/assets";
import { asScene, fakeScene } from "../test/fakeScene";
import { buildRoadLayer } from "./buildRoadLayer";

describe("buildRoadLayer", () => {
  it("returns an empty container when the road texture is missing", () => {
    const scene = fakeScene();
    const layer = buildRoadLayer(
      asScene(scene),
      100,
      100,
      [GROUND_NIGHT_ROAD_TEXTURE],
      4,
    );
    expect(layer).toBeDefined();
    expect(scene.made("image")).toHaveLength(0);
  });

  it("tiles the lane centred on the field", () => {
    const scene = fakeScene({ textures: [GROUND_NIGHT_ROAD_TEXTURE] });
    const layer = buildRoadLayer(
      asScene(scene),
      128,
      128,
      [GROUND_NIGHT_ROAD_TEXTURE],
      4,
    );
    // 256 px tall field at the 64 px road tile = 4 rows, 4 tiles wide.
    const images = scene.made("image");
    expect(images).toHaveLength(16);
    expect(images[0]?.args[2]).toBe(GROUND_NIGHT_ROAD_TEXTURE);
    expect(images[0]?.args[0]).toBe(
      -(4 * GROUND_TILE_SIZE) / 2 + GROUND_TILE_SIZE / 2,
    );
    expect(layer.list).toHaveLength(16);
  });

  it("uses the ragged shoulder on the outer columns and mirrors the right", () => {
    const scene = fakeScene({
      textures: [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_EDGE_TEXTURE],
    });
    buildRoadLayer(asScene(scene), 128, 128, [GROUND_NIGHT_ROAD_TEXTURE], 4, [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
    ]);
    const images = scene.made("image");
    expect(images).toHaveLength(16);
    // Each 4-tile row is shoulder, filler, filler, mirrored shoulder.
    expect(images[0]?.args[2]).toBe(GROUND_NIGHT_ROAD_EDGE_TEXTURE);
    expect(images[1]?.args[2]).toBe(GROUND_NIGHT_ROAD_TEXTURE);
    expect(images[2]?.args[2]).toBe(GROUND_NIGHT_ROAD_TEXTURE);
    expect(images[3]?.args[2]).toBe(GROUND_NIGHT_ROAD_EDGE_TEXTURE);
    expect(images[0]?.calls).not.toContainEqual(["setFlipX", [true]]);
    expect(images[3]?.calls).toContainEqual(["setFlipX", [true]]);
  });

  it("scatters the shoulder variants along the outer columns", () => {
    const scene = fakeScene({
      textures: [
        GROUND_NIGHT_ROAD_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
      ],
    });
    buildRoadLayer(asScene(scene), 128, 128, [GROUND_NIGHT_ROAD_TEXTURE], 4, [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
      GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
    ]);
    const edgeKeys = scene
      .made("image")
      .filter((_image, index) => index % 4 === 0 || index % 4 === 3)
      .map((image) => image.args[2]);
    expect(new Set(edgeKeys)).toEqual(
      new Set([
        GROUND_NIGHT_ROAD_EDGE_TEXTURE,
        GROUND_NIGHT_ROAD_EDGE_B_TEXTURE,
      ]),
    );
  });

  it("scatters the road variants across the surface", () => {
    const scene = fakeScene({
      textures: [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_B_TEXTURE],
    });
    buildRoadLayer(
      asScene(scene),
      128,
      128,
      [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_B_TEXTURE],
      4,
    );
    const keys = scene.made("image").map((image) => image.args[2]);
    expect(new Set(keys)).toEqual(
      new Set([GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_B_TEXTURE]),
    );
  });

  it("lays one full-lane rut overlay over the centre", () => {
    const scene = fakeScene({
      textures: [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_TRACKS_TEXTURE],
    });
    buildRoadLayer(
      asScene(scene),
      128,
      128,
      [GROUND_NIGHT_ROAD_TEXTURE],
      4,
      undefined,
      GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
    );
    const images = scene.made("image");
    // 4 rows x 4 road tiles, then the single full-height track overlay.
    expect(images).toHaveLength(17);
    expect(images[16]?.args).toEqual([0, 0, GROUND_NIGHT_ROAD_TRACKS_TEXTURE]);
    expect(images[16]?.calls).toContainEqual(["setDisplaySize", [128, 256]]);
  });

  it("ignores an edge texture when the lane is narrower than three tiles", () => {
    const scene = fakeScene({
      textures: [GROUND_NIGHT_ROAD_TEXTURE, GROUND_NIGHT_ROAD_EDGE_TEXTURE],
    });
    buildRoadLayer(asScene(scene), 128, 128, [GROUND_NIGHT_ROAD_TEXTURE], 2, [
      GROUND_NIGHT_ROAD_EDGE_TEXTURE,
    ]);
    const keys = scene.made("image").map((image) => image.args[2]);
    expect(new Set(keys)).toEqual(new Set([GROUND_NIGHT_ROAD_TEXTURE]));
  });

  it("skips columns that start beyond the field edge", () => {
    const scene = fakeScene({ textures: [GROUND_NIGHT_ROAD_TEXTURE] });
    buildRoadLayer(asScene(scene), 64, 64, [GROUND_NIGHT_ROAD_TEXTURE], 4);
    // Four tiles are 256 px wide and the 128 px field stops at +64: the last
    // column starts at +96, so it is skipped (2 rows x 3 columns).
    expect(scene.made("image")).toHaveLength(6);
  });
});
