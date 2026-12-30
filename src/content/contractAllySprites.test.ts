import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { playerClipPlacement } from "./playerSpriteSheets";
import {
  CONTRACT_ALLY_ANIM_CLIPS,
  CONTRACT_ALLY_DIRECTIONS,
  CONTRACT_ALLY_SHEET_CELL,
  CONTRACT_ALLY_SPRITE_IDS,
  CONTRACT_ALLY_SPRITE_SHEET_ASSETS,
  contractAllyAnimClip,
  contractAllyAnimKey,
  contractAllyClipDurationMs,
  contractAllyClipFrameCount,
  contractAllyClipTexture,
  contractAllyDisplaySize,
  contractAllyHasSheet,
  contractAllyOctant,
  contractAllyOriginY,
  contractAllySpawnTexture,
  playContractAllyAnim,
  registerContractAllySpriteSheetAnimations,
} from "./contractAllySprites";

type CreatedAnim = {
  key: string;
  frames: { texture: string; start: number; end: number };
  frameRate: number;
  repeat: number;
};

function sceneWith(widths: Record<string, number>): {
  scene: Phaser.Scene;
  created: CreatedAnim[];
} {
  const created: CreatedAnim[] = [];
  const anims = new Set<string>();
  const scene = {
    textures: {
      exists: (key: string) => key in widths,
      get: (key: string) => ({
        getSourceImage: () => ({ width: widths[key] ?? 0 }),
      }),
    },
    anims: {
      exists: (key: string) => anims.has(key),
      create: (cfg: CreatedAnim) => {
        anims.add(cfg.key);
        created.push(cfg);
        return cfg;
      },
      generateFrameNumbers: (
        texture: string,
        range: { start: number; end: number },
      ) => ({ texture, start: range.start, end: range.end }),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, created };
}

function allSheetWidths(
  columns: Record<string, number> = {},
): Record<string, number> {
  const widths: Record<string, number> = {};
  for (const asset of CONTRACT_ALLY_SPRITE_SHEET_ASSETS) {
    const frames = columns[asset.key] ?? (asset.clip === "idle" ? 4 : 8);
    widths[asset.key] = frames * CONTRACT_ALLY_SHEET_CELL;
  }
  return widths;
}

describe("contractAllySprites", () => {
  it("lists one packed sheet per ally and clip", () => {
    expect(CONTRACT_ALLY_SPRITE_SHEET_ASSETS).toHaveLength(
      CONTRACT_ALLY_SPRITE_IDS.length * CONTRACT_ALLY_ANIM_CLIPS.length,
    );
    expect(contractAllyHasSheet("militia-captain")).toBe(true);
    expect(contractAllyHasSheet("zombie")).toBe(false);
    expect(contractAllyClipTexture("snare-setter", "attack")).toBe(
      "contract_ally_snare_setter_attack",
    );
    expect(
      CONTRACT_ALLY_SPRITE_SHEET_ASSETS.find(
        (asset) => asset.key === "contract_ally_snare_setter_attack",
      )?.file,
    ).toBe("sprites/allies/snare-setter/snare-setter-attack_8dir.png");
  });

  it("falls back to the combat template until the idle sheet is loaded", () => {
    expect(contractAllySpawnTexture("militia-captain", "enemy_bruiser")).toBe(
      "enemy_bruiser",
    );
    expect(
      contractAllySpawnTexture("militia-captain", "enemy_bruiser", true),
    ).toBe("contract_ally_militia_captain_idle");
    expect(contractAllySpawnTexture("zombie", "enemy_bruiser", true)).toBe(
      "enemy_bruiser",
    );
  });

  it("matches the hero idle south cell size and foot line", () => {
    const hero = playerClipPlacement("idle", "s");
    expect(contractAllyDisplaySize()).toBe(hero.displayPx);
    expect(contractAllyOriginY()).toBeCloseTo(
      80 / CONTRACT_ALLY_SHEET_CELL - 30 / hero.displayPx,
      10,
    );
  });

  it("maps facing angles onto octants, including wrap", () => {
    expect(contractAllyOctant(0)).toBe("e");
    expect(contractAllyOctant(Math.PI / 2)).toBe("s");
    expect(contractAllyOctant(Math.PI)).toBe("w");
    expect(contractAllyOctant(-Math.PI / 2)).toBe("n");
    expect(contractAllyOctant(Math.PI * 2)).toBe("e");
    expect(contractAllyOctant(Math.PI / 4)).toBe("se");
    expect(contractAllyOctant((-3 * Math.PI) / 4)).toBe("nw");
  });

  it("selects attack, walk, or idle from phase, support action, and movement", () => {
    expect(
      contractAllyAnimClip({
        phase: "windup",
        supportActionMs: 0,
        moving: true,
      }),
    ).toBe("attack");
    expect(
      contractAllyAnimClip({
        phase: "idle",
        supportActionMs: 120,
        moving: true,
      }),
    ).toBe("attack");
    expect(
      contractAllyAnimClip({
        phase: "idle",
        supportActionMs: 0,
        moving: true,
      }),
    ).toBe("walk");
    expect(
      contractAllyAnimClip({
        phase: "idle",
        supportActionMs: 0,
        moving: false,
      }),
    ).toBe("idle");
  });

  it("reads frame counts from the loaded sheet width", () => {
    const idle = contractAllyClipTexture("chapel-medic", "idle");
    const attack = contractAllyClipTexture("snare-setter", "attack");
    const { scene } = sceneWith({
      [idle]: 5 * CONTRACT_ALLY_SHEET_CELL,
      [attack]: 8 * CONTRACT_ALLY_SHEET_CELL,
    });
    expect(contractAllyClipFrameCount(scene, "chapel-medic", "idle")).toBe(5);
    expect(contractAllyClipFrameCount(scene, "snare-setter", "attack")).toBe(8);
    expect(contractAllyClipFrameCount(scene, "squire", "walk")).toBe(0);
    expect(contractAllyClipDurationMs(scene, "snare-setter", "attack")).toBe(
      800,
    );
    expect(contractAllyClipDurationMs(scene, "squire", "walk")).toBe(0);
  });

  it("returns zero frames when the texture has no width", () => {
    const key = contractAllyClipTexture("squire", "idle");
    const scene = {
      textures: {
        exists: () => true,
        get: () => ({ getSourceImage: () => ({}) }),
      },
    } as unknown as Phaser.Scene;
    expect(contractAllyClipFrameCount(scene, "squire", "idle")).toBe(0);
    expect(key).toContain("squire");
  });
});

describe("registerContractAllySpriteSheetAnimations", () => {
  it("registers eight facings from the measured column count", () => {
    const { scene, created } = sceneWith(allSheetWidths());

    registerContractAllySpriteSheetAnimations(scene);

    expect(created).toHaveLength(
      CONTRACT_ALLY_SPRITE_IDS.length * CONTRACT_ALLY_ANIM_CLIPS.length * 8,
    );
    expect(
      created.find(
        (entry) =>
          entry.key === contractAllyAnimKey("militia-captain", "idle", "se"),
      ),
    ).toMatchObject({
      frames: {
        texture: "contract_ally_militia_captain_idle",
        start: 4,
        end: 7,
      },
      repeat: -1,
    });
    expect(
      created.find(
        (entry) =>
          entry.key === contractAllyAnimKey("snare-setter", "attack", "sw"),
      ),
    ).toMatchObject({
      frames: {
        texture: "contract_ally_snare_setter_attack",
        start: 7 * 8,
        end: 7 * 8 + 7,
      },
      frameRate: 10,
      repeat: 0,
    });
    expect(CONTRACT_ALLY_DIRECTIONS).toHaveLength(8);
  });

  it("picks up a replacement sheet with a different frame count", () => {
    const idle = contractAllyClipTexture("squire", "idle");
    const { scene, created } = sceneWith({
      [idle]: 6 * CONTRACT_ALLY_SHEET_CELL,
    });

    registerContractAllySpriteSheetAnimations(scene);

    expect(
      created.find(
        (entry) => entry.key === contractAllyAnimKey("squire", "idle", "s"),
      ),
    ).toMatchObject({
      frames: { texture: idle, start: 0, end: 5 },
    });
    expect(created.some((entry) => entry.key.includes("squire_walk"))).toBe(
      false,
    );
  });

  it("skips sheets the scene did not load and does not re-register", () => {
    const { scene, created } = sceneWith(allSheetWidths());
    registerContractAllySpriteSheetAnimations(scene);
    const first = created.length;
    registerContractAllySpriteSheetAnimations(scene);
    expect(created).toHaveLength(first);

    const empty = sceneWith({});
    registerContractAllySpriteSheetAnimations(empty.scene);
    expect(empty.created).toHaveLength(0);
  });
});

describe("playContractAllyAnim", () => {
  it("plays the facing clip when the animation exists", () => {
    const played: unknown[] = [];
    const sprite = {
      scene: {
        anims: {
          exists: (key: string) =>
            key === contractAllyAnimKey("chapel-medic", "walk", "nw"),
        },
      },
      anims: { timeScale: 0 },
      play: (key: string, ignore: boolean) => {
        played.push([key, ignore]);
      },
    };
    expect(
      playContractAllyAnim(sprite as never, "chapel-medic", "walk", "nw"),
    ).toBe(true);
    expect(played).toEqual([
      [contractAllyAnimKey("chapel-medic", "walk", "nw"), true],
    ]);
    expect(sprite.anims.timeScale).toBe(1);
    expect(
      playContractAllyAnim(sprite as never, "chapel-medic", "idle", "s"),
    ).toBe(false);
  });

  it("returns false when the sprite has no scene animations", () => {
    expect(playContractAllyAnim({} as never, "squire", "idle", "s")).toBe(
      false,
    );
  });

  it("plays even when the sprite has no anims state to retime", () => {
    const played: string[] = [];
    const sprite = {
      scene: {
        anims: {
          exists: (key: string) =>
            key === contractAllyAnimKey("squire", "idle", "s"),
        },
      },
      play: (key: string) => {
        played.push(key);
      },
    };
    expect(playContractAllyAnim(sprite as never, "squire", "idle", "s")).toBe(
      true,
    );
    expect(played).toEqual([contractAllyAnimKey("squire", "idle", "s")]);
  });
});
