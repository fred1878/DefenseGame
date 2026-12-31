import { describe, expect, it, vi } from "vitest";
import type { EnemyDef } from "../../core/data/DataStore";
import type { AlliesConfig, AllyDef } from "../../core/data/normalizeAllies";
import type { EnemyInstance } from "../../entities/Enemy";
import { buildNavGrid } from "../../pathfinding/grid";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import {
  DefenseContractAllies,
  type DefenseContractAlliesHost,
} from "./DefenseContractAllies";

function enemyDef(): EnemyDef {
  return {
    hp: 100,
    speedWu: 80,
    damage: 10,
    damageType: "slashing",
    weight: 1,
    challengeRating: 1,
    behavior: "melee",
    textureKey: "enemy_grunt",
    displayName: "Grunt",
    bodyRadiusWu: 12,
    combat: {},
  } as unknown as EnemyDef;
}

const TANK: AllyDef = {
  id: "militia-captain",
  displayName: "Captain Thess",
  defenseSpawn: { lane: "south", offsetWu: 40 },
  enemyTemplateId: "grunt",
  hpMul: 2,
  damageMul: 0.8,
  role: "tank",
  ai: "tankHold",
  kit: { interceptRangeWu: 340 },
  contractNightsDefault: 3,
};

const HEALER: AllyDef = {
  ...TANK,
  id: "chapel-medic",
  displayName: "Sister Hale",
  defenseSpawn: { lane: "north", offsetWu: 40 },
  role: "healer",
  ai: "fieldHeal",
  kit: { healAmount: 20, healIntervalMs: 800, healRangeWu: 176 },
};

const CFG: AlliesConfig = { allies: [TANK, HEALER] };
const DEFS: Record<string, EnemyDef> = { grunt: enemyDef() };

function makeEnemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    defId: "grunt",
    behavior: "melee",
    sprite: { x, y },
    damageable: {
      id,
      hp: 80,
      maxHp: 80,
      alive: true,
      team: "enemy",
      damageTakenMult: 1,
      flatDamageTaken: 0,
    },
  } as unknown as EnemyInstance;
}

function setUp() {
  const scene = fakeScene();
  const sprite = (x: number, y: number, key: string) => {
    const go = fakeGameObject("physics.sprite", [x, y, key]);
    go.scene = scene;
    const body = go.body as Record<string, unknown>;
    body.setCircle = () => go.body;
    return go;
  };
  (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
  const player = {
    x: 500,
    y: 500,
    damageable: {
      id: "hero",
      hp: 80,
      maxHp: 100,
      alive: true,
      team: "player" as const,
    },
  };
  const enemies: EnemyInstance[] = [];
  const host: DefenseContractAlliesHost = {
    scene: asScene(scene),
    wu: (n) => n,
    player: () => player,
    enemies: () => enemies,
    navGrid: () =>
      buildNavGrid([], 16, 0, undefined, undefined, {
        minX: 0,
        minY: 0,
        maxX: 1400,
        maxY: 1400,
      }),
    obstacles: () => [],
    bounds: () => ({ x: 0, y: 0, width: 1400, height: 1400 }),
    applySlow: vi.fn(),
  };
  const allies = new DefenseContractAllies(host);
  allies.spawnNight(
    [
      { allyId: "militia-captain", nightsLeft: 1 },
      { allyId: "chapel-medic", nightsLeft: 1 },
    ],
    CFG,
    DEFS,
  );
  return { scene, allies, player, enemies };
}

function tickFor(allies: DefenseContractAllies, frames: number): void {
  for (let i = 0; i < frames; i++) allies.tick(50);
}

function tankOf(allies: DefenseContractAllies) {
  return allies.livingAllies().find((ally) => ally.spec.role === "tank")!;
}

function healerOf(allies: DefenseContractAllies) {
  return allies.livingAllies().find((ally) => ally.spec.role === "healer")!;
}

function dist(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe("contract ally order positioning", () => {
  it("settles tanks at distinct Follow, Hold, Charge, and Back distances", () => {
    const follow = setUp();
    tankOf(follow.allies).sprite.x = follow.player.x;
    tankOf(follow.allies).sprite.y = follow.player.y;
    tickFor(follow.allies, 48);
    const followTankDist = dist(tankOf(follow.allies).sprite, follow.player);
    expect(followTankDist).toBeGreaterThan(28);
    expect(followTankDist).toBeLessThan(72);
    expect(healerOf(follow.allies).sprite.y).toBeLessThan(
      tankOf(follow.allies).sprite.y,
    );

    const hold = setUp();
    hold.allies.setSquadOrder("hold");
    const post = hold.allies.currentHoldPost()!;
    hold.player.y = 280;
    hold.enemies.push(makeEnemy("far", 500, 980));
    tickFor(hold.allies, 48);
    expect(dist(tankOf(hold.allies).sprite, post)).toBeLessThan(80);
    expect(dist(tankOf(hold.allies).sprite, hold.player)).toBeGreaterThan(180);

    const charge = setUp();
    charge.allies.setSquadOrder("charge");
    tankOf(charge.allies).sprite.x = charge.player.x;
    tankOf(charge.allies).sprite.y = charge.player.y;
    tickFor(charge.allies, 48);
    const chargeTankDist = dist(tankOf(charge.allies).sprite, charge.player);
    expect(chargeTankDist).toBeGreaterThan(96);
    expect(chargeTankDist).toBeLessThan(130);
    expect(chargeTankDist).toBeGreaterThan(followTankDist + 24);
    expect(healerOf(charge.allies).sprite.y).toBeLessThan(
      tankOf(charge.allies).sprite.y,
    );
    expect(dist(healerOf(charge.allies).sprite, charge.player)).toBeLessThan(
      180,
    );

    const regroup = setUp();
    const regroupTank = tankOf(regroup.allies);
    regroupTank.sprite.x = 500;
    regroupTank.sprite.y = 820;
    regroup.allies.setSquadOrder("regroup");
    tickFor(regroup.allies, 80);
    expect(dist(regroupTank.sprite, regroup.player)).toBeLessThan(60);
    expect(regroupTank.sprite.y).toBeLessThan(560);
  });

  it("lets Hold Hale heal a wounded ally when the hero is outside the leash", () => {
    const { allies, player } = setUp();
    allies.setSquadOrder("hold");
    const post = allies.currentHoldPost()!;
    const tank = tankOf(allies);
    const healer = healerOf(allies);
    tank.sprite.x = post.x + 200;
    tank.sprite.y = post.y;
    tank.damageable.hp = Math.round(tank.damageable.maxHp * 0.4);
    healer.sprite.x = post.x;
    healer.sprite.y = post.y;
    player.x = post.x;
    player.y = post.y - 280;
    player.damageable.hp = 8;
    for (let i = 0; i < 36; i++) {
      tank.sprite.x = post.x + 200;
      tank.sprite.y = post.y;
      allies.tick(50);
    }
    expect(dist(healer.sprite, tank.sprite)).toBeLessThan(170);
    expect(healer.sprite.x).toBeGreaterThan(post.x + 20);
    expect(dist(healer.sprite, player)).toBeGreaterThan(220);
  });

  it("lets Hold supports kite a nearby enemy just outside the leash", () => {
    const { allies, enemies } = setUp();
    allies.setSquadOrder("hold");
    const post = allies.currentHoldPost()!;
    const healer = healerOf(allies);
    healer.sprite.x = post.x;
    healer.sprite.y = post.y + 210;
    enemies.push(makeEnemy("edge", post.x + 90, post.y + 210));
    expect(dist(enemies[0]!.sprite, post)).toBeGreaterThan(220);
    expect(dist(healer.sprite, enemies[0]!.sprite)).toBeLessThan(112);
    tickFor(allies, 20);
    expect(dist(healer.sprite, post)).toBeLessThanOrEqual(224);
    expect(healer.sprite.x).toBeLessThan(post.x - 12);
  });

  it("keeps Charge tanks and Hale inside the hero leash", () => {
    const { allies, player, enemies } = setUp();
    allies.setSquadOrder("charge");
    enemies.push(makeEnemy("beyond-leash", player.x, player.y + 450));
    enemies.push(makeEnemy("far-chain", player.x, player.y + 620));
    tickFor(allies, 80);
    expect(dist(tankOf(allies).sprite, player)).toBeLessThan(180);
    expect(dist(healerOf(allies).sprite, player)).toBeLessThan(220);
    expect(healerOf(allies).sprite.y).toBeLessThan(tankOf(allies).sprite.y);
  });

  it("sends Back tanks home instead of peeling a support-side enemy", () => {
    const { allies, player, enemies } = setUp();
    const tank = tankOf(allies);
    const healer = healerOf(allies);
    tank.sprite.x = player.x;
    tank.sprite.y = player.y + 320;
    healer.sprite.x = player.x + 70;
    healer.sprite.y = player.y + 200;
    allies.setSquadOrder("regroup");
    enemies.push(makeEnemy("near-support", player.x + 140, player.y + 200));
    expect(dist(enemies[0]!.sprite, tank.sprite)).toBeGreaterThan(100);
    expect(dist(enemies[0]!.sprite, player)).toBeGreaterThan(100);
    tickFor(allies, 80);
    expect(dist(tank.sprite, player)).toBeLessThan(120);
    expect(tank.sprite.y).toBeLessThan(player.y + 200);
  });

  it("draws a Hold marker with a dark outline and banner", () => {
    const { scene, allies } = setUp();
    allies.setSquadOrder("hold");
    const markers = scene.made("container");
    expect(markers.length).toBeGreaterThan(0);
    expect(scene.made("circle").length).toBeGreaterThan(1);
    expect(scene.made("rectangle").length).toBeGreaterThan(1);
  });
});
