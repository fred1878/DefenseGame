import { describe, expect, it, vi } from "vitest";
import {
  playerTalentHit,
  playerThornsHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { GearMechanicsRuntime, mergeMechanics } from "./gearMechanics";
import type { ActiveAbilityDef, GearEffectHost } from "./gearTypes";

function target(team: "player" | "enemy", hp = 100): Damageable {
  return { id: `${team}-1`, hp, maxHp: hp, alive: true, team };
}

const rally: ActiveAbilityDef = {
  id: "rally",
  name: "Rally",
  cooldownMs: 8000,
  effect: {
    kind: "rally",
    healPct: 25,
    attackSpeedPct: 20,
    durationMs: 4000,
  },
};

function host(overrides: Partial<GearEffectHost> = {}): GearEffectHost {
  return {
    playerPosition: () => ({ x: 0, y: 0 }),
    enemiesNear: () => [],
    damageEnemy: vi.fn(),
    isChilled: () => false,
    isBurning: () => false,
    applyStun: vi.fn(),
    showArc: vi.fn(),
    showAuraPulse: vi.fn(),
    ...overrides,
  } as GearEffectHost;
}

describe("gear mechanics runtime edges", () => {
  it("merges thermal shock windows in either order", () => {
    const base = {
      kind: "thermalShock" as const,
      damageType: "fire" as const,
      bonusPct: 10,
      stunMs: 100,
      cooldownMs: 5000,
    };
    // Neither row has a window: the merge keeps none.
    expect(
      mergeMechanics([
        base,
        { ...base, bonusPct: 5, stunMs: 200, cooldownMs: 3000 },
      ]),
    ).toEqual([{ ...base, bonusPct: 15, stunMs: 200, cooldownMs: 3000 }]);
    // The second row brings the window.
    expect(
      mergeMechanics([base, { ...base, bonusPct: 5, buffMs: 1000 }]),
    ).toEqual([{ ...base, bonusPct: 15, buffMs: 1000 }]);
    // The first row brings it and the second has none.
    expect(
      mergeMechanics([
        { ...base, buffMs: 1000 },
        { ...base, bonusPct: 5 },
      ]),
    ).toEqual([{ ...base, bonusPct: 15, buffMs: 1000 }]);
  });

  it("ignores a stack buff with no trigger and a duplicate active", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [],
      [rally, rally],
      [{ id: "idle", perStackPct: 1, maxStacks: 1, durationMs: 1000 }],
    );
    expect(rt.activeAbilities).toHaveLength(1);
    expect(rt.weaponHit(0, "melee")).toBe(false);
  });

  it("reports no new stack when a buff is already full", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "flurry",
          weapon: "melee",
          perStackPct: 5,
          maxStacks: 1,
          durationMs: 1000,
        },
        {
          kind: "momentum",
          perStackPct: 5,
          maxStacks: 1,
          durationMs: 1000,
        },
      ],
      null,
    );
    expect(rt.weaponHit(0, "melee")).toBe(true);
    expect(rt.weaponHit(0, "melee")).toBe(false);
    expect(rt.enemyKilled(0)).toBe(true);
    expect(rt.enemyKilled(0)).toBe(false);
  });

  it("skips an aura pulse when the player has no position", () => {
    const damageEnemy = vi.fn();
    const rt = new GearMechanicsRuntime();
    rt.setEffectHost(host({ playerPosition: () => null, damageEnemy }));
    rt.configure(
      [
        {
          kind: "arcAura",
          intervalMs: 1000,
          damage: 5,
          radiusWu: 100,
          damageType: "fire",
        },
      ],
      null,
    );
    rt.tick(0);
    rt.tick(1000);
    expect(damageEnemy).not.toHaveBeenCalled();
  });

  it("keeps the aegis recharge timer while a charge is still missing", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "aegis", cooldownMs: 1000 }], null);
    // One default charge, spent on the first hit.
    expect(rt.playerHit(0).blocked).toBe(true);
    // Still recharging: the timer is not reset again.
    rt.tick(500);
    expect(rt.playerHit(500).blocked).toBe(false);
    rt.tick(1000);
    expect(rt.playerHit(1000).blocked).toBe(true);
  });

  it("reads a target with no max HP and a thorns hit", () => {
    const applyStun = vi.fn();
    const rt = new GearMechanicsRuntime();
    rt.setEffectHost(host({ isChilled: () => true, applyStun }));
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 50,
          stunMs: 100,
          cooldownMs: 1000,
        },
      ],
      null,
    );
    expect(
      rt.damageDealtMult(
        target("enemy", 0),
        playerTalentHit(1, "impact", "instant"),
      ),
    ).toBe(1);
    expect(
      rt.damageDealtMult(target("enemy"), playerThornsHit(5, "impact")),
    ).toBe(1);
    expect(applyStun).not.toHaveBeenCalled();
  });

  it("returns no cooldown for an unknown active", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], [rally]);
    expect(rt.activeCooldownRemaining(0, "nope")).toBe(0);
  });
});
