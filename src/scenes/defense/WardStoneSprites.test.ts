import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  WARD_STONES_CLIPS,
  WARD_STONES_DIRECTIONS,
  WARD_STONES_SHEET_ASSETS,
  wardStonesDirectionForWall,
  wardStonesTextureKey,
} from "../../content/wardStonesAssets";
import { WardStoneSprites } from "./WardStoneSprites";

const ALL_KEYS = WARD_STONES_SHEET_ASSETS.map((a) => a.key);

function makeSprites(opts: { southWall?: boolean } = {}) {
  const scene = fakeScene({ textures: ALL_KEYS });
  const register = vi.fn();
  const sprites = new WardStoneSprites({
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

describe("ward stones assets", () => {
  it("loads both directions and both clips", () => {
    expect(WARD_STONES_DIRECTIONS).toEqual(["south", "north"]);
    expect(WARD_STONES_CLIPS).toEqual(["idle", "proc", "broken"]);
    expect(WARD_STONES_SHEET_ASSETS).toHaveLength(6);
    expect(new Set(ALL_KEYS).size).toBe(ALL_KEYS.length);
    for (const key of ALL_KEYS) expect(key).toMatch(/^ward_stones_/);
  });

  it("uses south strips on north walls and north strips on south walls", () => {
    expect(wardStonesDirectionForWall(false)).toBe("south");
    expect(wardStonesDirectionForWall(true)).toBe("north");
  });
});

describe("WardStoneSprites", () => {
  it("creates one sprite per wing at the band depth and scale", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(2);
    expect(made[0]!.x).toBe(100);
    expect(made[0]!.y).toBe(50);
    expect(made[0]!.args[2]).toBe(wardStonesTextureKey("south", "idle"));
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["wardStone_0"]);
    expect(made[1]!.last("setName")).toEqual(["wardStone_1"]);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("uses the north strips on a south wall without flipY", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(wardStonesTextureKey("north", "idle"));
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 4 frames at 3 fps", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.tick(1000 / 3);
    expect(left.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "idle"),
      1,
    ]);
    for (let i = 0; i < 3; i++) sprites.tick(1000 / 3);
    expect(left.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "idle"),
      0,
    ]);
  });

  it("procs on both wings for 5 frames at 14 fps and returns to idle", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    sprites.playProc();
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        wardStonesTextureKey("south", "proc"),
        0,
      ]);
    }
    sprites.tick(1000 / 14);
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        wardStonesTextureKey("south", "proc"),
        1,
      ]);
    }
    for (let i = 0; i < 4; i++) sprites.tick(1000 / 14);
    expect(left!.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "idle"),
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(right!.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "idle"),
      2,
    ]);
  });

  it("holds the broken frame while the wall is down and ignores procs", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.setBroken(true);
    expect(left.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "broken"),
      0,
    ]);
    sprites.playProc();
    sprites.tick(200);
    expect(left.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(left.last("setTexture")).toEqual([
      wardStonesTextureKey("south", "idle"),
      0,
    ]);
  });

  it("creates the sprites even when the textures are missing", () => {
    const scene = fakeScene();
    const register = vi.fn();
    new WardStoneSprites({
      scene: asScene(scene),
      anchors: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      southWall: false,
      depth: 0.1,
      scale: 1,
      registerWorldDraw: register,
    });
    expect(scene.made("sprite")).toHaveLength(2);
    expect(register).toHaveBeenCalledTimes(2);
  });
});
