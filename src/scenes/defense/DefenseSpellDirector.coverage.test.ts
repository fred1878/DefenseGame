import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import { castTally, resetCombatTally } from "../../e2e/combatTally";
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
  damageType: "frost",
};

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([DEEP_FREEZE]);
afterAll(() => setSpellCatalog(CATALOG_BEFORE));
afterEach(() => {
  vi.unstubAllEnvs();
  resetCombatTally();
});

function makeHost(): DefenseSpellDirectorHost {
  const enemy = {
    id: "e1",
    sprite: { x: 80, y: 0 },
    damageable: { alive: true },
  };
  return {
    scene: {} as Phaser.Scene,
    save: { buildings: {} } as unknown as DefenseSpellDirectorHost["save"],
    player: {
      canAttack: () => true,
      mode: "melee",
      sprite: { x: 0, y: 0, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
      showSpellCast: vi.fn(),
      showInstantCast: vi.fn(),
      tryStartAttack: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["player"],
    enemies: [enemy] as unknown as DefenseSpellDirectorHost["enemies"],
    projectiles: [],
    targeting: {
      focusEnemyId: "e1",
      facingTarget: vi.fn(() => ({ x: 80, y: 0 })),
      syncFocusTarget: vi.fn(),
      getEnemyById: vi.fn(() => enemy),
      setFocusEnemy: vi.fn(),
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
    enemyTargets: () => [],
    resolveStrikeMode: () => "ranged" as const,
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    delayedCall: vi.fn(),
    enemySpellStatus:
      {} as unknown as DefenseSpellDirectorHost["enemySpellStatus"],
    spellInputQueue: new SpellInputQueue(),
    spellCaster: new SpellCastController(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("DefenseSpellDirector coverage edges", () => {
  it("resolves an instant cast from the definition it began with", () => {
    const director = new DefenseSpellDirector(makeHost());
    const resolve = vi
      .spyOn(director, "resolveSpellEffect")
      .mockImplementation(() => {});

    director.beginSpellCast("deep_freeze");

    expect(resolve).toHaveBeenCalledWith(DEEP_FREEZE);
  });

  it("records a cast in the E2E tally when E2E is on", () => {
    vi.stubEnv("VITE_E2E", "true");
    const director = new DefenseSpellDirector(makeHost());
    vi.spyOn(director, "resolveSpellEffect").mockImplementation(() => {});

    director.beginSpellCast("deep_freeze");

    expect(castTally().casts.deep_freeze).toBe(1);
  });
});
