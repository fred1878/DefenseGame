import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { BRITTLE_ENEMY_TINT, EnemyBrittleFxController } from "./EnemyBrittleFx";

(Phaser as { BlendModes?: { ADD: number } }).BlendModes = { ADD: 1 };

const pvfxTextures: readonly string[] = PVFX_FX_ASSETS.map((a) => a.key);
function mockScene() {
  const sprites: Array<{
    destroy: ReturnType<typeof vi.fn>;
    setPosition: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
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
        sprites.push(sprite as (typeof sprites)[number]);
        return sprite;
      }),
    },
  } as unknown as Phaser.Scene;
  return { scene, sprites };
}

describe("EnemyBrittleFxController", () => {
  it("tints a brittle enemy and spawns the frost shell loop", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyBrittleFxController(scene);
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

    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).toHaveBeenCalledWith(BRITTLE_ENEMY_TINT);
    expect(sprites).toHaveLength(1);
    expect(sprites[0]?.texture).toBe(PVFX_TEXTURE.frostArmor);

    status.tick(5000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).toHaveBeenCalled();
    expect(sprites[0]?.destroy).toHaveBeenCalled();
  });

  it("reset() destroys brittle shell sprites", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyBrittleFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    fx.reset();
    expect(sprites[0]?.destroy).toHaveBeenCalledTimes(1);
  });

  it("does not fight stun or curse tints", () => {
    const { scene } = mockScene();
    const fx = new EnemyBrittleFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 4000);
    status.applyStun("e1", 800);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();

    status.tick(1000);
    status.applyBrittle("e1", 10, 4000);
    status.applyCurse("e1", 20, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();
  });

  it("resets when PVFX art is missing", () => {
    const { scene, sprites } = mockScene();
    const bareScene = {
      ...scene,
      textures: { exists: () => false },
    } as unknown as Phaser.Scene;
    const fx = new EnemyBrittleFxController(bareScene);
    const status = new EnemySpellStatusMap();
    status.applyBrittle("e1", 10, 4000);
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
});
