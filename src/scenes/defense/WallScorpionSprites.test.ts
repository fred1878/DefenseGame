import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  WALL_SCORPION_SHEET_ASSETS,
  wallScorpionTextureKey,
  type WallScorpionTier,
} from "../../content/wallScorpionAssets";
import { WallScorpionSprites } from "./WallScorpionSprites";

const ALL_KEYS = WALL_SCORPION_SHEET_ASSETS.map((a) => a.key);

function makeSprites(
  opts: { southWall?: boolean; tier?: WallScorpionTier } = {},
) {
  const scene = fakeScene({ textures: ALL_KEYS });
  const register = vi.fn();
  const sprites = new WallScorpionSprites({
    scene: asScene(scene),
    anchors: [
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ],
    tier: opts.tier ?? "tier1",
    southWall: opts.southWall ?? false,
    depth: 0.1,
    scale: 60 / 32,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

describe("WallScorpionSprites", () => {
  it("creates one sprite per wing at the band depth and scale, half a loop apart", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(2);
    expect(made[0]!.x).toBe(100);
    expect(made[0]!.y).toBe(50);
    expect(made[0]!.args[2]).toBe(
      wallScorpionTextureKey("tier1", "south", "idle"),
    );
    expect(made[0]!.args[3]).toBe(0);
    // The second wing starts on frame 3 of the 6-frame idle loop.
    expect(made[1]!.args[3]).toBe(3);
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["wallScorpion_0"]);
    expect(made[1]!.last("setName")).toEqual(["wallScorpion_1"]);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("uses tier 2 and tier 3 art for the upgrade tiers", () => {
    expect(
      makeSprites({ tier: "tier2" }).scene.made("sprite")[0]!.args[2],
    ).toBe(wallScorpionTextureKey("tier2", "south", "idle"));
    expect(
      makeSprites({ tier: "tier3" }).scene.made("sprite")[0]!.args[2],
    ).toBe(wallScorpionTextureKey("tier3", "south", "idle"));
  });

  it("uses the north strips on a south wall without flipY", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(
      wallScorpionTextureKey("tier1", "north", "idle"),
    );
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 6 frames at 6 fps", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.tick(1000 / 6);
    expect(left.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "idle"),
      1,
    ]);
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 6);
    expect(left.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "idle"),
      0,
    ]);
  });

  it("fires on both wings for 5 frames at 12 fps and returns to idle", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    sprites.playFire();
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        wallScorpionTextureKey("tier1", "south", "fire"),
        0,
      ]);
    }
    sprites.tick(1000 / 12);
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        wallScorpionTextureKey("tier1", "south", "fire"),
        1,
      ]);
    }
    for (let i = 0; i < 4; i++) sprites.tick(1000 / 12);
    expect(left!.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "idle"),
      0,
    ]);
    expect(right!.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "idle"),
      3,
    ]);
  });

  it("holds the broken frame while the wall is down and ignores fire", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.setBroken(true);
    expect(left.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "broken"),
      0,
    ]);
    sprites.playFire();
    sprites.tick(200);
    expect(left.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(left.last("setTexture")).toEqual([
      wallScorpionTextureKey("tier1", "south", "idle"),
      0,
    ]);
  });
});
