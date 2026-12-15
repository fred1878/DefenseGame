import { beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { EnemyInstance } from "../../entities/Enemy";
import type { NavGrid } from "../../pathfinding/grid";
import type { TalentAbilities } from "../../talents/talentAbilities";
import { emptyAbilities } from "../../talents/talentAbilities";
import {
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import {
  noteAllyKillingBlow,
  resetAllyTalentState,
  reviveCharge,
} from "../../talents/talentBoneChoir";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { ALLY_BODY_RADIUS_WU } from "../../entities/Ally";
import type { SolidRect } from "../../entities/allyBodySeparation";
import { playerBodyRadiusPx } from "../../entities/entityPhysics";
import { DefenseAllies, type DefenseAlliesHost } from "./DefenseAllies";

const state = vi.hoisted(() => ({
  los: true,
  blocked: false,
  armourReduction: 0.2,
  source: {
    maxHp: 100,
    armour: 20,
    meleeDamage: 10,
    damagePct: 0,
    critChancePct: 0,
    critDamagePct: 0,
    lifeStealPct: 0,
    attackSpeedPct: 0,
    allyArmour: 0,
    allyArmourPct: 0,
    allyMaxHpPct: 0,
    allyFlatReduction: 0,
    allyLifeStealPct: 0,
    allyDamagePct: 0,
    allyAttackSpeedPct: 0,
    allyFrostRiderPct: 0,
  },
}));

vi.mock("../../gear/gearRuntime", () => ({
  gearAllySource: () => state.source,
  gearArmourReduction: () => state.armourReduction,
  gearWeaponDamageType: () => "physical",
}));

vi.mock("../../pathfinding/los", () => ({
  hasLineOfSight: () => state.los,
}));

vi.mock("../../ai/brainShared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../ai/brainShared")>();
  return {
    ...actual,
    // A straight-line plan: one waypoint at the goal, like an open field.
    replanEnemyPath: (
      nav: { path: Array<{ x: number; y: number }>; pathIndex: number },
      _grid: unknown,
      _sx: number,
      _sy: number,
      goalX: number,
      goalY: number,
    ) => {
      // A blocked alley plans nothing, so the ally walks straight at the goal.
      nav.path = state.blocked ? [] : [{ x: goalX, y: goalY }];
      nav.pathIndex = 0;
    },
  };
});

type Enemy = EnemyInstance & { damageable: EnemyInstance["damageable"] };

function makeEnemy(id: string, x: number, y: number, hp = 100): Enemy {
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
  } as unknown as Enemy;
}

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

function setUp(
  obstacles: SolidRect[] = [],
  hostExtra: Partial<DefenseAlliesHost> = {},
) {
  const scene = fakeScene();
  // Arcade bodies in the fake are inert records: give them the circle setter
  // `createAlly` calls, and point each sprite back at its scene.
  const sprite = (x: number, y: number, key: string) => {
    const go = fakeGameObject("physics.sprite", [x, y, key]);
    go.scene = scene;
    (go.body as Record<string, unknown>).setCircle = () => go.body;
    return go;
  };
  (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
  const player = {
    x: 500,
    y: 500,
    damageable: {
      id: "player",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "player" as const,
    },
  };
  const enemies: Enemy[] = [];
  let now = 0;
  const spies = {
    applySlow: vi.fn(),
    healPlayer: vi.fn(),
    onSummon: vi.fn(),
    onAllyDeath: vi.fn(),
    onAlliesCleared: vi.fn(),
    onAllyHit: vi.fn(),
    onBodyRescue: vi.fn(),
    onWraithRetarget: vi.fn(),
  };
  const host: DefenseAlliesHost = {
    scene: asScene(scene),
    wu: (n) => n,
    timeNow: () => now,
    player: () => player,
    enemies: () => enemies,
    navGrid: () => ({}) as NavGrid,
    obstacles: () => obstacles,
    applySlow: spies.applySlow,
    healPlayer: spies.healPlayer,
    onSummon: spies.onSummon,
    onAllyDeath: spies.onAllyDeath,
    onAlliesCleared: spies.onAlliesCleared,
    onAllyHit: spies.onAllyHit,
    onBodyRescue: spies.onBodyRescue,
    onWraithRetarget: spies.onWraithRetarget,
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    ...hostExtra,
  };
  const allies = new DefenseAllies(host);
  return {
    scene,
    player,
    enemies,
    spies,
    allies,
    obstacles,
    setNow: (t: number) => {
      now = t;
    },
  };
}

beforeEach(() => {
  resetTalentCombat();
  resetAllyTalentState();
  setTalentAbilities(emptyAbilities());
  state.los = true;
  state.blocked = false;
  state.armourReduction = 0.2;
  state.source = {
    ...state.source,
    maxHp: 100,
    armour: 20,
    meleeDamage: 10,
    critChancePct: 0,
    critDamagePct: 0,
    allyFrostRiderPct: 0,
    allyLifeStealPct: 0,
    allyDamagePct: 0,
  };
});

describe("summoning the choir", () => {
  it("raises the night's roster beside the player, alternating sides", () => {
    install({ zombies: 2, wraiths: 1 });
    const { allies, player, spies } = setUp();
    allies.spawnNight();
    expect(allies.aliveCount()).toBe(3);
    expect(spies.onSummon).toHaveBeenCalledTimes(3);
    const raised = allies.livingAllies();
    expect(raised.map((a) => a.kind)).toEqual(["zombie", "zombie", "wraith"]);
    // First body right, second left, third right again.
    expect(raised[0]!.sprite.x).toBeGreaterThan(player.x);
    expect(raised[1]!.sprite.x).toBeLessThan(player.x);
    expect(raised[2]!.sprite.x).toBeGreaterThan(player.x);
  });

  it("halves the zombie's inherited melee stats and keeps the wraith whole", () => {
    state.source = { ...state.source, meleeDamage: 40, critChancePct: 20 };
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    const wraith = allies.summon("wraith", 100, 100);
    expect(zombie.spec.damage).toBeCloseTo(20);
    expect(wraith.spec.damage).toBeCloseTo(40);
    expect(zombie.spec.critChancePct).toBeCloseTo(10);
    expect(wraith.spec.critChancePct).toBeCloseTo(20);
    // HP and armour are the summon snapshot; the wraith has no armour share.
    expect(zombie.spec.maxHp).toBe(50);
    expect(wraith.spec.maxHp).toBe(30);
    expect(zombie.spec.armour).toBe(10);
    expect(wraith.spec.armour).toBe(0);
    // Armour snapped at summon: the reduction rides on the body.
    expect(zombie.damageable.damageTakenMult).toBeCloseTo(0.8);
  });

  it("grants wraith-only lifesteal and the Choir's frost rider", () => {
    state.source = { ...state.source, allyFrostRiderPct: 25 };
    install({ wraithLifeStealPct: 15 });
    const { allies } = setUp();
    expect(allies.summon("wraith", 0, 0).spec.lifeStealPct).toBeCloseTo(15);
    expect(allies.summon("zombie", 0, 0).spec.lifeStealPct).toBe(0);
    expect(allies.summon("wraith", 0, 0).spec.frostRiderPct).toBe(25);
  });

  it("reports the living roster when the night clears it", () => {
    install({ zombies: 3 });
    const { allies, spies } = setUp();
    allies.spawnNight();
    allies.killAll();
    expect(spies.onAlliesCleared).toHaveBeenCalledWith(3);
  });

  it("reports the living roster when the controller is cleared", () => {
    install({ zombies: 2, wraiths: 1 });
    const { allies, spies } = setUp();
    allies.spawnNight();
    allies.clear();
    expect(spies.onAlliesCleared).toHaveBeenCalledWith(3);
  });

  it("adds the pact's crit to every ally on top of its inherited share", () => {
    state.source = {
      ...state.source,
      critChancePct: 20,
      critDamagePct: 60,
    };
    install({ allyCrit: { chancePct: 20, damagePct: 30 } });
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 0, 0);
    const wraith = allies.summon("wraith", 0, 0);
    // Zombies inherit half: 10 + 20 and 30 + 30; wraiths take it whole.
    expect(zombie.spec.critChancePct).toBeCloseTo(30);
    expect(wraith.spec.critChancePct).toBeCloseTo(40);
    expect(zombie.spec.critDamagePct).toBeCloseTo(60);
    expect(wraith.spec.critDamagePct).toBeCloseTo(90);
  });
});

describe("Bone Guard's heal", () => {
  it("heals every living ally by a share of its maximum HP, capped at full", () => {
    const { allies } = setUp();
    const hurt = allies.summon("zombie", 100, 100);
    const nearlyFull = allies.summon("zombie", 200, 100);
    hurt.damageable.hp = 20;
    nearlyFull.damageable.hp = 49;
    const onHealed = vi.fn();
    hurt.damageable.onHealed = onHealed;

    allies.healAll(50);

    expect(hurt.damageable.hp).toBe(45);
    expect(onHealed).toHaveBeenCalledWith(25);
    expect(nearlyFull.damageable.hp).toBe(50);
  });

  it("ignores a zero or negative share and leaves dead bodies untouched", () => {
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    zombie.damageable.hp = 10;
    const onHealed = vi.fn();
    zombie.damageable.onHealed = onHealed;

    allies.healAll(0);
    allies.healAll(-10);
    expect(zombie.damageable.hp).toBe(10);
    expect(onHealed).not.toHaveBeenCalled();

    zombie.damageable.alive = false;
    allies.healAll(50);
    expect(zombie.damageable.hp).toBe(10);
    expect(onHealed).not.toHaveBeenCalled();
  });
});

describe("the allies' slow aura", () => {
  it("slows living enemies inside the reach and refreshes on its cadence", () => {
    install({ allySlowAura: { radiusWu: 70, slowPct: 40 } });
    const { allies, enemies, spies, setNow } = setUp();
    allies.summon("zombie", 100, 100);
    enemies.push(makeEnemy("near", 150, 100), makeEnemy("far", 300, 100));

    setNow(0);
    allies.tick(16);
    expect(spies.applySlow).toHaveBeenCalledTimes(1);
    const [id, pct, ms] = spies.applySlow.mock.calls[0]!;
    expect(id).toBe("near");
    expect(pct).toBeCloseTo(0.4);
    expect(ms).toBe(300);

    // Inside the 250 ms cadence nothing is reapplied; after it, the aura lands.
    setNow(100);
    allies.tick(16);
    expect(spies.applySlow).toHaveBeenCalledTimes(1);
    setNow(300);
    allies.tick(16);
    expect(spies.applySlow).toHaveBeenCalledTimes(2);
  });

  it("chills the living enemies of living allies only", () => {
    install({ allySlowAura: { radiusWu: 70, slowPct: 40 } });
    const { allies, enemies, spies } = setUp();
    allies.summon("zombie", 100, 100);
    const corpse = allies.summon("zombie", 110, 100);
    corpse.damageable.alive = false;
    const dead = makeEnemy("dead", 120, 100);
    dead.damageable.alive = false;
    enemies.push(dead, makeEnemy("live", 130, 100));

    allies.tick(16);

    expect(spies.applySlow).toHaveBeenCalledTimes(1);
    expect(spies.applySlow).toHaveBeenCalledWith("live", 0.4, 300);
  });

  it("does nothing without the pact", () => {
    const { allies, enemies, spies } = setUp();
    allies.summon("zombie", 100, 100);
    enemies.push(makeEnemy("near", 120, 100));
    allies.tick(16);
    expect(spies.applySlow).not.toHaveBeenCalled();
  });
});

describe("zombie movement", () => {
  it("walks back inside the player's ring when nothing is in reach", () => {
    const { allies, player, setNow } = setUp();
    const zombie = allies.summon("zombie", 0, 500);
    for (let t = 0; t < 40; t++) {
      setNow(t * 1000);
      allies.tick(1000);
    }
    expect(zombie.sprite.x).toBeGreaterThan(0);
    expect(Math.abs(zombie.sprite.x - player.x)).toBeLessThan(200);
  });

  it("chases and swings at the closest enemy in reach", () => {
    const { allies, enemies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    const enemy = makeEnemy("e1", 130, 100);
    enemies.push(enemy);

    // Close in: the swing lands once the windup is done.
    for (let t = 0; t < 60 && enemy.damageable.hp === 100; t++) {
      allies.tick(50);
    }
    expect(enemy.damageable.hp).toBeLessThan(100);
    expect(zombie.phase).not.toBe("idle");
  });

  it("does not swing through a rock it cannot see past", () => {
    state.los = false;
    const { allies, enemies } = setUp();
    allies.summon("zombie", 100, 100);
    const enemy = makeEnemy("e1", 120, 100);
    enemies.push(enemy);
    for (let t = 0; t < 20; t++) allies.tick(50);
    expect(enemy.damageable.hp).toBe(100);
  });

  it("follows the nav grid's waypoints and then heads for the goal", () => {
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    // Plan toward a far goal, stop short of the waypoint, then step onto it.
    allies.tick(16);
    expect(zombie.sprite.x).toBeGreaterThan(100);
    const x1 = zombie.sprite.x;
    zombie.sprite.x = 300;
    zombie.sprite.y = 100;
    allies.tick(16);
    expect(zombie.sprite.x).toBeGreaterThan(x1);
  });
});

describe("solid bodies", () => {
  it("pushes two zombies that share a spot apart", () => {
    const { allies } = setUp();
    const first = allies.summon("zombie", 200, 200);
    const second = allies.summon("zombie", 200, 200);

    allies.tick(16);

    expect(
      Math.hypot(
        first.sprite.x - second.sprite.x,
        first.sprite.y - second.sprite.y,
      ),
    ).toBeGreaterThanOrEqual(ALLY_BODY_RADIUS_WU * 2 - 0.01);
  });

  it("keeps a zombie out of the hero's body", () => {
    const { allies, player } = setUp();
    const zombie = allies.summon("zombie", player.x, player.y);

    allies.tick(16);

    expect(
      Math.hypot(zombie.sprite.x - player.x, zombie.sprite.y - player.y),
    ).toBeGreaterThanOrEqual(playerBodyRadiusPx() + ALLY_BODY_RADIUS_WU - 0.01);
  });

  it("stands its ground when an enemy walks into it", () => {
    const { allies, enemies } = setUp();
    enemies.push(makeEnemy("e1", 200, 200, 5000));
    const zombie = allies.summon("zombie", 200, 200);

    allies.tick(16);

    // The walking enemy yields to the zombie, never the other way round.
    expect(zombie.sprite.x).toBe(200);
    expect(zombie.sprite.y).toBe(200);
  });

  it("spreads twin wraiths that settle on the same spot", () => {
    const { allies, player } = setUp();
    const first = allies.summon("wraith", player.x, player.y - 30);
    const second = allies.summon("wraith", player.x, player.y - 30);

    allies.tick(16);

    expect(
      Math.hypot(
        first.sprite.x - second.sprite.x,
        first.sprite.y - second.sprite.y,
      ),
    ).toBeGreaterThanOrEqual(ALLY_BODY_RADIUS_WU * 2 - 0.01);
  });

  it("lets a wraith fly over a zombie body", () => {
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 300, 300);
    const wraith = allies.summon("wraith", 300, 300);

    allies.tick(16);

    expect(
      Math.hypot(
        zombie.sprite.x - wraith.sprite.x,
        zombie.sprite.y - wraith.sprite.y,
      ),
    ).toBeLessThan(ALLY_BODY_RADIUS_WU * 2);
  });

  it("lets a wraith fly over a rock", () => {
    const { allies } = setUp([{ x: 500, y: 500, w: 80, h: 80 }]);
    const wraith = allies.summon("wraith", 500, 500);

    allies.tick(16);

    expect(wraith.sprite.x).toBeCloseTo(500);
    expect(wraith.sprite.y).toBeCloseTo(500);
  });

  it("keeps a risen zombie out of a rock", () => {
    const { allies } = setUp([{ x: 200, y: 200, w: 40, h: 40 }]);
    const zombie = allies.summon("zombie", 200, 200);

    allies.tick(16);

    expect(Math.abs(zombie.sprite.x - 200)).toBeGreaterThanOrEqual(35.99);
  });

  it("finds a free spot when the field edge would push it into the hero", () => {
    const { allies, player } = setUp();
    player.x = 5;
    player.y = 500;
    const zombie = allies.summon("zombie", 4, 500);

    allies.tick(16);

    expect(zombie.sprite.x).toBeGreaterThanOrEqual(0);
    expect(
      Math.hypot(zombie.sprite.x - player.x, zombie.sprite.y - player.y),
    ).toBeGreaterThanOrEqual(playerBodyRadiusPx() + ALLY_BODY_RADIUS_WU - 0.01);
  });
});

describe("wraith behaviour", () => {
  it("flies - it never fails a line-of-sight check", () => {
    state.los = false;
    const { allies, enemies } = setUp();
    const wraith = allies.summon("wraith", 500, 540);
    const enemy = makeEnemy("e1", 500, 560);
    enemies.push(enemy);
    wraith.holdId = "e1";
    for (let t = 0; t < 40 && enemy.damageable.hp === 100; t++) {
      allies.tick(50);
    }
    expect(enemy.damageable.hp).toBeLessThan(100);
  });

  it("walks back to the player when it drifts past its leash", () => {
    const { allies, player } = setUp();
    const wraith = allies.summon("wraith", 0, 0);
    wraith.holdId = "e1";
    allies.tick(50);
    expect(wraith.holdId).toBe("e1");
    expect(
      Math.hypot(wraith.sprite.x - player.x, wraith.sprite.y - player.y),
    ).toBeLessThan(Math.hypot(0 - player.x, 0 - player.y));
  });

  it("gives up a held enemy the player has walked away from", () => {
    const { allies, player, enemies } = setUp();
    const wraith = allies.summon("wraith", player.x, player.y - 40);
    enemies.push(makeEnemy("e1", player.x, player.y + 600, 8000));
    wraith.holdId = "e1";

    for (let t = 0; t < 40; t++) allies.tick(50);

    expect(wraith.holdId).toBeNull();
    expect(wraith.holdAwayMs).toBe(0);
  });

  it("does not copy a sibling's hold onto a wraith that has none", () => {
    install({ wraiths: 2 });
    const { allies, player, enemies } = setUp();
    const near = allies.summon("wraith", player.x + 12, player.y - 40);
    const far = allies.summon("wraith", player.x - 12, player.y - 40);
    const enemy = makeEnemy("e1", player.x, player.y - 60, 5000);
    enemies.push(enemy);
    near.holdId = "e1";
    far.holdId = null;
    for (let t = 0; t < 200 && enemy.damageable.hp === 5000; t++)
      allies.tick(50);
    expect(enemy.damageable.hp).toBeLessThan(5000);
    expect(far.sprite.y).toBeLessThan(player.y);
    expect(far.holdId).toBeNull();
  });

  it("sends one wraith per enemy the player damages, in turn", () => {
    install({ wraiths: 2 });
    const { allies, player, enemies } = setUp();
    allies.spawnNight();
    const wraiths = allies.livingAllies().filter((a) => a.kind === "wraith");
    const first = makeEnemy("e1", player.x, player.y - 100, 8000);
    const second = makeEnemy("e2", player.x + 60, player.y - 100, 8000);
    enemies.push(first, second);

    allies.notePlayerDamaged("e1");
    allies.notePlayerDamaged("e2");

    expect(wraiths.map((w) => w.holdId)).toEqual(["e1", "e2"]);
  });

  it("sends nothing when no wraith is alive to hold the enemy", () => {
    install({ wraiths: 1 });
    const { allies } = setUp();

    allies.notePlayerDamaged("e1");

    expect(
      allies.livingAllies().filter((a) => a.kind === "wraith"),
    ).toHaveLength(0);
  });

  it("adds no second wraith when the player hits an enemy one already holds", () => {
    install({ wraiths: 2 });
    const { allies } = setUp();
    allies.spawnNight();
    const wraiths = allies.livingAllies().filter((a) => a.kind === "wraith");

    allies.notePlayerDamaged("e1");
    allies.notePlayerDamaged("e1");

    expect(wraiths.filter((w) => w.holdId === "e1")).toHaveLength(1);
  });

  it("keeps both holds when every wraith is busy", () => {
    install({ wraiths: 2 });
    const { allies, enemies } = setUp();
    allies.spawnNight();
    enemies.push(makeEnemy("e1", 560, 400, 8000));
    enemies.push(makeEnemy("e2", 560, 460, 8000));
    enemies.push(makeEnemy("e3", 560, 520, 8000));
    const wraiths = allies.livingAllies().filter((a) => a.kind === "wraith");

    allies.notePlayerDamaged("e1");
    allies.notePlayerDamaged("e2");
    allies.notePlayerDamaged("e3");

    expect(wraiths.map((w) => w.holdId)).toEqual(["e1", "e2"]);
  });

  it("drops a hold target that died and settles near the player", () => {
    const { allies, enemies, player } = setUp();
    const wraith = allies.summon("wraith", player.x, player.y - 80);
    const enemy = makeEnemy("e1", player.x, player.y - 60);
    enemies.push(enemy);
    wraith.holdId = "e1";
    allies.tick(16);
    expect(wraith.holdId).toBe("e1");

    enemy.damageable.alive = false;
    allies.tick(16);
    expect(wraith.holdId).toBeNull();
  });
});

describe("a landed swing", () => {
  const swing = (setUpResult: ReturnType<typeof setUp>) => {
    const { allies, enemies } = setUpResult;
    const wraith = allies.summon("wraith", 500, 500);
    const enemy = makeEnemy("e1", 520, 500, 1000);
    enemies.push(enemy);
    wraith.holdId = "e1";
    for (let t = 0; t < 60; t++) {
      allies.tick(50);
      if (enemy.damageable.hp < 1000) break;
    }
    return { wraith, enemy };
  };

  it("adds the frost rider as a second hit", () => {
    state.source = { ...state.source, allyFrostRiderPct: 50 };
    const test = setUp();
    const { enemy } = swing(test);
    // 10 melee + 5 frost.
    expect(enemy.damageable.hp).toBe(985);
  });

  it("reports a crit so the damage number renders as one", () => {
    state.source = {
      ...state.source,
      critChancePct: 200,
      critDamagePct: 50,
    };
    const test = setUp();
    const wraith = test.allies.summon("wraith", 500, 500);
    const enemy = makeEnemy("e1", 520, 500, 1000);
    const onDamaged = vi.fn();
    enemy.damageable.onDamaged = onDamaged;
    test.enemies.push(enemy);
    wraith.holdId = "e1";
    for (let t = 0; t < 60 && enemy.damageable.hp === 1000; t++) {
      test.allies.tick(50);
    }
    expect(enemy.damageable.hp).toBe(985);
    expect(onDamaged).toHaveBeenCalledWith(
      15,
      expect.objectContaining({ origin: "ally" }),
      true,
    );
  });

  it("slows the target with Cold Hands inside the frost window", () => {
    install({
      allyOnHitSlow: { slowPct: 40, ms: 2000, windowMs: 5000 },
    });
    const test = setUp();
    test.allies.noteFrostCast(0);
    swing(test);
    expect(test.spies.applySlow).toHaveBeenCalledWith("e1", 40, 2000);
  });

  it("leaves the target unhasted once the frost window closes", () => {
    install({
      allyOnHitSlow: { slowPct: 40, ms: 2000, windowMs: 1000 },
    });
    const test = setUp();
    test.allies.noteFrostCast(0);
    // Well past the 1 s window.
    test.setNow(5000);
    swing(test);
    expect(test.spies.applySlow).not.toHaveBeenCalled();
  });

  it("reports the hit to Requiem and heals the player from the wraith's share", () => {
    install({ allySpellVamp: { pct: 5, ms: 2000 }, allyDamageHealPct: 50 });
    const test = setUp();
    swing(test);
    expect(test.spies.onAllyHit).toHaveBeenCalledWith(expect.any(String));
    expect(test.spies.healPlayer).toHaveBeenCalledWith(5);
  });

  it("banks Gravecall's charge on the killing blow", () => {
    install({
      zombieRevive: { kills: 5, allyKillsCount: 1, reductionPerRank: 0 },
    });
    const test = setUp();
    test.allies.summon("wraith", 500, 500);
    // Direct route: one swing that kills.
    const enemy = makeEnemy("e1", 500, 500, 1);
    test.enemies.push(enemy);
    const wraith = test.allies.livingAllies()[0]!;
    wraith.holdId = "e1";
    for (let t = 0; t < 60 && reviveCharge().kills === 0; t++) {
      test.allies.tick(50);
    }
    expect(reviveCharge().kills).toBe(1);
  });

  it("steals HP back for the ally that struck", () => {
    state.source = { ...state.source, allyLifeStealPct: 50 };
    const test = setUp();
    state.source = { ...state.source, allyLifeStealPct: 50 };
    swing(test);
    const wraith = test.allies.livingAllies()[0]!;
    expect(wraith.damageable.hp).toBe(wraith.damageable.maxHp);
  });
});

describe("hooks", () => {
  it("hurts one ally by id and ignores an unknown one", () => {
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    // The body's snapshotted armour share (20%) takes the hit to 8.
    allies.hurtAllyById(zombie.id, 10, "fire");
    expect(zombie.damageable.hp).toBe(42);
    allies.hurtAllyById("nobody", 10, "fire");
    allies.hurtAllyById(zombie.id, 10, "fire");
    expect(zombie.damageable.hp).toBe(34);
  });

  it("opens the frost window only when Cold Hands is learned", () => {
    const test = setUp();
    test.allies.noteFrostCast(0);
    // No node: nothing to open, and a later swing slows nothing.
    expect(test.spies.applySlow).not.toHaveBeenCalled();
  });

  it("points every living wraith at the enemy the player hurt", () => {
    install({ wraiths: 1 });
    const { allies, enemies } = setUp();
    const wraith = allies.summon("wraith", 500, 500);
    const dead = allies.summon("wraith", 500, 500);
    dead.damageable.alive = false;
    const zombie = allies.summon("zombie", 500, 500);
    enemies.push(makeEnemy("e9", 600, 600));

    allies.notePlayerDamaged("e9");

    expect(wraith.holdId).toBe("e9");
    expect(dead.holdId).toBeNull();
    expect(zombie.holdId).toBeNull();
  });

  it("draws one hold line per wraith with a living target", () => {
    const { allies, player, enemies } = setUp();
    const wraith = allies.summon("wraith", player.x, player.y - 40);
    const dead = allies.summon("wraith", player.x, player.y - 20);
    dead.holdId = "e1";
    dead.damageable.alive = false;
    allies.summon("zombie", player.x, player.y - 10);
    const enemy = makeEnemy("e1", player.x, player.y - 80);
    enemies.push(enemy);
    wraith.holdId = "e1";

    expect(allies.holdLines()).toEqual([
      {
        x: player.x,
        y: player.y - 40,
        targetX: player.x,
        targetY: player.y - 80,
      },
    ]);
    enemy.damageable.alive = false;
    expect(allies.holdLines()).toEqual([]);
  });

  it("ignores the player's damage when no wraith is learned", () => {
    const test = setUp();
    const wraith = test.allies.summon("wraith", 500, 500);
    test.allies.notePlayerDamaged("e1");
    expect(wraith.holdId).toBeNull();
  });
});

describe("Gravecall's raise", () => {
  it("refuses without a charge, and reports what is missing", () => {
    install({
      zombieRevive: { kills: 5, allyKillsCount: 1, reductionPerRank: 0 },
    });
    const { allies } = setUp();
    expect(allies.reviveState()).toEqual({
      learned: true,
      kills: 0,
      required: 5,
      zombies: 0,
      canRaise: false,
    });
    expect(allies.raiseZombie()).toBe(false);
    expect(allies.aliveCount()).toBe(0);
  });

  it("raises a zombie at the player once the charge is full", () => {
    install({
      zombieRevive: { kills: 5, allyKillsCount: 5, reductionPerRank: 0 },
    });
    const { allies, player } = setUp();
    noteAllyKillingBlow();
    expect(allies.reviveState().canRaise).toBe(true);

    expect(allies.raiseZombie()).toBe(true);
    expect(allies.reviveState().zombies).toBe(1);
    expect(allies.reviveState().kills).toBe(0);
    const zombie = allies.livingAllies()[0]!;
    expect(zombie.sprite.x).toBeGreaterThan(player.x);
    expect(zombie.sprite.y).toBeGreaterThan(player.y);
  });

  it("keeps the roster at two zombies", () => {
    install({
      zombieRevive: { kills: 5, allyKillsCount: 5, reductionPerRank: 0 },
    });
    const { allies } = setUp();
    // Each raise spends the charge, so bank it again before the next.
    for (let i = 0; i < 2; i++) {
      noteAllyKillingBlow();
      expect(allies.raiseZombie()).toBe(true);
    }
    noteAllyKillingBlow();
    expect(allies.reviveState().canRaise).toBe(false);
    expect(allies.raiseZombie()).toBe(false);
    expect(allies.reviveState().zombies).toBe(2);
  });
});

describe("roster bookkeeping", () => {
  it("reports nothing when the cleared roster holds no living ally", () => {
    const { allies, spies } = setUp();
    const zombie = allies.summon("zombie", 0, 0);
    zombie.damageable.alive = false;

    allies.killAll();
    expect(spies.onAlliesCleared).not.toHaveBeenCalled();

    const again = allies.summon("zombie", 0, 0);
    again.damageable.alive = false;
    allies.clear();
    expect(spies.onAlliesCleared).not.toHaveBeenCalled();
  });

  it("treats a host without an obstacle lookup as an open field", () => {
    const { allies } = setUp([], { obstacles: undefined });
    const zombie = allies.summon("zombie", 200, 200);

    expect(() => allies.tick(16)).not.toThrow();
    expect(Number.isFinite(zombie.sprite.x)).toBe(true);
    expect(Number.isFinite(zombie.sprite.y)).toBe(true);
  });

  it("counts only the living, and lists only zombies as enemy targets", () => {
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 0, 0);
    const wraith = allies.summon("wraith", 0, 0);
    expect(allies.targetableAllies()).toEqual([zombie]);
    zombie.damageable.alive = false;
    expect(allies.targetableAllies()).toEqual([]);
    expect(allies.aliveCount()).toBe(1);
    expect(allies.livingAllies()).toEqual([wraith]);
  });

  it("drops dead bodies on the next tick and reports each death", () => {
    const { allies, spies } = setUp();
    const zombie = allies.summon("zombie", 500, 500);
    zombie.damageable.alive = false;
    allies.tick(16);
    expect(allies.aliveCount()).toBe(0);
    expect(spies.onAllyDeath).toHaveBeenCalledTimes(1);
  });

  it("clears the roster without death procs at night end, or fully on reset", () => {
    const { allies, spies } = setUp();
    allies.summon("zombie", 0, 0);
    allies.summon("wraith", 0, 0);
    allies.killAll();
    expect(allies.aliveCount()).toBe(0);
    expect(spies.onAllyDeath).not.toHaveBeenCalled();

    const again = allies.summon("wraith", 0, 0);
    expect(again.id).toContain("ally_wraith_");
    allies.clear();
    expect(allies.aliveCount()).toBe(0);
    // The serial restarts with the night, so ids stay short.
    expect(allies.summon("wraith", 0, 0).id).toBe("ally_wraith_0");
  });
});

describe("chase and phase bookkeeping", () => {
  it("skips corpses when picking what to chase", () => {
    const { allies, enemies } = setUp();
    allies.summon("zombie", 100, 100);
    const corpse = makeEnemy("dead", 105, 100);
    corpse.damageable.alive = false;
    const live = makeEnemy("live", 200, 100);
    enemies.push(corpse, live);
    for (let t = 0; t < 80 && live.damageable.hp === 100; t++) allies.tick(50);
    expect(live.damageable.hp).toBeLessThan(100);
  });

  it("cycles windup, active, recovery and back to idle", () => {
    const { allies, enemies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    enemies.push(makeEnemy("e1", 120, 100, 5000));
    const phases = new Set<string>([zombie.phase]);
    for (let t = 0; t < 400; t++) {
      allies.tick(50);
      phases.add(zombie.phase);
    }
    expect([...phases].sort()).toEqual([
      "active",
      "idle",
      "recovery",
      "windup",
    ]);
  });

  it("walks straight at the goal when the plan has no waypoints", () => {
    state.blocked = true;
    const { allies } = setUp();
    const zombie = allies.summon("zombie", 100, 100);
    allies.tick(16);
    const x = zombie.sprite.x;
    allies.tick(16);
    expect(zombie.sprite.x).toBeGreaterThan(x);
  });
});

describe("leash disposition labels", () => {
  it("reads attacking, idle follow and leash recall from movement rules", () => {
    const { allies, player, enemies } = setUp();
    const wraith = allies.summon("wraith", player.x, player.y);
    expect(allies.dispositionFor(wraith)).toBe("idle_follow");
    enemies.push(makeEnemy("e1", player.x, player.y - 50));
    wraith.holdId = "e1";
    expect(allies.dispositionFor(wraith)).toBe("attacking");
    wraith.sprite.x = 0;
    wraith.sprite.y = 0;
    expect(allies.dispositionFor(wraith)).toBe("leash_recall");

    const zombie = allies.summon("zombie", player.x + 40, player.y);
    enemies.push(makeEnemy("e2", player.x + 200, player.y));
    expect(allies.dispositionFor(zombie)).toBe("attacking");
    enemies.length = 0;
    zombie.sprite.x = player.x + 500;
    expect(allies.dispositionFor(zombie)).toBe("leash_recall");
  });
});

describe("holds and lifesteal edges", () => {
  it("walks to the player when it has nothing to hold", () => {
    const { allies, player } = setUp();
    const wraith = allies.summon("wraith", player.x + 10, player.y);
    allies.tick(50);
    expect(wraith.holdId).toBeNull();
  });

  it("holds a swing that the arc does not reach", () => {
    const { allies, enemies } = setUp();
    const wraith = allies.summon("wraith", 500, 500);
    const enemy = makeEnemy("e1", 520, 500, 5000);
    enemies.push(enemy);
    wraith.holdId = "e1";
    for (let t = 0; t < 60 && wraith.phase !== "active"; t++) allies.tick(50);
    expect(wraith.phase).toBe("active");

    // A fresh swing resolves while the target stands outside its arc.
    enemy.sprite.x = 3000;
    enemy.sprite.y = 3000;
    wraith.hitThisSwing = false;
    const hp = enemy.damageable.hp;
    allies.tick(1);

    expect(enemy.damageable.hp).toBe(hp);
    expect(wraith.hitThisSwing).toBe(false);
  });

  it("banks a lifesteal until it is a whole point", () => {
    state.source = { ...state.source, allyLifeStealPct: 1 };
    const { allies, enemies } = setUp();
    const wraith = allies.summon("wraith", 500, 500);
    wraith.damageable.hp = 1;
    const enemy = makeEnemy("e1", 520, 500, 5000);
    enemies.push(enemy);
    wraith.holdId = "e1";
    for (let t = 0; t < 60 && enemy.damageable.hp === 5000; t++)
      allies.tick(50);
    // 10 damage at 1% banks 0.1 HP, so nothing is added yet.
    expect(wraith.damageable.hp).toBe(1);
    expect(wraith.lifeStealCarry).toBeGreaterThan(0);
  });
});

describe("the scene's scene handle", () => {
  it("is the scene the allies were built on", () => {
    const test = setUp();
    expect(test.allies.summon("zombie", 0, 0).sprite.scene).toBe(
      test.scene as unknown as Phaser.Scene,
    );
  });
});
