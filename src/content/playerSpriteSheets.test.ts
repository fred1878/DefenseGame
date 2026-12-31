import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  PLAYER_ANIM_CLIPS,
  PLAYER_ANIM_SPEC,
  PLAYER_FEET_BELOW_CENTER_WU,
  PLAYER_MELEE_CONTACT_FRAME_BY_CLIP,
  PLAYER_SHEET_CELL_BY_CLIP,
  PLAYER_SPRITE_SHEET_ASSETS,
  playPlayerAnim,
  playerAnimDurationMs,
  playerAnimFrameCount,
  playerAnimKey,
  playerAttackPlaybackTimeScale,
  playerAttackWindupStartFrame,
  playerClipFootFractionAtFrame,
  playerClipPlacement,
  playerClipPlacementAtFrame,
  type PlayerAnimClip,
  playerClipTexture,
  playerMeleeContactFrame,
  registerPlayerSpriteSheetAnimations,
} from "./playerSpriteSheets";
import type { PlayerDirection } from "./assets";

const ALL_DIRECTIONS: PlayerDirection[] = [
  "s",
  "se",
  "e",
  "ne",
  "n",
  "nw",
  "w",
  "sw",
];

const MOVING_CLIPS = ["walk", "run", "runAttack", "dash", "castInstant"];

function assertClipFootLock(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): boolean {
  const base = playerClipPlacement(clip, dir);
  const count = playerAnimFrameCount(clip, dir);
  let movesFeet = false;
  for (let frame = 0; frame < count; frame += 1) {
    const placement = playerClipPlacementAtFrame(clip, dir, frame);
    expect(placement.displayPx).toBeCloseTo(base.displayPx, 10);
    expect(
      (placement.footFraction - placement.originY) * placement.displayPx,
    ).toBeCloseTo(PLAYER_FEET_BELOW_CENTER_WU, 10);
    if (placement.footFraction !== base.footFraction) movesFeet = true;
  }
  if (!MOVING_CLIPS.includes(clip)) {
    expect(playerClipFootFractionAtFrame(clip, dir, 0)).toBeCloseTo(
      base.footFraction,
      12,
    );
    expect(playerClipPlacementAtFrame(clip, dir, 0)).toEqual(base);
  }
  return movesFeet;
}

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
      PLAYER_SHEET_CELL_BY_CLIP[clip] * PLAYER_ANIM_SPEC[clip].frames,
    ]),
  );
}

describe("player sprite sheet catalog", () => {
  it("packs one sheet per clip", () => {
    const keys = PLAYER_SPRITE_SHEET_ASSETS.map((asset) => asset.key);

    expect(keys).toEqual([
      "player_idle",
      "player_walk",
      "player_run",
      "player_attack",
      "player_runAttack",
      "player_dash",
      "player_cast",
      "player_castInstant",
    ]);
    expect(
      PLAYER_SPRITE_SHEET_ASSETS.find((asset) => asset.key === "player_cast")
        ?.file,
    ).toBe("sprites/hero/hero-cast_8dir.png");
    for (const asset of PLAYER_SPRITE_SHEET_ASSETS) {
      expect(asset.file).toMatch(
        /^sprites\/hero\/hero-(idle|walk|run-attack|run|sword-swing|instant-cast|dash|cast)_8dir\.png$/,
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
    expect(playerAnimKey("dash", "se")).toBe("player_dash_se");
  });

  it("reports clip length from frames and frame rate", () => {
    expect(playerAnimDurationMs("idle")).toBeCloseTo((3 / (1000 / 500)) * 1000);
    expect(playerAnimDurationMs("attack")).toBeCloseTo(
      (8 / (1000 / 100)) * 1000,
    );
    expect(playerAnimDurationMs("attack", "w")).toBeCloseTo(
      (7 / (1000 / 100)) * 1000,
    );
    expect(playerAnimDurationMs("cast")).toBeCloseTo((3 / (1000 / 150)) * 1000);
    expect(playerAnimDurationMs("dash")).toBeCloseTo(200);
    expect(playerAnimFrameCount("dash", "s")).toBe(4);
    expect(playerAnimFrameCount("attack", "w")).toBe(7);
    expect(playerAnimFrameCount("attack", "s")).toBe(8);
  });

  it("places every clip and facing on one foot line", () => {
    for (const clip of PLAYER_ANIM_CLIPS) {
      for (const dir of ALL_DIRECTIONS) {
        const { displayPx, originY, footFraction } = playerClipPlacement(
          clip,
          dir,
        );
        expect(displayPx).toBeGreaterThan(0);
        expect((footFraction - originY) * displayPx).toBeCloseTo(
          PLAYER_FEET_BELOW_CENTER_WU,
          10,
        );
      }
    }
  });

  it("locks each moving frame's foot on the same line", () => {
    for (const clip of PLAYER_ANIM_CLIPS) {
      let clipMovesFeet = false;
      for (const dir of ALL_DIRECTIONS) {
        if (assertClipFootLock(clip, dir)) clipMovesFeet = true;
      }
      if (MOVING_CLIPS.includes(clip)) expect(clipMovesFeet).toBe(true);
    }
    // Past the table, and for clips with no table, use the row median.
    const baseRun = playerClipPlacement("run", "s");
    expect(playerClipFootFractionAtFrame("run", "s", 99)).toBe(
      baseRun.footFraction,
    );
  });

  it("reports melee contact frames only for attack clips", () => {
    expect(playerMeleeContactFrame("attack", "s")).toBe(4);
    expect(playerMeleeContactFrame("runAttack", "w")).toBe(7);
    expect(playerMeleeContactFrame("dash", "s")).toBeNull();
  });

  it("retimes attack frames so contact opens the active window", () => {
    const timings = { windupMs: 120, activeMs: 120, recoveryMs: 260 };
    expect(
      playerAttackPlaybackTimeScale("attack", "s", "windup", timings),
    ).toBeCloseTo((4 * 100) / 120);
    expect(
      playerAttackPlaybackTimeScale("attack", "s", "strike", timings),
    ).toBeCloseTo((4 * 100) / 380);
    expect(
      playerAttackPlaybackTimeScale("attack", "w", "windup", timings),
    ).toBeCloseTo((2 * 100) / 120);
    expect(
      playerAttackPlaybackTimeScale("attack", "w", "strike", timings),
    ).toBeCloseTo((5 * 100) / 380);
    expect(
      playerAttackPlaybackTimeScale("attack", "s", "strike", {
        windupMs: 0,
        activeMs: 0,
        recoveryMs: 0,
      }),
    ).toBe(1);
  });

  it("retimes runAttack from its own contact frames and 8-frame rows", () => {
    const timings = { windupMs: 120, activeMs: 120, recoveryMs: 260 };
    // West runAttack is an 8-frame row with contact on frame 7, not the
    // 7-frame attack row with contact on frame 2. It starts on frame 3 so
    // only four windup frames play before contact.
    expect(playerAttackWindupStartFrame("runAttack", "w")).toBe(3);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "w", "windup", timings),
    ).toBeCloseTo((4 * 100) / 120);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "w", "strike", timings),
    ).toBeCloseTo((1 * 100) / 380);
    // North-west cuts down on frame 3 and recovers low in front; it already
    // has only three windup frames, so it starts at frame 0.
    expect(playerAttackWindupStartFrame("runAttack", "nw")).toBe(0);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "nw", "windup", timings),
    ).toBeCloseTo((3 * 100) / 120);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "nw", "strike", timings),
    ).toBeCloseTo((5 * 100) / 380);
    // North cuts down on frame 5 and recovers with the blade hidden.
    expect(playerAttackWindupStartFrame("runAttack", "n")).toBe(1);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "n", "windup", timings),
    ).toBeCloseTo((4 * 100) / 120);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "n", "strike", timings),
    ).toBeCloseTo((3 * 100) / 380);
    // Standing attack keeps every frame; its windup starts at frame 0.
    expect(playerAttackWindupStartFrame("attack", "s")).toBe(0);
    expect(
      playerAttackPlaybackTimeScale("runAttack", "s", "strike", {
        windupMs: 0,
        activeMs: 0,
        recoveryMs: 0,
      }),
    ).toBe(1);
  });

  it("keeps every runAttack contact frame inside its row", () => {
    for (const dir of ALL_DIRECTIONS) {
      const contact = PLAYER_MELEE_CONTACT_FRAME_BY_CLIP.runAttack[dir];
      expect(contact).toBeGreaterThan(0);
      expect(contact).toBeLessThan(playerAnimFrameCount("runAttack", dir));
    }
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
      frameRate: 1000 / 150,
      repeat: 0,
    });
  });

  it("skips sheets the scene did not load", () => {
    const widths = allSheetWidths();
    delete widths.player_cast;
    const { scene, created } = sceneWith(widths);

    registerPlayerSpriteSheetAnimations(scene);

    expect(created.some((entry) => entry.key.startsWith("player_cast_"))).toBe(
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
      key: string | { key: string; repeat?: number; startFrame?: number };
      ignoreIfPlaying: boolean;
    }[] = [];
    const anims = { timeScale: 3 };
    const sprite = {
      scene: { anims: { exists: () => true } },
      anims,
      play: (
        key: string | { key: string; repeat?: number; startFrame?: number },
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

  it("starts a trimmed windup from the given frame", () => {
    const { sprite, played } = spritePlaying();

    expect(
      playPlayerAnim(sprite, "runAttack", "w", false, { startFrame: 3 }),
    ).toBe(true);

    expect(played).toEqual([
      {
        key: { key: "player_runAttack_w", startFrame: 3 },
        ignoreIfPlaying: false,
      },
    ]);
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
