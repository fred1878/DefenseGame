import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { SPRITE_DISPLAY } from "./assets";
import {
  ENEMY_SPRITE_SHEET_ASSETS,
  enemySheetAnimCardinal,
  enemySpriteDisplaySize,
  enemySpriteSheetFor,
  enemySpriteTexture,
  playEnemyAnim,
  registerEnemySpriteSheetAnimations,
} from "./enemySpriteSheets";

const FRAMES_PER_CLIP = 4;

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
    ENEMY_SPRITE_SHEET_ASSETS.map((asset) => [
      asset.key,
      asset.frameWidth * FRAMES_PER_CLIP,
    ]),
  );
}

describe("enemy sprite sheet catalog", () => {
  it("packs one asset per clip that has art, sized to the sheet cell", () => {
    const keys = ENEMY_SPRITE_SHEET_ASSETS.map((asset) => asset.key);

    expect(keys).toContain("enemy_grunt_idle");
    expect(keys).toContain("enemy_bruiser_attack");
    // Every tier has its own sheets, palette swaps of the base line.
    expect(keys).toContain("enemy_grunt_t2_idle");
    expect(keys).toContain("enemy_skirmisher_t3_attack");
    // Every line packs the two extra tiers as well: t4/t5 are palette swaps too.
    expect(keys).toContain("enemy_slow_siege_t5_attack");
    expect(keys).toContain("enemy_ward_t5_idle");
    expect(keys).toContain("enemy_reaver_t4_attack");
    // The skeleton pack has no attack art, so its tiers have none either.
    expect(keys).not.toContain("enemy_grunt_attack");
    expect(keys).not.toContain("enemy_grunt_t2_attack");
    for (const asset of ENEMY_SPRITE_SHEET_ASSETS) {
      // Tier ids carry a digit suffix (`grunt_t2`).
      expect(asset.file).toMatch(/^[a-z0-9_]+\/(idle|walk|attack)\.png$/);
      expect(`enemy_${asset.file.replace("/", "_").replace(".png", "")}`).toBe(
        asset.key,
      );
      expect(asset.frameWidth).toBe(asset.frameHeight);
    }
  });

  it("resolves a sheet by the enemy texture key, including tier rows", () => {
    // Tier rows carry their own key, pointing at their own palette-swapped art.
    expect(enemySpriteSheetFor("enemy_grunt")?.cell).toBe(128);
    expect(enemySpriteSheetFor("enemy_grunt_t2")?.cell).toBe(128);
    expect(enemySpriteSheetFor("enemy_grunt_t3")?.displaySize).toBe(231);
    expect(enemySpriteSheetFor("enemy_bruiser")?.displaySize).toBe(130);
    expect(enemySpriteSheetFor("enemy_javelineer")?.cell).toBe(64);
    expect(enemySpriteSheetFor("enemy_unknown")).toBeUndefined();
  });

  it("sizes a spawn by its sheet, else by the static default", () => {
    expect(enemySpriteDisplaySize("enemy_bruiser")).toBe(130);
    expect(enemySpriteDisplaySize("enemy_unknown")).toBe(SPRITE_DISPLAY.enemy);
  });

  it("starts a spawn on the idle clip, else on static south art", () => {
    expect(enemySpriteTexture("enemy_skirmisher")).toBe(
      "enemy_skirmisher_idle",
    );
    expect(enemySpriteTexture("enemy_javelineer")).toBe(
      "enemy_javelineer_idle",
    );
    expect(enemySpriteTexture("enemy_unknown")).toBe("enemy_unknown_s");
  });
});

describe("registerEnemySpriteSheetAnimations", () => {
  it("registers a facing animation per loaded clip", () => {
    const { scene, created } = sceneWith(allSheetWidths());

    registerEnemySpriteSheetAnimations(scene);

    expect(created).toHaveLength(ENEMY_SPRITE_SHEET_ASSETS.length * 4);
    const walkEast = created.find(
      (entry) => entry.key === "enemy_skirmisher_walk_e",
    );
    expect(walkEast).toMatchObject({
      frames: { texture: "enemy_skirmisher_walk", start: 4, end: 7 },
      frameRate: 12,
      repeat: -1,
    });
    // A second boot pass keeps what the first one registered.
    registerEnemySpriteSheetAnimations(scene);
    expect(created).toHaveLength(ENEMY_SPRITE_SHEET_ASSETS.length * 4);
    expect(
      created.find((entry) => entry.key === "enemy_bruiser_attack_w"),
    ).toMatchObject({ frameRate: 10, repeat: 0 });
  });

  it("keeps facing animations that are already registered", () => {
    const { scene, created } = sceneWith(allSheetWidths());

    registerEnemySpriteSheetAnimations(scene);
    const firstPass = created.length;
    registerEnemySpriteSheetAnimations(scene);

    expect(firstPass).toBeGreaterThan(0);
    expect(created).toHaveLength(firstPass);
  });

  it("skips sheets the scene did not load", () => {
    const widths = allSheetWidths();
    delete widths.enemy_grunt_idle;
    const { scene, created } = sceneWith(widths);

    registerEnemySpriteSheetAnimations(scene);

    expect(
      created.some((entry) => entry.key.startsWith("enemy_grunt_idle")),
    ).toBe(false);
    expect(
      created.some((entry) => entry.key.startsWith("enemy_grunt_walk")),
    ).toBe(true);
  });
});

describe("playEnemyAnim", () => {
  const spritePlaying = () => {
    const played: string[] = [];
    const anims = {
      isPlaying: false,
      timeScale: 1,
      currentAnim: null as { key: string } | null,
    };
    const sprite = {
      scene: {
        anims: { exists: () => true, get: () => ({ duration: 1000 }) },
      },
      anims,
      play: (key: string) => {
        played.push(key);
        anims.isPlaying = true;
        anims.currentAnim = { key };
      },
    } as unknown as Phaser.GameObjects.Sprite;
    return { sprite, played, anims };
  };

  it("plays the asked clip for the facing", () => {
    const { sprite, played } = spritePlaying();

    playEnemyAnim(sprite, enemySpriteSheetFor("enemy_bruiser")!, "walk", "w");

    expect(played).toEqual(["enemy_bruiser_walk_w"]);
  });

  it("swaps east/west rows for packs whose sheet labels are reversed", () => {
    const ward = enemySpriteSheetFor("enemy_ward")!;
    expect(enemySheetAnimCardinal(ward, "e")).toBe("w");
    expect(enemySheetAnimCardinal(ward, "w")).toBe("e");
    expect(enemySheetAnimCardinal(ward, "s")).toBe("s");

    const { sprite, played } = spritePlaying();
    playEnemyAnim(sprite, ward, "attack", "e");
    expect(played).toEqual(["enemy_ward_attack_w"]);
  });

  it("keeps walking when the pack has no attack art", () => {
    const { sprite, played } = spritePlaying();

    playEnemyAnim(sprite, enemySpriteSheetFor("enemy_grunt")!, "attack", "e");

    expect(played).toEqual(["enemy_grunt_walk_e"]);
  });

  it("stretches the attack clip over the swing when a length is given", () => {
    const { sprite, anims } = spritePlaying();
    const bruiser = enemySpriteSheetFor("enemy_bruiser")!;

    playEnemyAnim(sprite, bruiser, "attack", "e", 1900);
    expect(anims.timeScale).toBeCloseTo(1000 / 1900);

    playEnemyAnim(sprite, bruiser, "walk", "e");
    expect(anims.timeScale).toBe(1);
  });

  it("holds a finished attack on its last frame instead of restarting it", () => {
    const { sprite, played, anims } = spritePlaying();
    const bruiser = enemySpriteSheetFor("enemy_bruiser")!;

    playEnemyAnim(sprite, bruiser, "attack", "e");
    anims.isPlaying = false; // the one-shot ran out during the swing
    playEnemyAnim(sprite, bruiser, "attack", "e");

    expect(played).toEqual(["enemy_bruiser_attack_e"]);
  });

  it("does nothing without a registered animation or a scene", () => {
    const play = () => {
      throw new Error("should not play");
    };
    const noAnim = {
      scene: { anims: { exists: () => false } },
      play,
    } as unknown as Phaser.GameObjects.Sprite;
    const noScene = { play } as unknown as Phaser.GameObjects.Sprite;
    const grunt = enemySpriteSheetFor("enemy_grunt")!;

    expect(() => playEnemyAnim(noAnim, grunt, "idle", "s")).not.toThrow();
    expect(() => playEnemyAnim(noScene, grunt, "idle", "s")).not.toThrow();
  });
});
