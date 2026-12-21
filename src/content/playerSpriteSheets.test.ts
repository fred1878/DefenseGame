import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  PLAYER_ANIM_CLIPS,
  PLAYER_SHEET_CELL_BY_CLIP,
  PLAYER_SPRITE_SHEET_ASSETS,
  playPlayerAnim,
  playerAnimDurationMs,
  playerAnimKey,
  playerClipTexture,
  registerPlayerSpriteSheetAnimations,
} from "./playerSpriteSheets";

function sceneWith(widths: Record<string, number>) {
  const created: {
    key: string;
    frames: { texture: string; start: number; end: number };
    frameRate: number;
    repeat: number;
  }[] = [];
  const scene = {
    textures: {
      exists: (key: string) => key in widths,
      get: (key: string) => ({
        getSourceImage: () => ({ width: widths[key] }),
      }),
    },
    anims: {
      exists: (key: string) => created.some((entry) => entry.key === key),
      create: (config: (typeof created)[number]) => void created.push(config),
      generateFrameNumbers: (
        texture: string,
        range: { start: number; end: number },
      ) => ({ texture, ...range }),
    },
  } as unknown as Phaser.Scene;
  return { scene, created };
}

/** Source-image widths for a scene that loaded every packed sheet. */
function allSheetWidths(): Record<string, number> {
  return Object.fromEntries(
    PLAYER_ANIM_CLIPS.map((clip) => [
      playerClipTexture(clip),
      PLAYER_SHEET_CELL_BY_CLIP[clip] *
        (clip === "idle" || clip === "cast" ? 3 : 8),
    ]),
  );
}

describe("player sprite sheet catalog", () => {
  it("packs one sheet per clip", () => {
    const keys = PLAYER_SPRITE_SHEET_ASSETS.map((asset) => asset.key);

    expect(keys).toEqual([
      "player_idle",
      "player_walk",
      "player_attack",
      "player_cast",
    ]);
    for (const asset of PLAYER_SPRITE_SHEET_ASSETS) {
      expect(asset.file).toMatch(
        /^sprites\/hero\/hero-(idle|walk|sword-swing)_8dir\.png$/,
      );
      expect(asset.frameWidth).toBe(
        PLAYER_SHEET_CELL_BY_CLIP[
          asset.key.replace("player_", "") as (typeof PLAYER_ANIM_CLIPS)[number]
        ],
      );
      expect(asset.frameHeight).toBe(asset.frameWidth);
    }
  });

  it("names an animation per clip and facing", () => {
    expect(playerAnimKey("walk", "e")).toBe("player_walk_e");
    expect(playerAnimKey("walk", "se")).toBe("player_walk_se");
    expect(playerAnimKey("cast", "n")).toBe("player_cast_n");
    expect(playerAnimKey("attack", "nw")).toBe("player_attack_nw");
  });

  it("reports clip length from frames and frame rate", () => {
    expect(playerAnimDurationMs("idle")).toBeCloseTo((3 / (1000 / 500)) * 1000);
    expect(playerAnimDurationMs("attack")).toBeCloseTo(
      (8 / (1000 / 100)) * 1000,
    );
  });
});

describe("registerPlayerSpriteSheetAnimations", () => {
  it("registers eight facings per loaded clip, diagonals included", () => {
    const { scene, created } = sceneWith(allSheetWidths());

    registerPlayerSpriteSheetAnimations(scene);

    expect(created).toHaveLength(PLAYER_ANIM_CLIPS.length * 8);
    // walk: 8 frames, the south-east row is row 1 -> start 8
    expect(
      created.find((entry) => entry.key === "player_walk_se"),
    ).toMatchObject({
      frames: { texture: "player_walk", start: 8, end: 15 },
      repeat: -1,
    });
    // walk: east row is row 2 -> start 16
    expect(
      created.find((entry) => entry.key === "player_walk_e"),
    ).toMatchObject({
      frames: { texture: "player_walk", start: 16, end: 23 },
      repeat: -1,
    });
    // attack: west row is row 6 with 7 frames; south-west is row 7 with 8
    expect(
      created.find((entry) => entry.key === "player_attack_w"),
    ).toMatchObject({
      frames: { texture: "player_attack", start: 48, end: 54 },
      frameRate: 1000 / 100,
      repeat: 0,
    });
    expect(
      created.find((entry) => entry.key === "player_attack_sw"),
    ).toMatchObject({
      frames: { texture: "player_attack", start: 56, end: 63 },
    });
    // cast: north-east row is row 3 -> start 9
    expect(
      created.find((entry) => entry.key === "player_cast_ne"),
    ).toMatchObject({
      frames: { texture: "player_cast", start: 9, end: 11 },
      frameRate: 1000 / 500,
      repeat: 0,
    });
  });

  it("skips sheets the scene did not load", () => {
    const widths = allSheetWidths();
    delete widths.player_cast;
    const { scene, created } = sceneWith(widths);

    registerPlayerSpriteSheetAnimations(scene);

    expect(created.some((entry) => entry.key.startsWith("player_cast"))).toBe(
      false,
    );
    expect(created.some((entry) => entry.key.startsWith("player_idle"))).toBe(
      true,
    );
  });
});

describe("playPlayerAnim", () => {
  function spritePlaying() {
    const played: {
      key: string | { key: string; repeat: number };
      ignoreIfPlaying: boolean;
    }[] = [];
    const anims = { timeScale: 3 };
    const sprite = {
      scene: { anims: { exists: () => true } },
      anims,
      play: (
        key: string | { key: string; repeat: number },
        ignoreIfPlaying: boolean,
      ) => void played.push({ key, ignoreIfPlaying }),
    } as unknown as Phaser.GameObjects.Sprite;
    return { sprite, played, anims };
  }

  it("plays the clip for the facing and resets a scaled playback speed", () => {
    const { sprite, played, anims } = spritePlaying();

    expect(playPlayerAnim(sprite, "attack", "w", false)).toBe(true);

    expect(played).toEqual([
      { key: "player_attack_w", ignoreIfPlaying: false },
    ]);
    expect(anims.timeScale).toBe(1);
  });

  it("plays a diagonal clip", () => {
    const { sprite, played } = spritePlaying();

    expect(playPlayerAnim(sprite, "walk", "se", false)).toBe(true);

    expect(played).toEqual([{ key: "player_walk_se", ignoreIfPlaying: false }]);
  });

  it("repeats a once-through clip when a channel sustains it", () => {
    const { sprite, played, anims } = spritePlaying();

    expect(playPlayerAnim(sprite, "cast", "n", false, { loop: true })).toBe(
      true,
    );

    expect(played).toEqual([
      { key: { key: "player_cast_n", repeat: -1 }, ignoreIfPlaying: false },
    ]);
    expect(anims.timeScale).toBe(1);
  });

  it("leaves the static frame alone without a registered animation", () => {
    const sprite = {
      scene: { anims: { exists: () => false } },
      play: () => {
        throw new Error("should not play");
      },
    } as unknown as Phaser.GameObjects.Sprite;

    expect(playPlayerAnim(sprite, "idle", "s")).toBe(false);
  });
});
