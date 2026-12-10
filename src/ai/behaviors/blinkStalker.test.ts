import { describe, expect, it, vi } from "vitest";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { EnemyInstance } from "../../entities/Enemy";
import type { NavGrid } from "../../pathfinding/grid";
import type { EnemyBehaviorContext } from "./types";
import {
  blinkLandingPoint,
  blinkStalkerBehavior,
  shouldStartBlink,
} from "./blinkStalker";
import type { EnemyBlinkCombat } from "../../core/enemyTuning";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  PVFX_FX_ASSETS,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";

const BLINK: EnemyBlinkCombat = {
  blinkMinRangeWu: 100,
  blinkMaxRangeWu: 300,
  blinkWindupMs: 200,
  blinkCooldownMs: 2000,
  blinkLandingRangeWu: 40,
};

function stalker(): EnemyInstance {
  const enemy = mockEnemyInstance({ behavior: "rangedHybrid" });
  enemy.combatTuning = { ...enemy.combatTuning, blink: BLINK };
  (enemy as { rangedHybrid?: unknown }).rangedHybrid = {
    mode: "melee",
    meleeSwings: 0,
    shotFired: false,
    prevPhase: "idle",
  };
  return enemy;
}

describe("shouldStartBlink", () => {
  const base = {
    cooldownMs: 0,
    mode: "melee" as const,
    distWu: 200,
    minWu: 100,
    maxWu: 300,
    hasLos: true,
  };

  it("allows a blink in range with line of sight", () => {
    expect(shouldStartBlink(base)).toBe(true);
  });

  it("refuses a cooldown, a retreat, a short or far range, or no sight", () => {
    expect(shouldStartBlink({ ...base, cooldownMs: 1 })).toBe(false);
    expect(shouldStartBlink({ ...base, mode: "retreat" })).toBe(false);
    expect(shouldStartBlink({ ...base, distWu: 50 })).toBe(false);
    expect(shouldStartBlink({ ...base, distWu: 400 })).toBe(false);
    expect(shouldStartBlink({ ...base, hasLos: false })).toBe(false);
  });
});

describe("blinkLandingPoint", () => {
  it("lands the landing gap short of the player", () => {
    const enemy = stalker();
    const p = blinkLandingPoint(enemy, 200, 0);
    // worldUnit is 1:1 without a registry scale, so 40 WU = 40 px.
    expect(p!.x).toBeCloseTo(160);
    expect(p!.y).toBeCloseTo(0);
  });

  it("has no landing spot without a blink kit or at zero distance", () => {
    const plain = stalker();
    delete (plain.combatTuning as { blink?: unknown }).blink;
    expect(blinkLandingPoint(plain, 200, 0)).toBeUndefined();
    expect(blinkLandingPoint(stalker(), 0, 0)).toBeUndefined();
  });
});

function openGrid(): NavGrid {
  return {
    cellSize: 16,
    cols: 40,
    rows: 40,
    minX: 0,
    minY: 0,
    blocked: new Uint8Array(40 * 40),
    solidBlocked: new Uint8Array(40 * 40),
    clearancePx: 0,
  };
}

describe("blinkStalkerBehavior", () => {
  it("starts a windup when the player is in blink range with sight", () => {
    const enemy = stalker();
    enemy.sprite = {
      x: 0,
      y: 0,
      setPosition: vi.fn(),
      setVelocity: vi.fn(),
      body: { reset: vi.fn() },
      scene: {
        registry: { get: () => undefined },
        textures: { exists: () => false },
      },
    } as unknown as EnemyInstance["sprite"];
    const ctx = {
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 200,
      playerY: 0,
      deltaMs: 16,
    } as unknown as EnemyBehaviorContext;

    const result = blinkStalkerBehavior(ctx);

    expect(result).toMatchObject({ targetKind: "player" });
    expect(enemy.behaviorExtra.blinkWindupMs).toBe(BLINK.blinkWindupMs);
    expect(enemy.behaviorExtra.blinkCooldownMs).toBe(BLINK.blinkCooldownMs);
    expect(enemy.sprite.setVelocity).toHaveBeenLastCalledWith(0, 0);
  });

  it("counts a running cooldown down while the stalker chases", () => {
    const enemy = stalker();
    enemy.sprite = {
      x: 0,
      y: 0,
      setPosition: vi.fn(),
      setVelocity: vi.fn(),
      body: { reset: vi.fn() },
      scene: {
        registry: { get: () => undefined },
        textures: { exists: () => false },
        anims: { exists: () => false },
      },
    } as unknown as EnemyInstance["sprite"];
    enemy.behaviorExtra.blinkCooldownMs = 100;
    const ctx = {
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 2000,
      playerY: 0,
      deltaMs: 16,
    } as unknown as EnemyBehaviorContext;

    blinkStalkerBehavior(ctx);

    expect(enemy.behaviorExtra.blinkCooldownMs).toBe(84);
    expect(enemy.behaviorExtra.blinkWindupMs).toBe(0);
  });

  it("stands still for the windup, then lands short of the player", () => {
    const enemy = stalker();
    enemy.sprite = {
      x: 0,
      y: 0,
      setPosition: vi.fn(),
      setVelocity: vi.fn(),
      body: { reset: vi.fn() },
      scene: {
        registry: { get: () => undefined },
        textures: { exists: () => false },
        anims: { exists: () => false },
      },
    } as unknown as EnemyInstance["sprite"];
    enemy.behaviorExtra.blinkWindupMs = 50;
    const ctx = {
      enemy,
      nav: enemy.nav,
      grid: {} as NavGrid,
      playerX: 300,
      playerY: 0,
      deltaMs: 100,
    } as unknown as EnemyBehaviorContext;

    const result = blinkStalkerBehavior(ctx);

    expect(result).toMatchObject({ targetKind: "player" });
    expect(enemy.behaviorExtra.blinkWindupMs).toBe(0);
    expect(enemy.sprite.setPosition).toHaveBeenCalledWith(260, 0);
    expect(enemy.combat.facing).toBeCloseTo(0);
  });

  it("plays the blink-out and blink-in PVFX when the pack is loaded", () => {
    const enemy = stalker();
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: [PVFX_ANIM.blinkOut, PVFX_ANIM.blinkDash],
    });
    enemy.sprite = {
      x: 0,
      y: 0,
      setPosition: vi.fn(),
      setVelocity: vi.fn(),
      body: { reset: vi.fn() },
      scene: asScene(scene),
    } as unknown as EnemyInstance["sprite"];
    enemy.behaviorExtra.blinkWindupMs = 50;
    const ctx = {
      enemy,
      nav: enemy.nav,
      grid: {} as NavGrid,
      playerX: 300,
      playerY: 0,
      deltaMs: 100,
    } as unknown as EnemyBehaviorContext;

    blinkStalkerBehavior(ctx);

    expect(enemy.sprite.setPosition).toHaveBeenCalledWith(260, 0);
    const fx = scene.made("sprite");
    expect(fx.map((s) => s.args)).toEqual([
      [0, 0, PVFX_TEXTURE.blinkOut],
      [260, 0, PVFX_TEXTURE.blinkDash],
    ]);
  });

  it("does not teleport when the player stands on the stalker", () => {
    const enemy = stalker();
    enemy.sprite = {
      x: 0,
      y: 0,
      setPosition: vi.fn(),
      setVelocity: vi.fn(),
      body: { reset: vi.fn() },
      scene: {
        registry: { get: () => undefined },
        textures: { exists: () => false },
        anims: { exists: () => false },
      },
    } as unknown as EnemyInstance["sprite"];
    enemy.behaviorExtra.blinkWindupMs = 50;
    const ctx = {
      enemy,
      nav: enemy.nav,
      grid: {} as NavGrid,
      playerX: 0,
      playerY: 0,
      deltaMs: 100,
    } as unknown as EnemyBehaviorContext;

    blinkStalkerBehavior(ctx);

    expect(enemy.behaviorExtra.blinkWindupMs).toBe(0);
    expect(enemy.sprite.setPosition).not.toHaveBeenCalled();
  });
});
