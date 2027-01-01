import { describe, expect, it, vi } from "vitest";
import type { EnemyDef } from "../../core/data/DataStore";
import type { AlliesConfig, AllyDef } from "../../core/data/normalizeAllies";
import { playerTuning } from "../../config/player";
import {
  contractAllySpec,
  faceContractAlly,
} from "../../entities/ContractAlly";
import type { EnemyInstance } from "../../entities/Enemy";
import { buildNavGrid, type NavGrid } from "../../pathfinding/grid";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import {
  DefenseContractAllies,
  type DefenseContractAlliesHost,
} from "./DefenseContractAllies";

type FakeEnemy = EnemyInstance & { damageable: EnemyInstance["damageable"] };

function makeEnemy(id: string, x: number, y: number, hp = 100): FakeEnemy {
  return {
    id,
    defId: "grunt",
    behavior: "melee",
    sprite: { x, y },
    damageable: {
      id,
      hp,
      maxHp: hp,
      alive: true,
      team: "enemy",
      damageTakenMult: 1,
      flatDamageTaken: 0,
    },
  } as unknown as FakeEnemy;
}

function enemyDef(over: Partial<EnemyDef> = {}): EnemyDef {
  return {
    hp: 100,
    speedWu: 100,
    damage: 10,
    damageType: "slashing",
    weight: 1,
    challengeRating: 1,
    behavior: "melee",
    textureKey: "enemy_grunt",
    displayName: "Grunt",
    bodyRadiusWu: 12,
    combat: {},
    ...over,
  } as EnemyDef;
}

const CAPTAIN: AllyDef = {
  id: "militia-captain",
  displayName: "Captain Thess",
  defenseSpawn: { lane: "north", offsetWu: 120 },
  enemyTemplateId: "grunt",
  hpMul: 2.5,
  damageMul: 0.8,
  role: "tank",
  ai: "tankHold",
  kit: { interceptRangeWu: 320 },
  contractNightsDefault: 3,
};

const MEDIC: AllyDef = {
  ...CAPTAIN,
  id: "chapel-medic",
  displayName: "Sister Hale",
  defenseSpawn: { lane: "south", offsetWu: 70 },
  enemyTemplateId: "grunt",
  hpMul: 2,
  damageMul: 0.5,
  role: "healer",
  ai: "fieldHeal",
  kit: { healAmount: 20, healIntervalMs: 1000, healRangeWu: 160 },
  contractNightsDefault: 2,
};

const TRAPPER: AllyDef = {
  ...CAPTAIN,
  id: "snare-setter",
  displayName: "Nell Wire",
  defenseSpawn: { lane: "north", offsetWu: 80 },
  enemyTemplateId: "grunt",
  hpMul: 1.5,
  damageMul: 0.7,
  role: "trapper",
  ai: "snareLine",
  kit: {
    snareRadiusWu: 40,
    snareSlowPct: 0.45,
    snareSlowMs: 1500,
    snareCooldownMs: 500,
    snareLifeMs: 2000,
    maxSnares: 1,
  },
  contractNightsDefault: 2,
};

const SOUTH: AllyDef = {
  ...CAPTAIN,
  id: "south-guard",
  displayName: "South Guard",
  defenseSpawn: { lane: "south", offsetWu: 30 },
  enemyTemplateId: "south",
  hpMul: 1,
  damageMul: 1,
};

const BROKEN: AllyDef = {
  ...CAPTAIN,
  id: "broken",
  enemyTemplateId: "ghost_template",
};

const ALLIES_CFG: AlliesConfig = {
  allies: [CAPTAIN, SOUTH, BROKEN, MEDIC, TRAPPER],
};

const ENEMY_DEFS: Record<string, EnemyDef> = {
  grunt: enemyDef(),
  south: enemyDef({ hp: 40, damage: 5, speedWu: 80 }),
};

function openNavGrid(size = 1000): NavGrid {
  return buildNavGrid([], 16, 0, undefined, undefined, {
    minX: 0,
    minY: 0,
    maxX: size,
    maxY: size,
  });
}

function setUp(
  obstacles: Array<{ x: number; y: number; w: number; h: number }> = [],
) {
  const scene = fakeScene();
  const sprites: Array<ReturnType<typeof fakeGameObject>> = [];
  const sprite = (x: number, y: number, key: string) => {
    const go = fakeGameObject("physics.sprite", [x, y, key]);
    go.scene = scene;
    const body = go.body as Record<string, unknown>;
    body.setCircle = () => go.body;
    sprites.push(go);
    return go;
  };
  (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
  const player = {
    x: 500,
    y: 500,
    damageable: {
      id: "hero",
      hp: 40,
      maxHp: 100,
      alive: true,
      team: "player" as const,
    },
  };
  const enemies: FakeEnemy[] = [];
  const applySlow = vi.fn();
  const grid =
    obstacles.length > 0
      ? buildNavGrid(obstacles, 16, 18, undefined, undefined, {
          minX: 0,
          minY: 0,
          maxX: 1000,
          maxY: 1000,
        })
      : openNavGrid();
  const host: DefenseContractAlliesHost = {
    scene: asScene(scene),
    wu: (n) => n,
    player: () => player,
    enemies: () => enemies,
    navGrid: () => grid,
    obstacles: () => obstacles,
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    applySlow,
  };
  const allies = new DefenseContractAllies(host);
  return { scene, sprites, player, enemies, host, allies, applySlow };
}

describe("ContractAlly", () => {
  it("builds specs from the ally row and enemy template", () => {
    const spec = contractAllySpec(CAPTAIN, ENEMY_DEFS.grunt!);
    const t = playerTuning();
    expect(spec).toMatchObject({
      allyId: "militia-captain",
      displayName: "Captain Thess",
      textureKey: "enemy_grunt",
      maxHp: 250,
      damage: 8,
      damageType: "slashing",
      moveSpeedWu: 100,
      bodyRadiusWu: 12,
      windupMs: t.meleeWindupMs,
      activeMs: t.meleeActiveMs,
      recoveryMs: t.meleeRecoveryMs,
      rangeWu: t.meleeStrikeRangeWu,
      arcDeg: t.meleeArcDeg,
      role: "tank",
      kit: { interceptRangeWu: 320 },
    });
    expect(
      contractAllySpec(SOUTH, enemyDef({ hp: 0.1, damage: 5 })),
    ).toMatchObject({ maxHp: 1, damage: 5 });
  });

  it("ignores an empty facing vector", () => {
    const { allies } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const ally = allies.livingAllies()[0]!;
    const facing = ally.facing;
    faceContractAlly(ally, 0, 0);
    expect(ally.facing).toBe(facing);
  });

  it("creates with no arcade body when physics returns none", () => {
    const scene = fakeScene();
    const sprite = (x: number, y: number, key: string) => {
      const go = fakeGameObject("physics.sprite", [x, y, key]);
      go.body = null;
      go.scene = scene;
      return go;
    };
    (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
    const allies = new DefenseContractAllies({
      scene: asScene(scene),
      wu: (n) => n,
      player: () => ({
        x: 100,
        y: 100,
        damageable: {
          id: "hero",
          hp: 100,
          maxHp: 100,
          alive: true,
          team: "player",
        },
      }),
      enemies: () => [],
      navGrid: () => openNavGrid(500),
      obstacles: () => [],
      bounds: () => ({ x: 0, y: 0, width: 500, height: 500 }),
      applySlow: () => undefined,
    });
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    expect(allies.aliveCount()).toBe(1);
  });
});

describe("DefenseContractAllies", () => {
  it("spawns only active contracts with known ally and enemy rows", () => {
    const { allies, sprites, player } = setUp();
    allies.spawnNight(
      [
        { allyId: "expired", nightsLeft: 0 },
        { allyId: "missing", nightsLeft: 2 },
        { allyId: "broken", nightsLeft: 2 },
        { allyId: "militia-captain", nightsLeft: 3 },
        { allyId: "south-guard", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const living = allies.livingAllies();
    expect(living).toHaveLength(2);
    expect(sprites).toHaveLength(2);
    expect(living[0]).toMatchObject({
      allyId: "militia-captain",
      displayName: "Captain Thess",
    });
    expect(living[0]!.damageable).toMatchObject({
      maxHp: 250,
      hp: 250,
      alive: true,
      team: "ally",
    });
    expect(living[0]!.sprite.x).toBe(player.x);
    expect(living[0]!.sprite.y).toBe(player.y - 120);

    allies.clear();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1, spawnLane: "south" }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    expect(allies.livingAllies()[0]!.sprite.y).toBe(player.y + 120);
    allies.clear();
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 3 },
        { allyId: "south-guard", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const respawned = allies.livingAllies();
    expect(respawned[1]!.sprite.x).toBe(player.x + 44);
    expect(respawned[1]!.sprite.y).toBe(player.y + 30);
    expect(respawned[1]!.damageable.maxHp).toBe(40);
    expect(allies.targetableAllies()).toHaveLength(2);
  });

  it("follows the hero within the standoff and clamps to the field", () => {
    const { allies, host, player, sprites } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const ally = allies.livingAllies()[0]!;
    // On the rear anchor: no chase into open ground without threats.
    ally.sprite.x = player.x;
    ally.sprite.y = player.y - 90;
    allies.tick(100);
    expect(Math.abs(ally.sprite.x - player.x)).toBeLessThan(48);
    expect(ally.sprite.y).toBeLessThanOrEqual(player.y);

    // Outside the anchor band: walks back toward the hero.
    ally.sprite.x = player.x + 200;
    ally.sprite.y = player.y + 200;
    // A zero-length tick plans but does not move the body.
    allies.tick(0);
    expect(ally.sprite.x).toBe(player.x + 200);
    allies.tick(100);
    expect(ally.sprite.x).toBeLessThan(player.x + 200);
    expect(ally.sprite.x).toBeGreaterThan(player.x + 180);
    expect(sprites[0]!.last("setFlipX")?.[0]).toBe(true);

    // Small field bounds keep the body inside it.
    const small = new DefenseContractAllies({
      ...host,
      bounds: () => ({ x: 0, y: 0, width: 100, height: 100 }),
    });
    small.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const trapped = small.livingAllies()[0]!;
    trapped.sprite.x = 90;
    trapped.sprite.y = 90;
    small.tick(1_000);
    expect(trapped.sprite.x).toBeGreaterThanOrEqual(0);
    expect(trapped.sprite.y).toBeGreaterThanOrEqual(0);
    small.clear();
  });

  it("picks a live target, walks into reach, swings through all phases and hits", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const ally = allies.livingAllies()[0]!;
    const startX = player.x + 40;
    ally.sprite.x = startX;
    ally.sprite.y = player.y;
    const dead = makeEnemy("dead", player.x + 5, player.y);
    dead.damageable.alive = false;
    const far = makeEnemy("far", player.x + 300, player.y);
    const farther = makeEnemy("farther", player.x + 310, player.y);
    enemies.push(dead, far, farther);
    expect(allies.dispositionFor(ally)).toBe("attacking");

    // Out of melee range: walks toward the target.
    allies.tick(100);
    expect(ally.sprite.x).toBeGreaterThan(startX);
    expect(ally.phase).toBe("idle");

    // Within reach: starts and lands one swing.
    far.sprite.x = ally.sprite.x + 10;
    far.sprite.y = ally.sprite.y;
    const hpBefore = far.damageable.hp;
    allies.tick(0);
    expect(ally.phase).toBe("windup");
    const t = playerTuning();
    allies.tick(t.meleeWindupMs);
    expect(ally.phase).toBe("active");
    expect(far.damageable.hp).toBeLessThan(hpBefore);
    expect(ally.hitThisSwing).toBe(true);

    // Active phase after the hit does not hit twice.
    const hpAfterHit = far.damageable.hp;
    allies.tick(1);
    expect(far.damageable.hp).toBe(hpAfterHit);

    allies.tick(t.meleeActiveMs);
    expect(ally.phase).toBe("recovery");
    allies.tick(t.meleeRecoveryMs);
    expect(ally.phase).toBe("idle");
  });

  it("misses when the target leaves the arc during windup", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const ally = allies.livingAllies()[0]!;
    ally.sprite.x = player.x;
    ally.sprite.y = player.y;
    const enemy = makeEnemy("dodger", player.x + 10, player.y);
    enemies.push(enemy);
    allies.tick(0);
    expect(ally.phase).toBe("windup");
    enemy.sprite.x = player.x - 10;
    allies.tick(playerTuning().meleeWindupMs);
    expect(ally.phase).toBe("active");
    expect(ally.hitThisSwing).toBe(false);
    expect(enemy.damageable.hp).toBe(100);
  });

  it("spawns two living allies, keeps them apart and detours around a prop", () => {
    const { allies, enemies, player } = setUp([
      { x: 500, y: 400, w: 80, h: 80 },
    ]);
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 1 },
        { allyId: "south-guard", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const living = allies.livingAllies();
    expect(living).toHaveLength(2);
    for (const ally of living) {
      ally.sprite.x = player.x;
      ally.sprite.y = player.y - 100;
    }
    enemies.push(makeEnemy("far", player.x - 300, player.y - 100, 5000));
    allies.tick(100);
    expect(
      Math.hypot(
        living[0]!.sprite.x - living[1]!.sprite.x,
        living[0]!.sprite.y - living[1]!.sprite.y,
      ),
    ).toBeGreaterThanOrEqual(23.99);
    const paths = living.map((ally) => ally.nav.path.length);
    expect(paths.some((length) => length > 2)).toBe(true);
  });

  it("takes damage, dies without touching its contract and clears cleanly", () => {
    const { allies, scene } = setUp();
    const contracts = [{ allyId: "militia-captain", nightsLeft: 2 }];
    allies.spawnNight(contracts, ALLIES_CFG, ENEMY_DEFS);
    const ally = allies.livingAllies()[0]!;
    expect(allies.hurtAllyById("nobody", 10, "slashing")).toBe(0);
    expect(allies.hurtAllyById(ally.id, 10, "slashing")).toBe(10);
    expect(ally.damageable.hp).toBe(240);
    expect(allies.aliveCount()).toBe(1);
    expect(allies.hurtAllyById(ally.id, 100_000, "slashing")).toBe(240);
    expect(ally.damageable.alive).toBe(false);
    allies.tick(16);
    expect(allies.livingAllies()).toHaveLength(0);
    expect(allies.aliveCount()).toBe(0);
    expect(contracts).toEqual([{ allyId: "militia-captain", nightsLeft: 2 }]);
    const fade = scene.tweenConfigs.at(-1);
    expect(fade?.duration).toBe(220);
    (fade?.onComplete as (() => void) | undefined)?.();
    expect((ally.sprite as unknown as { destroyed: boolean }).destroyed).toBe(
      true,
    );

    // With no enemies the idle disposition is follow, not attack.
    allies.spawnNight(contracts, ALLIES_CFG, ENEMY_DEFS);
    expect(allies.dispositionFor(allies.livingAllies()[0]!)).toBe(
      "idle_follow",
    );
    // Drop the living one on the next tick while a second stays alive.
    allies.spawnNight(contracts, ALLIES_CFG, ENEMY_DEFS);
    const living = allies.livingAllies();
    living[0]!.damageable.alive = false;
    allies.tick(16);
    expect(allies.livingAllies()).toHaveLength(1);
    allies.clear();
    expect(allies.livingAllies()).toHaveLength(0);
  });

  it("peels a tank onto an enemy threatening the healer", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 1 },
        { allyId: "chapel-medic", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const tank = allies
      .livingAllies()
      .find((a) => a.allyId === "militia-captain")!;
    const medic = allies
      .livingAllies()
      .find((a) => a.allyId === "chapel-medic")!;
    tank.sprite.x = player.x + 180;
    tank.sprite.y = player.y;
    medic.sprite.x = player.x - 40;
    medic.sprite.y = player.y - 80;
    enemies.push(
      makeEnemy("on-hero", player.x + 16, player.y),
      makeEnemy("on-medic", medic.sprite.x, medic.sprite.y + 20),
    );
    const xBefore = tank.sprite.x;
    allies.tick(120);
    expect(tank.sprite.x).toBeLessThan(xBefore);
  });

  it("lets a tank intercept the enemy closest to the hero", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const ally = allies.livingAllies()[0]!;
    ally.sprite.x = player.x + 200;
    ally.sprite.y = player.y;
    const nearHero = makeEnemy("near-hero", player.x + 20, player.y);
    const nearTank = makeEnemy("near-tank", player.x + 210, player.y);
    enemies.push(nearHero, nearTank);
    expect(allies.dispositionFor(ally)).toBe("attacking");
    allies.tick(100);
    expect(ally.sprite.x).toBeLessThan(player.x + 200);
  });

  it("pulses healer restores on wounded bodies in range", () => {
    const { allies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x;
    medic.sprite.y = player.y;
    medic.damageable.hp = 10;
    allies.tick(16);
    expect(player.damageable.hp).toBe(60);
    expect(medic.damageable.hp).toBe(30);
    const hpAfter = player.damageable.hp;
    allies.tick(16);
    expect(player.damageable.hp).toBe(hpAfter);
    allies.tick(1000);
    expect(player.damageable.hp).toBe(80);
  });

  it("drops trapper snares that slow enemies and expire", () => {
    const { allies, enemies, player, applySlow } = setUp();
    allies.spawnNight(
      [{ allyId: "snare-setter", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const trapper = allies.livingAllies()[0]!;
    trapper.sprite.x = player.x;
    trapper.sprite.y = player.y;
    const prey = makeEnemy("prey", player.x + 30, player.y);
    enemies.push(prey);
    allies.tick(16);
    expect(applySlow).toHaveBeenCalledWith("prey", 0.45, 1500);
    applySlow.mockClear();
    allies.tick(2000);
    expect(applySlow).not.toHaveBeenCalled();
    allies.clear();
  });

  it("skips trapper drops with no prey and ignores dead or distant bodies", () => {
    const { allies, enemies, player, applySlow } = setUp();
    allies.spawnNight(
      [{ allyId: "snare-setter", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const trapper = allies.livingAllies()[0]!;
    trapper.sprite.x = player.x;
    trapper.sprite.y = player.y;
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();

    const prey = makeEnemy("prey", player.x + 20, player.y);
    enemies.push(prey);
    trapper.snareCooldownMs = 0;
    allies.tick(16);
    expect(applySlow).toHaveBeenCalled();
    applySlow.mockClear();
    prey.damageable.alive = false;
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();
    prey.damageable.alive = true;
    prey.sprite.x = player.x + 400;
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();

    allies.tick(2000);
    applySlow.mockClear();
    trapper.spec = {
      ...trapper.spec,
      kit: { interceptRangeWu: 10 },
    };
    trapper.snareCooldownMs = 0;
    prey.sprite.x = player.x + 20;
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();
    (
      allies as unknown as {
        dropSnare(
          kit: { interceptRangeWu: number },
          x: number,
          y: number,
        ): void;
      }
    ).dropSnare({ interceptRangeWu: 10 }, player.x, player.y);
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();
  });

  it("does not pulse a heal when nobody in range is hurt", () => {
    const { allies, player } = setUp();
    player.damageable.hp = player.damageable.maxHp;
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x;
    medic.sprite.y = player.y;
    medic.damageable.hp = medic.damageable.maxHp;
    allies.tick(16);
    expect(player.damageable.hp).toBe(player.damageable.maxHp);
    expect(medic.healCooldownMs).toBe(0);
    medic.spec = {
      ...medic.spec,
      kit: { interceptRangeWu: 10 },
    };
    player.damageable.hp = 10;
    allies.tick(16);
    expect(player.damageable.hp).toBe(10);
  });

  it("kites a support when an enemy enters retreat range", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x;
    medic.sprite.y = player.y - 20;
    enemies.push(makeEnemy("close", player.x, player.y + 70));
    const yBefore = medic.sprite.y;
    allies.tick(150);
    expect(medic.sprite.y).toBeLessThan(yBefore);
  });

  it("holds a healer in place while a wounded ally is already in heal range", () => {
    const { allies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x;
    medic.sprite.y = player.y - 70;
    player.damageable.hp = 30;
    allies.tick(120);
    expect(
      Math.hypot(medic.sprite.x - player.x, medic.sprite.y - player.y),
    ).toBeLessThan(160);
    expect(player.damageable.hp).toBeGreaterThan(30);
  });

  it("walks a healer toward a wounded ally outside heal range", () => {
    const { allies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x - 200;
    medic.sprite.y = player.y;
    player.damageable.hp = 25;
    allies.tick(800);
    expect(medic.sprite.x).toBeGreaterThan(player.x - 200);
    expect(
      Math.hypot(medic.sprite.x - player.x, medic.sprite.y - player.y),
    ).toBeLessThan(190);
  });

  it("keeps a healer behind the hero instead of chasing distant enemies", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "chapel-medic", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const medic = allies.livingAllies()[0]!;
    medic.sprite.x = player.x;
    medic.sprite.y = player.y - 40;
    const prey = makeEnemy("south", player.x + 40, player.y + 260);
    enemies.push(prey);
    expect(allies.dispositionFor(medic)).toBe("idle_follow");
    const yBefore = medic.sprite.y;
    allies.tick(200);
    expect(medic.sprite.y).toBeLessThanOrEqual(yBefore + 4);
    expect(
      Math.hypot(
        prey.sprite.x - medic.sprite.x,
        prey.sprite.y - medic.sprite.y,
      ),
    ).toBeGreaterThan(200);
  });

  it("survival: supports stay farther from the front than with legacy chase AI", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 1 },
        { allyId: "chapel-medic", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const tank = allies
      .livingAllies()
      .find((a) => a.allyId === "militia-captain")!;
    const medic = allies
      .livingAllies()
      .find((a) => a.allyId === "chapel-medic")!;
    tank.sprite.x = player.x;
    tank.sprite.y = player.y + 40;
    medic.sprite.x = player.x - 20;
    medic.sprite.y = player.y - 60;
    enemies.push(makeEnemy("wave", player.x, player.y + 220));
    for (let i = 0; i < 30; i++) allies.tick(100);
    const frontDist = Math.hypot(
      enemies[0]!.sprite.x - tank.sprite.x,
      enemies[0]!.sprite.y - tank.sprite.y,
    );
    const medicDist = Math.hypot(
      enemies[0]!.sprite.x - medic.sprite.x,
      enemies[0]!.sprite.y - medic.sprite.y,
    );
    expect(frontDist).toBeLessThan(medicDist);
    expect(medic.sprite.y).toBeLessThan(tank.sprite.y);
    expect(medic.damageable.alive).toBe(true);
  });

  it("has a tank step toward the threat when no enemy is in intercept range", () => {
    const { allies, enemies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const tank = allies.livingAllies()[0]!;
    tank.sprite.x = player.x;
    tank.sprite.y = player.y - 80;
    enemies.push(makeEnemy("far", player.x, player.y + 400));
    const yBefore = tank.sprite.y;
    allies.tick(250);
    expect(tank.sprite.y).toBeGreaterThan(yBefore);
  });

  it("retires the oldest snare when the trapper is at the cap", () => {
    const { allies, enemies, player, applySlow } = setUp();
    allies.spawnNight(
      [{ allyId: "snare-setter", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    const trapper = allies.livingAllies()[0]!;
    trapper.sprite.x = player.x;
    trapper.sprite.y = player.y;
    enemies.push(makeEnemy("prey", player.x + 20, player.y));
    allies.tick(16);
    trapper.snareCooldownMs = 0;
    enemies[0]!.sprite.x = player.x + 80;
    allies.tick(16);
    applySlow.mockClear();
    enemies[0]!.sprite.x = player.x + 20;
    allies.tick(16);
    expect(applySlow).not.toHaveBeenCalled();
  });

  it("applies Follow by default and Hold posts the hero's spot", () => {
    const { allies, player } = setUp();
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    expect(allies.currentOrder()).toBe("follow");
    expect(allies.currentHoldPost()).toBeNull();
    allies.setSquadOrder("hold");
    expect(allies.currentOrder()).toBe("hold");
    expect(allies.currentHoldPost()).toEqual({ x: player.x, y: player.y });
    allies.setSquadOrder("charge");
    expect(allies.currentHoldPost()).toBeNull();
    allies.setSquadOrder("hold");
    player.x += 12;
    allies.setSquadOrder("hold");
    expect(allies.currentHoldPost()?.x).toBe(player.x);
    (allies as unknown as { holdPost: null }).holdPost = null;
    allies.tick(16);
    expect(allies.currentHoldPost()).toEqual({ x: player.x, y: player.y });
    (allies as unknown as { holdPost: null }).holdPost = null;
    (allies as unknown as { syncHoldMarker: () => void }).syncHoldMarker();
    allies.clear();
  });

  it("returns Hold allies to the post and skips heal patients outside the leash", () => {
    const { allies, player, enemies } = setUp();
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 1 },
        { allyId: "chapel-medic", nightsLeft: 1 },
      ],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    allies.setSquadOrder("hold");
    const tank = allies
      .livingAllies()
      .find((ally) => ally.spec.role === "tank")!;
    const healer = allies
      .livingAllies()
      .find((ally) => ally.spec.role === "healer")!;
    tank.sprite.x = player.x;
    tank.sprite.y = player.y + 400;
    player.x = 80;
    player.y = 80;
    player.damageable.hp = 20;
    healer.sprite.x = 500;
    healer.sprite.y = 500;
    enemies.push(makeEnemy("far", 500, 900));
    const tankY = tank.sprite.y;
    allies.tick(50);
    expect(tank.sprite.y).toBeLessThan(tankY);
    expect(
      Math.hypot(healer.sprite.x - 500, healer.sprite.y - 500),
    ).toBeLessThan(80);
    allies.clear();
  });

  it("reads a saved Hold order when the night spawns", () => {
    const { host } = setUp();
    const allies = new DefenseContractAllies({
      ...host,
      squadOrder: () => "hold",
    });
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    expect(allies.currentOrder()).toBe("hold");
    expect(allies.currentHoldPost()).not.toBeNull();
    allies.clear();
  });

  it("reads a saved Charge order when Adventure or Defense spawns the squad", () => {
    const { host } = setUp();
    const allies = new DefenseContractAllies({
      ...host,
      squadOrder: () => "charge",
    });
    allies.spawnNight(
      [{ allyId: "militia-captain", nightsLeft: 1 }],
      ALLIES_CFG,
      ENEMY_DEFS,
    );
    expect(allies.currentOrder()).toBe("charge");
    allies.clear();
  });
});
