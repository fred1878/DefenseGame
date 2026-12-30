import { describe, expect, it, vi } from "vitest";
import { setAdventureActorScale } from "../config/worldScale";
import { asScene, fakeScene } from "../test/fakeScene";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import * as entityPhysics from "../entities/entityPhysics";

const mocks = vi.hoisted(() => ({
  lob: vi.fn(() => ({
    id: "el_1",
    sprite: {},
  })),
}));

vi.mock("../entities/EnemyRangedCombat", async (orig) => ({
  ...(await orig<typeof import("../entities/EnemyRangedCombat")>()),
  updateLobberCombat: () => ({
    spawnLob: {
      fromX: 0,
      fromY: 0,
      toX: 100,
      toY: 0,
      damage: 5,
      blastRadius: 40,
      blastDamageScale: 1,
    },
  }),
}));
vi.mock("../entities/Projectile", async (orig) => ({
  ...(await orig<typeof import("../entities/Projectile")>()),
  spawnEnemyLobProjectile: mocks.lob,
}));

import {
  enemyCombatTick,
  type EnemyCombatTickContext,
} from "./enemyCombatModules";

function context(
  enemy: ReturnType<typeof mockEnemyInstance>,
): EnemyCombatTickContext {
  const scene = asScene(fakeScene());
  (enemy.sprite as { scene: unknown }).scene = scene;
  return {
    scene,
    enemy,
    target: { kind: "player", x: 30, y: 0, radius: 5 } as never,
    delta: 16,
    playerX: 30,
    playerY: 0,
    playerRadius: 5,
    nextProjectileId: (prefix) => prefix,
    addProjectile: vi.fn(),
  };
}

describe("enemy combat on scaled adventure maps", () => {
  it.each([
    [1, 300],
    [0.75, 225],
    [0.5, 150],
  ])("launches lobbed shots at scale %s with speed %s", (scale, expected) => {
    mocks.lob.mockClear();
    const enemy = mockEnemyInstance({ behavior: "lobber" });
    enemy.lobber = {} as never;
    enemy.combatTuning = {
      ...enemy.combatTuning,
      lobber: { projectileSpeedWu: 300, blastRadiusWu: 40 },
    } as never;
    const c = context(enemy);
    setAdventureActorScale(c.scene.registry, scale);
    enemyCombatTick("lobber")(c);
    expect(mocks.lob.mock.calls[0]?.slice(1, 7)).toEqual([
      0,
      0,
      100,
      0,
      expected,
      5,
    ]);
  });

  it.each([
    [1, true],
    [0.5, false],
  ])("scales the charger body radius at scale %s", (scale, hits) => {
    const radius = vi
      .spyOn(entityPhysics, "enemyCollisionBodyRadius")
      .mockReturnValue(40);
    const enemy = mockEnemyInstance({
      behavior: "charger",
      defId: "fixture-charger",
    });
    enemy.combatTuning = {
      ...enemy.combatTuning,
      charger: {
        chargeHitSlackWu: 4,
        chargeDamage: 12,
        critChancePct: 0,
        critDamagePct: 0,
      },
    } as never;
    enemy.behaviorExtra.chargeActiveMs = 100;
    enemy.behaviorExtra.chargeHitThisDash = false;
    const c = context(enemy);
    setAdventureActorScale(c.scene.registry, scale);
    c.playerRadius = 10 * scale;
    expect(enemyCombatTick("charger")(c).damage).toBe(hits ? 12 : 0);
    radius.mockRestore();
  });
});
