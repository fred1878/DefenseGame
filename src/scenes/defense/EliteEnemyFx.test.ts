import { describe, expect, it, vi } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { EnemyInstance } from "../../entities/Enemy";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  ELITE_SPRITE_SCALE,
  destroyEliteAura,
  hideEliteAura,
  syncEliteAura,
  syncEliteEnemyLook,
} from "./EliteEnemyFx";

function enemyStub(x = 10, y = 20) {
  return {
    sprite: { x, y, setDisplaySize: vi.fn() },
    eliteAura: null,
  } as unknown as EnemyInstance & {
    sprite: { x: number; y: number; setDisplaySize: ReturnType<typeof vi.fn> };
  };
}

describe("syncEliteEnemyLook", () => {
  it("sizes an elite up and gives it a pulsing aura", () => {
    const scene = fakeScene();
    const enemy = enemyStub(10, 20);
    const register = vi.fn();
    syncEliteEnemyLook(asScene(scene), enemy, true, 64, register);

    expect(enemy.sprite.setDisplaySize).toHaveBeenCalledWith(
      64 * ELITE_SPRITE_SCALE,
      64 * ELITE_SPRITE_SCALE,
    );
    const [aura] = scene.made("circle");
    expect(aura!.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.enemy - 0.5]);
    expect(aura!.last("setPosition")).toEqual([10, 20]);
    expect(register).toHaveBeenCalledWith(aura);
    const pulse = scene.tweenConfigs.at(-1)!;
    expect(pulse.targets).toBe(aura);
    expect(pulse.yoyo).toBe(true);
    expect(pulse.repeat).toBe(-1);
  });

  it("reuses the aura when a pooled shell spawns elite again", () => {
    const scene = fakeScene();
    const enemy = enemyStub();
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    syncEliteEnemyLook(asScene(scene), enemy, true, 80);
    expect(scene.made("circle")).toHaveLength(1);
    expect(enemy.sprite.setDisplaySize).toHaveBeenCalledTimes(2);
  });

  it("hides the aura when a recycled shell spawns as a normal enemy", () => {
    const scene = fakeScene();
    const enemy = enemyStub();
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    const aura = scene.made("circle")[0]!;
    scene.tweens.killTweensOf = vi.fn();

    syncEliteEnemyLook(asScene(scene), enemy, false, 64);
    expect(aura.visible).toBe(false);
    expect(enemy.sprite.setDisplaySize).toHaveBeenCalledTimes(1);
  });

  it("is harmless for a normal enemy that never had an aura", () => {
    const scene = fakeScene();
    const enemy = enemyStub();
    expect(() =>
      syncEliteEnemyLook(asScene(scene), enemy, false, 64),
    ).not.toThrow();
    expect(scene.created).toHaveLength(0);
  });
});

describe("syncEliteAura", () => {
  it("follows the sprite while visible", () => {
    const scene = fakeScene();
    const enemy = enemyStub(1, 2);
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    const aura = scene.made("circle")[0]!;

    enemy.sprite.x = 300;
    enemy.sprite.y = 400;
    syncEliteAura(enemy);
    expect(aura.last("setPosition")).toEqual([300, 400]);
  });

  it("skips hidden auras and enemies without one", () => {
    const scene = fakeScene();
    const enemy = enemyStub(1, 2);
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    const aura = scene.made("circle")[0]!;
    hideEliteAura(enemy);
    const before = aura.callsTo("setPosition").length;
    syncEliteAura(enemy);
    expect(aura.callsTo("setPosition")).toHaveLength(before);

    const plain = enemyStub();
    expect(() => syncEliteAura(plain)).not.toThrow();
  });
});

describe("destroyEliteAura", () => {
  it("destroys the aura, stops its pulse and clears the slot", () => {
    const scene = fakeScene();
    const enemy = enemyStub();
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    const aura = scene.made("circle")[0]!;

    destroyEliteAura(enemy);
    expect(scene.tweens.killTweensOf).toHaveBeenCalledWith(aura);
    expect(aura.destroyed).toBe(true);
    expect(enemy.eliteAura).toBeNull();
  });

  it("is a no-op for an enemy without an aura", () => {
    expect(() => destroyEliteAura(enemyStub())).not.toThrow();
  });
});
