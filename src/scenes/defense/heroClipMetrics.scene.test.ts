import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { worldDisplayPx } from "../../config/worldScale";
import type { PlayerDirection } from "../../content/assets";
import {
  PLAYER_FEET_BELOW_CENTER_WU,
  playerAnimKey,
  playerBodyHeightDisplayPx,
  playerClipBodyHeightFraction,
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
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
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

/**
 * Real-Phaser check of the hero clip placement: every clip and facing draws the
 * body at the facing's shared height and puts the feet on one shared line.
 */
describe("hero clip height and foot line (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("draws every clip at the facing body height with feet on the shared line", () => {
    const player = defense.run.player;
    const registry = defense.registry;
    const scaleFactor = worldDisplayPx(1, registry);
    const anchorY = player.sprite.y;
    const footLineY =
      anchorY + worldDisplayPx(PLAYER_FEET_BELOW_CENTER_WU, registry);

    const resetPose = (): void => {
      player.showSpellCast(null);
      for (let i = 0; i < 3; i += 1) player.updateAttack(100_000);
      player.tickDash(100_000);
      player.setVelocityFromStick(0, 0, 100);
    };

    const expectClip = (clip: PlayerAnimClip, dir: PlayerDirection): void => {
      const sprite = player.sprite;
      expect(sprite.anims?.currentAnim?.key, `${clip} ${dir} anim`).toBe(
        playerAnimKey(clip, dir),
      );

      const frameIndex = Math.max(
        0,
        (sprite.anims?.currentFrame?.index ?? 1) - 1,
      );
      const placement = playerClipPlacementAtFrame(clip, dir, frameIndex);
      expect(sprite.displayHeight, `${clip} ${dir} size`).toBeCloseTo(
        worldDisplayPx(placement.displayPx, registry),
        4,
      );
      expect(sprite.displayWidth, `${clip} ${dir} width`).toBeCloseTo(
        worldDisplayPx(placement.displayPx, registry),
        4,
      );
      expect(sprite.originY, `${clip} ${dir} origin`).toBeCloseTo(
        placement.originY,
        6,
      );

      const bodyHeight =
        sprite.displayHeight * playerClipBodyHeightFraction(clip, dir);
      const targetHeight = worldDisplayPx(
        playerBodyHeightDisplayPx(dir),
        registry,
      );
      expect(bodyHeight, `${clip} ${dir} body height`).toBeCloseTo(
        targetHeight,
        4,
      );
      // The shared height table stays in the measured 58.2–60.1 art px band.
      expect(playerBodyHeightDisplayPx(dir)).toBeGreaterThanOrEqual(58.2);
      expect(playerBodyHeightDisplayPx(dir)).toBeLessThanOrEqual(60.1);

      const footY =
        sprite.y +
        (placement.footFraction - sprite.originY) * sprite.displayHeight;
      expect(footY, `${clip} ${dir} foot line`).toBeCloseTo(footLineY, 4);
      expect(footLineY - anchorY).toBeCloseTo(
        PLAYER_FEET_BELOW_CENTER_WU * scaleFactor,
        6,
      );
    };

    for (const dir of DIRECTIONS) {
      const bearing = BEARING[dir];
      const dx = Math.cos(bearing);
      const dy = Math.sin(bearing);
      const px = player.sprite.x;
      const py = player.sprite.y;
      const face = (): void => {
        player.faceToward(px + dx * 100, py + dy * 100);
      };
      resetPose();
      face();

      // idle: still body
      player.setVelocityFromStick(0, 0, 100);
      expectClip("idle", dir);

      // run: the normal moving clip
      face();
      player.setVelocityFromStick(dx, dy, 100);
      expectClip("run", dir);

      // walk: moving during a moving cast (Shadow Bolt)
      player.showSpellCast("windup", 380, true);
      expectClip("walk", dir);
      player.showSpellCast(null);

      // cast: rooted windup pose
      player.setVelocityFromStick(0, 0, 100);
      face();
      player.showSpellCast("windup", 400, false);
      expectClip("cast", dir);
      player.showSpellCast(null);

      // castInstant: one-shot pose while standing
      player.setVelocityFromStick(0, 0, 100);
      face();
      player.showInstantCast();
      expectClip("castInstant", dir);
      resetPose();

      // attack: standing melee swing
      face();
      player.setVelocityFromStick(0, 0, 100);
      player.tryStartAttack("melee");
      expectClip("attack", dir);
      resetPose();

      // runAttack: melee swing started while moving
      face();
      player.setVelocityFromStick(dx, dy, 100);
      player.tryStartAttack("melee");
      expectClip("runAttack", dir);
      resetPose();

      // dash: the dash spell glide pose
      face();
      player.startDash(px, py, px, py, 200, bearing);
      expectClip("dash", dir);
      resetPose();
    }
  });
});
