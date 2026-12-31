import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { applySpellInputTuning } from "../../config/spellInput";
import { normalizeSpellInput } from "../../core/data/normalizeSpellInput";
import { getSpellCatalog, setSpellCatalog } from "../../content/spells";
import { groundSpellFixture } from "../../test/spellFixture";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import type { SpellDefinition } from "../../content/spells";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { ICE_FX_ANIM, ICE_FX_ASSETS } from "../../content/iceFxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";

applySpellInputTuning(
  normalizeSpellInput({
    castInterruptStickAngleDeg: 35,
    stickMovingMagnitudeEps: 0.12,
    groundAimFacingRangeFrac: 0.55,
    groundAimEnemyRadiusFrac: 0.25,
    instantTargetFallbackPx: 40,
    enemyTapRadiusWu: 26,
    groundTapAutoCastSpellIds: ["blizzard"],
  }),
);
setSpellCatalog(groundSpellFixture());

const deepFreezeDef: SpellDefinition = {
  id: "deep_freeze",
  name: "Deep Freeze",
  shortLabel: "DF",
  mechanicType: "instant_targeted",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 1000,
  channelMs: 0,
  iconFile: "deep_freeze.png",
  targetMode: "enemy",
  requireEnemyTarget: true,
};

function makeHost(
  overrides: Partial<DefenseSpellDirectorHost> = {},
): DefenseSpellDirectorHost {
  return {
    // The cast windup draws a ground ring and PVFX art, so the scene carries
    // those assets.
    scene: asScene(
      fakeScene({
        textures: [
          ...PVFX_FX_ASSETS.map((a) => a.key),
          ...ICE_FX_ASSETS.map((a) => a.key),
        ],
        anims: [...Object.values(PVFX_ANIM), ...Object.values(ICE_FX_ANIM)],
      }),
    ),
    save: { buildings: {} } as DefenseSpellDirectorHost["save"],
    player: {
      canAttack: () => true,
      isDashing: () => false,
      sprite: { x: 0, y: 0, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
      showSpellCast: vi.fn(),
      showInstantCast: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["player"],
    projectiles: [],
    targeting: {
      focusEnemyId: null,
      setFocusEnemy: vi.fn(),
      facingTarget: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["targeting"],
    spellBar: {} as DefenseSpellDirectorHost["spellBar"],
    castBar: {
      setVisible: vi.fn(),
      setPhase: vi.fn(),
      setProgress: vi.fn(),
      setWorldPosition: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["castBar"],
    groundReticle: {
      showAt: vi.fn(),
      hide: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["groundReticle"],
    obstacleGroup: {} as Phaser.Physics.Arcade.StaticGroup,
    obstacleBlockers: [],
    spellChannelArea: null,
    spellGroundZones: [],
    pendingGroundCast: null,
    groundAim: null,
    groundAoeTelegraph: null,
    lingerAoeTelegraph: null,
    blizzardChannelFx: null,
    healChannelFx: null,
    coneOfFireIncinerateFx: null,
    castWindupFx: null,
    channelAreaStarted: false,
    shadowformEndsAt: 0,
    shadowformStartedAt: 0,
    frostArmorEndsAt: 0,
    frostArmorStartedAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null,
    iceWallExpires: [],
    totems: [],
    wu: (n: number) => n,
    enemies: [
      {
        id: "e1",
        sprite: { x: 80, y: 0, displayWidth: 48, active: true },
        damageable: { alive: true },
      },
    ] as unknown as DefenseSpellDirectorHost["enemies"],
    enemyTargets: () => [{ id: "e1", x: 80, y: 0, radius: 12, alive: true }],
    resolveStrikeMode: () => "ranged" as const,
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    delayedCall: vi.fn(),
    maskWorldObject: vi.fn(),
    enemySpellStatus: {} as DefenseSpellDirectorHost["enemySpellStatus"],
    enemyIceRootFx: { tick: vi.fn(), reset: vi.fn() },
    enemyIceStunFx: { tick: vi.fn(), reset: vi.fn() },
    enemyBurnFx: { tick: vi.fn(), reset: vi.fn() },
    enemyBrittleFx: { tick: vi.fn(), reset: vi.fn() },
    enemyCurseFx: { tick: vi.fn(), reset: vi.fn() },
    spellInputQueue: new SpellInputQueue(),
    spellCaster: new SpellCastController(),
    ...overrides,
  } as DefenseSpellDirectorHost;
}

describe("DefenseSpellDirector manual targeting", () => {
  it("builds the default ground target when a telegraph has no aim centre", () => {
    const meteor = getSpellCatalog().find((spell) => spell.id === "meteor");
    if (!meteor) throw new Error("meteor spell missing from fixture");
    const host = makeHost({ groundAim: null, spellChannelArea: null });
    const director = new DefenseSpellDirector(host);

    director.syncGroundCastTelegraphs(meteor, "windup", 0, 16);

    expect(host.groundReticle.showAt).toHaveBeenCalled();
  });

  it("prepareManualCastTargeting acquires focus for deep_freeze", () => {
    const targeting = {
      focusEnemyId: null,
      setFocusEnemy: vi.fn(),
      facingTarget: vi.fn(),
    };
    const director = new DefenseSpellDirector(
      makeHost({
        targeting:
          targeting as unknown as DefenseSpellDirectorHost["targeting"],
      }),
    );
    expect(director.prepareManualCastTargeting(deepFreezeDef)).toBe(true);
    expect(targeting.setFocusEnemy).toHaveBeenCalledWith("e1");
  });

  it("returns false when no valid combat target exists", () => {
    const director = new DefenseSpellDirector(
      makeHost({ enemies: [], enemyTargets: () => [] }),
    );
    expect(director.prepareManualCastTargeting(deepFreezeDef)).toBe(false);
  });

  it("allows fire_bolt with no enemies present", () => {
    const director = new DefenseSpellDirector(
      makeHost({ enemies: [], enemyTargets: () => [] }),
    );
    expect(
      director.prepareManualCastTargeting({
        id: "fire_bolt",
        name: "Fire Bolt",
        shortLabel: "Fire",
        mechanicType: "projectile",
        castableInDefense: true,
        implementationPhase: 1,
        cooldownMs: 0,
        channelMs: 0,
        iconFile: "fire_bolt.png",
      }),
    ).toBe(true);
  });

  it.each(["blizzard", "meteor", "flamestrike"] as const)(
    "tap-casts %s without entering pending ground aim",
    (spellId) => {
      const h = makeHost();
      const director = new DefenseSpellDirector(h);
      director.onSpellCastRequest(spellId);
      expect(h.pendingGroundCast).toBeNull();
      expect(h.groundAim).not.toBeNull();
    },
  );

  it("tap-casts ground AoE with no enemies along the facing direction", () => {
    const h = makeHost({ enemies: [], enemyTargets: () => [] });
    const director = new DefenseSpellDirector(h);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.onSpellCastRequest("meteor");

    expect(h.pendingGroundCast).toBeNull();
    expect(h.groundAim).not.toBeNull();
    expect(beginSpy).toHaveBeenCalledWith("meteor", "manual", 0, 0);
  });

  it("tap-casts fire_blast without entering pending ground aim", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "beginSpellCast").mockImplementation(() => {});
    director.onSpellCastRequest("fire_blast");
    expect(h.pendingGroundCast).toBeNull();
    expect(h.groundAim).not.toBeNull();
  });
});

describe("DefenseSpellDirector.armGroundCast", () => {
  it("arms a ground spell without casting", () => {
    vi.spyOn(GroundTargetReticle, "radiusForSpell").mockReturnValue(50);
    const h = makeHost();
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "beginSpellCast").mockImplementation(() => {});
    director.armGroundCast("meteor");
    expect(h.pendingGroundCast).toBe("meteor");
    expect(h.groundAim).not.toBeNull();
    expect(h.groundReticle.showAt).toHaveBeenCalled();
    expect(director.beginSpellCast).not.toHaveBeenCalled();
  });

  it("arms on empty ground when no enemy is nearby", () => {
    vi.spyOn(GroundTargetReticle, "radiusForSpell").mockReturnValue(50);
    const h = makeHost({ enemies: [], enemyTargets: () => [] });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "beginSpellCast").mockImplementation(() => {});
    director.armGroundCast("meteor");
    expect(h.pendingGroundCast).toBe("meteor");
    expect(h.groundAim).not.toBeNull();
    expect(director.beginSpellCast).not.toHaveBeenCalled();
  });

  it("ignores instant spells", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);
    director.armGroundCast("fire_bolt");
    expect(h.pendingGroundCast).toBeNull();
    expect(h.groundReticle.showAt).not.toHaveBeenCalled();
  });
});

/** A channeled area that is aimed at the enemy: skips the ground branch. */
const AREA_CAST: SpellDefinition = {
  id: "test_area_cast",
  name: "Area Cast",
  shortLabel: "Area",
  mechanicType: "channeled_area",
  targetMode: "none",
  castableInDefense: true,
  implementationPhase: 1,
  cooldownMs: 0,
  channelMs: 0,
  castMs: 0,
  iconFile: "test_area_cast.png",
};

/** An instant projectile: no windup and no channel. */
const INSTANT_BOLT: SpellDefinition = {
  id: "test_instant_bolt",
  name: "Instant Bolt",
  shortLabel: "Bolt",
  mechanicType: "projectile",
  castableInDefense: true,
  implementationPhase: 1,
  cooldownMs: 0,
  channelMs: 0,
  castMs: 0,
  baseDamage: 10,
  projectileTextureKey: "fx_spell_fire_bolt",
  projectileSpeedWu: 300,
  projectileMaxTravelWu: 400,
  damageType: "fire",
  knockbackWu: 0,
  iconFile: "test_instant_bolt.png",
};

const CATALOG_BEFORE = getSpellCatalog();

describe("DefenseSpellDirector cast fallbacks", () => {
  beforeEach(() => setSpellCatalog([AREA_CAST, INSTANT_BOLT]));
  afterEach(() => {
    setSpellCatalog(CATALOG_BEFORE);
    vi.restoreAllMocks();
  });

  it("anchors an area cast on the target the player faces", () => {
    const facingTarget = vi.fn().mockReturnValue({ x: 20, y: 5 });
    const h = makeHost({
      targeting: {
        focusEnemyId: null,
        setFocusEnemy: vi.fn(),
        facingTarget,
      } as unknown as DefenseSpellDirectorHost["targeting"],
    });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast(AREA_CAST.id);

    expect(facingTarget).toHaveBeenCalled();
    expect(h.spellChannelArea).toEqual({ x: 20, y: 5 });
  });

  it("anchors an area cast on the player when nothing is in front", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast(AREA_CAST.id);

    expect(h.spellChannelArea).toEqual({ x: 0, y: 0 });
  });

  it("faces an instant projectile at the facing target when no enemy is near", () => {
    const facingTarget = vi.fn().mockReturnValue({ x: 40, y: 0 });
    const h = makeHost({
      enemies: [],
      enemyTargets: () => [],
      targeting: {
        focusEnemyId: null,
        setFocusEnemy: vi.fn(),
        facingTarget,
      } as unknown as DefenseSpellDirectorHost["targeting"],
    });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast(INSTANT_BOLT.id);

    expect(h.player.faceToward).toHaveBeenCalledWith(40, 0);
  });

  it("keeps the facing when an instant projectile has no target either", () => {
    const h = makeHost({ enemies: [], enemyTargets: () => [] });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast(INSTANT_BOLT.id);

    expect(h.player.faceToward).not.toHaveBeenCalled();
  });
});

describe("DefenseSpellDirector.beginSpellCast blocked", () => {
  it("clears ground aim visuals when the cast cannot start (e.g. on cooldown)", () => {
    const spellCaster = {
      isChanneling: () => false,
      tryBeginCast: vi.fn().mockReturnValue(false),
    } as unknown as SpellCastController;
    const h = makeHost({
      spellCaster,
      groundAim: { x: 50, y: 60 },
      pendingGroundCast: null,
    });
    const director = new DefenseSpellDirector(h);
    director.beginSpellCast("meteor", "manual");

    expect(spellCaster.tryBeginCast).toHaveBeenCalled();
    expect(h.groundReticle.hide).toHaveBeenCalled();
    expect(h.groundAim).toBeNull();
    expect(h.spellChannelArea).toBeNull();
    expect(h.pendingGroundCast).toBeNull();
  });
});
