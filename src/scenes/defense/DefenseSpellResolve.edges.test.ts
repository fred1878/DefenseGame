import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { ICE_FX_ANIM, ICE_FX_ASSETS } from "../../content/iceFxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import {
  castDefenseBlink,
  resolveDefenseSpellEffect,
  spawnDefenseIceWall,
} from "./DefenseSpellResolve";

const FX_TEXTURES = [
  COMBAT_FX_TEXTURE.playerMelee,
  ...PVFX_FX_ASSETS.map((a) => a.key),
  ...ICE_FX_ASSETS.map((a) => a.key),
];
const FX_ANIMS = [...Object.values(PVFX_ANIM), ...Object.values(ICE_FX_ANIM)];

function fxScene() {
  return fakeScene({ textures: FX_TEXTURES, anims: FX_ANIMS });
}

function spell(
  overrides: Partial<SpellDefinition> &
    Pick<SpellDefinition, "id" | "mechanicType">,
): SpellDefinition {
  return {
    name: overrides.id,
    shortLabel: overrides.id.slice(0, 4),
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: `${overrides.id}.png`,
    ...overrides,
  };
}

function hostFixture(
  scene: ReturnType<typeof fakeScene>,
): DefenseSpellDirectorHost {
  const body = {
    center: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    halfWidth: 16,
    reset: vi.fn(),
    updateCenter: vi.fn(),
  };
  return {
    scene: asScene(scene),
    player: {
      sprite: {
        x: 0,
        y: 0,
        body,
        setPosition: vi.fn(),
      },
      damageable: { hp: 50, maxHp: 100, alive: true, team: "player" },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
    },
    wu: (n: number) => n,
    enemyTargets: () => [],
    enemySpellStatus: {},
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    shadowformStartedAt: 0,
    frostArmorEndsAt: 0,
    frostArmorStartedAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null,
    timeNow: () => 1000,
    targeting: {
      focusEnemyId: null,
      facingTarget: vi.fn(),
      getEnemyById: vi.fn(),
    },
    projectiles: [],
    nextProjectileId: () => "1",
    noteAllyFrostCast: vi.fn(),
    spellChannelArea: null,
    obstacleBlockers: [],
    iceWallExpires: [],
    totems: [],
    obstacleGroup: { add: vi.fn() },
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect blast art", () => {
  it("draws the flamestrike pillar burst for a flamestrike blast", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "flamestrike",
      mechanicType: "blast",
      targetMode: "ground",
      baseDamage: 40,
      blastRadiusWu: 78,
      damageType: "fire",
      blastKnockbackWu: 0,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.flashNova).not.toHaveBeenCalled();
    expect(scene.made("sprite").length).toBeGreaterThan(0);
  });
});

describe("resolveDefenseSpellEffect blast fallback", () => {
  it("falls back to the plain nova for a blast with no bespoke art", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "test_blast",
      mechanicType: "blast",
      baseDamage: 10,
      blastRadiusWu: 40,
      damageType: "fire",
      blastKnockbackWu: 0,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.flashNova).toHaveBeenCalled();
  });
});

describe("resolveDefenseSpellEffect tracking swing", () => {
  it("keeps the facing when no melee target is in reach", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    host.targeting.facingTarget = vi.fn().mockReturnValue(null);
    const def = spell({
      id: "test_tracking_swing",
      mechanicType: "tracking_swing",
      baseDamage: 10,
      swingRangeWu: 100,
      swingArcDeg: 90,
      swingFxSizePx: 100,
      damageType: "slashing",
      knockbackWu: 0,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.player.faceToward).not.toHaveBeenCalled();
  });

  it("faces the melee target before the swing lands", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    host.targeting.facingTarget = vi.fn().mockReturnValue({ x: 30, y: 12 });
    const def = spell({
      id: "test_tracking_swing",
      mechanicType: "tracking_swing",
      baseDamage: 10,
      swingRangeWu: 100,
      swingArcDeg: 90,
      swingFxSizePx: 100,
      damageType: "slashing",
      knockbackWu: 0,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.player.faceToward).toHaveBeenCalledWith(30, 12);
  });
});

describe("resolveDefenseSpellEffect heal", () => {
  it("applies the channeled heal remainder on completion", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "test_channel_heal",
      mechanicType: "heal",
      channelMs: 1000,
      channelTickMs: 300,
      healAmount: 10,
    });

    resolveDefenseSpellEffect(host, def, 1);

    // 10 total over 3 ticks of 3 leaves 1 for the completion tick.
    expect(host.player.damageable.hp).toBe(51);
  });
});

describe("resolveDefenseSpellEffect buffs", () => {
  it("ignores a buff with no Shadowform window", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({ id: "test_buff", mechanicType: "buff" });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.shadowformEndsAt).toBe(0);
  });

  it("opens a buff window without the Shadowform cast art for another id", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "test_buff_window",
      mechanicType: "buff",
      shadowformDurationMs: 4000,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.shadowformEndsAt).toBe(5000);
    expect(scene.made("sprite")).toHaveLength(0);
  });

  it("opens the Shadowform window and plays its cast art", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "shadowform",
      mechanicType: "buff",
      shadowformDurationMs: 5000,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.shadowformEndsAt).toBe(6000);
    expect(scene.made("sprite").length).toBeGreaterThan(0);
  });
});

describe("resolveDefenseSpellEffect shield", () => {
  it("defaults the shield's optional armour, stun and shock to zero", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "test_shield",
      mechanicType: "shield",
      shieldDurationMs: 5000,
      shieldCharges: 2,
    });

    resolveDefenseSpellEffect(host, def, 1);

    expect(host.lightningShieldEndsAt).toBe(6000);
    expect(host.lightningShieldCharges).toBe(2);
    expect(host.lightningShieldArmour).toBe(0);
    expect(host.lightningShieldStunMs).toBe(0);
    expect(host.lightningShieldShockDamage).toBe(0);
  });
});

describe("castDefenseBlink", () => {
  it("blinks with no edge inset and no wall stop, and skips the arrive art when it cannot move", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "blink",
      mechanicType: "blink",
      blinkDistanceWu: 0,
      blinkResolveBinarySearchIterations: 8,
      blinkPartialMoveEpsilonWu: 1,
    });

    castDefenseBlink(host, 0, def);

    // Depart art only: a zero-distance blink never lands anywhere new.
    expect(scene.made("sprite")).toHaveLength(1);
    expect(host.player.sprite.setPosition).toHaveBeenCalledWith(0, 0);
  });
});

describe("spawnDefenseIceWall", () => {
  it("spawns segments with no block gap and no block size", () => {
    const scene = fxScene();
    const host = hostFixture(scene);
    const def = spell({
      id: "ice_wall",
      mechanicType: "ice_wall",
      iceWallDistanceWu: 60,
      iceWallDurationMs: 5000,
    });

    spawnDefenseIceWall(host, 0, def);

    expect(host.obstacleGroup.add).toHaveBeenCalledTimes(3);
    expect(host.iceWallExpires).toHaveLength(3);
  });
});
