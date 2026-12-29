import { describe, expect, it, vi } from "vitest";
import {
  playerClipBodyHeightFraction,
  playerClipPlacementAtFrame,
  type PlayerAnimClip,
} from "../content/playerSpriteSheets";
import type { PlayerDirection } from "../content/assets";
import type { Player } from "../entities/Player";
import { asScene, fakeScene } from "../test/fakeScene";
import { HeroAnimationOverlay } from "./HeroAnimationOverlay";

function playerFixture(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  frameIndex: number,
  opts: { noFrame?: boolean } = {},
): Player {
  const placement = playerClipPlacementAtFrame(clip, dir, frameIndex);
  const sprite = {
    x: 100,
    y: 200,
    displayWidth: placement.displayPx,
    displayHeight: placement.displayPx,
    originY: placement.originY,
    anims: opts.noFrame ? {} : { currentFrame: { index: frameIndex + 1 } },
  };
  return {
    animClipNow: clip,
    animDirectionNow: dir,
    sprite,
  } as unknown as Player;
}

describe("HeroAnimationOverlay", () => {
  it("draws the clip, facing, frame, contact, foot line and body box", () => {
    const scene = fakeScene();
    const registerWorldDraw = vi.fn();
    const overlay = new HeroAnimationOverlay(asScene(scene), registerWorldDraw);
    const graphics = scene.made("graphics")[0]!;
    const label = scene.made("text")[0]!;
    expect(registerWorldDraw).toHaveBeenCalledTimes(2);
    expect(graphics.visible).toBe(false);
    expect(label.visible).toBe(false);

    const player = playerFixture("runAttack", "w", 3);
    overlay.draw(player, true);

    expect(graphics.visible).toBe(true);
    expect(label.visible).toBe(true);
    const text = label.last("setText")?.[0] as string;
    expect(text).toBe("runAttack w  f3/8  contact 7");

    const sprite = player.sprite;
    const placement = playerClipPlacementAtFrame("runAttack", "w", 3);
    const footY =
      sprite.y +
      (placement.footFraction - sprite.originY) * sprite.displayHeight;
    const footHalfWidth = Math.max(26, sprite.displayWidth * 0.5);
    expect(graphics.last("lineBetween")).toEqual([
      sprite.x - footHalfWidth,
      footY,
      sprite.x + footHalfWidth,
      footY,
    ]);

    const bodyHeight =
      sprite.displayHeight * playerClipBodyHeightFraction("runAttack", "w");
    const boxWidth = Math.max(18, sprite.displayWidth * 0.36);
    const boxTop = footY - bodyHeight;
    const rect = graphics.last("strokeRect")!;
    expect(rect[0]).toBeCloseTo(sprite.x - boxWidth / 2, 6);
    expect(rect[1]).toBeCloseTo(boxTop, 6);
    expect(rect[2]).toBeCloseTo(boxWidth, 6);
    expect(rect[3]).toBeCloseTo(bodyHeight, 6);
    expect(label.last("setPosition")).toEqual([sprite.x, boxTop - 4]);

    overlay.draw(player, false);
    expect(graphics.visible).toBe(false);
    expect(label.visible).toBe(false);
    expect(label.last("setText")?.[0]).toBe("");
    // Already hidden: a second call clears nothing and stays hidden.
    overlay.draw(player, false);
    expect(graphics.visible).toBe(false);
  });

  it("shows no contact for a dash and falls back to frame 0 without a frame", () => {
    const scene = fakeScene();
    const overlay = new HeroAnimationOverlay(asScene(scene), vi.fn());
    const label = scene.made("text")[0]!;
    const player = playerFixture("dash", "e", 1, { noFrame: true });

    overlay.draw(player, true);

    expect(label.last("setText")?.[0]).toBe("dash e  f0/4  contact -");
    expect(scene.made("graphics")[0]!.visible).toBe(true);
  });

  it("hides the overlay when the player is missing", () => {
    const scene = fakeScene();
    const overlay = new HeroAnimationOverlay(asScene(scene), vi.fn());
    const graphics = scene.made("graphics")[0]!;
    const label = scene.made("text")[0]!;

    overlay.draw(playerFixture("idle", "s", 0), true);
    expect(graphics.visible).toBe(true);
    overlay.draw(null, true);
    expect(graphics.visible).toBe(false);
    expect(label.visible).toBe(false);
  });
});
