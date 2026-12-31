import { playerTuning } from "../config/player";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureRamps, noteRampEvent, rampStacks } from "../gear/affixRamps";
import type { AffixRampState } from "../gear/gearTypes";
import type { EnemyInstance } from "./Enemy";
import { worldDisplayPx } from "../config/worldScale";
import {
  playerAnimDurationMs,
  playerClipPlacement,
  playerClipPlacementAtFrame,
} from "../content/playerSpriteSheets";
import { Player } from "./Player";

function mockPlayer(hpMax = 100): Player {
  const body = {
    velocity: { x: 0, y: 0 },
    position: { x: 0, y: 0 },
    prev: { copy: vi.fn() },
    prevFrame: { copy: vi.fn() },
    autoFrame: { copy: vi.fn() },
    updateFromGameObject: vi.fn(() => {
      body.position.x = sprite.x;
      body.position.y = sprite.y;
    }),
    setVelocity: vi.fn((x: number, y: number) => {
      body.velocity.x = x;
      body.velocity.y = y;
    }),
    setFriction: vi.fn(),
    pushable: true,
  };
  const sprite = {
    x: 0,
    y: 0,
    body,
    anims: { timeScale: 1 },
    on: vi.fn(),
    off: vi.fn(),
    play: vi.fn(),
    originY: 0.5,
    setVelocity: vi.fn((x: number, y: number) => {
      body.velocity.x = x;
      body.velocity.y = y;
    }),
    setDisplaySize: vi.fn(),
    setOrigin: vi.fn((_x: number, y: number) => {
      sprite.originY = y;
    }),
    setPosition: vi.fn((x: number, y: number) => {
      sprite.x = x;
      sprite.y = y;
    }),
    displayOriginX: 0,
    displayOriginY: 0,
    setDepth: vi.fn(),
    setCircle: vi.fn(),
    setBounce: vi.fn(),
    setCollideWorldBounds: vi.fn(),
    texture: { key: "player_s" },
    setTexture: vi.fn(),
    scene: {
      registry: new Map([["worldPixelScale", 1]]),
      time: { now: 1000 },
      anims: { exists: () => true },
    },
  };
  const scene = {
    physics: { add: { sprite: vi.fn(() => sprite) } },
    registry: sprite.scene.registry,
  } as unknown as Phaser.Scene;
  return new Player(scene, 0, 0, hpMax);
}

describe("Player setVelocityFromStick melee aim lock", () => {
  it("keeps facing toward target while moving during auto melee swing", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    const aimEast = player.getFacingAngle();
    expect(aimEast).toBeCloseTo(0);

    player.tryStartAttack("melee");
    player.setVelocityFromStick(0, 1, 200, { lockMeleeAim: true });

    expect(player.getFacingAngle()).toBeCloseTo(aimEast);
    const body = player.sprite.body as unknown as {
      setVelocity: ReturnType<typeof vi.fn>;
    };
    expect(body.setVelocity).toHaveBeenCalledWith(0, 200);
  });

  it("still aligns facing with stick when lock is off", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    player.setVelocityFromStick(0, 1, 200);

    expect(player.getFacingAngle()).toBeCloseTo(Math.PI / 2);
  });
});

describe("Player melee swing start", () => {
  it("counts a swing that one slow frame runs past the windup", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    expect(player.meleeSwings).toBe(0);

    expect(player.tryStartAttack("melee")).toBe(true);
    // 140 ms frame: the windup is over before any FX sync can read it.
    player.updateAttack(playerTuning().meleeWindupMs + 20);

    expect(player.attackPhaseNow).toBe("active");
    expect(player.meleeSwings).toBe(1);
    expect(player.meleeSwingBearingRad).toBeCloseTo(0);
  });

  it("keeps the start bearing after the swing ends", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    player.updateAttack(400);
    player.updateAttack(400);
    player.updateAttack(400);
    player.faceToward(0, 100);

    expect(player.attackPhaseNow).toBe("idle");
    expect(player.meleeSwingBearingRad).toBeCloseTo(0);
  });
});

function mockEnemyAt(x: number, y: number): EnemyInstance {
  const damageable = {
    id: "e1",
    hp: 100,
    maxHp: 100,
    alive: true,
    team: "enemy" as const,
  };
  return {
    id: "e1",
    defId: "grunt",
    sprite: {
      x,
      y,
      scene: { registry: new Map([["worldPixelScale", 1]]) },
    },
    damageable,
  } as unknown as EnemyInstance;
}

describe("Player melee swing hitbox", () => {
  it("keeps arc facing from swing start while stick rotates aim", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    player.updateAttack(playerTuning().meleeWindupMs);
    player.setVelocityFromStick(0, 1, 200);
    expect(player.getFacingAngle()).toBeCloseTo(Math.PI / 2);

    const east = mockEnemyAt(40, 0);
    const south = mockEnemyAt(0, 40);
    const onDamaged = vi.fn();
    east.damageable.onDamaged = onDamaged;
    const onHit = vi.fn();
    player.damageEnemiesInArc([east, south], 10, 0, onHit);

    expect(onHit).toHaveBeenCalledWith(east, 10);
    expect(onHit).toHaveBeenCalledTimes(1);
    expect(east.damageable.hp).toBeLessThan(100);
    expect(onDamaged).toHaveBeenCalledWith(
      10,
      expect.objectContaining({
        type: "impact",
        cause: "weapon",
        origin: "player",
      }),
    );
    expect(south.damageable.hp).toBe(100);
    expect(player.meleeHitboxFacingRad()).toBeCloseTo(0);
  });
});

describe("Player attack mode and phases", () => {
  it("exposes mode getters and cycles melee → ranged → auto", () => {
    const player = mockPlayer();
    expect(player.attackPhaseNow).toBe("idle");
    expect(player.mode).toBe("melee");
    expect(player.canAttack()).toBe(true);
    expect(player.cycleAttackMode()).toBe("ranged");
    expect(player.mode).toBe("ranged");
    expect(player.cycleAttackMode()).toBe("auto");
    expect(player.strikeMode()).toBe("ranged");
    expect(player.cycleAttackMode()).toBe("melee");
    player.setAttackMode("auto");
    expect(player.mode).toBe("auto");
  });

  it("roots the player during ranged windup and recovery", () => {
    const player = mockPlayer();
    player.setAttackMode("ranged");
    player.tryStartAttack("ranged");
    player.setVelocityFromStick(1, 0, 200);
    const sprite = player.sprite as unknown as {
      setVelocity: ReturnType<typeof vi.fn>;
    };
    expect(sprite.setVelocity).toHaveBeenCalledWith(0, 0);
  });

  it("keeps facing when the stick is released", () => {
    const player = mockPlayer();
    player.faceToward(0, -100);
    expect(lastPlay(player)).toBe("player_idle_n");
    player.setVelocityFromStick(0, 0, 0);
    expect(player.getFacingAngle()).toBeCloseTo(-Math.PI / 2);
    expect(lastPlay(player)).toBe("player_idle_n");
  });

  it("walks windup/active/recovery and consumes a ranged shot once", () => {
    const player = mockPlayer();
    player.setAttackMode("ranged");
    expect(player.consumeRangedShot()).toBe(false);
    expect(player.tryStartAttack("ranged")).toBe(true);
    expect(player.tryStartAttack("ranged")).toBe(false);
    player.updateAttack(playerTuning().rangedWindupMs);
    expect(player.attackPhaseNow).toBe("active");
    expect(player.consumeRangedShot()).toBe(true);
    expect(player.consumeRangedShot()).toBe(false);
    player.updateAttack(playerTuning().rangedActiveMs);
    expect(player.attackPhaseNow).toBe("recovery");
    player.updateAttack(playerTuning().rangedRecoveryMs);
    expect(player.attackPhaseNow).toBe("idle");
    expect(player.canAttack()).toBe(true);
  });

  it("uses locked melee swing facing until the strike ends", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    const locked = player.meleeHitboxFacingRad();
    player.setVelocityFromStick(0, 1, 0);
    expect(player.meleeHitboxFacingRad()).toBe(locked);
    player.updateAttack(playerTuning().meleeWindupMs);
    player.updateAttack(playerTuning().meleeActiveMs);
    player.updateAttack(playerTuning().meleeRecoveryMs);
    expect(player.attackPhaseNow).toBe("idle");
    expect(player.meleeHitboxFacingRad()).toBe(player.getFacingAngle());
  });
});

function lastPlay(player: Player): string | undefined {
  const play = player.sprite.play as unknown as {
    mock: { calls: [string | { key: string }, boolean][] };
  };
  const key = play.mock.calls.at(-1)?.[0];
  return typeof key === "string" ? key : key?.key;
}

describe("Player animation clips", () => {
  it("starts on idle, walks while the body moves, idles facing its last direction", () => {
    const player = mockPlayer();
    expect(lastPlay(player)).toBe("player_idle_s");

    player.setVelocityFromStick(1, 0, 200);
    expect(lastPlay(player)).toBe("player_run_e");

    player.setVelocityFromStick(0, 0, 0);
    expect(lastPlay(player)).toBe("player_idle_e");
  });

  it("keeps a diagonal facing into idle after movement stops", () => {
    const player = mockPlayer();

    player.setVelocityFromStick(1, 1, 200);
    expect(lastPlay(player)).toBe("player_run_se");

    player.setVelocityFromStick(0, 0, 0);
    expect(lastPlay(player)).toBe("player_idle_se");
  });

  it("resizes the hero without a physics body when the facing changes", () => {
    const player = mockPlayer();
    const setDisplaySize = player.sprite.setDisplaySize as unknown as {
      mock: { calls: unknown[][] };
    };
    const calls = setDisplaySize.mock.calls.length;
    (player.sprite as unknown as { body: null }).body = null;

    player.faceToward(100, 0);

    expect(lastPlay(player)).toBe("player_idle_e");
    expect(setDisplaySize.mock.calls.length).toBe(calls + 1);
  });

  it("shows diagonal hero rows for diagonal movement and aim", () => {
    const player = mockPlayer();

    player.setVelocityFromStick(1, 1, 200);
    expect(lastPlay(player)).toBe("player_run_se");

    player.setVelocityFromStick(-1, 1, 200);
    expect(lastPlay(player)).toBe("player_run_sw");

    player.setVelocityFromStick(1, -1, 200);
    expect(lastPlay(player)).toBe("player_run_ne");

    player.setVelocityFromStick(-1, -1, 200);
    expect(lastPlay(player)).toBe("player_run_nw");

    player.faceToward(-100, 100);
    player.tryStartAttack("melee");
    expect(lastPlay(player)).toBe("player_runAttack_sw");
  });

  it("plays attack for a melee swing and cast for a ranged strike", () => {
    const player = mockPlayer();
    player.tryStartAttack("melee");
    expect(lastPlay(player)).toBe("player_attack_s");

    player.updateAttack(playerTuning().meleeWindupMs);
    player.updateAttack(playerTuning().meleeActiveMs);
    player.updateAttack(playerTuning().meleeRecoveryMs);
    expect(lastPlay(player)).toBe("player_idle_s");

    player.setAttackMode("ranged");
    player.tryStartAttack("ranged");
    expect(lastPlay(player)).toBe("player_cast_s");
  });

  it("retimes the swing so contact opens the active window", () => {
    const player = mockPlayer();
    player.tryStartAttack("melee");
    const anims = player.sprite.anims as { timeScale: number };
    const t = playerTuning();
    expect(anims.timeScale).toBeCloseTo((4 * 100) / t.meleeWindupMs);

    player.updateAttack(t.meleeWindupMs);
    expect(anims.timeScale).toBeCloseTo(
      (4 * 100) / (t.meleeActiveMs + t.meleeRecoveryMs),
    );

    player.setVelocityFromStick(1, 0, 200);
    expect(lastPlay(player)).toBe("player_attack_s");
  });

  it("uses the 7-frame west attack row for timing", () => {
    const player = mockPlayer();
    player.faceToward(-100, 0);
    player.tryStartAttack("melee");
    expect(lastPlay(player)).toBe("player_attack_w");
    const anims = player.sprite.anims as { timeScale: number };
    const t = playerTuning();
    expect(anims.timeScale).toBeCloseTo((2 * 100) / t.meleeWindupMs);
    player.updateAttack(t.meleeWindupMs);
    expect(anims.timeScale).toBeCloseTo(
      (5 * 100) / (t.meleeActiveMs + t.meleeRecoveryMs),
    );
  });

  it("plays runAttack for a melee swing started while moving", () => {
    const player = mockPlayer();
    const anims = player.sprite.anims as { timeScale: number };
    const t = playerTuning();

    player.setVelocityFromStick(1, 1, 200);
    expect(lastPlay(player)).toBe("player_run_se");

    player.tryStartAttack("melee");
    expect(lastPlay(player)).toBe("player_runAttack_se");
    // runAttack's own south-east contact frame is 7, not attack's frame 3.
    // It starts at frame 3, so four windup frames span the windup.
    const play = player.sprite.play as unknown as {
      mock: { calls: [{ key: string; startFrame?: number }][] };
    };
    expect(play.mock.calls.at(-1)?.[0]).toEqual({
      key: "player_runAttack_se",
      startFrame: 3,
    });
    expect(anims.timeScale).toBeCloseTo((4 * 100) / t.meleeWindupMs);

    // The swing keeps its runAttack clip even when the stick is released.
    player.setVelocityFromStick(0, 0, 0);
    expect(lastPlay(player)).toBe("player_runAttack_se");
    player.updateAttack(t.meleeWindupMs);
    expect(anims.timeScale).toBeCloseTo(
      (1 * 100) / (t.meleeActiveMs + t.meleeRecoveryMs),
    );
    player.updateAttack(t.meleeActiveMs);
    player.updateAttack(t.meleeRecoveryMs);
    expect(lastPlay(player)).toBe("player_idle_se");
  });

  it("retimes a moving swing from the runAttack row, not the attack row", () => {
    const t = playerTuning();
    const durationMs = t.meleeActiveMs + t.meleeRecoveryMs;

    const west = mockPlayer();
    west.faceToward(-100, 0);
    west.setVelocityFromStick(-1, 0, 200);
    west.tryStartAttack("melee");
    expect(lastPlay(west)).toBe("player_runAttack_w");
    const westAnims = west.sprite.anims as { timeScale: number };
    // Windup starts at frame 3, so four frames span the windup.
    expect(westAnims.timeScale).toBeCloseTo((4 * 100) / t.meleeWindupMs);
    west.updateAttack(t.meleeWindupMs);
    expect(westAnims.timeScale).toBeCloseTo((1 * 100) / durationMs);

    const northWest = mockPlayer();
    northWest.faceToward(-100, -100);
    northWest.setVelocityFromStick(-1, -1, 200);
    northWest.tryStartAttack("melee");
    expect(lastPlay(northWest)).toBe("player_runAttack_nw");
    const nwAnims = northWest.sprite.anims as { timeScale: number };
    expect(nwAnims.timeScale).toBeCloseTo((3 * 100) / t.meleeWindupMs);
    northWest.updateAttack(t.meleeWindupMs);
    expect(nwAnims.timeScale).toBeCloseTo((5 * 100) / durationMs);
  });

  it("re-anchors the hero on each animation frame to lock the moving foot", () => {
    const player = mockPlayer();
    const on = player.sprite.on as unknown as {
      mock: {
        calls: [string, (anim: unknown, frame?: { index?: number }) => void][];
      };
    };
    const sync = on.mock.calls.find(
      ([event]) => event === "animationupdate",
    )?.[1];
    expect(sync).toBeTypeOf("function");

    player.setVelocityFromStick(1, 0, 200);
    expect(player.animClipNow).toBe("run");
    expect(player.animDirectionNow).toBe("e");
    const setOrigin = player.sprite.setOrigin as unknown as {
      mock: { calls: unknown[][] };
    };
    const before = setOrigin.mock.calls.length;

    sync!(null, { index: 2 });
    expect(setOrigin.mock.calls.length).toBe(before + 1);
    expect(setOrigin.mock.calls.at(-1)).toEqual([
      0.5,
      playerClipPlacementAtFrame("run", "e", 1).originY,
    ]);
    // The same frame again is already anchored; a missing index falls back to 0.
    sync!(null, { index: 2 });
    expect(setOrigin.mock.calls.length).toBe(before + 1);
    sync!(null, {});
    expect(setOrigin.mock.calls.at(-1)).toEqual([
      0.5,
      playerClipPlacementAtFrame("run", "e", 0).originY,
    ]);
    sync!(null, undefined);
    expect(setOrigin.mock.calls.at(-1)).toEqual([
      0.5,
      playerClipPlacementAtFrame("run", "e", 0).originY,
    ]);
  });

  it("keeps a standing melee swing on attack when the hero stops", () => {
    const player = mockPlayer();
    player.tryStartAttack("melee");
    expect(lastPlay(player)).toBe("player_attack_s");
    player.setVelocityFromStick(1, 0, 200);
    expect(lastPlay(player)).toBe("player_attack_s");
  });

  it("re-sizes and re-anchors the hero per clip and facing", () => {
    const player = mockPlayer();
    const setDisplaySize = player.sprite.setDisplaySize as unknown as {
      mock: { calls: unknown[][] };
    };
    const setOrigin = player.sprite.setOrigin as unknown as {
      mock: { calls: unknown[][] };
    };
    const reg = (
      player.sprite as unknown as {
        scene: { registry: Phaser.Data.DataManager };
      }
    ).scene.registry;
    const expected = (clip: "idle" | "run", dir: "s" | "e" | "n") => {
      const placement = playerClipPlacement(clip, dir);
      const side = worldDisplayPx(placement.displayPx, reg);
      return { side, originY: placement.originY };
    };
    const idleS = expected("idle", "s");
    expect(setOrigin.mock.calls[0]).toEqual([0.5, idleS.originY]);
    expect(setDisplaySize.mock.calls[0]).toEqual([idleS.side, idleS.side]);

    player.faceToward(100, 0);
    const idleE = expected("idle", "e");
    expect(setOrigin.mock.calls.at(-1)).toEqual([0.5, idleE.originY]);
    expect(setDisplaySize.mock.calls.at(-1)).toEqual([idleE.side, idleE.side]);

    player.setVelocityFromStick(0, -1, 200);
    const runN = expected("run", "n");
    // Frame 0 of the run row has its own foot offset.
    const runFrame0 = playerClipPlacementAtFrame("run", "n", 0);
    expect(setOrigin.mock.calls.at(-1)).toEqual([0.5, runFrame0.originY]);
    expect(setDisplaySize.mock.calls.at(-1)).toEqual([runN.side, runN.side]);
  });

  it("keeps facing across a sector border until the angle clears hysteresis", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    const rad = (deg: number) => (deg * Math.PI) / 180;

    player.faceToward(Math.cos(rad(25)) * 100, Math.sin(rad(25)) * 100);
    expect(lastPlay(player)).toBe("player_idle_e");

    player.faceToward(Math.cos(rad(31)) * 100, Math.sin(rad(31)) * 100);
    expect(lastPlay(player)).toBe("player_idle_se");
  });

  it("re-reads movement after a caller stops the body", () => {
    const player = mockPlayer();
    player.setVelocityFromStick(0, 1, 200);
    expect(lastPlay(player)).toBe("player_run_s");

    player.sprite.setVelocity(0, 0);
    player.syncAnimation();
    expect(lastPlay(player)).toBe("player_idle_s");
  });
});

describe("Player spell cast animation", () => {
  it("spans the cast clip over a spell windup, then returns to idle", () => {
    const player = mockPlayer();

    player.showSpellCast("windup", 750);

    expect(lastPlay(player)).toBe("player_cast_s");
    const anims = player.sprite.anims as { timeScale: number };
    expect(anims.timeScale).toBeCloseTo(((3 / (1000 / 150)) * 1000) / 750);

    player.showSpellCast(null);
    expect(lastPlay(player)).toBe("player_idle_s");
    expect((player.sprite.anims as { timeScale: number }).timeScale).toBe(1);
  });

  it("loops the cast clip while a channel sustains it", () => {
    const player = mockPlayer();

    player.showSpellCast("channeling", 3000);

    const play = player.sprite.play as unknown as {
      mock: { calls: [unknown, boolean][] };
    };
    expect(play.mock.calls.at(-1)?.[0]).toEqual({
      key: "player_cast_s",
      repeat: -1,
    });
    expect((player.sprite.anims as { timeScale: number }).timeScale).toBe(1);
  });

  it("keeps the cast pose when movement input lands during the spell", () => {
    const player = mockPlayer();
    player.showSpellCast("windup", 900);

    player.setVelocityFromStick(1, 0, 200);

    expect(lastPlay(player)).toBe("player_cast_e");
  });

  it("walks during a moving cast and shows the cast pose when it stops", () => {
    const player = mockPlayer();
    player.setVelocityFromStick(1, 0, 200);
    player.showSpellCast("windup", 380, true);
    expect(lastPlay(player)).toBe("player_walk_e");
    expect((player.sprite.anims as { timeScale: number }).timeScale).toBe(1);

    player.setVelocityFromStick(0, 0, 200);
    expect(lastPlay(player)).toBe("player_cast_e");

    player.showSpellCast(null);
    expect(lastPlay(player)).toBe("player_idle_e");
  });
});

describe("Player dash", () => {
  it("plays the dash clip and glides to the landing point over its duration", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);

    player.startDash(0, 0, 200, 0, 200, 0);
    expect(lastPlay(player)).toBe("player_dash_e");
    expect(player.isDashing()).toBe(true);

    expect(player.tickDash(100)).toBe(true);
    expect(player.sprite.x).toBeCloseTo(100);
    expect(player.sprite.y).toBeCloseTo(0);
    expect(player.isDashing()).toBe(true);

    expect(player.tickDash(100)).toBe(false);
    expect(player.sprite.x).toBeCloseTo(200);
    expect(player.isDashing()).toBe(false);
    expect(lastPlay(player)).toBe("player_idle_e");
  });

  it("keeps the dash clip over an instant cast pose started by the same tap", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.showInstantCast();
    expect(lastPlay(player)).toBe("player_castInstant_e");

    player.startDash(0, 0, 50, 50, 200, Math.PI / 4);

    expect(lastPlay(player)).toBe("player_dash_se");
    expect(player.getFacingAngle()).toBeCloseTo(Math.PI / 4);
  });

  it("does not tick when no dash is active", () => {
    const player = mockPlayer();
    expect(player.tickDash(16)).toBe(false);
    expect(player.isDashing()).toBe(false);
  });

  it("still moves the sprite when the body is missing", () => {
    const player = mockPlayer();
    (player.sprite as unknown as { body: unknown }).body = null;

    player.startDash(0, 0, 200, 0, 200, 0);
    expect(player.tickDash(100)).toBe(true);
    expect(player.sprite.x).toBeCloseTo(100);
    expect(player.tickDash(100)).toBe(false);
    expect(player.sprite.x).toBeCloseTo(200);
  });
});

describe("Player instant cast animation", () => {
  it("plays the instant-cast clip once while moving, then returns to run", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);

    player.showInstantCast();
    expect(lastPlay(player)).toBe("player_castInstant_e");
    expect((player.sprite.anims as { timeScale: number }).timeScale).toBe(1);

    // The pose does not root the hero: the stick still moves the body.
    player.setVelocityFromStick(1, 0, 200);
    expect(lastPlay(player)).toBe("player_castInstant_e");
    player.updateAttack(100);
    expect(lastPlay(player)).toBe("player_castInstant_e");

    player.updateAttack(playerAnimDurationMs("castInstant", "e"));
    expect(lastPlay(player)).toBe("player_run_e");
  });

  it("returns to idle after an instant cast while standing", () => {
    const player = mockPlayer();

    player.showInstantCast();
    expect(lastPlay(player)).toBe("player_castInstant_s");
    player.updateAttack(playerAnimDurationMs("castInstant", "s"));
    expect(lastPlay(player)).toBe("player_idle_s");
  });

  it("keeps a melee swing clip when an instant cast resolves during it", () => {
    const player = mockPlayer();

    player.tryStartAttack("melee");
    player.showInstantCast();
    expect(lastPlay(player)).toBe("player_attack_s");
  });
});

describe("Player weapon misses", () => {
  const ramp: AffixRampState = {
    key: "1:of_haste",
    source: "consecutiveHit",
    perStack: 2,
    maxStacks: 4,
    decayMs: 1500,
    modifier: { stat: "attackSpeedPct", value: 2 },
  };

  afterEach(() => configureRamps([]));

  it("clears consecutive-hit stacks when a melee swing hits nothing", () => {
    configureRamps([ramp]);
    noteRampEvent("consecutiveHit", 1000);
    expect(rampStacks()).toHaveLength(1);

    const player = mockPlayer();
    player.tryStartAttack("melee");
    player.updateAttack(playerTuning().meleeWindupMs);
    player.updateAttack(playerTuning().meleeActiveMs);

    expect(rampStacks()).toEqual([]);
  });

  it("keeps stacks when the swing connects", () => {
    configureRamps([ramp]);
    noteRampEvent("consecutiveHit", 1000);
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    player.updateAttack(playerTuning().meleeWindupMs);
    player.damageEnemiesInArc([mockEnemyAt(40, 0)], 10, 0);
    player.updateAttack(playerTuning().meleeActiveMs);

    expect(rampStacks()).toHaveLength(1);
  });
});

describe("Player leftover branches", () => {
  it("faces with the current angle when the target is at the player", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    const facing = player.getFacingAngle();
    player.faceToward(0, 0);
    expect(player.getFacingAngle()).toBeCloseTo(facing);
  });

  it("roots during ranged recovery and ignores idle attack updates", () => {
    const player = mockPlayer();
    player.setAttackMode("ranged");
    expect(player.tryStartAttack()).toBe(true);
    player.updateAttack(playerTuning().rangedWindupMs);
    player.updateAttack(playerTuning().rangedActiveMs);
    expect(player.attackPhaseNow).toBe("recovery");
    player.setVelocityFromStick(1, 0, 200);
    const sprite = player.sprite as unknown as {
      setVelocity: ReturnType<typeof vi.fn>;
    };
    expect(sprite.setVelocity).toHaveBeenCalledWith(0, 0);
    player.updateAttack(playerTuning().rangedRecoveryMs);
    expect(player.attackPhaseNow).toBe("idle");
    player.updateAttack(16);
    expect(player.attackPhaseNow).toBe("idle");
  });

  it("skips melee damage outside the active swing", () => {
    const player = mockPlayer();
    const enemy = mockEnemyAt(40, 0);
    player.damageEnemiesInArc([enemy], 10, 0);
    expect(enemy.damageable.hp).toBe(100);
  });

  it("does not reset facing when a locked melee swing has no stick input", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    const aim = player.getFacingAngle();
    player.tryStartAttack("melee");
    player.setVelocityFromStick(0, 0, 200, { lockMeleeAim: true });
    expect(player.getFacingAngle()).toBeCloseTo(aim);
  });

  it("stays in recovery until the recovery window elapses", () => {
    const player = mockPlayer();
    player.tryStartAttack("melee");
    player.updateAttack(playerTuning().meleeWindupMs);
    player.updateAttack(playerTuning().meleeActiveMs);
    expect(player.attackPhaseNow).toBe("recovery");
    player.updateAttack(1);
    expect(player.attackPhaseNow).toBe("recovery");
    player.updateAttack(playerTuning().meleeRecoveryMs);
    expect(player.attackPhaseNow).toBe("idle");
  });

  it("skips a living enemy outside the melee arc", () => {
    const player = mockPlayer();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    player.updateAttack(playerTuning().meleeWindupMs);
    const behind = mockEnemyAt(-80, 0);
    behind.id = "behind";
    behind.damageable.id = "behind";
    player.damageEnemiesInArc([behind], 10, 0);
    expect(behind.damageable.hp).toBe(100);
  });
});
