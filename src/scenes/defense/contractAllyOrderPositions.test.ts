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
        maxX: 1000,
        maxY: 1000,
      }),
    obstacles: () => [],
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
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
  return { allies, player, enemies };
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

describe("contract ally order positioning", () => {
  it("changes tank and healer posts when the squad order changes", () => {
    const follow = setUp();
    follow.enemies.push(makeEnemy("wave", 500, 760));
    tickFor(follow.allies, 36);
    const followTankY = tankOf(follow.allies).sprite.y;
    const followHealerY = healerOf(follow.allies).sprite.y;
    expect(followTankY).toBeGreaterThan(follow.player.y);
    expect(followHealerY).toBeLessThan(followTankY);

    const hold = setUp();
    hold.allies.setSquadOrder("hold");
    const post = hold.allies.currentHoldPost()!;
    hold.player.y = 280;
    hold.enemies.push(makeEnemy("far", 500, 860));
    tickFor(hold.allies, 36);
    expect(Math.abs(tankOf(hold.allies).sprite.y - post.y)).toBeLessThan(160);
    expect(tankOf(hold.allies).sprite.y).toBeGreaterThan(hold.player.y);

    const charge = setUp();
    charge.allies.setSquadOrder("charge");
    charge.enemies.push(makeEnemy("wave", 500, 760));
    tickFor(charge.allies, 36);
    expect(tankOf(charge.allies).sprite.y).toBeGreaterThan(followTankY - 8);
    expect(healerOf(charge.allies).sprite.y).toBeLessThan(
      tankOf(charge.allies).sprite.y,
    );

    const regroup = setUp();
    const regroupTank = tankOf(regroup.allies);
    regroupTank.sprite.x = 500;
    regroupTank.sprite.y = 820;
    regroup.allies.setSquadOrder("regroup");
    tickFor(regroup.allies, 36);
    expect(regroupTank.sprite.y).toBeLessThan(820);
    expect(
      Math.hypot(
        regroupTank.sprite.x - regroup.player.x,
        regroupTank.sprite.y - regroup.player.y,
      ),
    ).toBeLessThan(280);
  });
});
