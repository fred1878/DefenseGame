import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  FIRE_BLAST_BURST_FRAME_INDICES,
  FIRE_BLAST_FX_ANIM,
  FIRE_BLAST_FX_TEXTURE,
  fireBlastBurstFrameCount,
  fireBlastFxPackLoaded,
  registerFireBlastFxAnimations,
} from "./fireBlastFxAssets";

describe("registerFireBlastFxAnimations", () => {
  it("creates the PVFX burst anim (18 visible frames, one-shot)", () => {
    const scene = fakeScene({
      textures: [FIRE_BLAST_FX_TEXTURE.burst],
    });
    registerFireBlastFxAnimations(asScene(scene));

    const created = scene.anims.create.mock.calls.map(
      (c) =>
        c[0] as unknown as {
          key: string;
          frames: Array<{ frame: number }>;
          repeat: number;
        },
    );
    expect(created.map((c) => c.key)).toEqual([FIRE_BLAST_FX_ANIM.burst]);
    expect(created[0]!.frames).toHaveLength(fireBlastBurstFrameCount());
    expect(created[0]!.frames.map((f) => f.frame)).toEqual([
      ...FIRE_BLAST_BURST_FRAME_INDICES,
    ]);
    expect(created[0]!.repeat).toBe(0);
  });

  it("fireBlastFxPackLoaded needs the PVFX sheet", () => {
    expect(
      fireBlastFxPackLoaded(
        asScene(fakeScene({ textures: [FIRE_BLAST_FX_TEXTURE.burst] })),
      ),
    ).toBe(true);
    expect(fireBlastFxPackLoaded(asScene(fakeScene({ textures: [] })))).toBe(
      false,
    );
  });
});
