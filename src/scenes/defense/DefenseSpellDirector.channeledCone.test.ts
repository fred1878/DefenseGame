import { describe, expect, it, vi, afterEach } from "vitest";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import * as SpellEffects from "../../combat/rules/SpellEffects";
import * as spellOnHitEffects from "../../combat/rules/spellOnHitEffects";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";
import { setSpellCatalog } from "../../content/spells";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { coneOfFireFixture } from "../../test/spellFixture";

function makeHost(spellCaster: SpellCastController): DefenseSpellDirectorHost {
  const scene = asScene(
    fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    }),
  );
  scene.registry.get = () => 1;
  return {
    scene,
    save: { buildings: {} } as unknown as DefenseSpellDirectorHost["save"],
    player: {
      sprite: { x: 0, y: 0, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      setVelocityFromStick: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["player"],
    enemies: [],
    projectiles: [],
    targeting: {
      facingTarget: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["targeting"],
    spellCaster,
    spellInputQueue: {} as DefenseSpellDirectorHost["spellInputQueue"],
    enemySpellStatus: {
      applyDot: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["enemySpellStatus"],
    spellBar: {} as DefenseSpellDirectorHost["spellBar"],
    castBar: {
      setVisible: vi.fn(),
      setPhase: vi.fn(),
      setWorldPosition: vi.fn(),
      setProgress: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["castBar"],
    groundReticle: { showAt: vi.fn(), hide: vi.fn() },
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
    enemyTargets: () => [
      {
        id: "e1",
        x: 80,
        y: 0,
        radius: 16,
        damageable: { alive: true, hp: 50, maxHp: 50 },
        enemy: {
          sprite: { x: 80, y: 0 },
          weight: 1,
        } as never,
      },
    ],
    resolveStrikeMode: () => "ranged" as const,
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    delayedCall: vi.fn(),
    maskWorldObject: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("DefenseSpellDirector channeled cone", () => {
  afterEach(() => {
    setSpellCatalog([]);
    vi.restoreAllMocks();
  });

  it("applies three cone ticks with onHit during a full channel", () => {
    const cone = coneOfFireFixture();
    setSpellCatalog([cone]);
    const spellCaster = new SpellCastController();
    const host = makeHost(spellCaster);
    const director = new DefenseSpellDirector(host);
    const strikeSpy = vi.spyOn(SpellEffects, "strikeSpellCone");
    const coneSpy = vi.spyOn(SpellEffects, "applySpellCone");
    const onHitSpy = vi.spyOn(spellOnHitEffects, "applySpellOnHitEffects");

    spellCaster.tryBeginCast("cone_of_fire");
    director.updateChanneling(250, { x: 0, y: 0 }, () => false);
    director.updateChanneling(250, { x: 0, y: 0 }, () => false);
    director.updateChanneling(250, { x: 0, y: 0 }, () => false);

    expect(coneSpy).toHaveBeenCalledTimes(1);
    expect(
      strikeSpy.mock.calls.length + coneSpy.mock.calls.length,
    ).toBeGreaterThanOrEqual(3);
    expect(onHitSpy).toHaveBeenCalledTimes(3);
    expect(onHitSpy.mock.calls[0]?.[2]).toEqual(cone.onHit);

    director.updateChanneling(1, { x: 0, y: 0 }, () => false);
    expect(spellCaster.isChanneling()).toBe(false);
    strikeSpy.mockClear();
    coneSpy.mockClear();
  });

  it("throws a fan for any channeled cone row, not one hardcoded id", () => {
    // Same shape as Cone Of Fire, different id: the FX must still start.
    const cone = { ...coneOfFireFixture(), id: "fire_wave" };
    setSpellCatalog([cone]);
    const spellCaster = new SpellCastController();
    const host = makeHost(spellCaster);
    const director = new DefenseSpellDirector(host);

    spellCaster.tryBeginCast("fire_wave");
    director.updateChanneling(250, { x: 0, y: 0 }, () => false);

    expect(host.coneOfFireIncinerateFx?.isActive()).toBe(true);
  });
});
