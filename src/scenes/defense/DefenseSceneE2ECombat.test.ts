import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { fakeGameObject, fakeScene } from "../../test/fakeScene";
import {
  defenseSceneE2eBottomChromeTextureKey,
  defenseSceneE2eCanFocusFirstLivingEnemy,
  defenseSceneE2eCastSpellSlot,
  defenseSceneE2eDamageFirstLivingEnemy,
  defenseSceneE2eDamagePlayer,
  defenseSceneE2eEndlessEnemyId,
  defenseSceneE2eEndlessEnemyIds,
  defenseSceneE2eEnemyTintTopLeft,
  defenseSceneE2eFocusAfflictionIds,
  defenseSceneE2eForceWinNight,
  defenseSceneE2eFrostArmorState,
  defenseSceneE2ePrimeBrittleTalent,
  defenseSceneE2eAllySquadOrder,
  defenseSceneE2eContractAllyPositions,
  defenseSceneE2eGetUiTapTargets,
  defenseSceneE2eHasLeaveEndlessButton,
  defenseSceneE2eIsTouchButtonPressed,
  defenseSceneE2eMeleeHitPlayer,
  defenseSceneE2eMeleeSwingCount,
  defenseSceneE2eNightReportBoard,
  defenseSceneE2eOffsetEnemyById,
  defenseSceneE2ePlayerSpellProjectiles,
  defenseSceneE2ePreviewBlinkFx,
  defenseSceneE2ePreviewEnemyMeleeFx,
  defenseSceneE2ePreviewHolyFx,
  defenseSceneE2ePreviewShadowBoltFx,
  defenseSceneE2eSetAttackMode,
  defenseSceneE2eSetSpawnPlanComplete,
  defenseSceneE2eShowcaseEnemyMeleeSwipe,
  defenseSceneE2eSpellCastState,
  defenseSceneE2eTapMelee,
  defenseSceneE2eTapRanged,
  defenseSceneE2eUseReadyGearActives,
} from "./DefenseSceneE2ECombat";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

const mocks = vi.hoisted(() => ({
  refreshDefenseEnemyTargets: vi.fn(),
  fixedStepActive: vi.fn(() => false),
  showEnemyMeleeSwipe: vi.fn(),
  playBlinkDepartFx: vi.fn((_scene, _x, _y, cb?: (go: unknown) => void) =>
    cb?.({ kind: "blink-depart" }),
  ),
  playBlinkArriveFx: vi.fn((_scene, _x, _y, cb?: (go: unknown) => void) =>
    cb?.({ kind: "blink-arrive" }),
  ),
  showFlashHealPulseFx: vi.fn((_scene, _x, _y, cb?: (go: unknown) => void) =>
    cb?.({ kind: "flash-heal" }),
  ),
  healStart: vi.fn(),
  gearActiveAbilities: vi.fn((): Array<{ id: string }> => []),
  gearActiveCooldownRemaining: vi.fn(
    (_now: number, _abilityId: string): number => 0,
  ),
  gearUseActiveAbility: vi.fn(
    (_now: number, _player: unknown, _abilityId: string): unknown => null,
  ),
  applyDamage: vi.fn((target: { hp: number }, hit: { amount: number }) => {
    target.hp = Math.max(0, target.hp - hit.amount);
  }),
  enemyHit: vi.fn(
    (
      amount: number,
      type: string,
      cause: string,
      delivery: string,
      options?: { attackerId?: string },
    ) => ({ amount, type, cause, delivery, ...options }),
  ),
  worldHit: vi.fn((amount: number, type: string, delivery: string) => ({
    amount,
    type,
    cause: "world",
    delivery,
  })),
  syncFrostArmorDefenseClock: vi.fn(),
  playerIncomingDamageMult: vi.fn(() => 1),
  registerCombatPvfxAnimations: vi.fn(),
}));

vi.mock("../../combat/fx/SpellBlinkFx", () => ({
  playBlinkDepartFx: mocks.playBlinkDepartFx,
  playBlinkArriveFx: mocks.playBlinkArriveFx,
}));
vi.mock("../../combat/fx/SpellFlashHealFx", () => ({
  showFlashHealPulseFx: mocks.showFlashHealPulseFx,
}));
vi.mock("../../combat/fx/SpellHealChannelFx", () => ({
  SpellHealChannelFx: class {
    start = mocks.healStart;
    destroy = vi.fn();
  },
}));
vi.mock("../../combat/fx/MeleeSwipeFx", () => ({
  showEnemyMeleeSwipe: mocks.showEnemyMeleeSwipe,
}));
vi.mock("../../combat/rules/DamageSystem", () => ({
  applyDamage: mocks.applyDamage,
  enemyHit: mocks.enemyHit,
  worldHit: mocks.worldHit,
}));
vi.mock("../../combat/rules/shadowformRuntime", () => ({
  playerIncomingDamageMult: mocks.playerIncomingDamageMult,
}));
vi.mock("./frostArmorDefense", () => ({
  syncFrostArmorDefenseClock: mocks.syncFrostArmorDefenseClock,
}));
vi.mock("./DefenseEnemyTargets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./DefenseEnemyTargets")>();
  return {
    ...actual,
    refreshDefenseEnemyTargets: mocks.refreshDefenseEnemyTargets,
  };
});
vi.mock("../../e2e/fixedStep", () => ({
  fixedStepActive: mocks.fixedStepActive,
}));
vi.mock("../../gear/gearRuntime", () => ({
  gearActiveAbilities: mocks.gearActiveAbilities,
  gearActiveCooldownRemaining: mocks.gearActiveCooldownRemaining,
  gearUseActiveAbility: mocks.gearUseActiveAbility,
}));
vi.mock("../../content/combatPvfxAssets", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../content/combatPvfxAssets")>();
  return {
    ...actual,
    PVFX_FX_ASSETS: [],
    registerCombatPvfxAnimations: mocks.registerCombatPvfxAnimations,
  };
});

type Damageable = {
  id?: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  team: string;
  onDeath?: ReturnType<typeof vi.fn>;
};

type Enemy = {
  id: string;
  defId: string;
  damageable: Damageable;
  sprite: ReturnType<typeof fakeGameObject>;
  combat?: { facing: number };
  combatTuning?: { melee?: Record<string, number | undefined> };
};

function playerDamageable(hp = 100): Damageable {
  return { id: "player", hp, maxHp: 100, alive: true, team: "player" };
}

function makeEnemy(
  id: string,
  defId: string,
  opts: Partial<Enemy> & { hp?: number; alive?: boolean } = {},
): Enemy {
  const hp = opts.hp ?? 50;
  return {
    id,
    defId,
    damageable: {
      id,
      hp,
      maxHp: hp,
      alive: opts.alive ?? true,
      team: "enemy",
      ...(opts.damageable ?? {}),
    },
    sprite: Object.assign(fakeGameObject("sprite", [30, 40]), {
      x: 30,
      y: 40,
    }),
    combat: { facing: 0 },
    combatTuning: opts.combatTuning ?? {},
    ...opts,
  } as Enemy;
}

function setEnemies(scene: DefenseSceneE2eDelegate, enemies: Enemy[]) {
  (scene.run as unknown as { enemies: Enemy[] }).enemies = enemies;
}

function enemiesOf(scene: DefenseSceneE2eDelegate): Enemy[] {
  return (scene.run as unknown as { enemies: Enemy[] }).enemies;
}

function makeScene(opts: { textures?: string[] } = {}) {
  const base = fakeScene({ width: 540, height: 1200, ...opts });
  const run: Record<string, unknown> = {
    player: {
      sprite: fakeGameObject("sprite", [10, 20]),
      damageable: playerDamageable(),
      mode: "melee",
      attackPhaseNow: "idle",
      meleeSwings: 0,
      facingRad: 0,
      setAttackMode: vi.fn(),
      getFacingAngle: vi.fn(
        () => (run.player as unknown as { facingRad: number }).facingRad,
      ),
      faceToward: vi.fn(),
      tryStartAttack: vi.fn(),
    },
    enemies: [] as Enemy[],
    projectiles: [] as Array<Record<string, unknown>>,
    wallHp: 100,
    wallHpStart: 100,
    nightEnded: false,
    spawnPlanComplete: false,
    autoAttackEnabled: true,
    endlessInfiniteHp: false,
    frostArmorEndsAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null as unknown,
    healChannelFx: undefined as unknown,
    registerWorldDraw: vi.fn(),
    filterDeadEnemies: vi.fn(() => {
      run.enemies = (run.enemies as Enemy[]).filter((e) => e.damageable.alive);
    }),
    spellBar: {
      e2eSlotTapCenters: () =>
        [] as Array<{ index: number; x: number; y: number }>,
      e2eSlotHitRects: () => [] as unknown[],
    },
    save: {
      spellBar: { slots: [] as string[], autoCastSpellIds: [] as string[] },
    },
  };
  const scene = Object.assign(base, {
    run,
    spawnEnemyAt: vi.fn(),
    onSpellCastRequest: vi.fn(),
    refreshModeToggle: vi.fn(),
    isEndlessMode: vi.fn(() => false),
    endNight: vi.fn(),
    endEndlessRun: vi.fn(),
    e2eSetHudChromeVisible: vi.fn(),
    cameras: {
      main: Object.assign(base.cameras.main, { centerOn: vi.fn() }),
    },
  }) as unknown as DefenseSceneE2eDelegate & {
    made: typeof base.made;
    delayed: typeof base.delayed;
    add: typeof base.add;
    time: typeof base.time;
    registry: typeof base.registry;
    cameras: { main: { centerOn: ReturnType<typeof vi.fn> } };
    spawnEnemyAt: ReturnType<typeof vi.fn>;
    onSpellCastRequest: ReturnType<typeof vi.fn>;
    refreshModeToggle: ReturnType<typeof vi.fn>;
    isEndlessMode: ReturnType<typeof vi.fn>;
    endNight: ReturnType<typeof vi.fn>;
    endEndlessRun: ReturnType<typeof vi.fn>;
    e2eSetHudChromeVisible: ReturnType<typeof vi.fn>;
    textures: typeof base.textures;
  };
  return scene;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fixedStepActive.mockReturnValue(false);
  mocks.gearActiveAbilities.mockReturnValue([]);
  mocks.gearActiveCooldownRemaining.mockReturnValue(0);
  mocks.gearUseActiveAbility.mockReturnValue(null);
  mocks.applyDamage.mockImplementation(
    (target: { hp: number }, hit: { amount: number }) => {
      target.hp = Math.max(0, target.hp - hit.amount);
    },
  );
});

describe("small getters and setters", () => {
  it("reports the bottom chrome absence and melee swing count", () => {
    const scene = makeScene();
    expect(defenseSceneE2eBottomChromeTextureKey()).toBeNull();
    (scene.run.player as unknown as { meleeSwings: number }).meleeSwings = 7;
    expect(defenseSceneE2eMeleeSwingCount(scene)).toBe(7);
  });

  it("sets attack mode and refreshes the toggle", () => {
    const scene = makeScene();
    defenseSceneE2eSetAttackMode(scene, "ranged");
    expect(scene.run.player.setAttackMode).toHaveBeenCalledWith("ranged");
    expect(scene.refreshModeToggle).toHaveBeenCalledWith("ranged");
  });

  it("reports frost armor fields and whether shell FX is active", () => {
    const scene = makeScene();
    scene.run.frostArmorEndsAt = 1234;
    scene.run.frostArmorChargesLeft = 2;
    scene.run.frostArmorAbsorbPerCharge = 15;
    expect(defenseSceneE2eFrostArmorState(scene)).toEqual({
      endsAt: 1234,
      chargesLeft: 2,
      absorbPerCharge: 15,
      shellFxActive: false,
    });
    scene.run.frostArmorShellFx = {} as never;
    expect(defenseSceneE2eFrostArmorState(scene).shellFxActive).toBe(true);
  });

  it("maps missing projectile optional ids to null", () => {
    const scene = makeScene();
    scene.run.projectiles = [
      {
        sprite: {
          active: true,
          x: 5,
          y: 6,
          body: { velocity: { x: 1, y: 2 } },
        },
      },
      {
        sprite: {
          active: false,
          x: 0,
          y: 0,
          body: { velocity: { x: 0, y: 0 } },
        },
      },
    ] as never;
    expect(defenseSceneE2ePlayerSpellProjectiles(scene)).toEqual([
      {
        spellId: null,
        trackEnemyId: null,
        talentHitSourceId: null,
        x: 5,
        y: 6,
        vx: 1,
        vy: 2,
      },
    ]);
  });
});

describe("spell cast state", () => {
  it("lists ready stationary auto-cast spells and skips every other slot", () => {
    const scene = makeScene();
    const cooldowns: Record<string, number> = {
      ice_bolt: 0,
      fire_bolt: 0,
      heal: 500,
      fire_nova: 0,
      rend: 0,
    };
    const caster = {
      getActiveSpellId: () => "heal",
      getCastPhase: () => "channeling",
      getCooldownRemaining: (id: string) => cooldowns[id] ?? 0,
    };
    scene.run.spellCaster = caster as never;
    scene.run.save.spellBar = {
      slots: [
        "",
        "ice_bolt",
        "fire_bolt",
        "heal",
        "fire_nova",
        "unknown_spell",
        "rend",
      ],
      autoCastSpellIds: [
        "fire_bolt",
        "heal",
        "fire_nova",
        "unknown_spell",
        "rend",
      ],
    };
    expect(defenseSceneE2eSpellCastState(scene)).toEqual({
      activeSpellId: "heal",
      phase: "channeling",
      readyWindupSpellIds: ["fire_bolt", "rend"],
    });
  });
});

describe("brittle affliction probes", () => {
  it("lists focus afflictions and reads enemy sprite tint", () => {
    const scene = makeScene();
    const enemy = makeEnemy("e1", "grunt");
    (enemy.sprite as { tintTopLeft?: number }).tintTopLeft = 0x5eb0f0;
    setEnemies(scene, [enemy]);
    const status = new EnemySpellStatusMap();
    status.applyBrittle("e1", 10, 3000);
    (
      scene.run as unknown as { enemySpellStatus: EnemySpellStatusMap }
    ).enemySpellStatus = status;
    (
      scene.run as unknown as { targeting: { focusEnemyId: string | null } }
    ).targeting = { focusEnemyId: null };
    expect(defenseSceneE2eFocusAfflictionIds(scene)).toEqual([]);
    (
      scene.run as unknown as { targeting: { focusEnemyId: string | null } }
    ).targeting = { focusEnemyId: "e1" };
    expect(defenseSceneE2eFocusAfflictionIds(scene)).toEqual([
      "enemy_afflict_brittled",
    ]);
    expect(defenseSceneE2eEnemyTintTopLeft(scene, "e1")).toBe(0x5eb0f0);
    expect(defenseSceneE2eEnemyTintTopLeft(scene, "missing")).toBeNull();
    defenseSceneE2ePrimeBrittleTalent(scene);
  });
});

describe("enemy helpers", () => {
  it("refreshes the enemy target cache when the cache and pool exist", () => {
    const scene = makeScene();
    const enemy = makeEnemy("e1", "grunt");
    setEnemies(scene, [enemy]);
    (scene.run as unknown as { wu: number }).wu = 1;
    scene.run.enemyTargetCache = [] as never;
    scene.run.enemyTargetPool = [] as never;
    expect(defenseSceneE2eOffsetEnemyById(scene, "e1", 2, 3)).toBe(true);
    expect(enemy.sprite.x).toBe(32);
    expect(enemy.sprite.y).toBe(43);
    expect(mocks.refreshDefenseEnemyTargets).toHaveBeenCalledWith(
      scene.run.enemies,
      1,
      scene.run.enemyTargetCache,
      scene.run.enemyTargetPool,
    );

    mocks.refreshDefenseEnemyTargets.mockClear();
    scene.run.enemyTargetPool = undefined as never;
    expect(defenseSceneE2eOffsetEnemyById(scene, "e1", 1, 1)).toBe(true);
    expect(mocks.refreshDefenseEnemyTargets).not.toHaveBeenCalled();
  });

  it("tapMelee keeps the movement facing and spawns in front when empty", () => {
    const scene = makeScene();
    defenseSceneE2eTapMelee(scene);
    expect(scene.spawnEnemyAt).toHaveBeenCalledWith(
      scene.run.player.sprite.x + 48,
      scene.run.player.sprite.y,
      undefined,
      "grunt",
      1,
    );
    expect(scene.run.player.faceToward).not.toHaveBeenCalled();
    expect(scene.run.player.tryStartAttack).toHaveBeenCalled();

    scene.spawnEnemyAt.mockClear();
    setEnemies(scene, [makeEnemy("e1", "grunt")]);
    defenseSceneE2eTapMelee(scene);
    expect(scene.spawnEnemyAt).not.toHaveBeenCalled();
    expect(scene.run.player.faceToward).not.toHaveBeenCalled();
    expect(scene.run.player.tryStartAttack).toHaveBeenCalledTimes(2);

    const facingWest = makeScene();
    (facingWest.run.player as unknown as { facingRad: number }).facingRad =
      Math.PI / 2;
    defenseSceneE2eTapMelee(facingWest);
    expect(facingWest.spawnEnemyAt).toHaveBeenCalledWith(
      expect.closeTo(facingWest.run.player.sprite.x, 5),
      expect.closeTo(facingWest.run.player.sprite.y + 48, 5),
      undefined,
      "grunt",
      1,
    );
    expect(facingWest.run.player.faceToward).not.toHaveBeenCalled();
  });

  it("tapRanged spawns a grunt and aims at the first enemy", () => {
    const scene = makeScene();
    scene.spawnEnemyAt.mockImplementation(
      (x: number, y: number, _def: unknown, defId: string) => {
        const enemy = makeEnemy("spawned", defId);
        enemy.sprite.x = x;
        enemy.sprite.y = y;
        enemiesOf(scene).push(enemy);
      },
    );
    defenseSceneE2eTapRanged(scene);
    expect(scene.spawnEnemyAt).toHaveBeenCalledWith(
      scene.run.player.sprite.x + 80,
      scene.run.player.sprite.y,
      undefined,
      "grunt",
      1,
    );
    expect(scene.run.player.faceToward).toHaveBeenCalledWith(
      scene.run.player.sprite.x + 80,
      scene.run.player.sprite.y,
    );
    expect(scene.run.player.tryStartAttack).toHaveBeenCalled();

    scene.spawnEnemyAt.mockClear();
    vi.mocked(scene.run.player.faceToward).mockClear();
    defenseSceneE2eTapRanged(scene);
    expect(scene.spawnEnemyAt).not.toHaveBeenCalled();
    expect(scene.run.player.faceToward).toHaveBeenCalledWith(
      enemiesOf(scene)[0]!.sprite.x,
      enemiesOf(scene)[0]!.sprite.y,
    );

    const empty = makeScene();
    defenseSceneE2eTapRanged(empty);
    expect(empty.run.player.faceToward).not.toHaveBeenCalled();
    expect(empty.run.player.tryStartAttack).toHaveBeenCalled();
  });

  it("canFocusFirstLivingEnemy checks the targeting pick", () => {
    const scene = makeScene();
    expect(defenseSceneE2eCanFocusFirstLivingEnemy(scene)).toBe(false);
    const dead = makeEnemy("dead", "grunt", { alive: false });
    const live = makeEnemy("live", "grunt", { hp: 9 });
    setEnemies(scene, [dead, live]);
    const findEnemyNearWorldPoint = vi
      .fn()
      .mockReturnValueOnce({ id: "live" })
      .mockReturnValueOnce({ id: "other" })
      .mockReturnValueOnce(null);
    scene.run.targeting = { findEnemyNearWorldPoint } as never;
    expect(defenseSceneE2eCanFocusFirstLivingEnemy(scene)).toBe(true);
    expect(defenseSceneE2eCanFocusFirstLivingEnemy(scene)).toBe(false);
    expect(defenseSceneE2eCanFocusFirstLivingEnemy(scene)).toBe(false);
    expect(findEnemyNearWorldPoint).toHaveBeenCalledWith(
      live.sprite.x,
      live.sprite.y,
    );
  });

  it("damageFirstLivingEnemy damages only a living enemy", () => {
    const scene = makeScene();
    defenseSceneE2eDamageFirstLivingEnemy(scene, 5);
    expect(mocks.applyDamage).not.toHaveBeenCalled();

    const dead = makeEnemy("dead", "grunt", { alive: false });
    const live = makeEnemy("live", "grunt", { hp: 50 });
    setEnemies(scene, [dead, live]);
    defenseSceneE2eDamageFirstLivingEnemy(scene, 5);
    expect(mocks.applyDamage).toHaveBeenCalledWith(
      live.damageable,
      mocks.worldHit.mock.results[0]?.value,
    );
    expect(live.damageable.hp).toBe(45);
  });

  it("tracks endless selections and night report state", () => {
    const scene = makeScene();
    expect(defenseSceneE2eEndlessEnemyId(scene)).toBeNull();
    expect(defenseSceneE2eEndlessEnemyIds(scene)).toEqual([]);
    scene.run.endlessSelections = [];
    expect(defenseSceneE2eEndlessEnemyId(scene)).toBeNull();
    scene.run.endlessSelections = [
      { enemyId: "zombie", concurrentCap: 1 },
      { enemyId: "skeleton", concurrentCap: 1 },
    ];
    expect(defenseSceneE2eEndlessEnemyId(scene)).toBe("zombie");
    expect(defenseSceneE2eEndlessEnemyIds(scene)).toEqual([
      "zombie",
      "skeleton",
    ]);
    scene.run.endlessSelections = [{}] as never;
    expect(defenseSceneE2eEndlessEnemyId(scene)).toBeNull();

    expect(defenseSceneE2eNightReportBoard(scene)).toBeNull();
    scene.run.nightSummary = {
      e2eReportBoard: vi.fn(() => "damage"),
    } as never;
    expect(defenseSceneE2eNightReportBoard(scene)).toBe("damage");
    scene.run.nightSummary = { e2eReportBoard: vi.fn(() => null) } as never;
    expect(defenseSceneE2eNightReportBoard(scene)).toBeNull();
  });

  it("reports the leave-endless button only while visible and the night runs", () => {
    const scene = makeScene();
    expect(defenseSceneE2eHasLeaveEndlessButton(scene)).toBe(false);
    scene.run.leaveEndlessBtn = { container: { visible: false } } as never;
    expect(defenseSceneE2eHasLeaveEndlessButton(scene)).toBe(false);
    scene.run.leaveEndlessBtn = { container: { visible: true } } as never;
    expect(defenseSceneE2eHasLeaveEndlessButton(scene)).toBe(true);
    scene.run.nightEnded = true;
    expect(defenseSceneE2eHasLeaveEndlessButton(scene)).toBe(false);
  });

  it("sets spawnPlanComplete with its default and explicit value", () => {
    const scene = makeScene();
    defenseSceneE2eSetSpawnPlanComplete(scene);
    expect(scene.run.spawnPlanComplete).toBe(true);
    defenseSceneE2eSetSpawnPlanComplete(scene, false);
    expect(scene.run.spawnPlanComplete).toBe(false);
  });

  it("forceWinNight kills enemies and ends a live night once", () => {
    const scene = makeScene();
    const onDeath = vi.fn();
    const live = makeEnemy("live", "grunt");
    live.damageable.onDeath = onDeath;
    const dead = makeEnemy("dead", "grunt", { alive: false });
    dead.damageable.onDeath = vi.fn();
    setEnemies(scene, [live, dead]);
    defenseSceneE2eForceWinNight(scene);
    expect(live.damageable.alive).toBe(false);
    expect(onDeath).toHaveBeenCalledTimes(1);
    expect(dead.damageable.onDeath).not.toHaveBeenCalled();
    expect(scene.run.spawnPlanComplete).toBe(true);
    expect(scene.endNight).toHaveBeenCalledWith(true);

    const ended = makeScene();
    ended.run.nightEnded = true;
    setEnemies(ended, [makeEnemy("e", "grunt")]);
    defenseSceneE2eForceWinNight(ended);
    expect(ended.endNight).not.toHaveBeenCalled();

    const retained = makeScene();
    retained.run.filterDeadEnemies = vi.fn() as never;
    setEnemies(retained, [makeEnemy("retained", "grunt")]);
    defenseSceneE2eForceWinNight(retained);
    expect(retained.endNight).toHaveBeenCalledWith(true);
  });
});

describe("spell slot casting", () => {
  it("handles empty, unknown, instant, channel and windup slots", async () => {
    const scene = makeScene();
    scene.run.save.spellBar.slots = [
      "",
      "missing_spell",
      "heal",
      "fire_bolt",
      "fire_nova",
    ];

    await defenseSceneE2eCastSpellSlot(scene, 0);
    expect(scene.onSpellCastRequest).not.toHaveBeenCalled();

    await defenseSceneE2eCastSpellSlot(scene, 1);
    expect(scene.onSpellCastRequest).toHaveBeenCalledWith("missing_spell");
    expect(scene.delayed).toHaveLength(0);

    await defenseSceneE2eCastSpellSlot(scene, 4);
    expect(scene.onSpellCastRequest).toHaveBeenCalledWith("fire_nova");
    expect(scene.delayed).toHaveLength(0);

    const channel = defenseSceneE2eCastSpellSlot(scene, 2);
    expect(scene.delayed.at(-1)?.delay).toBe(1120);
    scene.delayed.at(-1)!.fn();
    await channel;

    const windup = defenseSceneE2eCastSpellSlot(scene, 3);
    expect(scene.delayed.at(-1)?.delay).toBe(520);
    scene.delayed.at(-1)!.fn();
    await windup;

    mocks.fixedStepActive.mockReturnValue(true);
    await defenseSceneE2eCastSpellSlot(scene, 2);
    expect(scene.delayed).toHaveLength(2);
  });
});

describe("player damage helpers", () => {
  it("meleeHitPlayer guards, applies damage and handles death branches", () => {
    const scene = makeScene();
    defenseSceneE2eMeleeHitPlayer(scene, 0);
    expect(mocks.applyDamage).not.toHaveBeenCalled();

    scene.run.endlessInfiniteHp = true;
    defenseSceneE2eMeleeHitPlayer(scene, 10);
    expect(mocks.applyDamage).not.toHaveBeenCalled();
    scene.run.endlessInfiniteHp = false;

    defenseSceneE2eMeleeHitPlayer(scene, 10);
    expect(scene.run.player.damageable.hp).toBe(90);
    expect(scene.run.player.damageable.alive).toBe(true);
    expect(mocks.syncFrostArmorDefenseClock).toHaveBeenCalledWith(
      scene.run,
      scene.time.now,
    );
    expect(mocks.enemyHit.mock.calls.at(-1)?.[4]).toEqual({
      attackerId: "e2e_attacker",
    });
    expect(scene.endNight).not.toHaveBeenCalled();

    defenseSceneE2eMeleeHitPlayer(scene, 200);
    expect(scene.run.player.damageable.alive).toBe(false);
    expect(scene.endNight).toHaveBeenCalledWith(false);
    expect(scene.endEndlessRun).not.toHaveBeenCalled();

    const endless = makeScene();
    endless.isEndlessMode.mockReturnValue(true);
    defenseSceneE2eMeleeHitPlayer(endless, 200, "ogre");
    expect(endless.endEndlessRun).toHaveBeenCalledWith("player");
    expect(endless.endNight).not.toHaveBeenCalled();
    expect(mocks.enemyHit.mock.calls.at(-1)?.[4]).toEqual({
      attackerId: "ogre",
    });
  });

  it("damagePlayer handles guards, nonlethal and lethal branches", () => {
    const scene = makeScene();
    defenseSceneE2eDamagePlayer(scene, 0);
    expect(mocks.applyDamage).not.toHaveBeenCalled();
    scene.run.endlessInfiniteHp = true;
    defenseSceneE2eDamagePlayer(scene, 10);
    expect(mocks.applyDamage).not.toHaveBeenCalled();
    scene.run.endlessInfiniteHp = false;

    defenseSceneE2eDamagePlayer(scene, 10);
    expect(scene.run.player.damageable.hp).toBe(90);
    expect(scene.endNight).not.toHaveBeenCalled();

    defenseSceneE2eDamagePlayer(scene, 200);
    expect(scene.run.player.damageable.alive).toBe(false);
    expect(scene.endNight).toHaveBeenCalledWith(false);

    const endless = makeScene();
    endless.isEndlessMode.mockReturnValue(true);
    defenseSceneE2eDamagePlayer(endless, 200);
    expect(endless.endEndlessRun).toHaveBeenCalledWith("player");
  });
});

function makeTapScene() {
  const scene = makeScene();
  const hitContainer = (x: number, y: number, w: number, h: number) => {
    const c = scene.add.container(x, y);
    c.setSize(w, h);
    c.setPosition(x, y);
    c.input = {
      hitArea: { x: 0, y: 0, width: w, height: h },
      enabled: true,
    } as unknown as NonNullable<typeof c.input>;
    return c;
  };
  const noHitContainer = () => scene.add.container(0, 0);
  return { scene, hitContainer, noHitContainer };
}

describe("tap targets", () => {
  it("collects every interactive control, spell slot, report target and exit button", () => {
    const { scene, hitContainer } = makeTapScene();
    const spell = hitContainer(1, 2, 20, 20);
    Object.assign(scene, {
      attackButton: hitContainer(10, 20, 40, 20),
      modeToggle: { container: hitContainer(30, 40, 40, 20) },
      autoToggle: { container: hitContainer(50, 60, 40, 20) },
      debugBtn: { container: hitContainer(70, 80, 40, 20) },
      potionBtn: { container: hitContainer(90, 100, 40, 20) },
      bombBtn: { container: hitContainer(110, 120, 40, 20) },
      squadOrderBtn: { btn: { container: hitContainer(130, 140, 40, 20) } },
    });
    (
      scene.squadOrderBtn!.btn.container as unknown as { visible: boolean }
    ).visible = true;
    spell.visible = true;
    scene.run.spellBar.e2eSlotTapCenters = () => [{ index: 0, x: 15, y: 25 }];
    scene.run.nightSummary = {
      e2eTapTargets: (out: Record<string, { x: number; y: number }>) => {
        out["report-target"] = { x: 7, y: 8 };
      },
    } as never;
    scene.run.returnToTownBtn = {
      container: hitContainer(200, 210, 40, 20),
    } as never;
    const leaveButton = hitContainer(220, 230, 40, 20);
    leaveButton.visible = true;
    scene.run.leaveEndlessBtn = { container: leaveButton } as never;

    const out = defenseSceneE2eGetUiTapTargets(scene);
    expect(Object.keys(out).sort()).toEqual(
      [
        "combat-atk",
        "combat-mode",
        "combat-auto",
        "spell-slot-0",
        "defense-debug",
        "defense-potion",
        "defense-bomb",
        "defense-squad-order",
        "report-target",
        "defense-return-to-town",
        "defense-leave-endless",
      ].sort(),
    );
    for (const point of Object.values(out)) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
  });

  it("skips controls without hit areas, hidden buttons and absent buttons", () => {
    const { scene, noHitContainer } = makeTapScene();
    Object.assign(scene, {
      attackButton: noHitContainer(),
      modeToggle: { container: noHitContainer() },
      autoToggle: { container: noHitContainer() },
      debugBtn: { container: noHitContainer() },
      potionBtn: undefined,
      bombBtn: undefined,
      squadOrderBtn: null,
    });
    scene.run.nightSummary = undefined as never;
    scene.run.returnToTownBtn = null;
    scene.run.leaveEndlessBtn = undefined as never;
    expect(defenseSceneE2eGetUiTapTargets(scene)).toEqual({});
  });

  it("handles visible buttons with no hit area and hidden buttons", () => {
    const { scene, hitContainer, noHitContainer } = makeTapScene();
    const potion = noHitContainer();
    potion.visible = true;
    const bomb = hitContainer(0, 0, 10, 10);
    bomb.visible = false;
    const squad = noHitContainer();
    squad.visible = true;
    Object.assign(scene, {
      attackButton: noHitContainer(),
      modeToggle: { container: noHitContainer() },
      autoToggle: { container: noHitContainer() },
      debugBtn: { container: noHitContainer() },
      potionBtn: { container: potion },
      bombBtn: { container: bomb },
      squadOrderBtn: { btn: { container: squad } },
    });
    scene.run.nightSummary = {
      e2eTapTargets: (out: Record<string, { x: number; y: number }>) => {
        out["report-target"] = { x: 1, y: 2 };
      },
    } as never;
    const returnNoHit = noHitContainer();
    const leaveNoHit = noHitContainer();
    leaveNoHit.visible = true;
    scene.run.returnToTownBtn = { container: returnNoHit } as never;
    scene.run.leaveEndlessBtn = { container: leaveNoHit } as never;
    expect(defenseSceneE2eGetUiTapTargets(scene)).toEqual({
      "report-target": { x: 1, y: 2 },
    });
  });
});

describe("gear actives and touch buttons", () => {
  it("returns only ready, successfully used gear actives", () => {
    const scene = makeScene();
    scene.time.now = 500;
    mocks.gearActiveAbilities.mockReturnValue([
      { id: "ready" },
      { id: "cooling" },
      { id: "failed" },
    ]);
    mocks.gearActiveCooldownRemaining.mockImplementation(
      (_now: number, id: string) => (id === "cooling" ? 100 : 0),
    );
    mocks.gearUseActiveAbility.mockImplementation(
      (_now: number, _player: unknown, id: string) =>
        id === "ready" ? { healed: 1 } : null,
    );
    expect(defenseSceneE2eUseReadyGearActives(scene)).toEqual(["ready"]);
    expect(mocks.gearActiveCooldownRemaining).toHaveBeenCalledWith(
      500,
      "ready",
    );

    scene.run.nightEnded = true;
    expect(defenseSceneE2eUseReadyGearActives(scene)).toEqual([]);
    scene.run.nightEnded = false;
    scene.run.player = undefined as never;
    expect(defenseSceneE2eUseReadyGearActives(scene)).toEqual([]);
    scene.run.player = { damageable: playerDamageable(0) } as never;
    expect(defenseSceneE2eUseReadyGearActives(scene)).toEqual([]);
  });

  it("checks direct, return and leave touch buttons", () => {
    const scene = makeScene();
    const pressed = () =>
      Object.assign(fakeGameObject("container"), { scaleX: 0.9 });
    const released = () =>
      Object.assign(fakeGameObject("container"), { scaleX: 1, scaleY: 1 });
    Object.assign(scene, {
      attackButton: pressed(),
      modeToggle: { container: released() },
      autoToggle: { container: pressed() },
    });
    scene.run.returnToTownBtn = { container: pressed() } as never;
    scene.run.leaveEndlessBtn = { container: released() } as never;

    expect(defenseSceneE2eIsTouchButtonPressed(scene, "combat-atk")).toBe(true);
    expect(defenseSceneE2eIsTouchButtonPressed(scene, "combat-mode")).toBe(
      false,
    );
    expect(
      defenseSceneE2eIsTouchButtonPressed(scene, "defense-return-to-town"),
    ).toBe(true);
    expect(
      defenseSceneE2eIsTouchButtonPressed(scene, "defense-leave-endless"),
    ).toBe(false);
    expect(defenseSceneE2eIsTouchButtonPressed(scene, "unknown")).toBe(false);

    scene.run.returnToTownBtn = null;
    scene.run.leaveEndlessBtn = undefined as never;
    expect(
      defenseSceneE2eIsTouchButtonPressed(scene, "defense-return-to-town"),
    ).toBe(false);
    expect(
      defenseSceneE2eIsTouchButtonPressed(scene, "defense-leave-endless"),
    ).toBe(false);
  });
});

describe("preview helpers", () => {
  it("previews blink depart and arrive callbacks, moving the player body", () => {
    const scene = makeScene();
    const live = makeEnemy("e1", "grunt");
    live.damageable.onDeath = vi.fn();
    setEnemies(scene, [live]);
    const body = { reset: vi.fn(), updateCenter: vi.fn() };
    (scene.run.player.sprite as unknown as { body: unknown }).body = body;
    scene.run.player.sprite.x = 10;
    scene.run.player.sprite.y = 20;

    defenseSceneE2ePreviewBlinkFx(scene, "depart");
    expect(mocks.playBlinkDepartFx).toHaveBeenCalledTimes(1);
    expect(scene.run.registerWorldDraw).toHaveBeenCalledWith({
      kind: "blink-depart",
    });
    expect(scene.run.spawnPlanComplete).toBe(true);
    expect(live.damageable.onDeath).toHaveBeenCalled();

    defenseSceneE2ePreviewBlinkFx(scene, "arrive");
    expect(scene.run.player.sprite.x).toBe(150);
    expect(scene.run.player.sprite.y).toBe(20);
    expect(body.reset).toHaveBeenCalledWith(150, 20);
    expect(body.updateCenter).toHaveBeenCalled();
    expect(scene.cameras.main.centerOn).toHaveBeenCalledWith(150, 20);
    expect(mocks.playBlinkArriveFx).toHaveBeenCalledTimes(1);
    expect(scene.run.registerWorldDraw).toHaveBeenCalledWith({
      kind: "blink-arrive",
    });

    (scene.run.player.sprite as unknown as { body: unknown }).body = null;
    defenseSceneE2ePreviewBlinkFx(scene, "arrive");
  });

  it("previews flash and channel holy FX, destroying the prior channel", () => {
    const scene = makeScene();
    setEnemies(scene, [makeEnemy("e1", "grunt")]);
    defenseSceneE2ePreviewHolyFx(scene, "flash");
    expect(mocks.showFlashHealPulseFx).toHaveBeenCalledTimes(1);
    expect(scene.run.registerWorldDraw).toHaveBeenCalledWith({
      kind: "flash-heal",
    });

    const previous = { destroy: vi.fn() };
    scene.run.healChannelFx = previous as never;
    defenseSceneE2ePreviewHolyFx(scene, "channel");
    expect(previous.destroy).toHaveBeenCalled();
    expect(mocks.healStart).toHaveBeenCalledTimes(1);
    const startCallback = mocks.healStart.mock.calls[0]?.[2] as
      | ((go: unknown) => void)
      | undefined;
    startCallback?.({ kind: "heal-channel" });
    expect(scene.run.registerWorldDraw).toHaveBeenCalledWith({
      kind: "heal-channel",
    });

    const fresh = makeScene();
    defenseSceneE2ePreviewHolyFx(fresh, "channel");
    expect(mocks.healStart).toHaveBeenCalledTimes(2);
  });

  it("shows enemy melee FX with spec, fallback pose and missing-melee error", () => {
    const scene = makeScene();
    const matching = makeEnemy("m", "grunt", {
      combatTuning: {
        melee: {
          activeMs: 300,
          vfxDisplayW: 90,
          vfxDisplayH: 80,
          vfxOffsetWu: 5,
        },
      },
    });
    setEnemies(scene, [makeEnemy("other", "skirmisher")]);
    scene.spawnEnemyAt.mockImplementation(() => {
      enemiesOf(scene).push(matching);
    });
    const result = defenseSceneE2eShowcaseEnemyMeleeSwipe(scene, "grunt", 10);
    expect(result.side).toBe("R");
    expect(result.offX).toBe(10);
    expect(matching.combat?.facing).toBeCloseTo(Math.PI);
    expect(matching.sprite.last("setPosition")).toEqual([20, 20]);
    expect(scene.run.spawnPlanComplete).toBe(false);
    expect(mocks.showEnemyMeleeSwipe).toHaveBeenCalledWith(
      scene,
      "grunt",
      20,
      20,
      expect.any(Number),
      undefined,
      300,
      { vfxDisplayW: 90, vfxDisplayH: 80, vfxOffsetWu: 5 },
    );
    scene.time.delayedCall.mock.calls.at(-1)?.[1]?.();
    expect(scene.made("text").at(-1)?.destroyed).toBe(true);

    const fallback = makeScene();
    const unknown = makeEnemy("u", "not_an_enemy", {
      combatTuning: {
        melee: { vfxDisplayW: 10, vfxDisplayH: 10, vfxOffsetWu: 0 },
      },
    });
    fallback.spawnEnemyAt.mockImplementation(() => {
      enemiesOf(fallback).push(unknown);
    });
    const fallbackResult = defenseSceneE2eShowcaseEnemyMeleeSwipe(
      fallback,
      "not_an_enemy",
      -10,
    );
    expect(fallbackResult.side).toBe("L");
    expect(fallbackResult.flipX).toBe(false);
    expect(fallbackResult.spriteRotation).toBeCloseTo(
      fallbackResult.facingRad + Math.PI,
    );
    expect(mocks.showEnemyMeleeSwipe).toHaveBeenLastCalledWith(
      fallback,
      "not_an_enemy",
      expect.any(Number),
      20,
      expect.any(Number),
      undefined,
      220,
      { vfxDisplayW: 10, vfxDisplayH: 10, vfxOffsetWu: 0 },
    );

    const missing = makeScene();
    expect(() => defenseSceneE2ePreviewEnemyMeleeFx(missing, "grunt")).toThrow(
      /combat\.melee/,
    );
    expect(mocks.showEnemyMeleeSwipe).toHaveBeenCalledTimes(2);
  });

  it("reads contract ally positions and the current squad order", () => {
    const scene = makeScene();
    expect(defenseSceneE2eContractAllyPositions(scene)).toEqual([]);
    expect(defenseSceneE2eAllySquadOrder(scene)).toBe("follow");
    scene.run.contractAllies = {
      livingAllies: () => [
        {
          allyId: "militia-captain",
          spec: { role: "tank" },
          sprite: { x: 11, y: 22 },
        },
      ],
      currentOrder: () => "hold",
    } as never;
    expect(defenseSceneE2eContractAllyPositions(scene)).toEqual([
      { allyId: "militia-captain", role: "tank", x: 11, y: 22 },
    ]);
    expect(defenseSceneE2eAllySquadOrder(scene)).toBe("hold");
  });

  it("uses the shadow bolt fallback frame size when the asset entry is absent", () => {
    const scene = makeScene();
    scene.textures.exists = () => true;
    defenseSceneE2ePreviewShadowBoltFx(scene, "impact", 1);
    const sprite = scene.made("sprite").at(-1)!;
    expect(sprite.last("setDisplaySize")).toEqual([112 * 1.85, 56 * 1.85]);
    expect(scene.run.registerWorldDraw).toHaveBeenCalledWith(sprite);
  });
});
