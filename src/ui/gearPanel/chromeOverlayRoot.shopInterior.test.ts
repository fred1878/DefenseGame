import { describe, expect, it, vi } from "vitest";
import { TOWN_INTERIOR_SHOP_BAND_TOP } from "../../content/townInteriorAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import * as touchButton from "../touch/touchButton";
import { createOverlayRoot } from "./chromeOverlayRoot";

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
});
