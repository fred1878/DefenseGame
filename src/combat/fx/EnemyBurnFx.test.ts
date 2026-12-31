import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  BURN_STATUS_FX_ANIM,
  BURN_STATUS_FX_ASSETS,
} from "../../content/burnStatusFxAssets";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { EnemyBurnFxController } from "./EnemyBurnFx";

(Phaser as { BlendModes?: { ADD: number } }).BlendModes = { ADD: 1 };

function mockScene() {
  const sprites: Array<{
    destroy: ReturnType<typeof vi.fn>;
    setPosition: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    x?: number;
    y?: number;
  }> = [];
  const scene = {
    registry: { get: () => undefined },
    time: { now: 0 },
    textures: {
      exists: (key: string) =>
        BURN_STATUS_FX_ASSETS.some((entry) => entry.key === key),
    },
    anims: {
      exists: (key: string) =>
        Object.values(BURN_STATUS_FX_ANIM).includes(key as never),
    },
    add: {
      sprite: vi.fn((x: number, y: number) => {
        const sprite: Record<string, unknown> = {
          destroy: vi.fn(),
          setPosition: vi.fn(),
          play: vi.fn(function (this: typeof sprite) {
            return this;
          }),
          x,
          y,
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

describe("EnemyBurnFxController", () => {
  it("spawns layered flames while burning and destroys them when burn ends", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyBurnFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemy = {
      id: "e1",
      sprite: { x: 10, y: 20, active: true } as Phaser.Physics.Arcade.Sprite,
    };

    fx.tick([enemy], status);
    expect(sprites).toHaveLength(0);

    status.applyDot("e1", 4, 2000, "fire");
    fx.tick([enemy], status);
    expect(sprites).toHaveLength(5);
    const spawnPositions = sprites.map((s) => [s.x, s.y]);
    const unique = new Set(spawnPositions.map((p) => p.join(",")));
    expect(unique.size).toBeGreaterThan(1);

    status.tick(2500, () => {});
    fx.tick([enemy], status);
    for (const sprite of sprites) expect(sprite.destroy).toHaveBeenCalled();
  });

  it("destroys active burn layers on reset", () => {
    const { scene, sprites } = mockScene();
    const fx = new EnemyBurnFxController(scene);
    const status = new EnemySpellStatusMap();
    const enemy = {
      id: "e1",
      sprite: { x: 10, y: 20, active: true } as Phaser.Physics.Arcade.Sprite,
    };
    status.applyDot("e1", 4, 2000, "fire");
    fx.tick([enemy], status);
    expect(sprites).toHaveLength(5);

    fx.reset();
    for (const sprite of sprites) expect(sprite.destroy).toHaveBeenCalled();
  });

  it("throws when burn starts but art is missing", () => {
    const scene = {
      registry: { get: () => undefined },
      textures: { exists: () => false },
      anims: { exists: () => false },
      add: { sprite: vi.fn() },
    } as unknown as Phaser.Scene;
    const fx = new EnemyBurnFxController(scene);
    const status = new EnemySpellStatusMap();
    status.applyDot("e1", 4, 2000, "fire");
    expect(() =>
      fx.tick(
        [
          {
            id: "e1",
            sprite: {
              x: 0,
              y: 0,
              active: true,
            } as Phaser.Physics.Arcade.Sprite,
          },
        ],
        status,
      ),
    ).toThrow(/Burn status FX not ready/);
  });
});
