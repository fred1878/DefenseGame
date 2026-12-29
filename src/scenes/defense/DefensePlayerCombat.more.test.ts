import { afterEach, describe, expect, it, vi } from "vitest";
import type { Player } from "../../entities/Player";
import {
  DefensePlayerCombat,
  type DefensePlayerCombatHost,
} from "./DefensePlayerCombat";

const spawnPlayerProjectile = vi.hoisted(() => vi.fn());
const gearRangedProjectile = vi.hoisted(() => vi.fn());

vi.mock("../../entities/Projectile", () => ({ spawnPlayerProjectile }));
vi.mock("../../gear/gearRuntime", () => ({
  gearRangedProjectile,
  gearWeaponDamageType: () => "impact",
}));

function makePlayer(patch: Record<string, unknown> = {}): Player {
  return {
    mode: "melee",
    sprite: { x: 0, y: 0 },
    attackPhaseNow: "idle",
    strikeMode: () => "melee",
    canAttack: () => true,
    tryStartAttack: vi.fn(),
    faceToward: vi.fn(),
    getFacingAngle: () => 0,
    meleeSwings: 0,
    ...patch,
  } as unknown as Player;
}

function makeCombat(player: Player, patch: Record<string, unknown> = {}) {
  const projectiles: unknown[] = [];
  const host = {
    scene: { textures: { exists: () => false } },
    player,
    enemies: [],
    projectiles,
    targeting: { facingTarget: vi.fn(() => null) },
    spellCaster: { isChanneling: () => false },
    spellInputQueue: { enqueueManualAttack: vi.fn() },
    autoAttackEnabled: true,
    wu: (n: number) => n,
    nextPlayerProjectileId: () => "p1",
    registerWorldDraw: vi.fn(),
    ...patch,
  } as unknown as DefensePlayerCombatHost;
  return { combat: new DefensePlayerCombat(host), host, projectiles };
}

describe("DefensePlayerCombat spell blasts", () => {
  afterEach(() => vi.restoreAllMocks());

  it("warns about a missing blast texture with no key named", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { combat } = makeCombat(makePlayer());
    combat.flashNova(1, 2, 3);
    expect(warn).toHaveBeenCalledWith("spell blast missing MobileRPG texture");
    combat.flashNova(1, 2, 3, { blastTextureKey: "spellFireNova" });
    expect(warn).toHaveBeenLastCalledWith(
      "spell blast missing MobileRPG texture: spellFireNova",
    );
  });
});

describe("DefensePlayerCombat auto attack guards", () => {
  it("does not swing while a spell channel owns the caster", () => {
    const { combat, host } = makeCombat(makePlayer(), {
      spellCaster: { isChanneling: () => true },
    });
    combat.tryAutoAttack();
    expect(host.targeting.facingTarget).not.toHaveBeenCalled();
  });

  it("ignores a dead enemy when auto mode picks the strike", () => {
    const { combat } = makeCombat(makePlayer({ mode: "auto" }), {
      enemies: [
        {
          damageable: { alive: false },
          sprite: { x: 5, y: 0 },
        },
      ],
    });
    expect(combat.resolveStrikeMode(true)).toBe("ranged");
  });

  it("picks melee in auto mode when a living foe is inside melee range", () => {
    const { combat } = makeCombat(makePlayer({ mode: "auto" }), {
      enemies: [
        {
          damageable: { alive: true },
          sprite: { x: 8, y: 0 },
        },
      ],
    });
    expect(combat.resolveStrikeMode(true)).toBe("melee");
  });

  it("stays ranged when a solid structure hides the foe in melee range", () => {
    const { combat } = makeCombat(makePlayer({ mode: "auto" }), {
      enemies: [
        {
          id: "hidden",
          damageable: { alive: true },
          sprite: { x: 8, y: 0 },
        },
      ],
      targeting: {
        facingTarget: vi.fn(() => null),
        canSeeEnemy: (e: { id: string }) => e.id !== "hidden",
      },
    });
    expect(combat.resolveStrikeMode(true)).toBe("ranged");
  });

  it("tints a ranged shot when the gear projectile authors one", () => {
    const setTint = vi.fn();
    spawnPlayerProjectile.mockReturnValue({ sprite: { setTint } });
    gearRangedProjectile.mockReturnValue({ textureKey: "shot", tint: 1234 });
    const { combat, projectiles } = makeCombat(makePlayer());

    combat.fireProjectile(9);

    expect(setTint).toHaveBeenCalledWith(1234);
    expect(projectiles).toHaveLength(1);
  });

  it("fires an untinted shot when the gear projectile has no tint", () => {
    const setTint = vi.fn();
    spawnPlayerProjectile.mockReturnValue({ sprite: { setTint } });
    gearRangedProjectile.mockReturnValue(undefined);
    const { combat, projectiles } = makeCombat(makePlayer());

    combat.fireProjectile(9);

    expect(setTint).not.toHaveBeenCalled();
    expect(projectiles).toHaveLength(1);
  });
});
