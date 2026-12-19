import { describe, expect, it, vi } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import type { ResolvedEnemyCombat } from "../../core/enemyTuning";
import { showFlashHealPulseFx } from "../../combat/fx/SpellFlashHealFx";
import { applyEnemySupport } from "./enemySupportTick";

vi.mock("../../combat/fx/SpellFlashHealFx", () => ({
  showFlashHealPulseFx: vi.fn(),
}));

type SupportKits = Pick<ResolvedEnemyCombat, "aura" | "heal">;

const scene = { registry: { get: () => undefined } } as never;

function body(
  x: number,
  y: number,
  kits: SupportKits = {},
  hp = 100,
  maxHp = 100,
) {
  return {
    sprite: { x, y },
    damageable: { hp, maxHp, alive: true },
    behaviorExtra: { healCooldownMs: 0 },
    combatTuning: kits,
    auraSpeedMul: 1,
  } as unknown as EnemyInstance;
}

describe("applyEnemySupport", () => {
  it("buffs other enemies inside the herald radius only", () => {
    const herald = body(0, 0, { aura: { radiusWu: 100, speedMul: 1.2 } });
    const near = body(50, 0);
    const far = body(200, 0);

    applyEnemySupport([herald, near, far], scene, 16);

    expect(near.auraSpeedMul).toBe(1.2);
    expect(far.auraSpeedMul).toBe(1);
    expect(herald.auraSpeedMul).toBe(1);
  });

  it("keeps the strongest aura and drops it when the herald leaves play", () => {
    const fast = body(0, 0, { aura: { radiusWu: 120, speedMul: 1.3 } });
    const slow = body(10, 0, { aura: { radiusWu: 120, speedMul: 1.1 } });
    const ally = body(20, 0);

    applyEnemySupport([fast, slow, ally], scene, 16);
    expect(ally.auraSpeedMul).toBe(1.3);

    fast.damageable.alive = false;
    applyEnemySupport([fast, slow, ally], scene, 16);
    expect(ally.auraSpeedMul).toBe(1.1);
  });

  it("heals the lowest-HP ally in range and starts the cooldown", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 20, cooldownMs: 1000 },
    });
    const hurt = body(30, 0, {}, 40, 100);
    const worse = body(40, 0, {}, 10, 100);
    const full = body(10, 0, {}, 100, 100);

    applyEnemySupport([shaman, hurt, worse, full], scene, 16);

    expect(worse.damageable.hp).toBe(30);
    expect(hurt.damageable.hp).toBe(40);
    expect(full.damageable.hp).toBe(100);
    expect(shaman.behaviorExtra.healCooldownMs).toBe(1000);
    // The pulse lands on the body that was healed, not on the shaman.
    expect(showFlashHealPulseFx).toHaveBeenCalledWith(
      scene,
      worse.sprite.x,
      worse.sprite.y,
      undefined,
    );
    expect(showFlashHealPulseFx).toHaveBeenCalledTimes(1);
  });

  it("keeps the most wounded ally when a healthier one follows", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 10, cooldownMs: 1000 },
    });
    const worse = body(20, 0, {}, 30, 100);
    const better = body(30, 0, {}, 80, 100);

    vi.mocked(showFlashHealPulseFx).mockClear();
    applyEnemySupport([shaman, worse, better], scene, 16);

    // The later ally is higher than the running lowest ratio, so it is skipped.
    expect(worse.damageable.hp).toBe(40);
    expect(better.damageable.hp).toBe(80);
    expect(showFlashHealPulseFx).toHaveBeenCalledWith(scene, 20, 0, undefined);
  });

  it("waits for the cooldown and never tops past max HP", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 50, cooldownMs: 1000 },
    });
    const hurt = body(30, 0, {}, 80, 100);

    applyEnemySupport([shaman, hurt], scene, 16);
    expect(hurt.damageable.hp).toBe(100);
    expect(shaman.behaviorExtra.healCooldownMs).toBe(1000);

    hurt.damageable.hp = 10;
    vi.mocked(showFlashHealPulseFx).mockClear();
    applyEnemySupport([shaman, hurt], scene, 500);
    expect(hurt.damageable.hp).toBe(10);
    expect(showFlashHealPulseFx).not.toHaveBeenCalled();

    applyEnemySupport([shaman, hurt], scene, 600);
    expect(hurt.damageable.hp).toBe(60);
    expect(showFlashHealPulseFx).toHaveBeenCalledTimes(1);
  });

  it("holds the pulse ready while every ally is at full HP", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 20, cooldownMs: 1000 },
    });
    const full = body(30, 0, {}, 100, 100);

    vi.mocked(showFlashHealPulseFx).mockClear();
    applyEnemySupport([shaman, full], scene, 16);
    expect(shaman.behaviorExtra.healCooldownMs).toBe(0);
    expect(showFlashHealPulseFx).not.toHaveBeenCalled();

    full.damageable.hp = 50;
    applyEnemySupport([shaman, full], scene, 16);
    expect(full.damageable.hp).toBe(70);
    expect(showFlashHealPulseFx).toHaveBeenCalledTimes(1);
  });

  it("skips a wounded ally outside the heal radius", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 20, cooldownMs: 1000 },
    });
    const far = body(5000, 0, {}, 50, 100);

    vi.mocked(showFlashHealPulseFx).mockClear();
    applyEnemySupport([shaman, far], scene, 16);

    expect(far.damageable.hp).toBe(50);
    expect(shaman.behaviorExtra.healCooldownMs).toBe(0);
    expect(showFlashHealPulseFx).not.toHaveBeenCalled();
  });

  it("never heals itself", () => {
    const shaman = body(
      0,
      0,
      { heal: { radiusWu: 100, amount: 20, cooldownMs: 1000 } },
      40,
      100,
    );
    vi.mocked(showFlashHealPulseFx).mockClear();

    applyEnemySupport([shaman], scene, 16);

    expect(shaman.damageable.hp).toBe(40);
    expect(shaman.behaviorExtra.healCooldownMs).toBe(0);
    expect(showFlashHealPulseFx).not.toHaveBeenCalled();
  });

  it("passes the world-draw hook to the pulse", () => {
    const shaman = body(0, 0, {
      heal: { radiusWu: 100, amount: 20, cooldownMs: 1000 },
    });
    const hurt = body(30, 0, {}, 40, 100);
    const mask = vi.fn();
    vi.mocked(showFlashHealPulseFx).mockClear();

    applyEnemySupport([shaman, hurt], scene, 16, mask);

    expect(showFlashHealPulseFx).toHaveBeenCalledWith(scene, 30, 0, mask);
  });

  it("does nothing for bodies without a support kit", () => {
    const plain = body(0, 0);
    const other = body(10, 0);

    applyEnemySupport([plain, other], scene, 16);

    expect(other.auraSpeedMul).toBe(1);
    expect(plain.behaviorExtra.healCooldownMs).toBe(0);
  });
});
