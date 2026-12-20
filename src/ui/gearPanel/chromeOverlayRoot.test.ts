/**
 * The shared screen backdrop: the two gradient bands, a range that stays on
 * one side of the turn, and a shop skin's flat ground.
 */
import { describe, expect, it } from "vitest";
import { GAME } from "../../config";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { SHOP_SKINS } from "../theme/shopTheme";
import { paintBackdrop } from "./chromeOverlayRoot";

const TURN = GAME.height * 0.45;

function paint(
  y0: number,
  y1: number,
  skin?: (typeof SHOP_SKINS)["blacksmith"],
) {
  const scene = fakeScene();
  const g = asScene(scene).add.graphics({
    x: 0,
    y: 0,
  }) as unknown as FakeGameObject;
  paintBackdrop(
    g as unknown as Parameters<typeof paintBackdrop>[0],
    y0,
    y1,
    skin,
  );
  const rects = (g.callsTo("fillRect") as number[][]).map(([x, y, w, h]) => ({
    x,
    y,
    w,
    h,
  }));
  return { g, rects };
}

describe("paintBackdrop", () => {
  it("paints the full screen as two bands that meet at the turn", () => {
    const { rects } = paint(0, GAME.height);
    expect(rects).toEqual([
      { x: 0, y: 0, w: GAME.width, h: TURN },
      { x: 0, y: TURN, w: GAME.width, h: GAME.height - TURN },
    ]);
  });

  it("keeps a range on one side of the turn in one band", () => {
    const upper = paint(0, 100);
    expect(upper.rects).toEqual([{ x: 0, y: 0, w: GAME.width, h: 100 }]);
    const lower = paint(TURN + 60, GAME.height);
    expect(lower.rects).toEqual([
      { x: 0, y: TURN + 60, w: GAME.width, h: GAME.height - TURN - 60 },
    ]);
  });

  it("paints a shop skin's flat ground instead of the gradient", () => {
    const skin = SHOP_SKINS.blacksmith;
    const { g, rects } = paint(0, 100, skin);
    expect(rects).toEqual([{ x: 0, y: 0, w: GAME.width, h: 100 }]);
    expect(g.callsTo("fillGradientStyle")).toHaveLength(0);
    expect(g.callsTo("fillStyle")[0]).toEqual([
      Number.parseInt(skin.ground.slice(1), 16),
      1,
    ]);
  });
});
