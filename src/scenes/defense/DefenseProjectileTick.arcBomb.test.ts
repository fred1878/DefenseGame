import { describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { setSpellCatalog, type SpellDefinition } from "../../content/spells";
import type { PlayerProjectile } from "../../entities/Projectile";
import { buildNavGrid } from "../../pathfinding/grid";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { Player } from "../../entities/Player";

const showArcBombDetonationFx = vi.hoisted(() => vi.fn());
vi.mock("../../combat/fx/ArcBombDetonationFx", () => ({
  showArcBombDetonationFx,
}));

const arcBombDef: SpellDefinition = {
  id: "arc_bomb",
  name: "Arc Bomb",
  shortLabel: "Bomb",
  mechanicType: "projectile_aoe",
  castableInDefense: true,
  implementationPhase: 2,
  cooldownMs: 4500,
  channelMs: 0,
  baseDamage: 50,
  projectileSpeedWu: 150,
  blastRadiusWu: 90,
  iconFile: "arc_bomb.png",
  damageType: "fire",
  knockbackWu: 150,
  blastKnockbackWu: 200,
  projectileMaxTravelWu: 250,
};

function makeShot(spriteX: number, spriteY: number): PlayerProjectile {
  const scene = asScene(fakeScene());
  const chain = { active: true, x: spriteX, y: spriteY, scene };
  const sprite = {
    ...chain,
    texture: { key: "fx_spell_arc_bomb" },
    setRotation: vi.fn(() => sprite),
    setActive: vi.fn(() => sprite),
    setVisible: vi.fn(() => sprite),
    destroy: vi.fn(),
    body: {
      velocity: { x: 400, y: 0 },
      enable: true,
      stop: vi.fn(),
      setVelocity: vi.fn(),
    },
  };
  return {
    id: "ab1",
    sprite: sprite as never,
    damage: 50,
    damageType: "fire",
    maxTravel: 10,
    traveled: 10,
    prevX: spriteX - 1,
    prevY: spriteY,
    spellId: "arc_bomb",
    blastRadiusWu: 90,
    spellBehavior: "aoe_on_hit",
  };
}

describe("tickDefenseProjectiles arc_bomb detonation", () => {
  it("layers PVFX on detonation and keeps procedural shockwave", () => {
    setSpellCatalog([arcBombDef]);
    showArcBombDetonationFx.mockClear();
    const flashNova = vi.fn();
    const registerWorldDraw = vi.fn();
    const scene = asScene(fakeScene());
    scene.time.now = 0;
    const shot = makeShot(20, 30);
    const host: DefenseProjectileTickHost = {
      scene,
      registry: scene.registry,
      player: { sprite: { x: 0, y: 0 } } as Player,
      playerInvulnMs: 0,
      projectiles: [shot],
      enemyProjectiles: [],
      enemyTargets: () => [],
      spellDamageMult: () => 1,
      wu: (n: number) => n * 2,
      findEnemy: () => undefined,
      enemySpellStatus: new EnemySpellStatusMap(),
      flashNova,
      registerWorldDraw,
    };

    tickDefenseProjectiles(host, 16);

    expect(showArcBombDetonationFx).toHaveBeenCalledWith(
      scene,
      20,
      30,
      180,
      registerWorldDraw,
    );
    expect(flashNova).toHaveBeenCalledWith(20, 30, 90, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
    });
  });

  it("blasts at the solid structure that stops the bomb", () => {
    setSpellCatalog([arcBombDef]);
    showArcBombDetonationFx.mockClear();
    const flashNova = vi.fn();
    const registerWorldDraw = vi.fn();
    const scene = asScene(fakeScene());
    scene.time.now = 0;
    // Solid block over x -40..-20, y 20..40; the bomb flies from -80 to 20.
    const grid = buildNavGrid(
      [{ x: -30, y: 30, w: 20, h: 20 }],
      20,
      0,
      undefined,
      undefined,
      { minX: -200, minY: -100, maxX: 200, maxY: 100 },
    );
    const shot = makeShot(20, 30);
    shot.prevX = -80;
    shot.prevY = 30;
    shot.traveled = 100;
    shot.maxTravel = 1000;
    const host: DefenseProjectileTickHost = {
      scene,
      registry: scene.registry,
      player: { sprite: { x: 0, y: 0 } } as Player,
      playerInvulnMs: 0,
      projectiles: [shot],
      enemyProjectiles: [],
      enemyTargets: () => [],
      sightGrid: () => grid,
      spellDamageMult: () => 1,
      wu: (n: number) => n * 2,
      findEnemy: () => undefined,
      enemySpellStatus: new EnemySpellStatusMap(),
      flashNova,
      registerWorldDraw,
    };

    const res = tickDefenseProjectiles(host, 16);

    expect(res.projectiles).toEqual([]);
    expect(showArcBombDetonationFx).toHaveBeenCalledWith(
      scene,
      -40,
      30,
      180,
      registerWorldDraw,
    );
    expect(flashNova).toHaveBeenCalledWith(-40, 30, 90, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
    });
  });
});
