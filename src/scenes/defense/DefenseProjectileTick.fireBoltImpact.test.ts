import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { FIRE_BOLT_SPELL_ID } from "../../combat/fx/SpellFireBoltImpactFx";
import { attachPvfxProjectileFx } from "../../combat/fx/SpellPvfxProjectileFx";
import { PVFX_FX_ASSETS, PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";

const { updateSpellProjectile } = vi.hoisted(() => ({
  updateSpellProjectile: vi.fn(() => ({ alive: false as const })),
}));

vi.mock("../../entities/Projectile", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../entities/Projectile")>();
  return {
    ...actual,
    updateSpellProjectile,
  };
});

import { LIGHTNING_BOLT_SPELL_ID } from "../../combat/fx/SpellLightningBoltImpactFx";
import { SHADOW_BOLT_SPELL_ID } from "../../combat/fx/SpellShadowBoltImpactFx";
import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);

function fireBoltProjectile(): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [12, 18]);
  sprite.setVelocity(280, 10);
  return {
    id: "fb",
    spellId: FIRE_BOLT_SPELL_ID,
    sprite,
    damage: 40,
    damageType: "fire",
    maxTravel: 500,
    traveled: 0,
    prevX: 12,
    prevY: 18,
  } as unknown as PlayerProjectile;
}

function makeHost(
  scene: ReturnType<typeof fakeScene>,
  projectiles: PlayerProjectile[],
): DefenseProjectileTickHost {
  return {
    scene: asScene(scene),
    registry: scene.registry as Phaser.Data.DataManager,
    player: { sprite: { x: 0, y: 0 } } as unknown as Player,
    playerInvulnMs: 0,
    projectiles,
    enemyProjectiles: [],
    enemyTargets: () => [],
    spellDamageMult: () => 1,
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: new EnemySpellStatusMap(),
    flashNova: vi.fn(),
  };
}

function spellProjectile(spellId: string): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [12, 18]);
  sprite.setVelocity(280, 10);
  return {
    id: "sp",
    spellId,
    sprite,
    damage: 40,
    damageType: "fire",
    maxTravel: 500,
    traveled: 0,
    prevX: 12,
    prevY: 18,
  } as unknown as PlayerProjectile;
}

describe("tickDefenseProjectiles PVFX impact finishes", () => {
  afterEach(() => {
    updateSpellProjectile.mockClear();
  });

  it("plays PVFX fireball-impact when a fire_bolt shot ends", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const p = fireBoltProjectile();
    attachPvfxProjectileFx(asScene(scene), p, PVFX_TEXTURE.fireballFlight);

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    const impact = scene
      .made("sprite")
      .find((s) => s?.args?.[2] === PVFX_TEXTURE.fireballImpact);
    expect(impact).toBeDefined();
    expect(p.pvfxFlightFx).toBeUndefined();
  });

  it("plays PVFX shadow-bolt-impact when shadow_bolt ends", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const p = spellProjectile(SHADOW_BOLT_SPELL_ID);
    attachPvfxProjectileFx(asScene(scene), p, PVFX_TEXTURE.shadowBoltFlight);

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    const impact = scene
      .made("sprite")
      .find((s) => s?.args?.[2] === PVFX_TEXTURE.shadowBoltImpact);
    expect(impact).toBeDefined();
    expect(p.pvfxFlightFx).toBeUndefined();
  });

  it("plays PVFX lightning-bolt-impact when lightning_bolt ends", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const p = spellProjectile(LIGHTNING_BOLT_SPELL_ID);
    attachPvfxProjectileFx(asScene(scene), p, PVFX_TEXTURE.lightningFlight);

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    const impact = scene
      .made("sprite")
      .find((s) => s?.args?.[2] === PVFX_TEXTURE.lightningImpact);
    expect(impact).toBeDefined();
    expect(p.pvfxFlightFx).toBeUndefined();
  });

  it("destroys other PVFX flight overlays without an impact clip", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const p = spellProjectile("arc_bomb");
    attachPvfxProjectileFx(asScene(scene), p, PVFX_TEXTURE.arrowFlight);
    const overlay = scene.made("sprite")[0]!;

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    expect(overlay.destroyed).toBe(true);
    expect(p.pvfxFlightFx).toBeUndefined();
    expect(
      scene
        .made("sprite")
        .some((s) => s?.args?.[2] === PVFX_TEXTURE.fireballImpact),
    ).toBe(false);
  });
});
