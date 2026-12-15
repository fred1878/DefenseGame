import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  KAIROS_TRAIL_FX_ANIM,
  KAIROS_TRAIL_FX_FRAME_COUNT,
  KAIROS_TRAIL_FX_KEY,
  KAIROS_TRAIL_FX_VISIBLE_WIDTH_SHARE,
  kairosTrailSpriteGeometry,
  registerKairosTrailFxAnimations,
} from "./kairosTrailFxAssets";

describe("kairosTrailFxAssets", () => {
  it("registers the frost trail as a full-sheet loop", () => {
    const scene = fakeScene({ textures: [KAIROS_TRAIL_FX_KEY] });

    registerKairosTrailFxAnimations(asScene(scene));

    const cfg = scene.anims.create.mock.calls[0]![0] as unknown as {
      key: string;
      repeat: number;
      frames: unknown[];
    };
    expect(cfg.key).toBe(KAIROS_TRAIL_FX_ANIM);
    expect(cfg.repeat).toBe(-1);
    expect(cfg.frames).toHaveLength(KAIROS_TRAIL_FX_FRAME_COUNT);
  });

  it("waits for the sheet before registering", () => {
    const scene = fakeScene();

    registerKairosTrailFxAnimations(asScene(scene));

    expect(scene.anims.create).not.toHaveBeenCalled();
  });

  it("scales the sprite so its visible patch spans the slow diameter", () => {
    const { size, offsetY } = kairosTrailSpriteGeometry(26);

    expect(size * KAIROS_TRAIL_FX_VISIBLE_WIDTH_SHARE).toBeCloseTo(52);
    // The patch is inset below the cell centre, so the sprite shifts down.
    expect(offsetY).toBeGreaterThan(0);
  });
});
