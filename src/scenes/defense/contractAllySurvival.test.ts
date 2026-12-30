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

const TANK: AllyDef = {
  id: "militia-captain",
  displayName: "Captain Thess",
  defenseSpawn: { lane: "south", offsetWu: 80 },
  enemyTemplateId: "bruiser",
  hpMul: 8,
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
  defenseSpawn: { lane: "north", offsetWu: 80 },
  enemyTemplateId: "skirmisher",
  hpMul: 2,
  damageMul: 0.4,
  role: "healer",
  ai: "fieldHeal",
  kit: { healAmount: 20, healIntervalMs: 400, healRangeWu: 176 },
};

const TRAPPER: AllyDef = {
  ...HEALER,
  id: "snare-setter",
  displayName: "Nell Wire",
  role: "trapper",
  ai: "snareLine",
  kit: {
    snareRadiusWu: 52,
    snareSlowPct: 0.5,
    snareSlowMs: 2000,
    snareCooldownMs: 800,
    snareLifeMs: 4000,
    maxSnares: 4,
  },
};

const CFG: AlliesConfig = { allies: [TANK, HEALER, TRAPPER] };
const DEFS: Record<string, EnemyDef> = {
  bruiser: enemyDef({ hp: 100, speedWu: 49, bodyRadiusWu: 16 }),
  skirmisher: enemyDef({ hp: 40, speedWu: 119, bodyRadiusWu: 12 }),
};

function makeEnemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    defId: "grunt",
    behavior: "melee",
    sprite: { x, y },
    damageable: {
      id,
      hp: 400,
      maxHp: 400,
      alive: true,
      team: "enemy",
      damageTakenMult: 1,
      flatDamageTaken: 0,
    },
  } as unknown as EnemyInstance;
}

function makeHost(
  player: {
    x: number;
    y: number;
    damageable: {
      id: string;
      hp: number;
      maxHp: number;
      alive: boolean;
      team: "player";
    };
  },
  enemies: EnemyInstance[],
): DefenseContractAlliesHost {
  const scene = fakeScene();
  const sprite = (x: number, y: number, key: string) => {
    const go = fakeGameObject("physics.sprite", [x, y, key]);
    go.scene = scene;
    const body = go.body as Record<string, unknown>;
    body.setCircle = () => go.body;
    return go;
  };
  (scene as unknown as { physics: unknown }).physics = { add: { sprite } };
  return {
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
}

function stepWave(
  player: { x: number; y: number },
  enemies: EnemyInstance[],
  allies: DefenseContractAllies,
  deathAt: Record<string, number>,
  t: number,
  dt: number,
): void {
  for (const enemy of enemies) {
    const dx = player.x - enemy.sprite.x;
    const dy = player.y - enemy.sprite.y;
    const len = Math.hypot(dx, dy) || 1;
    enemy.sprite.x += (dx / len) * 5;
    enemy.sprite.y += (dy / len) * 5;
  }
  allies.tick(dt);
  for (const ally of allies.livingAllies()) {
    for (const enemy of enemies) {
      const d = Math.hypot(
        ally.sprite.x - enemy.sprite.x,
        ally.sprite.y - enemy.sprite.y,
      );
      if (d > 36) continue;
      ally.damageable.hp -= 9;
      if (ally.damageable.hp > 0) continue;
      ally.damageable.alive = false;
      deathAt[ally.allyId] ??= t + dt;
    }
  }
}

describe("contract ally survival", () => {
  it("keeps supports alive longer than a front-line rush while tanks hold", () => {
    const player = {
      x: 500,
      y: 500,
      damageable: {
        id: "hero",
        hp: 200,
        maxHp: 200,
        alive: true,
        team: "player" as const,
      },
    };
    const enemies = [
      makeEnemy("e1", 500, 760),
      makeEnemy("e2", 470, 780),
      makeEnemy("e3", 530, 780),
    ];
    const allies = new DefenseContractAllies(makeHost(player, enemies));
    allies.spawnNight(
      [
        { allyId: "militia-captain", nightsLeft: 1 },
        { allyId: "chapel-medic", nightsLeft: 1 },
        { allyId: "snare-setter", nightsLeft: 1 },
      ],
      CFG,
      DEFS,
    );

    const deathAt: Record<string, number> = {};
    const dt = 100;
    const horizon = 12_000;
    for (let t = 0; t < horizon; t += dt) {
      stepWave(player, enemies, allies, deathAt, t, dt);
    }

    expect(deathAt["chapel-medic"] ?? horizon).toBeGreaterThan(10_000);
    expect(deathAt["snare-setter"] ?? horizon).toBeGreaterThan(10_000);
    const tank = allies
      .livingAllies()
      .find((a) => a.allyId === "militia-captain");
    const medic = allies
      .livingAllies()
      .find((a) => a.allyId === "chapel-medic");
    expect(tank).toBeDefined();
    expect(medic).toBeDefined();
    const threat = enemies[0]!;
    expect(
      Math.hypot(
        tank!.sprite.x - threat.sprite.x,
        tank!.sprite.y - threat.sprite.y,
      ),
    ).toBeLessThan(
      Math.hypot(
        medic!.sprite.x - threat.sprite.x,
        medic!.sprite.y - threat.sprite.y,
      ),
    );
  });

  it("legacy chase: fast supports reach the wave first and die quickly", () => {
    const medic = { x: 500, y: 430, hp: 82, speed: 119 };
    const tank = { x: 500, y: 380, hp: 860, speed: 49 };
    const enemy = { x: 500, y: 760 };
    let medicDeath = 12_000;
    let tankDeath = 12_000;
    for (let t = 0; t < 12_000; t += 100) {
      enemy.y -= 5;
      const chase = (body: {
        x: number;
        y: number;
        hp: number;
        speed: number;
      }) => {
        const dy = enemy.y - body.y;
        const step = body.speed * 0.1;
        if (Math.abs(dy) > 8)
          body.y += Math.sign(dy) * Math.min(step, Math.abs(dy));
        if (Math.abs(enemy.y - body.y) <= 36) body.hp -= 9;
      };
      chase(medic);
      chase(tank);
      if (medic.hp <= 0 && medicDeath === 12_000) medicDeath = t + 100;
      if (tank.hp <= 0 && tankDeath === 12_000) tankDeath = t + 100;
    }
    expect(medicDeath).toBeLessThan(10_000);
    expect(medicDeath).toBeLessThan(tankDeath);
  });
});
