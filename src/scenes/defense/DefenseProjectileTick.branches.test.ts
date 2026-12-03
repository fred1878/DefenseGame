import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { playerTuning } from "../../config/player";
import {
  configureRamps,
  noteRampEvent,
  rampStacks,
} from "../../gear/affixRamps";
import type { AffixRampState } from "../../gear/gearTypes";
import { setSpellCatalog } from "../../content/spells";
import type { EnemyInstance } from "../../entities/Enemy";
import type { Player } from "../../entities/Player";
import type {
  EnemyProjectile,
  PlayerProjectile,
} from "../../entities/Projectile";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";
import { useTuning } from "../../test/tuningFixture";

/** Ground-impact smoke art the lobber FX expects to find in the atlas. */
const SMOKE_TEXTURES = ["fx_smoke_vfx_a", "fx_smoke_vfx_b"];

function shotSprite(setVelocity = vi.fn(), x = 0, y = 0) {
  const scene = { registry: {}, time: { now: 0 } };
  // Phaser-style chains: every setter returns the sprite.
  const sprite: Record<string, unknown> = {
    active: true,
    x,
    y,
    texture: { key: "stone_throw" },
    scene,
    setRotation: vi.fn(() => sprite),
    setActive: vi.fn(() => sprite),
    setVisible: vi.fn(() => sprite),
    destroy: vi.fn(),
    body: {
      velocity: { x: 400, y: 0 },
      enable: true,
      stop: vi.fn(),
      setVelocity,
    },
  };
  return {
    sprite: sprite as unknown as Phaser.Physics.Arcade.Sprite,
    setVelocity,
  };
}

function enemyShot(over: Partial<EnemyProjectile> = {}): EnemyProjectile {
  return {
    id: "ep",
    sprite: shotSprite().sprite,
    damage: 10,
    damageType: "fire",
    maxTravel: 1000,
    traveled: 0,
    prevX: 0,
    prevY: 0,
    ...over,
  };
}

type HostExtras = {
  damageable: Damageable;
  flashNova: Mock<DefenseProjectileTickHost["flashNova"]>;
};

function makeHost(
  enemyProjectiles: EnemyProjectile[],
  over: Partial<DefenseProjectileTickHost> = {},
  playerAt = { x: 0, y: 0 },
): DefenseProjectileTickHost & HostExtras {
  const scene = asScene(fakeScene({ textures: SMOKE_TEXTURES }));
  scene.time.now = 1000;
  const damageable: Damageable = {
    id: "player",
    hp: 100,
    maxHp: 100,
    alive: true,
    team: "player",
  };
  const flashNova = vi.fn<DefenseProjectileTickHost["flashNova"]>();
  return {
    scene,
    registry: scene.registry,
    player: {
      sprite: { x: playerAt.x, y: playerAt.y },
      damageable,
    } as unknown as Player,
    playerInvulnMs: 0,
    projectiles: [],
    enemyProjectiles,
    enemyTargets: () => [],
    spellDamageMult: () => 1,
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: new EnemySpellStatusMap(),
    flashNova,
    damageable,
    ...over,
  } as DefenseProjectileTickHost & HostExtras;
}

// Hit slack and lob geometry below are written for these values, not the shipped ones.
useTuning("gameplay", {
  combat: {
    enemyProjectileHitSlackPx: 6,
    playerProjectileHitSlackPx: 6,
    lobOvershootPx: 12,
    lobMinTravelPx: 80,
  },
});
useTuning("player", { bodyRadiusWu: 21 });

describe("tickDefenseProjectiles enemy shots", () => {
  afterEach(() => {
    setSpellCatalog([]);
  });

  it("damages the player a shot flies through and starts the hit invuln", () => {
    const host = makeHost([
      enemyShot({ sprite: shotSprite(vi.fn(), 32, 0).sprite }),
    ]);
    const res = tickDefenseProjectiles(host, 16);

    expect(host.damageable.hp).toBe(90);
    expect(res.playerInvulnMs).toBe(playerTuning().playerHitInvulnMs);
    expect(res.enemyProjectiles).toHaveLength(0);
  });

  it("holds a frozen shot still, then resumes it at its saved velocity", () => {
    const { sprite, setVelocity } = shotSprite(vi.fn(), 500, 0);
    const shot = enemyShot({
      sprite,
      prevX: 500,
      prevY: 0,
      frozenUntilMs: 2000,
      frozenVx: -120,
      frozenVy: 30,
    });
    const host = makeHost([shot], {}, { x: 1000, y: 1000 });

    // Still frozen at t=1000: the shot stays in the list untouched.
    let res = tickDefenseProjectiles(host, 16);
    expect(res.enemyProjectiles).toHaveLength(1);
    expect(setVelocity).not.toHaveBeenCalled();
    expect(shot.frozenUntilMs).toBe(2000);

    // The clock passes: velocity is restored from the saved freeze, then cleared.
    host.scene.time.now = 2100;
    res = tickDefenseProjectiles(host, 16);
    expect(setVelocity).toHaveBeenCalledWith(-120, 30);
    expect(shot.frozenUntilMs).toBeUndefined();
    expect(res.enemyProjectiles).toHaveLength(1);
  });

  it("detonates an arc shot on contact and damages a player inside the blast", () => {
    const host = makeHost([
      enemyShot({
        sprite: shotSprite(vi.fn(), 32, 0).sprite,
        spellBehavior: "aoe_on_hit",
        blastRadiusWu: 100,
      }),
    ]);

    tickDefenseProjectiles(host, 16);

    expect(host.damageable.hp).toBeLessThan(100);
    expect(host.flashNova).toHaveBeenCalledWith(32, 0, 100, {
      blastTextureKey: expect.any(String),
    });
  });

  it("lets the night-end hold fly enemy shots through the player", () => {
    const host = makeHost(
      [
        enemyShot({
          sprite: shotSprite(vi.fn(), 32, 0).sprite,
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 100,
          traveled: 998,
          maxTravel: 1000,
        }),
      ],
      { playerInvulnerable: true },
    );

    tickDefenseProjectiles(host, 16);

    expect(host.damageable.hp).toBe(100);
    expect(host.flashNova).toHaveBeenCalled();
  });

  it("spends no blast damage on a dead player", () => {
    const host = makeHost([
      enemyShot({
        sprite: shotSprite(vi.fn(), 32, 0).sprite,
        spellBehavior: "aoe_on_hit",
        blastRadiusWu: 100,
        traveled: 998,
        maxTravel: 1000,
      }),
    ]);
    host.damageable.alive = false;

    tickDefenseProjectiles(host, 16);

    expect(host.damageable.hp).toBe(100);
    expect(host.flashNova).toHaveBeenCalled();
  });

  it("clears the lobber's airborne telegraph and smokes the ground on impact", () => {
    const lobber = mockEnemyInstance({ behavior: "lobber", defId: "lobber" });
    const host = makeHost(
      [
        enemyShot({
          sprite: shotSprite(vi.fn(), 32, 0).sprite,
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 100,
          sourceEnemyId: lobber.id,
        }),
      ],
      { findEnemyInstance: () => lobber },
    );

    expect(() => tickDefenseProjectiles(host, 16)).not.toThrow();
    expect(host.flashNova).toHaveBeenCalled();
  });

  it("refuses a lobber impact it cannot tune", () => {
    const broken = mockEnemyInstance({ behavior: "lobber", defId: "lobber" });
    delete (broken.combatTuning as { lobber?: unknown }).lobber;
    const host = makeHost(
      [
        enemyShot({
          sprite: shotSprite(vi.fn(), 32, 0).sprite,
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 100,
          sourceEnemyId: "e9",
        }),
      ],
      { findEnemyInstance: () => broken },
    );

    expect(() => tickDefenseProjectiles(host, 16)).toThrow(
      /combatTuning\.lobber/,
    );
  });

  it("lands a spell detonation on nothing when its spell is unknown", () => {
    setSpellCatalog([]);
    const { sprite } = shotSprite(vi.fn(), 0, 0);
    const shot: PlayerProjectile = {
      id: "p0",
      sprite,
      damage: 12,
      damageType: "fire",
      maxTravel: 10,
      traveled: 10,
      prevX: 0,
      prevY: 0,
      blastRadiusWu: 100,
    };
    const host = makeHost([], { projectiles: [shot] }, { x: 1000, y: 1000 });

    tickDefenseProjectiles(host, 16);

    expect(host.flashNova).not.toHaveBeenCalled();
  });
});

describe("tickDefenseProjectiles weapon miss", () => {
  const ramp: AffixRampState = {
    key: "1:of_haste",
    source: "consecutiveHit",
    perStack: 2,
    maxStacks: 4,
    decayMs: 1500,
    modifier: { stat: "attackSpeedPct", value: 2 },
  };

  afterEach(() => configureRamps([]));

  it("clears consecutive-hit stacks when a weapon shot expires", () => {
    configureRamps([ramp]);
    noteRampEvent("consecutiveHit", 1000);
    expect(rampStacks()).toHaveLength(1);

    const { sprite } = shotSprite(vi.fn(), 100, 0);
    const shot: PlayerProjectile = {
      id: "p0",
      sprite,
      damage: 12,
      damageType: "impact",
      maxTravel: 10,
      traveled: 10,
      prevX: 0,
      prevY: 0,
    };
    const host = makeHost([], { projectiles: [shot] }, { x: 1000, y: 1000 });

    tickDefenseProjectiles(host, 16);

    expect(rampStacks()).toEqual([]);
  });
});

describe("tickDefenseProjectiles turret shots", () => {
  it("never fires a weapon on-hit proc for a structure bolt", () => {
    const onWeaponHit = vi.fn();
    const { sprite } = shotSprite(vi.fn(), 32, 0);
    const bolt: PlayerProjectile = {
      id: "t0",
      sprite,
      damage: 12,
      damageType: "fire",
      maxTravel: 200,
      traveled: 0,
      prevX: 0,
      prevY: 0,
      sourceStructureId: "t1",
    };
    const target = mockEnemyInstance({ behavior: "meleeChaser" });
    const host = makeHost([], {
      projectiles: [bolt],
      onWeaponHit,
      enemyTargets: () => [
        {
          id: target.id,
          x: 30,
          y: 0,
          radius: 12,
          damageable: target.damageable,
          sprite: target.sprite,
          enemy: target as unknown as EnemyInstance,
        },
      ],
    });

    tickDefenseProjectiles(host, 16);

    expect(onWeaponHit).not.toHaveBeenCalled();
  });
});
