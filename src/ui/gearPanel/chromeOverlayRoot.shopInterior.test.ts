import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { TOWN_INTERIOR_SHOP_BAND_TOP } from "../../content/townInteriorAssets";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { SHOP_SKINS } from "../theme/shopTheme";
import * as touchButton from "../touch/touchButton";
import { createOverlayRoot, paintInteriorWash } from "./chromeOverlayRoot";

describe("createOverlayRoot shop interior band", () => {
  it("reports tap centres below the interior art band", () => {
    vi.spyOn(touchButton, "interactiveObjectScreenRect").mockReturnValue({
      x: 120,
      y: TOWN_INTERIOR_SHOP_BAND_TOP + 80,
      width: 64,
      height: 40,
    });
    const scene = fakeScene();
    const { kit, root } = createOverlayRoot(
      asScene(scene),
      undefined,
      undefined,
      {
        shopBandTop: TOWN_INTERIOR_SHOP_BAND_TOP,
      },
    );
    // Fake modal roots omit Phaser's setY; mirror the band offset the scene applies.
    root.y = TOWN_INTERIOR_SHOP_BAND_TOP;
    const onTap = vi.fn();
    const tap = kit.tap(120, 80, 64, 40, onTap);
    const center = tap.center();
    expect(center.y).toBeGreaterThan(TOWN_INTERIOR_SHOP_BAND_TOP);
    expect(center.x).toBeGreaterThan(0);
  });

  it("washes the header and stock and leaves the counter open", () => {
    const scene = fakeScene();
    const g = asScene(scene).add.graphics({
      x: 0,
      y: 0,
    }) as unknown as FakeGameObject;
    paintInteriorWash(
      g as unknown as Parameters<typeof paintInteriorWash>[0],
      GAME.height - TOWN_INTERIOR_SHOP_BAND_TOP,
      SHOP_SKINS.trader,
    );
    const rects = (g.callsTo("fillRect") as number[][]).map(([x, y, w, h]) => ({
      x,
      y,
      w,
      h,
    }));
    expect(rects).toEqual([
      { x: 0, y: 0, w: GAME.width, h: 214 },
      { x: 0, y: 214, w: GAME.width, h: 274 },
      { x: 0, y: 620, w: GAME.width, h: 80 },
    ]);
    paintInteriorWash(
      g as unknown as Parameters<typeof paintInteriorWash>[0],
      100,
    );
    expect(g.callsTo("fillRect").at(-1)).toEqual([0, 0, GAME.width, 100]);
  });

  it("veils a full-screen interior and backs the stock heading", () => {
    const scene = fakeScene();
    const g = asScene(scene).add.graphics({
      x: 0,
      y: 0,
    }) as unknown as FakeGameObject;
    paintInteriorWash(
      g as unknown as Parameters<typeof paintInteriorWash>[0],
      GAME.height,
      SHOP_SKINS.blacksmith,
      true,
    );
    expect(g.callsTo("fillRect")).toEqual([
      [0, 0, GAME.width, GAME.height],
      [0, 188, GAME.width, 26],
      [0, 1112, GAME.width, GAME.height - 1112],
    ]);
    const { root } = createOverlayRoot(asScene(scene), undefined, undefined, {
      shopInterior: true,
    });
    expect(root.y ?? 0).toBe(0);
  });
});
