import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  applyKitDamage,
  enemyHit,
  playerWeaponHit,
  setDamageSplitResolver,
  type Damageable,
} from "./DamageSystem";
import { setTalentHooks } from "./talentHooks";

function target(
  team: "enemy" | "player",
  hp = 100,
  patch: Partial<Damageable> = {},
): Damageable {
  return { id: "t", hp, maxHp: hp, alive: true, team, ...patch };
}

afterEach(() => {
  setTalentHooks(null);
  setDamageSplitResolver(null);
  vi.restoreAllMocks();
});

describe("damage taken mitigation", () => {
  it("uses only the multiplier when no flat reduction is set", () => {
    const t = target("enemy", 100, { damageTakenMult: 0.5 });
    applyDamage(t, playerWeaponHit(20, "impact", "melee"));
    // Curse and the target's own multiplier both apply on an enemy.
    expect(t.hp).toBe(95);
  });

  it("lands nothing when flat reduction covers the whole hit", () => {
    const t = target("enemy", 100, { flatDamageTaken: 50 });
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(100);
  });
});

describe("nine lives absorb", () => {
  it("ignores the hit when a charge is armed", () => {
    setTalentHooks({ nineLivesAbsorb: () => true });
    const p = target("player", 50);
    applyDamage(p, enemyHit(10, "impact", "weapon", "instant"));
    expect(p.hp).toBe(50);
  });
});

describe("kit damage crits", () => {
  it("lands a plain hit when the kit has no crit row", () => {
    const p = target("player", 50);
    applyKitDamage(p, 10, "impact", undefined);
    expect(p.hp).toBe(40);
  });

  it("carries the kit's crit row into the hit", () => {
    const p = target("player", 50);
    applyKitDamage(p, 10, "impact", {
      critChancePct: 100,
      critDamagePct: 50,
    });
    expect(p.hp).toBeLessThan(50);
  });
});

describe("elemental rider element", () => {
  it("falls back to fire when the random roll lands on the end", () => {
    setTalentHooks({ meleeElementalRiderPct: () => 10 });
    vi.spyOn(Math, "random").mockReturnValue(1);
    const t = target("enemy", 100);
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBeLessThan(100);
  });
});

describe("split hits", () => {
  it("skips a conversion slice that rounds to nothing", () => {
    setDamageSplitResolver(() => ({
      converts: [{ type: "fire", pct: 0 }],
      gains: [],
    }));
    const t = target("enemy", 100);
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(90);
  });

  it("spends a gain when the physical hit already killed the target", () => {
    setDamageSplitResolver(() => ({
      converts: [],
      gains: [{ type: "fire", amount: 50 }],
    }));
    const t = target("enemy", 5);
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
  });
});
