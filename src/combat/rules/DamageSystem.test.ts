import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  MELEE_HIT_FLAVOR,
  setPlayerHitResolver,
  swingSpellDamageFlavor,
  type Damageable,
} from "./DamageSystem";

function makeTarget(hp = 30): Damageable {
  return {
    id: "t",
    hp,
    maxHp: hp,
    alive: true,
    team: "enemy",
  };
}

describe("applyDamage", () => {
  it("reduces hp and calls onDamaged with flavor", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, "fire");
    expect(t.hp).toBe(15);
    expect(onDamaged).toHaveBeenCalledWith(5, "fire");
  });

  it("kills at zero hp and calls onDeath", () => {
    const onDeath = vi.fn();
    const t = makeTarget(8);
    t.onDeath = onDeath;
    applyDamage(t, 8, "physical");
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
    expect(onDeath).toHaveBeenCalled();
  });

  it("ignores damage when already dead", () => {
    const t = makeTarget(0);
    t.alive = false;
    applyDamage(t, 10, "frost");
    expect(t.hp).toBe(0);
  });

  it("passes explicit physical flavor to onDamaged", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, MELEE_HIT_FLAVOR);
    expect(onDamaged).toHaveBeenCalledWith(5, "physical");
  });
});

describe("applyDamage on the player with a gear resolver", () => {
  afterEach(() => setPlayerHitResolver(null));

  it("calls onBlocked instead of onDamaged when the hit is blocked", () => {
    const onDamaged = vi.fn();
    const onBlocked = vi.fn();
    const t: Damageable = { ...makeTarget(20), team: "player" };
    t.onDamaged = onDamaged;
    t.onBlocked = onBlocked;
    setPlayerHitResolver(() => ({ damage: 0, blocked: true }));
    applyDamage(t, 7, MELEE_HIT_FLAVOR, undefined, "e1");
    expect(t.hp).toBe(20);
    expect(onDamaged).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith("physical");
  });
});

describe("swingSpellDamageFlavor", () => {
  it("maps missing spell flavor to melee physical", () => {
    expect(swingSpellDamageFlavor(undefined)).toBe("physical");
  });

  it("keeps explicit spell flavors", () => {
    expect(swingSpellDamageFlavor("fire")).toBe("fire");
    expect(swingSpellDamageFlavor("frost")).toBe("frost");
    expect(swingSpellDamageFlavor("water")).toBe("water");
    expect(swingSpellDamageFlavor("lightning")).toBe("lightning");
  });
});
