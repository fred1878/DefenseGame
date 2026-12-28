import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  assertBurnStatusFxReady,
  BURN_STATUS_FX_ASSETS,
  registerBurnStatusFxAnimations,
} from "./burnStatusFxAssets";
import {
  enemySpriteSheetFor,
  playEnemyAnim,
  registerEnemySpriteSheetAnimations,
} from "./enemySpriteSheets";
import {
  assertFireBlastFxReady,
  FIRE_BLAST_FX_ANIM,
  FIRE_BLAST_FX_TEXTURE,
} from "./fireBlastFxAssets";
import {
  assertFrostNovaFxReady,
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_TEXTURE,
} from "./frostNovaFxAssets";
import {
  ensureMeleeFxAnimation,
  enemyMeleeFxSpec,
  MELEE_FX_ASSETS,
} from "./meleeFxAssets";
import {
  PLAYER_ANIM_CLIPS,
  PLAYER_ANIM_SPEC,
  PLAYER_SHEET_CELL_BY_CLIP,
  playPlayerAnim,
  playerClipTexture,
  registerPlayerSpriteSheetAnimations,
} from "./playerSpriteSheets";
import {
  defaultPageName,
  spellBarFromPages,
  spellBarPages,
} from "./spellBarPages";
import { getSpellCatalog } from "./spells";
import { wallConnectTexture } from "./structureAssets";

const first = getSpellCatalog()[0]!.id;

describe("spellBarPages branch closure", () => {
  it("falls back to a numbered page name for a negative index", () => {
    expect(defaultPageName(-1)).toBe("Page 0");
  });

  it("drops a non-string slot id", () => {
    const state = spellBarPages({
      pages: [
        { name: "x", slots: [123 as never, first], autoCastSpellIds: [] },
      ],
    });
    expect(state.pages[0]!.slots[0]).toBe("");
    expect(state.pages[0]!.slots[1]).toBe(first);
  });

  it("uses the default name for a blank stored page name", () => {
    const state = spellBarPages({
      pages: [{ name: "   ", slots: [], autoCastSpellIds: [] }],
    });
    expect(state.pages[0]!.name).toBe("Ember");
  });

  it("falls back to the first page when activePage is out of range", () => {
    const bar = spellBarFromPages({
      pages: [{ name: "x", slots: [first], autoCastSpellIds: [] }],
      activePage: 5,
    });
    expect(bar.slots[0]).toBe(first);
    expect(bar.activePage).toBe(5);
  });
});

describe("structureAssets branch closure", () => {
  it("treats a non-finite link mask as no links", () => {
    expect(wallConnectTexture("wall", 1, Number.NaN)).toBeNull();
    expect(wallConnectTexture("wall", 2, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("playerSpriteSheets branch closure", () => {
  it("plays a clip on a sprite without an anims component", () => {
    const play = vi.fn();
    const sprite = {
      scene: { anims: { exists: () => true } },
      play,
    } as unknown as Phaser.GameObjects.Sprite;

    expect(playPlayerAnim(sprite, "idle", "s")).toBe(true);
    expect(play).toHaveBeenCalledWith("player_idle_s", true);
  });

  it("keeps already registered player animations", () => {
    const widths = Object.fromEntries(
      PLAYER_ANIM_CLIPS.map((clip) => [
        playerClipTexture(clip),
        PLAYER_SHEET_CELL_BY_CLIP[clip] * PLAYER_ANIM_SPEC[clip].frames,
      ]),
    );
    const created: string[] = [];
    const scene = {
      textures: {
        exists: (key: string) => key in widths,
        get: (key: string) => ({
          getSourceImage: () => ({ width: widths[key] }),
        }),
      },
      anims: {
        exists: (key: string) => created.includes(key),
        create: (cfg: { key: string }) => {
          created.push(cfg.key);
        },
        generateFrameNumbers: () => ({}),
      },
    } as unknown as Phaser.Scene;

    registerPlayerSpriteSheetAnimations(scene);
    const firstPass = created.length;
    registerPlayerSpriteSheetAnimations(scene);

    expect(firstPass).toBe(PLAYER_ANIM_CLIPS.length * 8);
    expect(created).toHaveLength(firstPass);
  });
});

describe("meleeFxAssets branch closure", () => {
  it("returns no spec when the clip's asset is missing", () => {
    const assets = MELEE_FX_ASSETS as unknown as Array<{ key: string }>;
    const index = assets.findIndex((asset) => asset.key === "fx_melee_grunt");
    const [removed] = assets.splice(index, 1);
    try {
      expect(enemyMeleeFxSpec("grunt")).toBeUndefined();
    } finally {
      assets.splice(index, 0, removed!);
    }
  });

  it("returns false for an unknown clip id", () => {
    const scene = { anims: { exists: () => false } } as unknown as Phaser.Scene;
    expect(ensureMeleeFxAnimation(scene, "missing_clip" as never)).toBe(false);
  });
});

describe("burnStatusFxAssets branch closure", () => {
  it("skips packed frame creation when the texture lookup is empty", () => {
    const scene = fakeScene({
      textures: BURN_STATUS_FX_ASSETS.map((asset) => asset.key),
    });
    (scene.textures as unknown as { get: () => undefined }).get = () =>
      undefined;

    expect(() => registerBurnStatusFxAnimations(asScene(scene))).not.toThrow();
  });

  it("treats an undefined anims.exists result as missing", () => {
    const scene = fakeScene({
      textures: BURN_STATUS_FX_ASSETS.map((asset) => asset.key),
    });
    (scene.anims as unknown as { exists: () => undefined }).exists = () =>
      undefined;

    expect(() => assertBurnStatusFxReady(asScene(scene), "test")).toThrow(
      /missing anims/,
    );
  });
});

describe("fire and frost pack readiness branch closure", () => {
  it("reports a missing fire blast anim when exists returns undefined", () => {
    const scene = fakeScene();
    (scene.anims as unknown as { exists: () => undefined }).exists = () =>
      undefined;
    expect(() => assertFireBlastFxReady(asScene(scene), "test")).toThrow(
      new RegExp(FIRE_BLAST_FX_TEXTURE.burst),
    );
  });

  it("does not throw when fire blast pack is ready", () => {
    const scene = fakeScene({
      textures: [FIRE_BLAST_FX_TEXTURE.burst],
      anims: [FIRE_BLAST_FX_ANIM.burst],
    });
    expect(() => assertFireBlastFxReady(asScene(scene), "test")).not.toThrow();
  });

  it("reports a missing frost nova anim when exists returns undefined", () => {
    const scene = fakeScene();
    (scene.anims as unknown as { exists: () => undefined }).exists = () =>
      undefined;
    expect(() => assertFrostNovaFxReady(asScene(scene), "test")).toThrow(
      new RegExp(FROST_NOVA_FX_TEXTURE.burst),
    );
  });

  it("does not throw when frost nova pack is ready", () => {
    const scene = fakeScene({
      textures: [FROST_NOVA_FX_TEXTURE.burst],
      anims: [FROST_NOVA_FX_ANIM.burst],
    });
    expect(() => assertFrostNovaFxReady(asScene(scene), "test")).not.toThrow();
  });
});

describe("enemySpriteSheets branch closure", () => {
  it("skips a clip whose frame rate is absent", () => {
    const sheet = {
      id: "test_no_attack",
      cell: 64,
      displaySize: 100,
      clips: { idle: 8, walk: 10 },
    };
    const scene = {
      textures: {
        exists: (key: string) => key.startsWith("enemy_test_no_attack_"),
        get: () => ({ getSourceImage: () => ({ width: 256 }) }),
      },
      anims: {
        exists: () => false,
        create: vi.fn(),
        generateFrameNumbers: () => ({}),
      },
    } as unknown as Phaser.Scene;

    registerEnemySpriteSheetAnimations(scene, [sheet] as never);

    expect(scene.anims.create).toHaveBeenCalledTimes(8);
  });

  it("plays a swing at rate 1 when the clip duration is absent", () => {
    const anims = {
      isPlaying: false,
      currentAnim: null as { key: string } | null,
      timeScale: 1,
    };
    const play = vi.fn();
    const sprite = {
      scene: { anims: { exists: () => true, get: () => undefined } },
      anims,
      play,
    } as unknown as Phaser.GameObjects.Sprite;

    playEnemyAnim(
      sprite,
      enemySpriteSheetFor("enemy_bruiser")!,
      "attack",
      "e",
      { windupMs: 100, activeMs: 50, recoveryMs: 100 },
    );

    expect(anims.timeScale).toBe(1);
    expect(play).toHaveBeenCalled();
  });
});
