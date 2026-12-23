import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  PITCH_SPOUTS_CLIPS,
  PITCH_SPOUTS_DIRECTIONS,
  PITCH_SPOUTS_SHEET_ASSETS,
  PITCH_SPOUTS_TIERS,
  pitchSpoutsDirectionForWall,
  pitchSpoutsTextureKey,
  type PitchSpoutsTier,
} from "../../content/pitchSpoutsAssets";
import { PitchSpoutSprites } from "./PitchSpoutSprites";

const ALL_KEYS = PITCH_SPOUTS_SHEET_ASSETS.map((a) => a.key);

function makeSprites(
  opts: { southWall?: boolean; tier?: PitchSpoutsTier } = {},
) {
  const scene = fakeScene({ textures: ALL_KEYS });
  const register = vi.fn();
  const sprites = new PitchSpoutSprites({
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

describe("pitch spouts assets", () => {
  it("loads three tiers, both directions and every clip", () => {
    expect(PITCH_SPOUTS_DIRECTIONS).toEqual(["south", "north"]);
    expect(PITCH_SPOUTS_TIERS).toEqual(["tier1", "tier2", "tier3"]);
    expect(PITCH_SPOUTS_CLIPS).toEqual(["idle", "spray", "broken"]);
    expect(PITCH_SPOUTS_SHEET_ASSETS).toHaveLength(18);
    expect(new Set(ALL_KEYS).size).toBe(ALL_KEYS.length);
    for (const key of ALL_KEYS) expect(key).toMatch(/^pitch_spouts_tier[123]_/);
  });

  it("uses south strips on north walls and north strips on south walls", () => {
    expect(pitchSpoutsDirectionForWall(false)).toBe("south");
    expect(pitchSpoutsDirectionForWall(true)).toBe("north");
  });
});

describe("PitchSpoutSprites", () => {
  it("creates one sprite per wing at the band depth and scale, half a loop apart", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(2);
    expect(made[0]!.x).toBe(100);
    expect(made[0]!.y).toBe(50);
    expect(made[0]!.args[2]).toBe(
      pitchSpoutsTextureKey("tier1", "south", "idle"),
    );
    expect(made[0]!.args[3]).toBe(0);
    // The second wing starts on frame 2 of the 4-frame idle loop.
    expect(made[1]!.args[3]).toBe(2);
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setName")).toEqual(["pitchSpout_0"]);
    expect(made[1]!.last("setName")).toEqual(["pitchSpout_1"]);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("uses tier 2 art when the defense is Burning Spray", () => {
    const { scene } = makeSprites({ tier: "tier2" });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(
      pitchSpoutsTextureKey("tier2", "south", "idle"),
    );
  });

  it("uses the north strips on a south wall", () => {
    const { scene } = makeSprites({ southWall: true });
    const made = scene.made("sprite");
    expect(made[0]!.args[2]).toBe(
      pitchSpoutsTextureKey("tier1", "north", "idle"),
    );
    expect(made[0]!.last("setFlipY")).toBeUndefined();
  });

  it("loops idle on 4 frames at 4 fps", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.tick(250);
    expect(left.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      1,
    ]);
    sprites.tick(750);
    expect(left.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      0,
    ]);
  });

  it("sprays on both wings for 6 frames at 12 fps and returns to idle", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    sprites.playSpray();
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        pitchSpoutsTextureKey("tier1", "south", "spray"),
        0,
      ]);
    }
    sprites.tick(84);
    for (const sprite of [left!, right!]) {
      expect(sprite.last("setTexture")).toEqual([
        pitchSpoutsTextureKey("tier1", "south", "spray"),
        1,
      ]);
    }
    for (let i = 0; i < 5; i++) sprites.tick(84);
    expect(left!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(right!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      2,
    ]);
  });

  it("restarts the spray after it ends when sprayed again mid-clip", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.playSpray();
    sprites.tick(84);
    // A second spray lands while the first clip is still playing: it waits.
    sprites.playSpray();
    for (let i = 0; i < 5; i++) sprites.tick(84);
    expect(left.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "spray"),
      0,
    ]);
  });

  it("holds the broken frame while the wall is down and ignores sprays", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    // A standing wall ignores a broken toggle.
    sprites.setBroken(false);
    sprites.setBroken(true);
    expect(left!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "broken"),
      0,
    ]);
    expect(right!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "broken"),
      0,
    ]);
    sprites.playSpray();
    sprites.tick(1000);
    expect(left!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "broken"),
      0,
    ]);
    sprites.setBroken(false);
    expect(left!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      0,
    ]);
    expect(right!.last("setTexture")).toEqual([
      pitchSpoutsTextureKey("tier1", "south", "idle"),
      2,
    ]);
  });

  it("creates the sprites even when the textures are missing", () => {
    const scene = fakeScene();
    const register = vi.fn();
    new PitchSpoutSprites({
      scene: asScene(scene),
      anchors: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      tier: "tier1",
      southWall: false,
      depth: 0.1,
      scale: 1,
      registerWorldDraw: register,
    });
    expect(scene.made("sprite")).toHaveLength(2);
    expect(register).toHaveBeenCalledTimes(2);
  });
});
