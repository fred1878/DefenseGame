import { describe, expect, it, vi } from "vitest";
import { TOWN_INTERIOR_SHOP_BAND_TOP } from "../../content/townInteriorAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { createOverlayRoot } from "./chromeOverlayRoot";

describe("createOverlayRoot shop interior band", () => {
  it("reports tap centres below the interior art band", () => {
    const scene = fakeScene();
    const { kit } = createOverlayRoot(asScene(scene), undefined, undefined, {
      shopBandTop: TOWN_INTERIOR_SHOP_BAND_TOP,
    });
    const onTap = vi.fn();
    const tap = kit.tap(120, 80, 64, 40, onTap);
    const center = tap.center();
    expect(center.y).toBeGreaterThan(TOWN_INTERIOR_SHOP_BAND_TOP);
    expect(center.x).toBeGreaterThan(0);
  });
});
