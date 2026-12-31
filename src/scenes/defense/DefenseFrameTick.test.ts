import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DefenseRunState } from "./DefenseRunState";
import {
  tickDefensePlayer,
  tickDefenseWorld,
  type DefenseFrameHost,
} from "./DefenseFrameTick";
import { asScene, fakeScene } from "../../test/fakeScene";

/*
 * The per-frame combat step is covered end-to-end by the scene tests; these
 * unit tests drive the paths a headless scene cannot reach (a settled night
 * cancelling a channel, and the Lightning Shield answer to a melee hit).
 */
const mocks = vi.hoisted(() => ({
  tickProjectiles: vi.fn(),
  tickEnemies: vi.fn(),
  tickSpellWorld: vi.fn(),
  tickCrushing: vi.fn(),
  lightningFx: vi.fn(),
  wallImpact: vi.fn(),
  gearWallbondRangeWu: vi.fn(() => 0),
  gearSetWallProximity: vi.fn(),
  gearNotePlayerMotion: vi.fn(),
  gearTick: vi.fn(),
  gearSetTalentArmourBonus: vi.fn(),
  gearSetTalentAttackSpeedPct: vi.fn(),
  setGearSpellArmourBonus: vi.fn(),
  coinHeadsBuffPct: vi.fn(() => ({ attackSpeedPct: 0, moveSpeedPct: 0 })),
  meleeHastePct: vi.fn(() => ({ attackSpeedPct: 0, moveSpeedPct: 0 })),
  critMoveSpeedPct: vi.fn(() => ({ meleePct: 0, spellPct: 0 })),
  critHastePct: vi.fn(() => ({ attackSpeedPct: 0, moveSpeedPct: 0 })),
  deathlessShadowformMoveSpeedPct: vi.fn(() => 0),
  meleeHitMultiplier: vi.fn(() => 1),
  crushingBlowKnockbackMul: vi.fn(() => 1),
  movingSpeedMult: vi.fn(() => 1),
  chorusAttackSpeedPct: vi.fn(() => 0),
  talentLiveArmour: vi.fn(() => 0),
  notePlayerHit: vi.fn(),
  noteTalentCastPhase: vi.fn(),
  noteTalentMovement: vi.fn(),
  noteTalentShadowform: vi.fn(),
  talentNightTick: vi.fn(),
}));

vi.mock("./DefenseProjectileTick", () => ({
  tickDefenseProjectiles: mocks.tickProjectiles,
}));
vi.mock("./DefenseEnemyTick", () => ({
  tickDefenseEnemies: mocks.tickEnemies,
}));
vi.mock("./DefenseSpellWorldTick", () => ({
  tickDefenseSpellWorld: mocks.tickSpellWorld,
}));
vi.mock("./talentWeaponHits", () => ({
  tickCrushingBlows: mocks.tickCrushing,
}));
vi.mock("../../combat/fx/SpellLightningBoltImpactFx", () => ({
  playLightningBoltImpactFx: mocks.lightningFx,
}));
vi.mock("../../combat/fx/ImpactDebrisFx", () => ({
  spawnWallImpactFx: mocks.wallImpact,
}));
vi.mock("../../gear/gearRuntime", () => ({
  gearNotePlayerMotion: mocks.gearNotePlayerMotion,
  gearSetTalentArmourBonus: mocks.gearSetTalentArmourBonus,
  gearSetTalentAttackSpeedPct: mocks.gearSetTalentAttackSpeedPct,
  gearSetWallProximity: mocks.gearSetWallProximity,
  gearTick: mocks.gearTick,
  gearWallbondRangeWu: mocks.gearWallbondRangeWu,
  setGearSpellArmourBonus: mocks.setGearSpellArmourBonus,
}));
vi.mock("../../talents/talentCoin", () => ({
  coinHeadsBuffPct: mocks.coinHeadsBuffPct,
}));
vi.mock("../../talents/talentCombat", () => ({
  critMoveSpeedPct: mocks.critMoveSpeedPct,
  critHastePct: mocks.critHastePct,
  crushingBlowKnockbackMul: mocks.crushingBlowKnockbackMul,
  deathlessShadowformMoveSpeedPct: mocks.deathlessShadowformMoveSpeedPct,
  meleeHastePct: mocks.meleeHastePct,
  meleeHitMultiplier: mocks.meleeHitMultiplier,
  movingSpeedMult: mocks.movingSpeedMult,
  notePlayerHit: mocks.notePlayerHit,
  noteTalentCastPhase: mocks.noteTalentCastPhase,
  noteTalentMovement: mocks.noteTalentMovement,
  noteTalentShadowform: mocks.noteTalentShadowform,
  talentLiveArmour: mocks.talentLiveArmour,
  talentNightTick: mocks.talentNightTick,
}));
vi.mock("../../talents/talentBoneChoir", () => ({
  chorusAttackSpeedPct: mocks.chorusAttackSpeedPct,
}));
vi.mock("../../ai/brainShared", () => ({
  wallCombatPoint: () => ({ x: 0, y: 0 }),
}));
vi.mock("../../tuning/gameTuning", () => ({
  tuning: (key: string) =>
    ({
      shadowform: {
        moveSpeedMult: 0.6,
        damageTakenMult: 0.8,
        aggroRadiusMult: 0.5,
      },
    })[key] ?? {},
}));
vi.mock("../../config/player", () => ({
  playerTuning: () => ({
    moveSpeedWu: 100,
    meleeDamage: 10,
    rangedDamage: 8,
    meleeKnockbackWu: 20,
  }),
}));

type Run = Record<string, unknown>;

function makeRun(over: Run = {}): Run {
  const run: Run = {
    playerCanAct: true,
    player: {
      sprite: {
        x: 10,
        y: 20,
        body: {},
        setVelocity: vi.fn(),
        setTint: vi.fn(),
        clearTint: vi.fn(),
        setAlpha: vi.fn(),
        setDepth: vi.fn(),
      },
      showSpellCast: vi.fn(),
      syncAnimation: vi.fn(),
      tickDash: vi.fn(() => false),
      isDashing: vi.fn(() => false),
      setVelocityFromStick: vi.fn(),
      updateAttack: vi.fn(),
      damageEnemiesInArc: vi.fn(),
      consumeRangedShot: vi.fn(() => false),
      faceToward: vi.fn(),
      damageable: {
        id: "player",
        hp: 20,
        maxHp: 20,
        alive: true,
        team: "player",
      },
    },
    spellCaster: {
      tickCooldowns: vi.fn(),
      isChanneling: vi.fn(() => false),
      getCastPhase: vi.fn(() => "idle"),
      getCastPhaseMs: vi.fn(() => 0),
      castAllowsMovement: vi.fn(() => false),
      castMoveSpeedPct: vi.fn(() => 100),
      cancelChannel: vi.fn(),
    },
    stick: { getDirection: () => ({ x: 1, y: 0 }) },
    castBar: { setVisible: vi.fn() },
    coneOfFireIncinerateFx: null,
    shadowformEndsAt: 0,
    frostArmorEndsAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null,
    lightningShieldEndsAt: 0,
    lightningShieldCharges: 0,
    lightningShieldArmour: 0,
    lightningShieldStunMs: 0,
    lightningShieldShockDamage: 0,
    allies: null,
    structures: null,
    projectiles: [],
    enemyProjectiles: [],
    playerInvulnMs: 0,
    targeting: {
      facingTarget: vi.fn(),
      getEnemyById: vi.fn(),
      focusSelectLockMs: 100,
    },
    enemySpellStatus: { applyStun: vi.fn() },
    enemies: [],
    enemyPathGoals: new Map(),
    wallHp: 10,
    wallHpStart: 10,
    projectileSerial: 0,
    obstacleBlockers: [],
    telemetry: {
      recordLanded: vi.fn(),
      recordWall: vi.fn(),
      recordBodyRescue: vi.fn(),
    },
    wallBand: null,
    nightEndHold: { outcome: null },
    endlessInfiniteHp: false,
  };
  return Object.assign(run, over);
}

function makeHost(run: Run): DefenseFrameHost {
  return {
    scene: asScene(fakeScene()),
    run: run as unknown as DefenseRunState,
    combat: {
      shouldLockMeleeAimFacing: vi.fn(() => false),
      tryAutoAttack: vi.fn(),
      syncMeleeSwipeFx: vi.fn(),
      fireProjectile: vi.fn(),
      flashNova: vi.fn(),
    },
    spellDirector: {
      clearSpellChannelState: vi.fn(),
      clearGroundCastTelegraphs: vi.fn(),
      updateChanneling: vi.fn(),
      tryFlushQueuedSpellCast: vi.fn(),
      tryAutoCastSpells: vi.fn(),
      spellDamageMult: vi.fn(() => 1),
    },
    navGrid: () => ({}) as never,
    wu: (n: number) => n,
    onWeaponHit: vi.fn(),
    onMeleeSwingLanded: vi.fn(),
    enemyTarget: (e: unknown) => e as never,
    enemyTargets: () => [],
    registerWorldDraw: vi.fn(),
  } as unknown as DefenseFrameHost;
}

type Mock = ReturnType<typeof vi.fn>;

/** The recorded args of one mock call, typed at the use site. */
function callOf<T extends unknown[]>(mock: unknown, index = 0): T {
  return (mock as { mock: { calls: T[] } }).mock.calls[index]!;
}

describe("tickDefensePlayer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.critHastePct.mockReturnValue({ attackSpeedPct: 0, moveSpeedPct: 0 });
    mocks.deathlessShadowformMoveSpeedPct.mockReturnValue(0);
  });

  it("cancels a channel when the night settles and lets an active FX finish", () => {
    const fx = { onChannelEnd: vi.fn(), isActive: vi.fn(() => true) };
    const run = makeRun({
      playerCanAct: false,
      coneOfFireIncinerateFx: fx,
    });
    const caster = run.spellCaster as {
      isChanneling: Mock;
      cancelChannel: Mock;
    };
    caster.isChanneling.mockReturnValue(true);
    const host = makeHost(run);

    expect(tickDefensePlayer(host, 16)).toEqual({ px: 10, py: 20 });

    expect(caster.cancelChannel).toHaveBeenCalledTimes(1);
    expect(host.spellDirector.clearSpellChannelState).toHaveBeenCalled();
    expect(host.spellDirector.clearGroundCastTelegraphs).toHaveBeenCalled();
    expect(fx.onChannelEnd).toHaveBeenCalledTimes(1);
    // Still playing, so the FX reference is kept for the next frame.
    expect(run.coneOfFireIncinerateFx).toBe(fx);
    const castBar = run.castBar as { setVisible: Mock };
    expect(castBar.setVisible).toHaveBeenCalledWith(false);
    const sprite = (run.player as { sprite: { setVelocity: Mock } }).sprite;
    expect(sprite.setVelocity).toHaveBeenCalledWith(0, 0);
    // The settled-night status step stops the rest of the player frame.
    expect(host.combat.tryAutoAttack).not.toHaveBeenCalled();
    expect(
      (run.player as { setVelocityFromStick: Mock }).setVelocityFromStick,
    ).not.toHaveBeenCalled();
    expect(host.spellDirector.tryFlushQueuedSpellCast).not.toHaveBeenCalled();
  });

  it("drops a finished channel FX and skips movement", () => {
    const fx = { onChannelEnd: vi.fn(), isActive: vi.fn(() => false) };
    const run = makeRun({
      playerCanAct: false,
      coneOfFireIncinerateFx: fx,
    });
    tickDefensePlayer(makeHost(run), 16);
    expect(fx.onChannelEnd).toHaveBeenCalled();
    expect(run.coneOfFireIncinerateFx).toBeNull();
  });

  it("keeps a channel's cast pose and hands it the aim lock", () => {
    const run = makeRun();
    const caster = run.spellCaster as { isChanneling: Mock };
    caster.isChanneling.mockReturnValue(true);
    const host = makeHost(run);

    tickDefensePlayer(host, 16);

    const player = run.player as { showSpellCast: Mock };
    expect(player.showSpellCast).toHaveBeenCalledWith("idle", 0, false);
    expect(host.spellDirector.updateChanneling).toHaveBeenCalledTimes(1);
    const [, , aimLock] = callOf<[number, { x: number }, () => boolean]>(
      host.spellDirector.updateChanneling,
    );
    expect(aimLock()).toBe(false);
  });

  it("walks, reports every body the swing caught and fires the held shot", () => {
    mocks.gearWallbondRangeWu.mockReturnValue(20);
    const hit = { id: "e1" };
    const run = makeRun({
      allies: { aliveCount: () => 2 },
    });
    const player = run.player as {
      damageEnemiesInArc: Mock;
      consumeRangedShot: Mock;
    };
    player.damageEnemiesInArc.mockImplementation(
      (
        _enemies: unknown,
        _damage: number,
        _knockback: number,
        onHit: (enemy: { id: string }, damage: number) => void,
      ) => {
        onHit(hit, 7);
        onHit({ id: "e2" }, 8);
      },
    );
    player.consumeRangedShot.mockReturnValue(true);
    const host = makeHost(run);

    tickDefensePlayer(host, 16);

    expect(mocks.gearSetWallProximity).toHaveBeenCalledWith(false);
    expect(mocks.chorusAttackSpeedPct).toHaveBeenCalledWith(2);
    expect(host.onWeaponHit).toHaveBeenCalledWith("e1", 7, "melee");
    expect(host.onWeaponHit).toHaveBeenCalledWith("e2", 8, "melee");
    expect(host.onMeleeSwingLanded).toHaveBeenCalledTimes(1);
    expect(host.combat.fireProjectile).toHaveBeenCalledTimes(1);
  });

  it("adds Card Sharp haste and Deathless Shadowform speed to movement", () => {
    mocks.critHastePct.mockReturnValue({ attackSpeedPct: 5, moveSpeedPct: 10 });
    mocks.deathlessShadowformMoveSpeedPct.mockReturnValue(20);
    const run = makeRun({ shadowformEndsAt: 9_999_999 });
    const host = makeHost(run);

    tickDefensePlayer(host, 16);

    expect(mocks.gearSetTalentAttackSpeedPct).toHaveBeenCalledWith(5);
    const player = run.player as { setVelocityFromStick: Mock };
    expect(player.setVelocityFromStick).toHaveBeenCalledWith(
      1,
      0,
      expect.closeTo(100 * 0.6 * 1.2 * 1.1, 4),
      expect.anything(),
    );
  });

  it("walks at the moving-cast speed and shows the walk clip during Shadow Bolt", () => {
    const run = makeRun();
    const caster = run.spellCaster as {
      isChanneling: Mock;
      getCastPhase: Mock;
      getCastPhaseMs: Mock;
      castAllowsMovement: Mock;
      castMoveSpeedPct: Mock;
    };
    caster.isChanneling.mockReturnValue(true);
    caster.getCastPhase.mockReturnValue("windup");
    caster.getCastPhaseMs.mockReturnValue(380);
    caster.castAllowsMovement.mockReturnValue(true);
    caster.castMoveSpeedPct.mockReturnValue(55);
    const host = makeHost(run);

    tickDefensePlayer(host, 16);

    const player = run.player as {
      showSpellCast: Mock;
      setVelocityFromStick: Mock;
    };
    expect(player.showSpellCast).toHaveBeenCalledWith("windup", 380, true);
    expect(player.setVelocityFromStick).toHaveBeenCalledWith(
      1,
      0,
      expect.closeTo(55, 4),
      { lockMeleeAim: false },
    );
    expect(host.spellDirector.updateChanneling).toHaveBeenCalledTimes(1);
    expect(host.combat.tryAutoAttack).not.toHaveBeenCalled();
  });

  it("skips stick movement, attacks and casts while a dash is active", () => {
    const run = makeRun();
    const player = run.player as { tickDash: Mock; isDashing: Mock };
    player.tickDash.mockReturnValue(true);
    player.isDashing.mockReturnValue(true);
    const host = makeHost(run);

    tickDefensePlayer(host, 16);

    const playerMock = run.player as {
      setVelocityFromStick: Mock;
      showSpellCast: Mock;
    };
    expect(playerMock.setVelocityFromStick).not.toHaveBeenCalled();
    expect(playerMock.showSpellCast).toHaveBeenCalledWith(null);
    expect(host.combat.tryAutoAttack).not.toHaveBeenCalled();
    expect(host.spellDirector.tryFlushQueuedSpellCast).not.toHaveBeenCalled();
    expect(host.spellDirector.tryAutoCastSpells).not.toHaveBeenCalled();
    const castBar = run.castBar as { setVisible: Mock };
    expect(castBar.setVisible).toHaveBeenCalledWith(false);
  });

  it("runs status, move, attack and spell through the shared tick order", () => {
    const run = makeRun();
    const order: string[] = [];
    mocks.gearNotePlayerMotion.mockImplementationOnce(() => {
      order.push("status");
    });
    const player = run.player as {
      setVelocityFromStick: Mock;
      tickDash: Mock;
      isDashing: Mock;
    };
    player.tickDash.mockReturnValueOnce(false);
    player.isDashing.mockReturnValueOnce(false);
    player.setVelocityFromStick.mockImplementationOnce(() => {
      order.push("move");
    });
    const host = makeHost(run);
    (host.combat.tryAutoAttack as Mock).mockImplementationOnce(() => {
      order.push("attack");
    });
    (host.spellDirector.tryFlushQueuedSpellCast as Mock).mockImplementationOnce(
      () => {
        order.push("spell");
      },
    );

    tickDefensePlayer(host, 16);

    expect(order).toEqual(["status", "move", "attack", "spell"]);
  });
});

describe("tickDefenseWorld", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tickProjectiles.mockReturnValue({
      projectiles: [],
      enemyProjectiles: [],
      playerInvulnMs: 80,
    });
    mocks.tickEnemies.mockReturnValue({
      wallHp: 10,
      playerInvulnMs: 60,
      enemyProjectiles: [],
    });
    mocks.tickCrushing.mockReturnValue(undefined);
  });

  it("answers an enemy melee with the Lightning Shield's stun and shock", () => {
    const struck = {
      damageable: {
        id: "e1",
        hp: 40,
        maxHp: 40,
        alive: true,
        team: "enemy",
      },
      sprite: { x: 3, y: 4, setDepth: vi.fn() },
    };
    const run = makeRun({
      lightningShieldEndsAt: 0,
      lightningShieldCharges: 2,
      lightningShieldStunMs: 300,
      lightningShieldShockDamage: 12,
    });
    const targeting = run.targeting as { getEnemyById: Mock };
    targeting.getEnemyById.mockImplementation((id: string) =>
      id === "e1" ? struck : undefined,
    );
    const host = makeHost(run);

    tickDefenseWorld(host, 16, 10, 20);

    const enemyHost = callOf<[{ onPlayerMeleeHit: (id: string) => void }]>(
      mocks.tickEnemies,
    )[0];
    // A hit with no shield window left changes nothing.
    enemyHost.onPlayerMeleeHit("e1");
    expect(run.lightningShieldCharges).toBe(2);
    expect(struck.damageable.hp).toBe(40);

    // A hit inside the window spends a charge, stuns and shocks the attacker.
    run.lightningShieldEndsAt = 1000;
    enemyHost.onPlayerMeleeHit("e1");
    expect(run.lightningShieldCharges).toBe(1);
    const enemySpellStatus = run.enemySpellStatus as { applyStun: Mock };
    expect(enemySpellStatus.applyStun).toHaveBeenCalledWith("e1", 300);
    expect(struck.damageable.hp).toBeLessThan(40);
    expect(mocks.lightningFx).toHaveBeenCalledTimes(1);
    const fxArgs = mocks.lightningFx.mock.calls[0] as unknown[];
    const drawFx = fxArgs[4] as (go: unknown) => void;
    drawFx({});
    expect(host.registerWorldDraw).toHaveBeenCalledWith({});

    // An id the run no longer knows spends the charge but draws nothing.
    run.lightningShieldCharges = 2;
    enemyHost.onPlayerMeleeHit("gone");
    expect(run.lightningShieldCharges).toBe(1);
    expect(mocks.lightningFx).toHaveBeenCalledTimes(1);
  });

  it("steps projectiles, spell zones and allies, then applies the wall pin", () => {
    const ally = {
      id: "a1",
      sprite: { x: 5, y: 6, setDepth: vi.fn() },
      damageable: { id: "a1", hp: 20, maxHp: 20, alive: true, team: "ally" },
    };
    const allies = {
      tick: vi.fn(),
      boneWalls: {
        living: () => [],
        hurtById: () => 0,
        flushRetaliation: () => {},
      },
      livingAllies: vi.fn(() => [ally]),
      targetableAllies: vi.fn(() => []),
      hurtAllyById: vi.fn(() => 4),
      aliveCount: vi.fn(() => 1),
    };
    const struck = {
      damageable: {
        id: "e1",
        hp: 40,
        maxHp: 40,
        alive: true,
        team: "enemy",
      },
      sprite: { x: 3, y: 4, setDepth: vi.fn() },
    };
    const run = makeRun({
      allies,
      wallHpStart: 0,
      playerInvulnMs: 80,
      lightningShieldEndsAt: 1000,
      lightningShieldCharges: 1,
      lightningShieldShockDamage: 0,
      lightningShieldStunMs: 0,
    });
    const targeting = run.targeting as { getEnemyById: Mock };
    targeting.getEnemyById.mockImplementation((id: string) =>
      id === "e1" ? struck : undefined,
    );
    const host = makeHost(run);

    tickDefenseWorld(host, 20, 10, 20);

    expect(allies.tick).toHaveBeenCalledWith(20);
    expect(mocks.tickSpellWorld).toHaveBeenCalledTimes(1);
    // The enemy tick returns the frame's remaining invulnerability.
    expect(run.playerInvulnMs).toBe(60);
    const projHost = callOf<
      [
        {
          onPlayerHit: () => void;
          findEnemy: (id: string) => unknown;
          registerWorldDraw: (go: unknown) => void;
        },
      ]
    >(mocks.tickProjectiles)[0];
    projHost.onPlayerHit();
    expect(mocks.notePlayerHit).toHaveBeenCalledTimes(1);
    expect(projHost.findEnemy("missing")).toBeUndefined();
    projHost.registerWorldDraw({});
    expect(host.registerWorldDraw).toHaveBeenCalledWith({});

    const enemyHost = callOf<
      [
        {
          onPlayerMeleeHit: (id: string) => void;
          damageAlly: (id: string, amount: number, type: string) => void;
          onPlayerHit: () => void;
        },
      ]
    >(mocks.tickEnemies)[0];
    // A shield with no stun or shock payload still spends the charge and
    // draws the answer, so the player sees it block.
    enemyHost.onPlayerMeleeHit("e1");
    expect(run.lightningShieldCharges).toBe(0);
    expect(struck.damageable.hp).toBe(40);
    expect(mocks.lightningFx).toHaveBeenCalledTimes(1);
    enemyHost.damageAlly("a1", 4, "melee");
    expect(allies.hurtAllyById).toHaveBeenCalledWith("a1", 4, "melee");
    const telemetry = run.telemetry as { recordLanded: Mock };
    expect(telemetry.recordLanded).toHaveBeenCalledWith("allies", 4);
    enemyHost.onPlayerHit();
    expect(mocks.notePlayerHit).toHaveBeenCalledTimes(2);

    const crush = callOf<[{ wu: (n: number) => number }]>(
      mocks.tickCrushing,
    )[0];
    expect(crush.wu(5)).toBe(5);
    // A run with no starting wall HP reports the band as full.
    expect(run.wallHp).toBe(10);
  });

  it("includes bone walls as bodies and routes enemy swings to them", () => {
    const wall = {
      id: "bone_wall_0",
      x: 30,
      y: 40,
      radius: 24,
      damageable: {
        id: "bone_wall_0",
        hp: 60,
        maxHp: 60,
        alive: true,
        team: "ally",
      },
      sprite: { x: 30, y: 40, setDepth: vi.fn() },
    };
    const boneWalls = {
      living: () => [wall],
      hurtById: vi.fn(() => 3),
      flushRetaliation: vi.fn(),
    };
    const allies = {
      tick: vi.fn(),
      boneWalls,
      livingAllies: vi.fn(() => []),
      targetableAllies: vi.fn(() => []),
      hurtAllyById: vi.fn(() => 0),
      aliveCount: vi.fn(() => 0),
    };
    const run = makeRun({ allies });
    tickDefenseWorld(makeHost(run), 16, 10, 20);
    const enemyHost = callOf<
      [
        {
          allies: Array<{ id: string }>;
          swingAllies: Array<{ id: string }>;
          damageAlly: (
            id: string,
            amount: number,
            type: string,
            attackerId?: string,
          ) => void;
        },
      ]
    >(mocks.tickEnemies)[0];
    expect(boneWalls.flushRetaliation).toHaveBeenCalledOnce();
    expect(enemyHost.allies.map((a) => a.id)).toContain("bone_wall_0");
    expect(enemyHost.swingAllies.map((a) => a.id)).toContain("bone_wall_0");
    const projHost = callOf<
      [{ allyBodies: () => Array<{ damageable: { id: string } }> }]
    >(mocks.tickProjectiles)[0];
    expect(projHost.allyBodies().map((b) => b.damageable.id)).toContain(
      "bone_wall_0",
    );
    enemyHost.damageAlly("bone_wall_0", 3, "impact", "e1");
    expect(boneWalls.hurtById).toHaveBeenCalledWith(
      "bone_wall_0",
      3,
      "impact",
      "e1",
    );
  });

  it("applies enemy debuffs and reports rescued bodies through the callbacks", () => {
    const status = {
      isSilenced: vi.fn(() => false),
      applyDebuffs: vi.fn(),
    };
    const run = makeRun({ playerStatus: status });
    const host = makeHost(run);
    tickDefenseWorld(host, 16, 10, 20);

    const projHost = callOf<
      [{ onPlayerProjectileDebuffs: (debuffs: unknown[]) => void }]
    >(mocks.tickProjectiles)[0];
    const debuffs = [{ id: "slow" }];
    projHost.onPlayerProjectileDebuffs(debuffs);
    expect(status.applyDebuffs).toHaveBeenCalledWith(debuffs);

    const enemyHost = callOf<
      [
        {
          onPlayerDebuffs: (debuffs: unknown[]) => void;
          onBodyRescue: () => void;
        },
      ]
    >(mocks.tickEnemies)[0];
    enemyHost.onPlayerDebuffs(debuffs);
    expect(status.applyDebuffs).toHaveBeenCalledTimes(2);
    enemyHost.onBodyRescue();
    const telemetry = run.telemetry as { recordBodyRescue: Mock };
    expect(telemetry.recordBodyRescue).toHaveBeenCalledTimes(1);
  });

  it("damages the structure an enemy shot stops on", () => {
    const damageSolidInCell = vi.fn(() => true);
    const run = makeRun({
      structures: { tickEffects: vi.fn(), damageSolidInCell },
    });
    tickDefenseWorld(makeHost(run), 16, 10, 20);
    const projHost = callOf<
      [
        {
          onEnemyShotStructureHit: (
            hit: { col: number; row: number; x: number; y: number },
            shot: { damage: number },
          ) => void;
        },
      ]
    >(mocks.tickProjectiles)[0];

    projHost.onEnemyShotStructureHit(
      { col: 2, row: 3, x: 40, y: 8 },
      { damage: 9 },
    );
    expect(damageSolidInCell).toHaveBeenCalledWith({}, 2, 3, 40, 8, 9);

    // A run with no structures ignores the hit without throwing.
    tickDefenseWorld(makeHost(makeRun()), 16, 10, 20);
    projHost.onEnemyShotStructureHit(
      { col: 0, row: 0, x: 0, y: 0 },
      { damage: 1 },
    );
  });

  it("counts a missing ally roster as no damage", () => {
    const run = makeRun();
    const host = makeHost(run);
    tickDefenseWorld(host, 16, 10, 20);
    const enemyHost = callOf<
      [{ damageAlly: (id: string, amount: number, type: string) => void }]
    >(mocks.tickEnemies)[0];
    enemyHost.damageAlly("a1", 4, "melee");
    const telemetry = run.telemetry as { recordLanded: Mock };
    expect(telemetry.recordLanded).toHaveBeenCalledWith("allies", 0);
  });

  it("routes contract allies through bodies, aggro, depth and damage", () => {
    const hurt = vi.fn(() => 3);
    const ally = {
      id: "c1",
      sprite: { x: 30, y: 40, setDepth: vi.fn(() => 1) },
      damageable: {
        id: "c1",
        hp: 10,
        maxHp: 10,
        alive: true,
        team: "ally",
      },
      spec: { bodyRadiusWu: 12 },
    };
    const contractAllies = {
      tick: vi.fn(),
      livingAllies: () => [ally],
      targetableAllies: () => [ally],
      hurtAllyById: hurt,
    };
    const run = makeRun({ contractAllies });
    const host = makeHost(run);
    tickDefenseWorld(host, 16, 10, 20);

    expect(contractAllies.tick).toHaveBeenCalledWith(16);
    expect(ally.sprite.setDepth).toHaveBeenCalled();
    const enemyHost = callOf<
      [
        {
          allies: Array<{ id: string }>;
          swingAllies: Array<{ id: string }>;
          damageAlly: (id: string, amount: number, type: string) => void;
        },
      ]
    >(mocks.tickEnemies)[0];
    expect(enemyHost.allies.map((a) => a.id)).toContain("c1");
    expect(enemyHost.swingAllies.map((a) => a.id)).toContain("c1");
    enemyHost.damageAlly("c1", 4, "slashing");
    expect(hurt).toHaveBeenCalledWith("c1", 4, "slashing");
    const telemetry = run.telemetry as { recordLanded: Mock };
    expect(telemetry.recordLanded).toHaveBeenCalledWith("allies", 3);
  });

  it("freezes the street once the run has ended", () => {
    const enemySprite = { setVelocity: vi.fn() };
    const run = makeRun({
      nightEnded: true,
      enemies: [{ sprite: enemySprite }],
    });
    const host = makeHost(run);
    tickDefenseWorld(host, 16, 10, 20);
    expect(mocks.tickEnemies).not.toHaveBeenCalled();
    expect(mocks.tickProjectiles).not.toHaveBeenCalled();
    const player = run.player as { sprite: { setVelocity: Mock } };
    expect(player.sprite.setVelocity).toHaveBeenCalledWith(0, 0);
    expect(enemySprite.setVelocity).toHaveBeenCalledWith(0, 0);
  });
});
