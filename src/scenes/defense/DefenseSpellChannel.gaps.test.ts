import { describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import { coneOfFireFixture } from "../../test/spellFixture";
import {
  DefenseSpellChannelTicks,
  resumeDefenseMovementFromStick,
  startDefenseChanneledGroundZone,
  updateDefenseSpellChanneling,
} from "./DefenseSpellChannel";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";

/** Host with the fields the channel helpers read; everything else is unused. */
function channelHost(): DefenseSpellDirectorHost {
  const scene = asScene(
    fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    }),
  );
  scene.registry.get = () => 1;
  return {
    scene,
    player: {
      sprite: { x: 0, y: 0, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
      setVelocityFromStick: vi.fn(),
      damageable: { hp: 30, maxHp: 100, alive: true },
    },
    enemies: [],
    projectiles: [],
    targeting: {
      facingTarget: vi.fn(() => ({ x: 40, y: 50 })),
    },
    spellCaster: { isChanneling: () => false, castAllowsMovement: () => false },
    enemySpellStatus: { applyDot: vi.fn() },
    castBar: {
      setVisible: vi.fn(),
      setPhase: vi.fn(),
      setWorldPosition: vi.fn(),
      setProgress: vi.fn(),
    },
    obstacleBlockers: [],
    spellChannelArea: null,
    spellGroundZones: [],
    channelAreaStarted: false,
    iceWallExpires: [],
    totems: [],
    wu: (n: number) => n,
    enemyTargets: () => [
      {
        id: "e1",
        x: 80,
        y: 0,
        radius: 16,
        damageable: { alive: true, hp: 50, maxHp: 50 },
        sprite: { x: 80, y: 0 },
        enemy: { sprite: { x: 80, y: 0 }, weight: 1 } as never,
      },
    ],
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    maskWorldObject: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

/** Channeled heal: 50 HP over 5 ticks of 200 ms. */
function healDef(): SpellDefinition {
  return {
    id: "heal",
    name: "Heal",
    shortLabel: "Heal",
    mechanicType: "heal",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 1000,
    channelTickMs: 200,
    healAmount: 50,
    iconFile: "heal.png",
  };
}

/** Ground channeled fire: no shipped row uses it, so this row owns the path. */
function areaDef(): SpellDefinition {
  return {
    id: "cinder_field",
    name: "Cinder Field",
    shortLabel: "Cinder",
    mechanicType: "channeled_area",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 1000,
    channelTickMs: 250,
    baseDamage: 40,
    blastRadiusWu: 60,
    damageType: "fire",
    iconFile: "cinder_field.png",
  };
}

describe("DefenseSpellChannel remaining ticks", () => {
  it("flushCone fires every cone tick the channel still owes", () => {
    const host = channelHost();
    const ticks = new DefenseSpellChannelTicks(host, () => 1);
    expect(ticks.flushCone(coneOfFireFixture())).toBe(3);
    expect(ticks.flushCone(coneOfFireFixture())).toBe(0);
    expect(host.filterDeadEnemies).toHaveBeenCalled();
  });

  it("flushHeal applies the whole channeled heal the channel still owes", () => {
    const host = channelHost();
    const ticks = new DefenseSpellChannelTicks(host, () => 1);
    ticks.flushHeal(healDef());
    expect(host.player.damageable.hp).toBe(80);
  });
});

describe("resumeDefenseMovementFromStick", () => {
  it("faces the melee target when the cast ends with melee aim locked", () => {
    const host = channelHost();
    resumeDefenseMovementFromStick(host, { x: 1, y: 0 }, () => true);
    expect(host.player.setVelocityFromStick).toHaveBeenCalledWith(
      1,
      0,
      expect.any(Number),
      { lockMeleeAim: true },
    );
    expect(host.player.faceToward).toHaveBeenCalledWith(40, 50);
  });
});

describe("updateDefenseSpellChanneling guards", () => {
  it("stops when the channel names a spell the catalog lost", () => {
    const host = channelHost();
    const updateChannel = vi.fn(() => ({
      type: "windup",
      spellId: "gone_spell",
      progress: 0.5,
    }));
    host.spellCaster = {
      isChanneling: () => true,
      castAllowsMovement: () => false,
      getActiveSpellId: () => null,
      getCastPhase: () => "windup",
      updateChannel,
    } as never;
    const director = {
      syncGroundCastTelegraphs: vi.fn(),
    } as never;

    updateDefenseSpellChanneling(
      host,
      director,
      16,
      { x: 0, y: 0 },
      () => false,
    );

    expect(updateChannel).toHaveBeenCalledWith(16, 0, 0);
  });
});

describe("startDefenseChanneledGroundZone", () => {
  it("starts a channeled-area zone with its nova, once per cast", () => {
    const host = channelHost();
    const def = areaDef();
    startDefenseChanneledGroundZone(host, def, 1);
    expect(host.channelAreaStarted).toBe(true);
    expect(host.spellGroundZones).toHaveLength(1);
    expect(host.flashNova).toHaveBeenCalledWith(0, 0, 60, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellFireNova,
    });
    startDefenseChanneledGroundZone(host, def, 1);
    expect(host.spellGroundZones).toHaveLength(1);
  });
});
