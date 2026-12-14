import type Phaser from "phaser";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { EnemyOnHitPlayerDebuff } from "../../combat/rules/playerDebuffs";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import { ICE_BOLT_SPELL_ID } from "../../content/iceFxSpells";
import type { EnemyInstance } from "../../entities/Enemy";
import type {
  EnemyProjectile,
  PlayerProjectile,
} from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import { useTuning } from "../../test/tuningFixture";
import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";

useTuning("gameplay", {
  combat: {
    enemyProjectileHitSlackPx: 6,
    playerProjectileHitSlackPx: 6,
    lobOvershootPx: 12,
    lobMinTravelPx: 80,
  },
});
useTuning("player", { bodyRadiusWu: 21 });

/** A projectile spell with an on-hit burn and no authored damage type. */
const ON_HIT_NO_TYPE: SpellDefinition = {
  id: "test_onhit",
  name: "Test On Hit",
  shortLabel: "TOH",
  mechanicType: "projectile",
  castableInDefense: true,
  implementationPhase: 1,
  cooldownMs: 0,
  channelMs: 0,
  baseDamage: 5,
  projectileTextureKey: "fx_spell_ice_bolt",
  projectileSpeedWu: 400,
  projectileMaxTravelWu: 400,
  knockbackWu: 0,
  onHit: { dotDps: 4, dotMs: 1000 },
  iconFile: "test_onhit.png",
};

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([...CATALOG_BEFORE, ON_HIT_NO_TYPE]);
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

function playerDamageable(): Damageable {
  return {
    id: "player",
    hp: 100,
    maxHp: 100,
    alive: true,
    team: "player",
  };
}

function shotSprite(x: number, y = 0) {
  const scene = { registry: {}, time: { now: 0 } };
  const sprite: Record<string, unknown> = {
    active: true,
    x,
    y,
    texture: { key: "auto_shot" },
    scene,
    setActive: vi.fn(() => sprite),
    setVisible: vi.fn(() => sprite),
    setRotation: vi.fn(() => sprite),
    destroy: vi.fn(),
    body: {
      velocity: { x: 400, y: 0 },
      enable: true,
      stop: vi.fn(),
      setVelocity: vi.fn(),
    },
  };
  return sprite as unknown as Phaser.Physics.Arcade.Sprite;
}

function shot(x: number, traveled = 10, maxTravel = 1000): PlayerProjectile {
  return {
    id: "pp",
    sprite: shotSprite(x),
    damage: 5,
    damageType: "physical",
    maxTravel,
    traveled,
    prevX: x - 10,
    prevY: 0,
  } as unknown as PlayerProjectile;
}

type Host = DefenseProjectileTickHost & { status: EnemySpellStatusMap };

function makeHost(
  over: Partial<DefenseProjectileTickHost> = {},
  playerAt = { x: 0, y: 0 },
): Host {
  const scene = {
    registry: {},
    time: { now: 0 },
    textures: { exists: () => false },
  } as unknown as Phaser.Scene;
  const status = new EnemySpellStatusMap();
  return {
    scene,
    registry: scene.registry,
    player: {
      sprite: { x: playerAt.x, y: playerAt.y },
      damageable: playerDamageable(),
    } as unknown as Player,
    playerInvulnMs: 0,
    projectiles: [],
    enemyProjectiles: [],
    enemyTargets: () => [],
    spellDamageMult: () => 1,
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: status,
    flashNova: vi.fn(),
    status,
    ...over,
  } as Host;
}

function enemyTarget(
  x: number,
  damageable: Damageable,
): {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
  sprite: Phaser.Physics.Arcade.Sprite;
  enemy: EnemyInstance;
} {
  return {
    id: damageable.id,
    x,
    y: 0,
    radius: 12,
    damageable,
    sprite: { x, y: 0 } as Phaser.Physics.Arcade.Sprite,
    enemy: {
      sprite: { x, y: 0 } as Phaser.Physics.Arcade.Sprite,
      knockbackVx: 0,
      knockbackVy: 0,
      weight: 100,
    } as unknown as EnemyInstance,
  };
}

describe("tickDefenseProjectiles coverage edges", () => {
  it("drops both flight FX when a shield screen stops the shot", () => {
    const damageable: Damageable = {
      id: "ward",
      hp: 20,
      maxHp: 20,
      alive: true,
      team: "enemy",
    };
    const extra = { shieldBlockCooldownMs: 0 };
    const enemy = {
      behavior: "shieldBearer",
      damageable,
      combatTuning: { shield: { blockRadiusWu: 20, blockCooldownMs: 1300 } },
      behaviorExtra: extra,
      sprite: { x: 40, y: 0 },
    } as unknown as EnemyInstance;
    const target = {
      ...enemyTarget(40, damageable),
      enemy,
    };
    const iceDestroy = vi.fn();
    const pvfxDestroy = vi.fn();
    const p = shot(60);
    p.iceBoltFx = {
      sprite: { destroy: iceDestroy },
      phase: "travel",
    } as unknown as PlayerProjectile["iceBoltFx"];
    p.pvfxFlightFx = {
      sprite: { destroy: pvfxDestroy },
    } as unknown as PlayerProjectile["pvfxFlightFx"];

    tickDefenseProjectiles(
      makeHost({ projectiles: [p], enemyTargets: () => [target] }),
      16,
    );

    expect(iceDestroy).toHaveBeenCalled();
    expect(pvfxDestroy).toHaveBeenCalled();
    expect(extra.shieldBlockCooldownMs).toBe(1300);
  });

  it("drops an ice bolt's FX when it expires without a hit", () => {
    const destroy = vi.fn();
    const p = shot(10, 4, 5);
    p.spellId = ICE_BOLT_SPELL_ID;
    p.iceBoltFx = {
      sprite: {
        active: true,
        x: 10,
        y: 0,
        setPosition: vi.fn(),
        setRotation: vi.fn(),
        destroy,
      },
      phase: "travel",
    } as unknown as PlayerProjectile["iceBoltFx"];

    tickDefenseProjectiles(makeHost({ projectiles: [p] }), 16);

    expect(destroy).toHaveBeenCalled();
    expect(p.iceBoltFx).toBeUndefined();
  });

  it("reads a spell on-hit with no damage type as fire", () => {
    const damageable: Damageable = {
      id: "grunt",
      hp: 30,
      maxHp: 30,
      alive: true,
      team: "enemy",
    };
    const p = shot(32);
    p.spellId = "test_onhit";
    // Start outside the hurtbox so the step crosses its rim.
    p.prevX = 0;
    const host = makeHost({
      projectiles: [p],
      enemyTargets: () => [enemyTarget(30, damageable)],
    });

    tickDefenseProjectiles(host, 16);

    expect(host.status.isBurning("grunt")).toBe(true);
  });

  it("reports the debuffs an enemy shot lands on the player", () => {
    const debuffs: EnemyOnHitPlayerDebuff[] = [
      { kind: "chilled", ms: 1000, slowPct: 0.5 },
    ];
    const sprite = shotSprite(20);
    const p = {
      id: "ep",
      sprite,
      damage: 10,
      damageType: "fire",
      maxTravel: 1000,
      traveled: 0,
      prevX: -60,
      prevY: 0,
      onHitPlayerDebuffs: debuffs,
    } as unknown as EnemyProjectile;
    const onPlayerProjectileDebuffs = vi.fn();

    tickDefenseProjectiles(
      makeHost({ enemyProjectiles: [p], onPlayerProjectileDebuffs }),
      16,
    );

    expect(onPlayerProjectileDebuffs).toHaveBeenCalledWith(debuffs);
  });

  it("ends a lobber shot whose owner is already gone", () => {
    const p = {
      id: "ep",
      sprite: shotSprite(0),
      damage: 10,
      damageType: "fire",
      maxTravel: 5,
      traveled: 4,
      prevX: 0,
      prevY: 0,
      sourceEnemyId: "gone",
      blastRadiusWu: 50,
    } as unknown as EnemyProjectile;
    const findEnemyInstance = vi.fn(() => undefined);

    tickDefenseProjectiles(
      makeHost(
        { enemyProjectiles: [p], findEnemyInstance },
        { x: 400, y: 400 },
      ),
      16,
    );

    expect(findEnemyInstance).toHaveBeenCalledWith("gone");
  });
});
