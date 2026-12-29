import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import { ADVENTURE_MAP_RECT as MAP } from "./adventureLayout";
import { maskAdventureMapArt } from "./adventureMapView";

describe("maskAdventureMapArt", () => {
  it("clips with a context-focused Mask filter under WebGL", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("fillRoundedRect")[0]).toEqual([
      MAP.x,
      MAP.y,
      MAP.w,
      MAP.h,
      28,
    ]);
    expect(img.callsTo("enableFilters")).toHaveLength(1);
    expect(img.filtersFocusContext).toBe(true);
    expect(img.callsTo("setMask")).toHaveLength(0);
  });

  it("falls back to a geometry mask when filters are unavailable", () => {
    const scene = fakeScene();
    const img = scene.add.image!(0, 0, "art");
    img.filters = null;
    maskAdventureMapArt(
      scene as unknown as Phaser.Scene,
      img as unknown as Phaser.GameObjects.Image,
    );
    const maskG = scene.made("make.graphics")[0]!;
    expect(maskG.callsTo("createGeometryMask")).toHaveLength(1);
    expect(img.callsTo("setMask")).toHaveLength(1);
  });
});
