import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { PVFX_FX_ASSETS, PVFX_TEXTURE } from "../../content/combatPvfxAssets";

const javelineer = vi.hoisted(() => ({
  meleeHit: true as boolean,
  spawnJavelin: null,
}));
const stationary = vi.hoisted(() => ({
  spawnBolt: {
    fromX: 0,
    fromY: 0,
    toX: 60,
    toY: 60,
    damage: 5,
  } as null | {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    damage: number;
  },
}));
const critFx = vi.hoisted(() => vi.fn());
const pvfx = vi.hoisted(() => vi.fn());

vi.mock("../../entities/EnemyCombat", async (orig) => ({
  ...(await orig<typeof import("../../entities/EnemyCombat")>()),
  updateEnemyCombat: () => true,
}));
vi.mock("../../entities/EnemyRangedCombat", async (orig) => ({
  ...(await orig<typeof import("../../entities/EnemyRangedCombat")>()),
  updateJavelineerCombat: () => javelineer,
  updateStationaryRangedCombat: () => stationary,
}));
vi.mock("../../combat/fx/BruiserPlayerCritHitFx", () => ({
  playBruiserMeleeCritHitOnPlayerFx: critFx,
}));
vi.mock("../../combat/fx/SpellPvfxProjectileFx", () => ({
  attachPvfxProjectileFx: pvfx,
}));

import {
  enemyCombatTick,
  type EnemyCombatTickContext,
} from "./enemyCombatModules";

function ctx(
  enemy: ReturnType<typeof mockEnemyInstance>,
  scene = fakeScene({ textures: PVFX_FX_ASSETS.map((a) => a.key) }),
): EnemyCombatTickContext {
  return {
    scene: asScene(scene),
    enemy,
    target: { kind: "player", x: 30, y: 40, radius: 10 } as never,
    delta: 16,
    playerX: 30,
    playerY: 40,
    playerRadius: 10,
    onWallHit: vi.fn(),
    nextProjectileId: (prefix: string) => `${prefix}1`,
    addProjectile: vi.fn(),
  };
}

describe("enemyCombatModules kit details", () => {
  it("reports a javelin melee hit with zero crit stats when the kit has none", () => {
    const enemy = mockEnemyInstance({
      behavior: "javelineer",
      defId: "javelin",
    });
    enemy.javelineer = {} as never;
    // A melee-only javelineer carries no crit row: the hit still lands.
    (enemy.combatTuning as { melee?: unknown }).melee = undefined;
    const hit = enemyCombatTick("javelineer")(ctx(enemy, fakeScene()));
    expect(hit).toMatchObject({
      damage: enemy.damage,
      critChancePct: 0,
      critDamagePct: 0,
    });
    expect(hit.onHitPlayerDebuffs).toBeUndefined();
  });

  it("plays the bruiser's crit splash only when it hits the hero", () => {
    critFx.mockClear();
    const enemy = mockEnemyInstance({ behavior: "bruiser", defId: "bruiser" });
    enemyCombatTick("bruiser")(ctx(enemy, fakeScene()));
    expect(critFx).toHaveBeenCalledTimes(1);

    // A wall hit lands the same swing but draws no hero splash.
    const wall = mockEnemyInstance({ behavior: "bruiser", defId: "bruiser" });
    const wallCtx = ctx(wall, fakeScene());
    wallCtx.target = { kind: "wall", x: 30, y: 40, radius: 10 } as never;
    expect(enemyCombatTick("bruiser")(wallCtx).damage).toBe(wall.damage);
    expect(critFx).toHaveBeenCalledTimes(1);
  });

  it("attaches the arrow-flight fx and the on-hit debuffs to a sentry bolt", () => {
    pvfx.mockClear();
    stationary.spawnBolt = {
      fromX: 0,
      fromY: 0,
      toX: 60,
      toY: 60,
      damage: 5,
    };
    const enemy = mockEnemyInstance({
      behavior: "stationaryRanged",
      defId: "sentry_archer",
    });
    const debuff = { kind: "thorns", flat: 4 } as never;
    enemy.stationaryRanged = {} as never;
    (enemy.combatTuning as { stationaryRanged: unknown }).stationaryRanged = {
      projectileSpeedWu: 200,
      projectileMaxTravelWu: 400,
      onHitPlayer: [debuff],
    };
    const c = ctx(enemy);
    enemyCombatTick("stationaryRanged")(c);

    expect(c.addProjectile).toHaveBeenCalledTimes(1);
    const proj = (
      c.addProjectile as unknown as { mock: { calls: unknown[][] } }
    ).mock.calls[0]![0] as { sprite: unknown; onHitPlayerDebuffs?: unknown };
    expect(pvfx).toHaveBeenCalledWith(
      c.scene,
      proj,
      PVFX_TEXTURE.arrowFlight,
      undefined,
    );
    expect(proj.onHitPlayerDebuffs).toEqual([debuff]);

    // Without the pvfx pack the bolt keeps the stone-throw art and no flight fx.
    pvfx.mockClear();
    const plain = ctx(enemy, fakeScene());
    enemyCombatTick("stationaryRanged")(plain);
    expect(plain.addProjectile).toHaveBeenCalledTimes(1);
    expect(pvfx).not.toHaveBeenCalled();
  });
});
