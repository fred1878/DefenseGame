import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playerTuning } from "../../config/player";
import { playPlayerMeleeSlashSfx } from "../../audio/playerMeleeSlashSfx";
import { showPlayerMeleeSwipe } from "../../combat/fx/MeleeSwipeFx";
import { Player } from "../../entities/Player";
import {
  DefensePlayerCombat,
  type DefensePlayerCombatHost,
} from "./DefensePlayerCombat";

vi.mock("../../combat/fx/MeleeSwipeFx", () => ({
  showPlayerMeleeSwipe: vi.fn(),
}));
vi.mock("../../audio/playerMeleeSlashSfx", () => ({
  playPlayerMeleeSlashSfx: vi.fn(),
}));

type ScheduledCall = { delayMs: number; run: () => void };

/** Real Player on a stub scene, and a timer that records instead of waiting. */
function harness(): {
  combat: DefensePlayerCombat;
  player: Player;
  scheduled: ScheduledCall[];
} {
  const body = {
    velocity: { x: 0, y: 0 },
    setVelocity: vi.fn(),
    setFriction: vi.fn(),
    pushable: true,
  };
  const sprite = {
    x: 10,
    y: 20,
    body,
    anims: { timeScale: 1 },
    on: vi.fn(),
    play: vi.fn(),
    setVelocity: vi.fn(),
    setDisplaySize: vi.fn(),
    setOrigin: vi.fn(),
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
    time: {
      delayedCall: (delayMs: number, run: () => void) => {
        scheduled.push({ delayMs, run });
        return { remove: vi.fn() };
      },
    },
  };
  const scheduled: ScheduledCall[] = [];
  const player = new Player(scene as unknown as Phaser.Scene, 10, 20, 100);
  const host = {
    scene,
    player,
    registerWorldDraw: vi.fn(),
  } as unknown as DefensePlayerCombatHost;
  const combat = new DefensePlayerCombat(host);
  // The first sync of a run takes the swing baseline and starts no arc.
  combat.syncMeleeSwipeFx();
  return { combat, player, scheduled };
}

const showSwipe = vi.mocked(showPlayerMeleeSwipe);
const playSfx = vi.mocked(playPlayerMeleeSlashSfx);

/**
 * The `manualAttack` host: a real Player in a mode, a stubbed list of enemies,
 * and the two host services the method reads. The melee-FX harness builds the
 * player and the scene, so the rest of the host is filled in here.
 */
function manualAttackHarness(
  mode: "melee" | "ranged" | "auto",
  target: { x: number; y: number } | null,
) {
  const { combat, player } = harness();
  const host = (combat as unknown as { host: Record<string, unknown> }).host;
  const facingTarget = vi.fn(() => target);
  host.spellCaster = { isChanneling: () => false };
  host.spellInputQueue = { enqueueManualAttack: vi.fn() };
  host.enemies = [];
  host.wu = (n: number) => n;
  host.targeting = { facingTarget };
  player.setAttackMode(mode);
  const start = vi.spyOn(player, "tryStartAttack");
  const face = vi.spyOn(player, "faceToward");
  return { combat, player, facingTarget, start, face };
}

describe("DefensePlayerCombat melee swipe FX", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows no arc when no swing started", () => {
    const { combat, scheduled } = harness();
    combat.syncMeleeSwipeFx();
    expect(scheduled).toHaveLength(0);
  });

  it("schedules one arc per swing", () => {
    const { combat, player, scheduled } = harness();
    player.tryStartAttack("melee");
    combat.syncMeleeSwipeFx();
    combat.syncMeleeSwipeFx();
    expect(scheduled).toHaveLength(1);
  });

  it("shows the arc when one slow frame runs windup into active", () => {
    const { combat, player, scheduled } = harness();
    player.faceToward(100, 0);
    player.tryStartAttack("melee");
    // The reported case: one frame longer than the windup. The phase reads
    // `active` here, so the old phase-based latch never saw a windup.
    player.updateAttack(playerTuning().meleeWindupMs + 20);
    expect(player.attackPhaseNow).toBe("active");

    combat.syncMeleeSwipeFx();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.delayMs).toBe(playerTuning().meleeFxStartMs);

    scheduled[0]?.run();
    expect(showSwipe).toHaveBeenCalledTimes(1);
    expect(playSfx).toHaveBeenCalledTimes(1);
    // The arc keeps the bearing locked at swing start.
    expect(showSwipe.mock.calls[0]?.[3]).toBeCloseTo(
      player.meleeSwingBearingRad,
    );
  });

  it("still shows the arc when the swing is already over", () => {
    const { combat, player, scheduled } = harness();
    player.tryStartAttack("melee");
    // Three huge frames: windup -> active -> recovery -> idle, all before the
    // FX sync runs. The arc belongs to that swing and must still appear.
    player.updateAttack(400);
    player.updateAttack(400);
    player.updateAttack(400);
    expect(player.attackPhaseNow).toBe("idle");

    combat.syncMeleeSwipeFx();
    scheduled[0]?.run();
    expect(showSwipe).toHaveBeenCalledTimes(1);
  });

  it("starts the run from the live swing count", () => {
    const { combat, player, scheduled } = harness();
    player.tryStartAttack("melee");
    combat.resetForNewRun();
    combat.syncMeleeSwipeFx();
    expect(scheduled).toHaveLength(0);
  });
});

describe("DefensePlayerCombat manual attack", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lets auto mode pick the strike and faces the target", () => {
    const { combat, facingTarget, start, face } = manualAttackHarness("auto", {
      x: 40,
      y: 5,
    });
    combat.manualAttack();
    // No enemy is near, so auto mode falls back to the ranged strike.
    expect(facingTarget).toHaveBeenCalledWith("ranged", true);
    expect(face).toHaveBeenCalledWith(40, 5);
    expect(start).toHaveBeenCalledWith("ranged");
  });

  it("keeps ranged mode's own strike and swings with no target", () => {
    const { combat, facingTarget, start, face } = manualAttackHarness(
      "ranged",
      null,
    );
    combat.manualAttack();
    expect(facingTarget).toHaveBeenCalledWith("ranged", true);
    expect(face).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledWith(undefined);
  });

  it("swings melee with no strike override", () => {
    const { combat, facingTarget, start } = manualAttackHarness("melee", {
      x: 0,
      y: 30,
    });
    combat.manualAttack();
    expect(facingTarget).toHaveBeenCalledWith("melee", true);
    expect(start).toHaveBeenCalledWith(undefined);
  });
});
