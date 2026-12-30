import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  enemyHit,
  playerTalentHit,
} from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { findTalent } from "../../talents/talentRanks";
import { abilityAtRank } from "../../talents/talentAbilities";
import type { TalentAbility } from "../../talents/talentTypes";
import { DefenseContractAllies } from "./DefenseContractAllies";
import type { EnemyInstance } from "../../entities/Enemy";
import { buildNavGrid } from "../../pathfinding/grid";
import type { TalentAbilities } from "../../talents/talentAbilities";
import { emptyAbilities } from "../../talents/talentAbilities";
import {
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import { resetAllyTalentState } from "../../talents/talentBoneChoir";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import type { SolidRect } from "../../entities/allyBodySeparation";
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
  const navGrid = buildNavGrid([], 16, 0, undefined, undefined, {
    minX: 0,
    minY: 0,
    maxX: 1000,
    maxY: 1000,
  });
  const graphics: ReturnType<typeof fakeGameObject>[] = [];
  (scene as unknown as { add: Record<string, unknown> }).add = {
    ...(scene as unknown as { add: Record<string, unknown> }).add,
    graphics: () => {
      const g = fakeGameObject("graphics");
      graphics.push(g);
      return g;
    },
  };
  const host: DefenseAlliesHost = {
    scene: asScene(scene),
    wu: (n) => n,
    timeNow: () => now,
    player: () => player,
    enemies: () => enemies,
    navGrid: () => navGrid,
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
    host,
    graphics,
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

const boneNode = findTalent(getTalentCatalog(), "bone_wall")!.node;
const baseAbility = (
  boneNode.perRank as unknown as { abilities: TalentAbility[] }
).abilities[0]!;

function wallRank(rank: number) {
  const a = abilityAtRank(baseAbility, rank);
  if (a.kind !== "boneWall") throw new Error("Bone Wall ability missing");
  const { kind: _kind, ...spec } = a;
  return spec;
}

function setupWall(rank = 1) {
  const status = new EnemySpellStatusMap();
  const t = setUp([], {
    applySlow: (id, pct, ms) => status.applySlow(id, pct, ms),
    applyCurse: (id, pct, ms) => status.applyCurse(id, pct, ms),
  });
  install({ boneWall: wallRank(rank) });
  return { ...t, status };
}

describe("Bone Wall", () => {
  it("ships three ranks that lengthen and strengthen the wall", () => {
    expect(boneNode.maxRank).toBe(3);
    expect(boneNode.perRank.modifiers ?? []).toEqual([]);
    expect([1, 2, 3].map((r) => wallRank(r))).toEqual([
      { hp: 60, ms: 4000, damage: 2, slowPct: 10, cursePct: 5, debuffMs: 2000 },
      {
        hp: 120,
        ms: 6000,
        damage: 4,
        slowPct: 15,
        cursePct: 10,
        debuffMs: 2000,
      },
      {
        hp: 180,
        ms: 8000,
        damage: 6,
        slowPct: 20,
        cursePct: 15,
        debuffMs: 2000,
      },
    ]);
  });

  it.each(["zombie", "wraith"] as const)(
    "rises where a %s dies and absorbs hits",
    (kind) => {
      const t = setupWall(2);
      const ally = t.allies.summon(kind, 200, 300);
      ally.damageable.hp = 0;
      ally.damageable.alive = false;
      t.allies.tick(16);
      const walls = t.allies.boneWalls.living();
      expect(walls).toHaveLength(1);
      const wall = walls[0]!;
      expect([wall.x, wall.y]).toEqual([200, 300]);
      expect(wall.damageable.hp).toBe(120);
      expect(t.allies.aliveCount()).toBe(0);

      t.allies.boneWalls.hurtById(wall.id, 20, "impact");
      expect(wall.damageable.hp).toBe(100);
      applyDamage(
        wall.damageable,
        enemyHit(1000, "impact", "weapon", "projectile"),
      );
      expect(t.allies.boneWalls.living()).toHaveLength(0);
      t.allies.tick(16);
      expect(t.graphics[0]!.destroyed).toBe(true);
      // A destroyed wall does not raise another one.
      expect(t.allies.boneWalls.living()).toHaveLength(0);
    },
  );

  it("rises for a contract ally too", () => {
    const t = setupWall();
    const contracts = new DefenseContractAllies({
      scene: t.host.scene,
      wu: t.host.wu,
      player: t.host.player,
      enemies: t.host.enemies,
      navGrid: t.host.navGrid,
      obstacles: () => [],
      bounds: t.host.bounds,
      applySlow: t.host.applySlow,
      onAllyDeathAt: (x, y) => t.allies.raiseBoneWall(x, y),
    });
    const dead = {
      sprite: { x: 150, y: 250, destroy: vi.fn() },
      damageable: { alive: false },
    };
    (contracts as unknown as { allies: unknown[] }).allies.push(dead);
    contracts.tick(16);
    expect(t.allies.boneWalls.living().map((w) => [w.x, w.y])).toEqual([
      [150, 250],
    ]);
  });

  it.each([1, 2, 3])("expires after its rank %i duration", (rank) => {
    const t = setupWall(rank);
    t.allies.raiseBoneWall(200, 300);
    const ms = wallRank(rank).ms;
    t.allies.tick(ms - 500);
    expect(t.allies.boneWalls.living()).toHaveLength(1);
    expect(t.graphics[0]!.alpha).toBe(0.5);
    t.allies.tick(500);
    expect(t.allies.boneWalls.living()).toHaveLength(0);
    expect(t.graphics[0]!.destroyed).toBe(true);
  });

  it("raises nothing without the talent, and clears walls at night end", () => {
    const plain = setUp();
    const ally = plain.allies.summon("zombie", 200, 300);
    ally.damageable.alive = false;
    plain.allies.tick(16);
    expect(plain.allies.boneWalls.living()).toHaveLength(0);

    const t = setupWall();
    t.allies.summon("zombie", 200, 300);
    t.allies.raiseBoneWall(100, 100);
    t.allies.killAll();
    t.allies.tick(16);
    expect(t.allies.boneWalls.living()).toHaveLength(0);
    expect(t.graphics[0]!.destroyed).toBe(true);

    t.allies.raiseBoneWall(100, 100);
    t.allies.clear();
    expect(t.allies.boneWalls.living()).toHaveLength(0);
    expect(t.graphics[1]!.destroyed).toBe(true);
  });

  it("damages, slows and curses a touching enemy, with a cooldown", () => {
    const t = setupWall(1);
    t.allies.raiseBoneWall(200, 300);
    const near = makeEnemy("near", 210, 300);
    const far = makeEnemy("far", 600, 600);
    const dead = makeEnemy("dead", 200, 300);
    dead.damageable.alive = false;
    t.enemies.push(near, far, dead);

    t.allies.tick(16);
    expect(near.damageable.hp).toBe(98);
    expect(t.status.slowFraction("near")).toBeCloseTo(0.1);
    expect(t.status.moveSpeedMultiplier("near")).toBeCloseTo(0.9);
    expect(t.status.cursePct("near")).toBe(5);
    expect(far.damageable.hp).toBe(100);
    expect(t.status.cursePct("far")).toBe(0);
    expect(dead.damageable.hp).toBe(100);

    t.allies.tick(500);
    expect(near.damageable.hp).toBe(98);
    t.allies.tick(1000);
    expect(near.damageable.hp).toBe(96);
  });

  it("retaliates when a ranged or sweeping enemy hits it, even on the final hit", () => {
    const t = setupWall(3);
    t.allies.raiseBoneWall(200, 300);
    const wall = t.allies.boneWalls.living()[0]!;
    const archer = makeEnemy("archer", 600, 600);
    const sweeper = makeEnemy("sweeper", 620, 600);
    t.enemies.push(archer, sweeper);

    applyDamage(wall.damageable, playerTalentHit(1, "impact", "instant"));
    applyDamage(
      wall.damageable,
      enemyHit(5, "impact", "weapon", "projectile", {
        sourceEnemyId: "archer",
      }),
    );
    expect(archer.damageable.hp).toBe(100);
    t.allies.boneWalls.flushRetaliation();
    expect(archer.damageable.hp).toBe(94);
    expect(t.status.cursePct("archer")).toBe(15);
    expect(t.status.moveSpeedMultiplier("archer")).toBeCloseTo(0.8);

    expect(t.allies.boneWalls.hurtById("missing", 5, "impact")).toBe(0);
    t.allies.boneWalls.hurtById(wall.id, 1000, "impact", "sweeper");
    expect(wall.damageable.alive).toBe(false);
    t.allies.boneWalls.flushRetaliation();
    expect(sweeper.damageable.hp).toBe(94);
    expect(t.status.cursePct("sweeper")).toBe(15);
  });
  it("raises one wall per minion and drops pending retaliation when the night ends", () => {
    const t = setupWall();
    const zombie = t.allies.summon("zombie", 200, 300);
    const wraith = t.allies.summon("wraith", 250, 300);
    zombie.damageable.alive = false;
    wraith.damageable.alive = false;
    t.allies.tick(16);
    t.allies.tick(16);
    const walls = t.allies.boneWalls.living();
    expect(walls).toHaveLength(2);

    const enemy = makeEnemy("enemy", 600, 600);
    const reused = makeEnemy("reused", 650, 600);
    t.enemies.push(enemy, reused);
    t.allies.boneWalls.hurtById(walls[0]!.id, 5, "impact", reused.id);
    reused.id = "new-enemy";
    t.allies.boneWalls.flushRetaliation();
    expect(reused.damageable.hp).toBe(100);

    t.allies.boneWalls.hurtById(walls[1]!.id, 5, "impact", enemy.id);
    t.allies.killAll();
    t.allies.boneWalls.flushRetaliation();
    expect(enemy.damageable.hp).toBe(100);
    expect(t.allies.boneWalls.living()).toHaveLength(0);
  });

  it("ignores hits from unknown or already dead attackers", () => {
    const t = setupWall();
    t.allies.raiseBoneWall(200, 300);
    const wall = t.allies.boneWalls.living()[0]!;
    const dead = makeEnemy("dead", 600, 600);
    dead.damageable.alive = false;
    t.enemies.push(dead);
    t.allies.boneWalls.hurtById(wall.id, 5, "impact", "unknown");
    t.allies.boneWalls.hurtById(wall.id, 5, "impact", "dead");
    t.allies.boneWalls.flushRetaliation();
    expect(wall.damageable.hp).toBe(50);
    expect(dead.damageable.hp).toBe(100);
    expect(t.status.cursePct("dead")).toBe(0);
  });
});
