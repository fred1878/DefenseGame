import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DamageNumberFx } from "./DamageNumberFx";

describe("DamageNumberFx label backend", () => {
  it("asks for glyph labels on a build with no atlas and falls back to canvas", () => {
    // fakeScene has a BitmapText factory but no bitmap-font cache, so the
    // build cannot bake an atlas: the requested backend must fall back.
    const scene = fakeScene();
    const fx = new DamageNumberFx(asScene(scene), { labels: "bitmap" });
    expect(fx.usesGlyphAtlas).toBe(false);
    fx.destroy();
  });
});
