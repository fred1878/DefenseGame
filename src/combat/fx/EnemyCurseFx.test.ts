import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { CURSE_ENEMY_TINT, EnemyCurseFxController } from "./EnemyCurseFx";

(Phaser as { BlendModes?: { ADD: number } }).BlendModes = { ADD: 1 };

const pvfxTextures: readonly string[] = PVFX_FX_ASSETS.map((a) => a.key);
function mockScene() {
  const sprites: Array<{
    destroy: ReturnType<typeof vi.fn>;
    setPosition: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    x?: number;
    y?: number;
    texture: string;
  }> = [];
  const scene = {
    textures: {
      exists: (key: string) => pvfxTextures.includes(key),
    },
    anims: {
      exists: (key: string) => Object.values(PVFX_ANIM).includes(key as never),
      generateFrameNumbers: vi.fn(() => []),
      create: vi.fn(),
    },
    add: {
      sprite: vi.fn((x: number, y: number, texture: string) => {
        const sprite: Record<string, unknown> = {
          destroy: vi.fn(),
          setPosition: vi.fn(),
          play: vi.fn(function (this: typeof sprite) {
            return this;
          }),
          x,
          y,
          texture,
        };
        const chain = (): typeof sprite => sprite;
        sprite.setDepth = chain;
        sprite.setBlendMode = chain;
        sprite.setAlpha = chain;
        sprite.setOrigin = chain;
        sprite.setDisplaySize = chain;
        sprite.setTint = chain;
        sprites.push(sprite as (typeof sprites)[number]);
        return sprite;
      }),
    },
  } as unknown as Phaser.Scene;
  return { scene, sprites };
}

describe("EnemyCurseFxController", () => {
  it("tints a cursed enemy and spawns shadow PVFX layers", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyCurseFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 5,
      y: 6,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };

    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(0);
    expect(enemySprite.setTint).not.toHaveBeenCalled();

    status.applyCurse("e1", 25, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).toHaveBeenCalledWith(CURSE_ENEMY_TINT);
    expect(sprites).toHaveLength(2);
    expect(sprites.some((s) => s.texture === PVFX_TEXTURE.shadowCast)).toBe(
      true,
    );
    expect(
      sprites.some((s) => s.texture === PVFX_TEXTURE.shadowBoltImpact),
    ).toBe(true);

    status.tick(5000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).toHaveBeenCalled();
    for (const sprite of sprites) expect(sprite.destroy).toHaveBeenCalled();
  });

  it("reset() destroys the shadow layers of cursed enemies", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyCurseFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyCurse("e1", 25, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(2);

    fx.reset();

    for (const sprite of sprites)
      expect(sprite.destroy).toHaveBeenCalledTimes(1);
    // A later tick starts fresh instead of reusing the destroyed layers.
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(4);
  });

  it("does not fight stun tint while stunned", () => {
    const { scene } = mockScene();
    const fx = new EnemyCurseFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyCurse("e1", 25, 4000);
    status.applyStun("e1", 800);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();
  });

  it("destroys live FX when the PVFX pack goes missing", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyCurseFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 1,
      y: 2,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyCurse("e1", 25, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(2);

    (scene.textures as { exists: (key: string) => boolean }).exists = () =>
      false;
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    for (const sprite of sprites) expect(sprite.destroy).toHaveBeenCalled();
  });

  it("draws nothing while a PVFX animation is still missing", () => {
    const { scene, sprites } = mockScene();
    (scene.anims as { exists: (key: string) => boolean }).exists = () => false;
    const fx = new EnemyCurseFxController(scene);
    const status = new EnemySpellStatusMap();
    status.applyCurse("e1", 25, 4000);
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(0);
  });

  it("resets when PVFX art is missing", () => {
    const { scene, sprites } = mockScene();
    const bareScene = {
      ...scene,
      textures: { exists: () => false },
    } as unknown as Phaser.Scene;
    const fx = new EnemyCurseFxController(bareScene);
    const status = new EnemySpellStatusMap();
    status.applyCurse("e1", 25, 4000);
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(sprites).toHaveLength(0);
  });
});
