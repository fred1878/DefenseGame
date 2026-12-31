import type Phaser from "phaser";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { worldDisplayPx } from "../../config/worldScale";
import type { PlayerDirection } from "../../content/assets";
import {
  PLAYER_FEET_BELOW_CENTER_WU,
  PLAYER_MELEE_CONTACT_FRAME_BY_CLIP,
  playerAnimKey,
  playerAttackWindupStartFrame,
  playerClipPlacementAtFrame,
  type PlayerAnimClip,
} from "../../content/playerSpriteSheets";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

const DIRECTIONS: PlayerDirection[] = [
  "s",
  "se",
  "e",
  "ne",
  "n",
  "nw",
  "w",
  "sw",
];

const BEARING: Record<PlayerDirection, number> = {
  s: Math.PI / 2,
  se: Math.PI / 4,
  e: 0,
  ne: -Math.PI / 4,
  n: -Math.PI / 2,
  nw: (-3 * Math.PI) / 4,
  w: Math.PI,
  sw: (3 * Math.PI) / 4,
};

type PlaybackSample = {
  key: string;
  clip: PlayerAnimClip;
  dir: PlayerDirection;
  frameIndex: number;
  phase: string;
  x: number;
  y: number;
  originError: number;
  footError: number;
  bodyErrorX: number;
  bodyErrorY: number;
};

const DASH_FRAMES = 4;
const LAST_FRAME = 7;

/** Frames in display order, collapsing repeated samples of one frame. */
function frameRun(samples: readonly PlaybackSample[]): number[] {
  const run: number[] = [];
  for (const sample of samples) {
    if (run.at(-1) !== sample.frameIndex) run.push(sample.frameIndex);
  }
  return run;
}

/**
 * Real-Phaser playback check: dash and run-attack play their whole row in
 * order, the hit window opens on the contact frame, and the moving foot stays
 * on the shared foot line on every frame.
 */
describe("hero clip playback (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(17);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
    e2e.setAutoAttackEnabled(false);
    defense.run.spawnPlanComplete = false;
    e2e.killAllEnemies();
    e2e.setStick(0, 0);
    e2e.setPlayerPosition(0, 0);
    boot.h.step(2);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  const sample = (): PlaybackSample => {
    const player = defense.run.player;
    const sprite = player.sprite;
    const clip = player.animClipNow;
    const dir = player.animDirectionNow;
    const anim = sprite.anims;
    const key = anim?.currentAnim?.key ?? "";
    const frameIndex = Math.max(0, (anim?.currentFrame?.index ?? 1) - 1);
    const placement = playerClipPlacementAtFrame(clip, dir, frameIndex);
    const footY =
      sprite.y +
      (placement.footFraction - sprite.originY) * sprite.displayHeight;
    const targetFootY =
      sprite.y + worldDisplayPx(PLAYER_FEET_BELOW_CENTER_WU, defense.registry);
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    return {
      key,
      clip,
      dir,
      frameIndex,
      phase: player.attackPhaseNow,
      x: sprite.x,
      y: sprite.y,
      originError: sprite.originY - placement.originY,
      footError: footY - targetFootY,
      bodyErrorX: body ? body.center.x - sprite.x : 0,
      bodyErrorY: body ? body.center.y - sprite.y : 0,
    };
  };

  const expectFootLocked = (
    samples: readonly PlaybackSample[],
    label: string,
  ): void => {
    for (const item of samples) {
      const at = `${label} frame ${item.frameIndex}`;
      expect(Math.abs(item.originError), `${at} origin`).toBeLessThan(1e-6);
      expect(Math.abs(item.footError), `${at} foot line`).toBeLessThan(1e-3);
      expect(Math.abs(item.bodyErrorX), `${at} body x`).toBeLessThan(0.01);
      expect(Math.abs(item.bodyErrorY), `${at} body y`).toBeLessThan(0.01);
    }
  };

  const resetPose = (): void => {
    const player = defense.run.player;
    e2e.setStick(0, 0);
    player.showSpellCast(null);
    player.tickDash(100_000);
    for (let i = 0; i < 3; i += 1) player.updateAttack(100_000);
    player.setVelocityFromStick(0, 0, 0);
    e2e.setPlayerPosition(0, 0);
    boot.h.step(2);
    expect(player.attackPhaseNow).toBe("idle");
    expect(player.isDashing()).toBe(false);
  };

  for (const dir of DIRECTIONS) {
    it(`plays the full dash and runAttack rows for ${dir}`, () => {
      const player = defense.run.player;
      const bearing = BEARING[dir];
      const dx = Math.cos(bearing);
      const dy = Math.sin(bearing);

      // --- Dash: all four frames, straight travel, then idle. ---
      resetPose();
      const startX = player.sprite.x;
      const startY = player.sprite.y;
      const dashDistance = 200;
      const endX = startX + dx * dashDistance;
      const endY = startY + dy * dashDistance;
      player.startDash(startX, startY, endX, endY, 200, bearing);
      expect(player.isDashing(), `${dir} dash started`).toBe(true);

      const dashSamples: PlaybackSample[] = [sample()];
      expect(dashSamples[0]!.key).toBe(playerAnimKey("dash", dir));
      expect(dashSamples[0]!.frameIndex).toBe(0);
      let dashSteps = 0;
      while (player.isDashing() && dashSteps < 30) {
        boot.h.step(1);
        dashSteps += 1;
        if (player.isDashing()) dashSamples.push(sample());
      }
      boot.h.step(1);
      const dashEnd = sample();

      expect(player.isDashing(), `${dir} dash finished`).toBe(false);
      expect(dashEnd.key).toBe(playerAnimKey("idle", dir));
      expect(dashEnd.dir).toBe(dir);
      expect(dashEnd.x, `${dir} dash end x`).toBeCloseTo(endX, 2);
      expect(dashEnd.y, `${dir} dash end y`).toBeCloseTo(endY, 2);
      for (const item of dashSamples) {
        expect(item.key, `${dir} dash key`).toBe(playerAnimKey("dash", dir));
        expect(item.clip, `${dir} dash clip`).toBe("dash");
        expect(item.dir, `${dir} dash dir`).toBe(dir);
      }
      expect(frameRun(dashSamples), `${dir} dash frames`).toEqual(
        Array.from({ length: DASH_FRAMES }, (_, index) => index),
      );
      expectFootLocked(dashSamples, `${dir} dash`);
      expectFootLocked([dashEnd], `${dir} dash->idle`);

      // --- Run -> runAttack -> run -> idle: every frame and contact timing. ---
      resetPose();
      e2e.setStick(dx, dy);
      boot.h.step(6);
      const running = sample();
      expect(running.key, `${dir} run key`).toBe(playerAnimKey("run", dir));
      expect(running.clip).toBe("run");
      expect(running.dir).toBe(dir);
      const body = player.sprite.body as Phaser.Physics.Arcade.Body;
      expect(
        Math.hypot(body.velocity.x, body.velocity.y),
        `${dir} running speed`,
      ).toBeGreaterThan(0);
      const runStartX = player.sprite.x;
      const runStartY = player.sprite.y;
      expectFootLocked([running], `${dir} run`);

      expect(player.tryStartAttack("melee"), `${dir} swing starts`).toBe(true);
      const startFrame = playerAttackWindupStartFrame("runAttack", dir);
      const contact = PLAYER_MELEE_CONTACT_FRAME_BY_CLIP.runAttack[dir];
      const swingSamples: PlaybackSample[] = [sample()];
      expect(swingSamples[0]!.key).toBe(playerAnimKey("runAttack", dir));
      expect(swingSamples[0]!.phase, `${dir} swing starts in windup`).toBe(
        "windup",
      );
      expect(swingSamples[0]!.frameIndex, `${dir} trimmed windup start`).toBe(
        startFrame,
      );

      let swingSteps = 0;
      while (player.attackPhaseNow !== "idle" && swingSteps < 90) {
        boot.h.step(1);
        swingSteps += 1;
        swingSamples.push(sample());
      }
      expect(player.attackPhaseNow, `${dir} swing finished`).toBe("idle");
      expect(swingSteps, `${dir} swing frame budget`).toBeLessThan(90);

      const swinging = swingSamples.filter((item) => item.phase !== "idle");
      for (const item of swinging) {
        expect(item.key, `${dir} swing key`).toBe(
          playerAnimKey("runAttack", dir),
        );
        expect(item.clip, `${dir} swing clip`).toBe("runAttack");
        expect(item.dir, `${dir} swing dir`).toBe(dir);
      }
      expect(frameRun(swinging), `${dir} runAttack frames`).toEqual(
        Array.from(
          { length: LAST_FRAME - startFrame + 1 },
          (_, index) => startFrame + index,
        ),
      );
      const firstActive = swinging.find((item) => item.phase === "active");
      expect(firstActive, `${dir} active phase seen`).toBeDefined();
      expect(firstActive!.frameIndex, `${dir} contact on active`).toBe(contact);
      expect(
        swinging.at(-1)!.frameIndex,
        `${dir} recovery holds last frame`,
      ).toBe(LAST_FRAME);
      const afterSwing = swingSamples.at(-1)!;
      expect(afterSwing.key, `${dir} returns to run`).toBe(
        playerAnimKey("run", dir),
      );
      expect(afterSwing.dir, `${dir} run keeps facing`).toBe(dir);
      expectFootLocked(swingSamples, `${dir} runAttack`);
      expect(
        Math.hypot(player.sprite.x - runStartX, player.sprite.y - runStartY),
        `${dir} kept moving through the swing`,
      ).toBeGreaterThan(0);

      e2e.setStick(0, 0);
      boot.h.step(2);
      const settled = sample();
      expect(settled.key, `${dir} returns to idle`).toBe(
        playerAnimKey("idle", dir),
      );
      expect(settled.dir, `${dir} idle keeps facing`).toBe(dir);
      expectFootLocked([settled], `${dir} idle after swing`);
    });
  }

  it("keeps the swing row locked when the stick snaps to the opposite facing", () => {
    const player = defense.run.player;
    resetPose();

    e2e.setStick(1, 0);
    boot.h.step(6);
    expect(player.animDirectionNow).toBe("e");
    expect(player.tryStartAttack("melee")).toBe(true);
    expect(player.animClipNow).toBe("runAttack");

    // Wait until the hit phase opens on the east row.
    let steps = 0;
    while (player.attackPhaseNow !== "active" && steps < 30) {
      boot.h.step(1);
      steps += 1;
    }
    expect(player.attackPhaseNow).toBe("active");
    expect(player.animDirectionNow).toBe("e");
    expect(player.animClipNow).toBe("runAttack");

    // Snap the stick west mid-swing: the hero turns, but the row stays east.
    e2e.setStick(-1, 0);
    boot.h.step(1);
    expect(player.animDirectionNow).toBe("e");
    expect(player.animClipNow).toBe("runAttack");
    const midSwing = sample();
    expect(midSwing.key).toBe(playerAnimKey("runAttack", "e"));
    expect(player.getFacingAngle()).toBeCloseTo(Math.PI, 2);

    // Let the swing finish; the next run uses the new west facing.
    steps = 0;
    while (player.attackPhaseNow !== "idle" && steps < 60) {
      boot.h.step(1);
      steps += 1;
    }
    expect(player.attackPhaseNow).toBe("idle");
    boot.h.step(1);
    const afterSwing = sample();
    expect(afterSwing.key).toBe(playerAnimKey("run", "w"));
    expect(afterSwing.dir).toBe("w");
    expectFootLocked([midSwing, afterSwing], "facing snap");
  });
});
