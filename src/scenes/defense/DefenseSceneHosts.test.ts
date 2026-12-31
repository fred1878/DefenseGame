import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { DefenseRunState } from "./DefenseRunState";
import {
  defenseEnemySpawnerHost,
  defenseNightEndContext,
  publishDefenseE2eState,
} from "./DefenseSceneHosts";
import {
  castTally,
  combatTally,
  resetCombatTally,
} from "../../e2e/combatTally";
import { getE2EState } from "../../e2e/e2eGlobal";
import { playerSpellHit } from "../../combat/rules/DamageSystem";
import { createNewSave } from "../../core/save/GameState";
import { NEUTRAL_NIGHT_MODS } from "../../systems/applyNightBuffMods";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";

const btn = () => ({
  container: {
    destroy: vi.fn(),
    setVisible: vi.fn(),
    disableInteractive: vi.fn(),
  },
});

function nightEnd() {
  const run = {
    save: {},
    player: {},
    wallHp: 5,
    safe: {},
    nightEnded: false,
    endlessSelections: [{}],
    leaveEndlessBtn: null as ReturnType<typeof btn> | null,
    returnToTownBtn: null as ReturnType<typeof btn> | null,
  };
  const topHud = { setVisible: vi.fn() };
  const debugBtn = { container: { setVisible: vi.fn() } };
  const registerUiDraw = vi.fn();
  const onReturnToTown = vi.fn();
  const physics = { pause: vi.fn() };
  const ctx = defenseNightEndContext({
    scene: { registry: {}, physics } as unknown as Phaser.Scene,
    run: run as unknown as DefenseRunState,
    hudText: {} as Phaser.GameObjects.Text,
    topHud: topHud as never,
    debugBtn,
    registerUiDraw,
    onReturnToTown,
  });
  return {
    run,
    topHud,
    debugBtn,
    physics,
    registerUiDraw,
    onReturnToTown,
    ctx,
  };
}

describe("defenseNightEndContext", () => {
  it("marks the night ended, clears endless and forwards draws / return", () => {
    const t = nightEnd();
    t.ctx.markNightEnded();
    expect(t.run.nightEnded).toBe(true);
    expect(t.topHud.setVisible).toHaveBeenCalledWith(false);
    expect(t.debugBtn.container.setVisible).toHaveBeenCalledWith(false);
    expect(t.physics.pause).toHaveBeenCalledTimes(1);
    const bare = defenseNightEndContext({
      scene: { registry: {} } as unknown as Phaser.Scene,
      run: t.run as unknown as DefenseRunState,
      hudText: {} as Phaser.GameObjects.Text,
      topHud: t.topHud as never,
      registerUiDraw: t.registerUiDraw,
      onReturnToTown: t.onReturnToTown,
    });
    expect(() => bare.markNightEnded()).not.toThrow();
    t.ctx.setEndlessSelectionsNull();
    expect(t.run.endlessSelections).toBeNull();
    const go = {} as Phaser.GameObjects.GameObject;
    t.ctx.registerUiDraw(go);
    expect(t.registerUiDraw).toHaveBeenCalledWith(go);
    t.ctx.onReturnToTown();
    expect(t.onReturnToTown).toHaveBeenCalled();
  });

  it("hides the leave button only when there is one", () => {
    const t = nightEnd();
    t.ctx.hideLeaveEndlessBtn();
    const leave = btn();
    t.run.leaveEndlessBtn = leave;
    t.ctx.hideLeaveEndlessBtn();
    expect(leave.container.setVisible).toHaveBeenCalledWith(false);
    expect(leave.container.disableInteractive).toHaveBeenCalled();
  });

  it("replacing the return button destroys the old one, not the same one", () => {
    const t = nightEnd();
    const a = btn();
    const b = btn();
    t.ctx.setReturnToTownBtn(a as never);
    t.ctx.setReturnToTownBtn(a as never);
    expect(a.container.destroy).not.toHaveBeenCalled();
    t.ctx.setReturnToTownBtn(b as never);
    expect(a.container.destroy).toHaveBeenCalled();
    expect(t.run.returnToTownBtn).toBe(b);
  });
});

describe("defenseEnemySpawnerHost", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetCombatTally();
  });

  const make = () => {
    const telemetry = {
      recordDealt: vi.fn(),
      recordKill: vi.fn(),
      recordSpawn: vi.fn(),
      recordEnemyKill: vi.fn(),
    };
    const run = {
      enemies: [],
      targeting: { setFocusEnemy: vi.fn() },
      telemetry,
      save: createNewSave(),
      nightMods: { ...NEUTRAL_NIGHT_MODS },
    };
    const damageNumbers = { floatFromSource: vi.fn() };
    const onRemovedFromPlay = vi.fn();
    const registerWorldDraw = vi.fn();
    const host = defenseEnemySpawnerHost({
      scene: {} as Phaser.Scene,
      store: {} as never,
      run: run as unknown as DefenseRunState,
      enemyGroup: {} as never,
      damageNumbers: damageNumbers as never,
      registerWorldDraw,
      onRemovedFromPlay,
    });
    return {
      run,
      telemetry,
      damageNumbers,
      onRemovedFromPlay,
      registerWorldDraw,
      host,
    };
  };
  const enemy = { damageable: { id: "e1" }, sprite: {} } as never;

  it("wires hooks, masking and damage numbers to the run", () => {
    const t = make();
    expect(t.host.enemies).toBe(t.run.enemies);
    const grunt = {
      behavior: "meleeChaser",
      hp: 20,
      speedWu: 60,
      damage: 10,
      damageType: "impact",
      weight: 100,
      challengeRating: 1,
      textureKey: "enemy_grunt",
      displayName: "Grunt",
      bodyRadiusWu: 14,
      combat: {},
    } as never;
    expect(t.host.scaleSpawnDef?.(grunt, "grunt")).toBe(grunt);
    t.host.hooks.onRemovedFromPlay();
    expect(t.onRemovedFromPlay).toHaveBeenCalled();
    t.host.hooks.onFocusEnemy("e1");
    expect(t.run.targeting.setFocusEnemy).toHaveBeenCalledWith("e1");
    const go = {} as Phaser.GameObjects.GameObject;
    t.host.maskWorldObject?.(go);
    expect(t.registerWorldDraw).toHaveBeenCalledWith(go);
    const hit = playerSpellHit(7, "fire", "instant", { sourceId: "spell" });
    t.host.notifyDamaged?.(enemy, 7, hit);
    expect(t.telemetry.recordDealt).toHaveBeenCalledWith(
      hit,
      7,
      undefined,
      undefined,
    );
    t.host.notifyKilled?.(hit, "grunt");
    expect(t.telemetry.recordKill).toHaveBeenCalledWith(hit);
    expect(t.telemetry.recordEnemyKill).toHaveBeenCalledWith("grunt");
    expect(t.damageNumbers.floatFromSource).toHaveBeenCalledWith(
      "e1",
      {},
      7,
      { damageType: "fire" },
      undefined,
    );
    // A crit is flagged on the number so it renders in the crit style.
    t.host.notifyDamaged?.(
      enemy,
      11,
      playerSpellHit(11, "fire", "instant", { sourceId: "spell" }),
      true,
    );
    expect(t.damageNumbers.floatFromSource).toHaveBeenLastCalledWith(
      "e1",
      {},
      11,
      { damageType: "fire" },
      true,
    );
  });

  it("records the combat tally only in E2E mode", () => {
    const t = make();
    t.host.notifyDamaged?.(
      enemy,
      3,
      playerSpellHit(3, "fire", "instant", { sourceId: "spell" }),
    );
    const before = JSON.stringify([combatTally(), castTally()]);
    vi.stubEnv("VITE_E2E", "true");
    t.host.notifyDamaged?.(
      enemy,
      3,
      playerSpellHit(3, "fire", "instant", { sourceId: "spell" }),
    );
    expect(JSON.stringify([combatTally(), castTally()])).not.toBe(before);
  });

  const blastHost = () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    });
    const player = {
      sprite: { x: 0, y: 0 },
      damageable: {
        id: "player",
        hp: 100,
        maxHp: 100,
        alive: true,
        team: "player",
      },
    };
    const registerWorldDraw = vi.fn();
    const host = defenseEnemySpawnerHost({
      scene: asScene(scene),
      store: {} as never,
      run: {
        enemies: [],
        targeting: { setFocusEnemy: vi.fn() },
        telemetry: {},
        player,
      } as unknown as DefenseRunState,
      enemyGroup: {} as never,
      damageNumbers: {} as never,
      registerWorldDraw,
      onRemovedFromPlay: vi.fn(),
    });
    return { host, player, registerWorldDraw, scene };
  };

  it("blasts a volatile elite's death onto a player in reach", () => {
    const t = blastHost();
    const volatile = {
      sprite: { x: 20, y: 0 },
      damageable: { alive: true },
      damageType: "fire",
    } as never;
    t.host.onEliteDeathBlast?.(volatile, {
      eliteModifier: "volatile",
    } as never);
    expect(t.player.damageable.hp).toBe(82);
    expect(t.registerWorldDraw).toHaveBeenCalledTimes(1);
  });

  it("still shows the blast when the player is out of reach or dead", () => {
    const t = blastHost();
    t.player.sprite.x = 500;
    t.host.onEliteDeathBlast?.(
      { sprite: { x: 20, y: 0 }, damageable: { alive: true } } as never,
      { eliteModifier: "volatile" } as never,
    );
    expect(t.player.damageable.hp).toBe(100);
    t.player.damageable.alive = false;
    t.player.sprite.x = 20;
    t.host.onEliteDeathBlast?.(
      { sprite: { x: 20, y: 0 }, damageable: { alive: true } } as never,
      { eliteModifier: "volatile" } as never,
    );
    expect(t.player.damageable.hp).toBe(100);
    expect(t.registerWorldDraw).toHaveBeenCalledTimes(2);
  });

  it("shows no blast for an elite without one", () => {
    const t = blastHost();
    t.host.onEliteDeathBlast?.(
      { sprite: { x: 20, y: 0 }, damageable: { alive: true } } as never,
      { eliteModifier: "swift" } as never,
    );
    expect(t.registerWorldDraw).not.toHaveBeenCalled();
  });
});

describe("publishDefenseE2eState", () => {
  afterEach(() => vi.unstubAllGlobals());

  const host = () => ({
    playerPosition: () => ({ x: 3, y: 4 }),
    attackPhase: () => "windup",
    projectileCount: () => 2,
    enemyCount: () => 5,
  });

  it("does nothing without an E2E host", () => {
    vi.stubGlobal("window", {});
    publishDefenseE2eState(null, true);
    expect(window.__DEFENSEGAME_E2E__).toBeUndefined();
  });

  it("publishes the player, and the combat flags only when asked", () => {
    vi.stubGlobal("window", {});
    publishDefenseE2eState(host() as never, false);
    expect(getE2EState().player).toEqual({ x: 3, y: 4 });
    expect(getE2EState().flags).toEqual({});
    publishDefenseE2eState(host() as never, true);
    expect(getE2EState().flags).toEqual({
      attackPhase: "windup",
      projectileCount: 2,
      enemyCount: 5,
    });
  });
});
