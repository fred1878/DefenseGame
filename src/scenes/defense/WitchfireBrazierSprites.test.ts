import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { witchfireBraziersTextureKey } from "../../content/witchfireBraziersAssets";
import { WitchfireBrazierSprites } from "./WitchfireBrazierSprites";

function makeSprites(opts: { southWall?: boolean } = {}) {
  const scene = fakeScene();
  const register = vi.fn();
  const sprites = new WitchfireBrazierSprites({
    scene: asScene(scene),
    anchors: [
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ],
    southWall: opts.southWall ?? false,
    depth: 0.1,
    scale: 60 / 32,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

describe("WitchfireBrazierSprites", () => {
  it("creates one sprite per wing at the band depth and scale", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(2);
    expect(made[0]!.x).toBe(100);
    expect(made[0]!.y).toBe(50);
    expect(made[0]!.args[2]).toBe(witchfireBraziersTextureKey("south", "idle"));
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["witchfireBrazier_0"]);
    expect(made[1]!.last("setName")).toEqual(["witchfireBrazier_1"]);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("uses the north strips on a south wall without flipY", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(witchfireBraziersTextureKey("north", "idle"));
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 6 frames at 8 fps", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.tick(1000 / 8);
    expect(left.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "idle"),
      1,
    ]);
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 8);
    expect(left.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "idle"),
      0,
    ]);
  });

  it("bursts on both wings for 6 frames at 12 fps and returns to idle", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    sprites.playBurst();
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        witchfireBraziersTextureKey("south", "burst"),
        0,
      ]);
    }
    sprites.tick(1000 / 12);
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        witchfireBraziersTextureKey("south", "burst"),
        1,
      ]);
    }
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 12);
    expect(left!.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "idle"),
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(right!.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "idle"),
      3,
    ]);
    // The second wing starts half a loop later (frame 3 of 6).
    expect(left!.args[3]).toBe(0);
    expect(right!.args[3]).toBe(3);
  });

  it("holds the broken frame while the wall is down and ignores bursts", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.setBroken(true);
    expect(left.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "broken"),
      0,
    ]);
    sprites.playBurst();
    sprites.tick(200);
    expect(left.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(left.last("setTexture")).toEqual([
      witchfireBraziersTextureKey("south", "idle"),
      0,
    ]);
  });
});
