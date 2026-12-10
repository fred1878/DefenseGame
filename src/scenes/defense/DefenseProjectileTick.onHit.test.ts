import type Phaser from "phaser";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";

/** Ice bolt row owned by this file: the slow it applies is the file's own value. */
const ICE_SLOW_PCT = 0.7;
const ICE_SLOW_MS = 5000;

const iceBolt: SpellDefinition = {
  id: "ice_bolt",
  name: "Ice Bolt",
  shortLabel: "Ice",
  mechanicType: "projectile",
  castableInDefense: true,
  implementationPhase: 1,
  cooldownMs: 0,
  channelMs: 0,
  baseDamage: 26,
  projectileTextureKey: "fx_spell_ice_bolt",
  projectileSpeedWu: 450,
  projectileMaxTravelWu: 400,
  damageType: "frost",
  knockbackWu: 0,
  onHit: { slowPct: ICE_SLOW_PCT, slowMs: ICE_SLOW_MS },
  iconFile: "ice_bolt.png",
};

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([iceBolt]);
// Shared workers keep modules: put the catalog back for the next file.
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

function mockHost(
  projectiles: PlayerProjectile[],
): DefenseProjectileTickHost & {
  status: EnemySpellStatusMap;
} {
  const scene = { registry: {}, time: { now: 0 } } as unknown as Phaser.Scene;
  const status = new EnemySpellStatusMap();
  const damageable: Damageable = {
    id: "grunt",
    hp: 30,
    maxHp: 30,
    alive: true,
    team: "enemy",
  };
  return {
    scene,
    registry: scene.registry,
    player: { sprite: { x: 0, y: 0 } } as unknown as Player,
    playerInvulnMs: 0,
    projectiles,
    enemyProjectiles: [],
    enemyTargets: () => [
      {
        id: "grunt",
        x: 30,
        y: 0,
        radius: 12,
        damageable,
        sprite: { x: 30, y: 0 } as Phaser.Physics.Arcade.Sprite,
        enemy: {
          sprite: { x: 30, y: 0 } as Phaser.Physics.Arcade.Sprite,
          knockbackVx: 0,
          knockbackVy: 0,
          weight: 100,
        } as import("../../entities/Enemy").EnemyInstance,
      },
    ],
    spellDamageMult: () => 1,
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: status,
    flashNova: vi.fn(),
    status,
  };
}

function mockProjectileSprite(
  scene: Phaser.Scene,
  textureKey: string,
): {
  sprite: Phaser.Physics.Arcade.Sprite;
  setActive: ReturnType<typeof vi.fn>;
  setVisible: ReturnType<typeof vi.fn>;
} {
  const setActive = vi.fn().mockReturnThis();
  const setVisible = vi.fn().mockReturnThis();
  const sprite = {
    active: true,
    x: 32,
    y: 0,
    texture: { key: textureKey },
    scene,
    setActive,
    setVisible,
    setRotation: vi.fn(),
    body: {
      velocity: { x: 400, y: 0 },
      stop: vi.fn(),
      enable: true,
    },
  } as unknown as Phaser.Physics.Arcade.Sprite;
  return { sprite, setActive, setVisible };
}

describe("tickDefenseProjectiles onHit", () => {
  it("applies knockback when a non-spell projectile hits", () => {
    const enemyKnock = {
      sprite: { x: 30, y: 0 } as Phaser.Physics.Arcade.Sprite,
      knockbackVx: 0,
      knockbackVy: 0,
      weight: 100,
    };
    const base = mockHost([]);
    const { sprite, setActive, setVisible } = mockProjectileSprite(
      base.scene,
      "player_ranged",
    );
    const projectile: PlayerProjectile = {
      id: "p0",
      sprite,
      damage: 12,
      damageType: "fire",
      maxTravel: 200,
      traveled: 0,
      prevX: 0,
      prevY: 0,
    };
    base.projectiles = [projectile];

    const onWeaponHit = vi.fn();
    const host: DefenseProjectileTickHost = {
      ...base,
      onWeaponHit,
      enemyTargets: () => [
        {
          ...base.enemyTargets()[0]!,
          enemy: enemyKnock as import("../../entities/Enemy").EnemyInstance,
        },
      ],
    };

    tickDefenseProjectiles(host, 16);
    expect(Math.abs(enemyKnock.knockbackVx)).toBeGreaterThan(0);
    expect(onWeaponHit).toHaveBeenCalledWith("grunt", 12);
    expect(setActive).toHaveBeenCalledWith(false);
    expect(setVisible).toHaveBeenCalledWith(false);
  });

  it("applies ice_bolt slow when the projectile hits", () => {
    const base = mockHost([]);
    const { sprite, setActive } = mockProjectileSprite(
      base.scene,
      "fx_spell_ice_bolt",
    );
    const projectile: PlayerProjectile = {
      id: "p0",
      spellId: "ice_bolt",
      sprite,
      damage: 12,
      damageType: "fire",
      maxTravel: 200,
      traveled: 0,
      prevX: 0,
      prevY: 0,
    };
    base.projectiles = [projectile];
    tickDefenseProjectiles(base, 16);

    expect(setActive).toHaveBeenCalledWith(false);
    // The scaled row's slow leaves (1 - ICE_SLOW_PCT) of the move speed.
    expect(base.status.moveSpeedMultiplier("grunt")).toBeCloseTo(
      1 - ICE_SLOW_PCT,
    );
  });
});
