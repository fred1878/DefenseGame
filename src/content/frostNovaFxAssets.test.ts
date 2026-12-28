import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  FROST_NOVA_BURST_FRAME_INDICES,
  FROST_NOVA_BURST_PIVOT_Y_PX,
  FROST_NOVA_BURST_RING_TRIM_BOTTOM_PX,
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_TEXTURE,
  frostNovaBurstAnchorY,
  frostNovaBurstFrameCount,
  frostNovaFxPackLoaded,
  registerFrostNovaFxAnimations,
} from "./frostNovaFxAssets";

describe("frostNovaBurstAnchorY", () => {
  it("offsets caster body centre to the foot line", () => {
    expect(frostNovaBurstAnchorY(200, 30)).toBe(230);
  });

  it("documents manifest ring ground extent below pivot", () => {
    expect(
      FROST_NOVA_BURST_RING_TRIM_BOTTOM_PX - FROST_NOVA_BURST_PIVOT_Y_PX,
    ).toBe(25);
  });
});

describe("registerFrostNovaFxAnimations", () => {
  it("creates the PVFX burst anim (16 visible frames, one-shot)", () => {
    const scene = fakeScene({
      textures: [FROST_NOVA_FX_TEXTURE.burst],
    });
    registerFrostNovaFxAnimations(asScene(scene));

    const created = scene.anims.create.mock.calls.map(
      (c) =>
        c[0] as unknown as {
          key: string;
          frames: Array<{ frame: number }>;
          repeat: number;
        },
    );
    expect(created.map((c) => c.key)).toEqual([FROST_NOVA_FX_ANIM.burst]);
    expect(created[0]!.frames).toHaveLength(frostNovaBurstFrameCount());
    expect(created[0]!.frames.map((f) => f.frame)).toEqual([
      ...FROST_NOVA_BURST_FRAME_INDICES,
    ]);
    expect(created[0]!.repeat).toBe(0);
  });

  it("frostNovaFxPackLoaded needs the PVFX sheet", () => {
    expect(
      frostNovaFxPackLoaded(
        asScene(fakeScene({ textures: [FROST_NOVA_FX_TEXTURE.burst] })),
      ),
    ).toBe(true);
    expect(frostNovaFxPackLoaded(asScene(fakeScene({ textures: [] })))).toBe(
      false,
    );
    expect(frostNovaFxPackLoaded({} as Phaser.Scene)).toBe(false);
  });
});
