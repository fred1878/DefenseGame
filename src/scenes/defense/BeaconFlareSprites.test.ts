import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { beaconFlareTextureKey } from "../../content/beaconFlareAssets";
import { BeaconFlareSprites } from "./BeaconFlareSprites";

function makeSprites(opts: { southWall?: boolean } = {}) {
  const scene = fakeScene();
  const register = vi.fn();
  const sprites = new BeaconFlareSprites({
    scene: asScene(scene),
    anchors: [{ x: 200, y: 60 }],
    southWall: opts.southWall ?? false,
    depth: 0.1,
    scale: 60 / 32,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

describe("BeaconFlareSprites", () => {
  it("creates one sprite at the gate anchor, depth and scale", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(1);
    expect(made[0]!.x).toBe(200);
    expect(made[0]!.y).toBe(60);
    expect(made[0]!.args[2]).toBe(beaconFlareTextureKey("south", "idle"));
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["beaconFlare_0"]);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("uses the north strips on a south wall without flipY", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(beaconFlareTextureKey("north", "idle"));
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 6 frames at 5 fps", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.tick(1000 / 5);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "idle"),
      1,
    ]);
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 5);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "idle"),
      0,
    ]);
  });

  it("queues a flare that lands mid-clip and restarts the flare", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.playFlare();
    for (let i = 0; i < 3; i++) sprites.tick(1000 / 12);
    sprites.playFlare();
    // Frames 4-7 finish, then the queued flare restarts at frame 0.
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 12);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "flare"),
      0,
    ]);
  });

  it("flares for 8 frames at 12 fps, plays cooldown and holds the dim frame", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.playFlare();
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "flare"),
      0,
    ]);
    sprites.tick(1000 / 12);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "flare"),
      1,
    ]);
    for (let i = 0; i < 7; i++) sprites.tick(1000 / 12);
    // After the flare, the dimmed cooldown clip plays.
    expect(sprite.last("setTexture")?.[0]).toBe(
      beaconFlareTextureKey("south", "cooldown"),
    );
    for (let i = 0; i < 3; i++) sprites.tick(1000 / 6);
    // The last cooldown frame holds for the rest of the night (spent).
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "cooldown"),
      3,
    ]);
    sprites.tick(5000);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "cooldown"),
      3,
    ]);
  });

  it("holds the broken frame while the wall is down, even when spent", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.playFlare();
    for (let i = 0; i < 12; i++) sprites.tick(1000 / 6);
    sprites.setBroken(true);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(sprite.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "cooldown"),
      3,
    ]);
  });
});
