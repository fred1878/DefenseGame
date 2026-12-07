import { describe, expect, it } from "vitest";
import {
  GROUND_NIGHT_GRASS_TEXTURES,
  GROUND_TILE_TEXTURE,
} from "../content/assets";
import { asScene, fakeScene } from "../test/fakeScene";
import { buildGroundLayer } from "./buildGroundLayer";

type FakeImage = ReturnType<ReturnType<typeof fakeScene>["made"]>[number];

describe("buildGroundLayer", () => {
  it("returns an empty container when the texture is missing", () => {
    const scene = fakeScene();
    const layer = buildGroundLayer(asScene(scene), 100, 80);
    expect(layer).toBeDefined();
    expect(scene.made("image")).toHaveLength(0);
  });

  it("tiles the field when the ground texture exists", () => {
    const scene = fakeScene({ textures: [GROUND_TILE_TEXTURE] });
    const layer = buildGroundLayer(asScene(scene), 64, 64);
    expect(layer).toBeDefined();
    expect(scene.made("image").length).toBeGreaterThan(0);
    const first = scene.made("image")[0];
    expect(first?.args[2]).toBe(GROUND_TILE_TEXTURE);
  });

  it("scatters the floor variants and rotations deterministically", () => {
    const tilesFor = (): FakeImage[] => {
      const scene = fakeScene({ textures: [...GROUND_NIGHT_GRASS_TEXTURES] });
      buildGroundLayer(asScene(scene), 128, 128, GROUND_NIGHT_GRASS_TEXTURES);
      return scene.made("image");
    };
    const tiles = tilesFor();
    expect(new Set(tiles.map((tile) => tile.args[2]))).toEqual(
      new Set(GROUND_NIGHT_GRASS_TEXTURES),
    );
    const angles = tiles.map(
      (tile) => tile.calls.find(([method]) => method === "setAngle")?.[1][0],
    );
    expect(new Set(angles)).toEqual(new Set([0, 90, 180, 270]));
    expect(
      tilesFor().map((tile) => [tile.args[0], tile.args[1], tile.args[2]]),
    ).toEqual(tiles.map((tile) => [tile.args[0], tile.args[1], tile.args[2]]));
  });
});
