import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { ICE_FX_ANIM, ICE_FX_ASSETS } from "../../content/iceFxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";

const DEEP_FREEZE: SpellDefinition = {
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

const METEOR: SpellDefinition = {
  id: "meteor",
  name: "Meteor",
  shortLabel: "Met",
  mechanicType: "blast",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 20_000,
  channelMs: 0,
  castMs: 1100,
  baseDamage: 50,
  blastRadiusWu: 44,
  damageType: "fire",
  targetMode: "ground",
  groundTargetMaxRangeWu: 280,
  iconFile: "meteor.png",
};

const CATALOG_BEFORE = getSpellCatalog();

function makeHost(
  overrides: Partial<DefenseSpellDirectorHost> = {},
): DefenseSpellDirectorHost {
  return {
    scene: asScene(
      fakeScene({
        textures: [
          ...PVFX_FX_ASSETS.map((a) => a.key),
          ...ICE_FX_ASSETS.map((a) => a.key),
        ],
        anims: [...Object.values(PVFX_ANIM), ...Object.values(ICE_FX_ANIM)],
      }),
    ),
    save: {
      buildings: {},
      spellBar: { slots: ["meteor"], autoCastSpellIds: [] },
    } as unknown as DefenseSpellDirectorHost["save"],
    player: {
      canAttack: () => true,
      isDashing: () => false,
      mode: "melee",
      sprite: { x: 0, y: 0, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
      showSpellCast: vi.fn(),
      showInstantCast: vi.fn(),
      tryStartAttack: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["player"],
    projectiles: [],
    targeting: {
      focusEnemyId: null,
      setFocusEnemy: vi.fn(),
      facingTarget: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["targeting"],
    spellBar: {
      refreshAutoCastBorders: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["spellBar"],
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
    enemies: [],
    enemyTargets: () => [],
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

beforeEach(() => setSpellCatalog([DEEP_FREEZE, METEOR]));
afterEach(() => {
  setSpellCatalog(CATALOG_BEFORE);
  vi.restoreAllMocks();
});

describe("DefenseSpellDirector slot and request guards", () => {
  it("ignores an auto-cast toggle for a slot the bar does not hold", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);

    director.onSpellAutoCastToggle(4);

    expect(h.spellBar.refreshAutoCastBorders).not.toHaveBeenCalled();
  });

  it("ignores a cast request for a spell the catalog does not hold", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);

    director.onSpellCastRequest("no_such_spell");

    expect(h.spellInputQueue.peek()).toBeNull();
    expect(h.pendingGroundCast).toBeNull();
  });

  it("does not start a cast when manual targeting finds no enemy", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);
    const begin = vi.spyOn(director, "beginSpellCast");

    director.onSpellCastRequest("deep_freeze");

    expect(begin).not.toHaveBeenCalled();
    expect(h.spellInputQueue.peek()).toBeNull();
  });

  it("queues a tap while the player cannot attack", () => {
    const h = makeHost({
      player: {
        canAttack: () => false,
        isDashing: () => false,
        sprite: { x: 0, y: 0, setVelocity: vi.fn() },
        getFacingAngle: () => 0,
        faceToward: vi.fn(),
        showSpellCast: vi.fn(),
        showInstantCast: vi.fn(),
      } as unknown as DefenseSpellDirectorHost["player"],
    });
    const director = new DefenseSpellDirector(h);

    director.onSpellCastRequest("meteor");

    expect(h.spellInputQueue.peek()).toEqual({
      kind: "spell",
      spellId: "meteor",
    });
  });
});

describe("DefenseSpellDirector queued input", () => {
  it("leaves the queue alone while a channel is running", () => {
    const spellCaster = new SpellCastController();
    spellCaster.tryBeginCast("meteor");
    const h = makeHost({ spellCaster });
    h.spellInputQueue.enqueue("meteor");
    const director = new DefenseSpellDirector(h);

    director.tryFlushQueuedSpellCast(0, 0);

    expect(h.spellInputQueue.peek()).toEqual({
      kind: "spell",
      spellId: "meteor",
    });
  });

  it("flushes a queued manual attack at the facing target", () => {
    const facingTarget = vi.fn().mockReturnValue({ x: 30, y: 10 });
    const h = makeHost({
      targeting: {
        focusEnemyId: null,
        setFocusEnemy: vi.fn(),
        facingTarget,
      } as unknown as DefenseSpellDirectorHost["targeting"],
    });
    (h.player as { mode: string }).mode = "ranged";
    h.spellInputQueue.enqueueManualAttack();
    const director = new DefenseSpellDirector(h);

    director.tryFlushQueuedSpellCast(0, 0);

    expect(facingTarget).toHaveBeenCalledWith("ranged", true);
    expect(h.player.faceToward).toHaveBeenCalledWith(30, 10);
    expect(h.player.tryStartAttack).toHaveBeenCalledWith(undefined);
    expect(h.spellInputQueue.peek()).toBeNull();
  });

  it("flushes a queued manual attack with no facing target", () => {
    const facingTarget = vi.fn().mockReturnValue(null);
    const h = makeHost({
      targeting: {
        focusEnemyId: null,
        setFocusEnemy: vi.fn(),
        facingTarget,
      } as unknown as DefenseSpellDirectorHost["targeting"],
    });
    h.spellInputQueue.enqueueManualAttack();
    const director = new DefenseSpellDirector(h);

    director.tryFlushQueuedSpellCast(0, 0);

    expect(h.player.faceToward).not.toHaveBeenCalled();
    expect(h.player.tryStartAttack).toHaveBeenCalled();
  });

  it("clears the queue when the queued spell left the catalog", () => {
    const h = makeHost();
    h.spellInputQueue.enqueue("ghost_spell" as never);
    const director = new DefenseSpellDirector(h);

    director.tryFlushQueuedSpellCast(0, 0);

    expect(h.spellInputQueue.peek()).toBeNull();
  });
});

describe("DefenseSpellDirector beginSpellCast aim", () => {
  it("ignores an unknown spell id", () => {
    const h = makeHost();
    const director = new DefenseSpellDirector(h);

    director.beginSpellCast("no_such_spell");

    expect(h.spellCaster.isChanneling()).toBe(false);
  });

  it("aims a ground cast from the auto target when no aim is set", () => {
    const spellCaster = {
      isChanneling: () => false,
      tryBeginCast: vi.fn().mockReturnValue(METEOR),
    } as unknown as SpellCastController;
    const h = makeHost({ spellCaster, groundAim: null });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast("meteor");

    expect(h.spellChannelArea).not.toBeNull();
  });

  it("keeps the ground aim when the spell needs a telegraph", () => {
    const spellCaster = {
      isChanneling: () => false,
      tryBeginCast: vi.fn().mockReturnValue(METEOR),
    } as unknown as SpellCastController;
    const h = makeHost({
      spellCaster,
      groundAim: { x: 40, y: 20 },
      pendingGroundCast: "meteor",
    });
    const director = new DefenseSpellDirector(h);
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast("meteor");

    expect(h.groundAim).toEqual({ x: 40, y: 20 });
    expect(h.groundReticle.hide).not.toHaveBeenCalled();
  });
});
