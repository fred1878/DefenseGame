import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { buildNavGrid, type NavGrid } from "../../pathfinding/grid";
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

// Solid block over x 32..64, y -16..16.
const wallGrid = (): NavGrid =>
  buildNavGrid([{ x: 48, y: 0, w: 30, h: 30 }], 16, 0, undefined, undefined, {
    minX: 0,
    minY: -64,
    maxX: 200,
    maxY: 64,
  });
const openGrid = (): NavGrid =>
  buildNavGrid([], 16, 0, undefined, undefined, {
    minX: 0,
    minY: -64,
    maxX: 200,
    maxY: 64,
  });

describe("tickDefenseProjectiles structure blocking", () => {
  const setup = (
    grid: () => NavGrid,
    sourceStructureId?: string,
    traveled = 74,
  ) => {
    const enemy = mockEnemyInstance({ behavior: "meleeChaser" });
    enemy.sprite.x = 80;
    enemy.sprite.y = 0;
    const { sprite } = shotSprite(vi.fn(), 90, 0);
    const shot: PlayerProjectile = {
      id: "p0",
      sprite,
      damage: 12,
      damageType: "impact",
      maxTravel: 500,
      traveled,
      prevX: 16,
      prevY: 0,
      ...(sourceStructureId ? { sourceStructureId } : {}),
    };
    const onWeaponHit = vi.fn();
    const host = makeHost([], {
      projectiles: [shot],
      onWeaponHit,
      sightGrid: grid,
      enemyTargets: () => [
        {
          id: enemy.id,
          x: 80,
          y: 0,
          radius: 12,
          damageable: enemy.damageable,
          sprite: enemy.sprite,
          enemy,
        },
      ],
    });
    return { host, enemy, onWeaponHit };
  };

  it("stops a player shot at a solid structure before the body behind it", () => {
    const { host, enemy, onWeaponHit } = setup(wallGrid);

    const res = tickDefenseProjectiles(host, 16);

    expect(res.projectiles).toEqual([]);
    expect(onWeaponHit).not.toHaveBeenCalled();
    expect(enemy.damageable.hp).toBe(20);
  });

  it("stops a player shot on its first flight frame", () => {
    const { host, enemy } = setup(wallGrid, undefined, 0);

    const res = tickDefenseProjectiles(host, 16);

    expect(res.projectiles).toEqual([]);
    expect(enemy.damageable.hp).toBe(20);
  });

  it("lets the same shot land when the path is open", () => {
    const { host, enemy, onWeaponHit } = setup(openGrid);

    tickDefenseProjectiles(host, 16);

    expect(onWeaponHit).toHaveBeenCalledWith(enemy.id, 12);
    expect(enemy.damageable.hp).toBeLessThan(20);
  });

  it("lets a turret bolt pass a structure", () => {
    const { host, enemy } = setup(wallGrid, "turret_1");

    tickDefenseProjectiles(host, 16);

    expect(enemy.damageable.hp).toBeLessThan(20);
  });
});

describe("tickDefenseProjectiles enemy shots at structures", () => {
  const bolt = (over: Partial<EnemyProjectile> = {}): EnemyProjectile => {
    const { sprite } = shotSprite(vi.fn(), 90, 0);
    return enemyShot({
      sprite,
      prevX: 16,
      prevY: 0,
      traveled: 74,
      maxTravel: 500,
      damage: 9,
      ...over,
    });
  };

  it("stops an enemy shot at a solid structure and reports the hit cell", () => {
    const onEnemyShotStructureHit = vi.fn();
    const host = makeHost(
      [bolt()],
      { sightGrid: wallGrid, onEnemyShotStructureHit },
      { x: 300, y: 300 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(onEnemyShotStructureHit).toHaveBeenCalledTimes(1);
    const [hit, shot] = onEnemyShotStructureHit.mock.calls[0]!;
    expect(hit).toMatchObject({ col: 2, row: 4 });
    expect(hit.x).toBeCloseTo(38.2, 5);
    expect(hit.y).toBe(0);
    expect(shot.damage).toBe(9);
  });

  it("stops an enemy shot on its first flight frame", () => {
    const onEnemyShotStructureHit = vi.fn();
    const host = makeHost(
      [bolt({ traveled: 0 })],
      { sightGrid: wallGrid, onEnemyShotStructureHit },
      { x: 300, y: 300 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(onEnemyShotStructureHit).toHaveBeenCalledTimes(1);
  });

  it("does not hit a body hidden behind the structure", () => {
    const host = makeHost([bolt()], { sightGrid: wallGrid }, { x: 70, y: 0 });

    const res = tickDefenseProjectiles(host, 16);

    expect(host.damageable.hp).toBe(100);
    expect(res.enemyProjectiles).toEqual([]);
  });

  it("detonates an area shot at the structure that stops it", () => {
    const host = makeHost(
      [bolt({ spellBehavior: "aoe_on_hit", blastRadiusWu: 40 })],
      { sightGrid: wallGrid },
      { x: 300, y: 300 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(host.flashNova).toHaveBeenCalledWith(expect.closeTo(32, 1), 0, 40, {
      blastTextureKey: expect.any(String),
    });
  });

  it("does not splash a player behind cover from the blast center", () => {
    const host = makeHost(
      [
        enemyShot({
          sprite: shotSprite(vi.fn(), 20, 0).sprite,
          prevX: 16,
          prevY: 0,
          traveled: 16,
          maxTravel: 20,
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 100,
        }),
      ],
      { sightGrid: wallGrid },
      { x: 80, y: 0 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(host.damageable.hp).toBe(100);
    expect(host.flashNova).toHaveBeenCalled();
  });

  it("puts an area shot's blast center on the near side of the stopping solid", () => {
    const host = makeHost(
      [bolt({ spellBehavior: "aoe_on_hit", blastRadiusWu: 100 })],
      { sightGrid: wallGrid },
      { x: 80, y: 0 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(host.damageable.hp).toBe(100);
    expect(host.flashNova).toHaveBeenCalledWith(expect.closeTo(32, 1), 0, 100, {
      blastTextureKey: expect.any(String),
    });
  });

  it("still splashes a player on the near side of the stopping solid", () => {
    const host = makeHost(
      [bolt({ spellBehavior: "aoe_on_hit", blastRadiusWu: 100 })],
      { sightGrid: wallGrid },
      { x: 20, y: 30 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(host.damageable.hp).toBeLessThan(100);
  });

  it("stops an area shot at a wall on its last travel frame", () => {
    const host = makeHost(
      [
        bolt({
          traveled: 499,
          maxTravel: 500,
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 40,
        }),
      ],
      { sightGrid: wallGrid },
      { x: 300, y: 300 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toEqual([]);
    expect(host.flashNova).toHaveBeenCalledWith(expect.closeTo(32, 1), 0, 40, {
      blastTextureKey: expect.any(String),
    });
  });

  it("keeps flying over open ground", () => {
    const onEnemyShotStructureHit = vi.fn();
    const host = makeHost(
      [bolt()],
      { sightGrid: openGrid, onEnemyShotStructureHit },
      { x: 300, y: 300 },
    );

    const res = tickDefenseProjectiles(host, 16);

    expect(res.enemyProjectiles).toHaveLength(1);
    expect(onEnemyShotStructureHit).not.toHaveBeenCalled();
  });
});

describe("tickDefenseProjectiles turret shots", () => {
  it("blocks a structure bolt's blast from an enemy behind a wall", () => {
    const enemy = mockEnemyInstance({ behavior: "meleeChaser" });
    enemy.sprite.x = 80;
    enemy.sprite.y = 0;
    const { sprite } = shotSprite(vi.fn(), 20, 0);
    const bolt: PlayerProjectile = {
      id: "t0",
      sprite,
      damage: 12,
      damageType: "impact",
      maxTravel: 10,
      traveled: 10,
      prevX: 16,
      prevY: 0,
      sourceStructureId: "t1",
      spellBehavior: "aoe_on_hit",
      blastRadiusWu: 100,
    };
    const host = makeHost([], {
      projectiles: [bolt],
      sightGrid: wallGrid,
      enemyTargets: () => [
        {
          id: enemy.id,
          x: 80,
          y: 0,
          radius: 12,
          damageable: enemy.damageable,
          sprite: enemy.sprite,
          enemy: enemy as unknown as EnemyInstance,
        },
      ],
    });

    tickDefenseProjectiles(host, 16);

    expect(enemy.damageable.hp).toBe(20);
    expect(host.flashNova).toHaveBeenCalled();
  });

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
