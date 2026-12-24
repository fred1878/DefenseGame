import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { rallyingCryTextureKey } from "../../content/rallyingCryAssets";
import { RallyingCrySprites } from "./RallyingCrySprites";

function makeSprites(opts: { southWall?: boolean } = {}) {
  const scene = fakeScene();
  const register = vi.fn();
  const sprites = new RallyingCrySprites({
    scene: asScene(scene),
    anchors: [{ x: 200, y: 40 }],
    southWall: opts.southWall ?? false,
    depth: 0.1,
    scale: 60 / 32,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

describe("RallyingCrySprites", () => {
  it("creates one sprite at the gate anchor, depth and scale", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(1);
    expect(made[0]!.x).toBe(200);
    expect(made[0]!.y).toBe(40);
    expect(made[0]!.args[2]).toBe(rallyingCryTextureKey("south", "idle"));
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["rallyingCry_0"]);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("uses the north strips on a south wall without flipY", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(rallyingCryTextureKey("north", "idle"));
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 6 frames at 6 fps", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.tick(1000 / 6);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "idle"),
      1,
    ]);
    for (let i = 0; i < 5; i++) sprites.tick(1000 / 6);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "idle"),
      0,
    ]);
  });

  it("rallies for 8 frames at 10 fps and then holds the spent banner", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.playRally();
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "rally"),
      0,
    ]);
    sprites.tick(1000 / 10);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "rally"),
      1,
    ]);
    for (let i = 0; i < 7; i++) sprites.tick(1000 / 10);
    // The once-per-night rally leaves the banner spent for the rest of the night.
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "spent"),
      0,
    ]);
    sprites.tick(5000);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "spent"),
      0,
    ]);
  });

  it("holds the broken frame while the wall is down, even when spent", () => {
    const { scene, sprites } = makeSprites();
    const sprite = scene.made("sprite")[0]!;
    sprites.playRally();
    for (let i = 0; i < 8; i++) sprites.tick(1000 / 10);
    expect(sprite.last("setTexture")?.[0]).toBe(
      rallyingCryTextureKey("south", "spent"),
    );
    sprites.setBroken(true);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(sprite.last("setTexture")).toEqual([
      rallyingCryTextureKey("south", "spent"),
      0,
    ]);
  });
});
