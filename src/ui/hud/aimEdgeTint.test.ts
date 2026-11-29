import { describe, expect, it, vi } from "vitest";
import { aimEdgeTintStrength, createAimEdgeTint } from "./aimEdgeTint";

function fakeScene(opts: { exists?: boolean; ctx?: boolean } = {}) {
  const ctx = {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    fillStyle: "",
  };
  const tex = {
    getContext: () => (opts.ctx === false ? null : ctx),
    refresh: vi.fn(),
  };
  const image = {
    visible: false,
    setOrigin: vi.fn(() => image),
    setScrollFactor: vi.fn(() => image),
    setDepth: vi.fn(() => image),
    setVisible: vi.fn((v: boolean) => {
      image.visible = v;
      return image;
    }),
  };
  const scene = {
    textures: {
      exists: vi.fn(() => opts.exists ?? false),
      createCanvas: vi.fn(() => tex),
    },
    add: { image: vi.fn(() => image) },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    ctx,
    tex,
    image,
    raw: scene,
  };
}

describe("aimEdgeTint", () => {
  it("is solid at the edge and fades to nothing inside the band", () => {
    expect(aimEdgeTintStrength(0)).toBe(1);
    expect(aimEdgeTintStrength(10)).toBe(1);
    const mid = aimEdgeTintStrength(50);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(aimEdgeTintStrength(200)).toBe(0);
  });

  it("draws the vignette once and only flips visibility", () => {
    const f = fakeScene();
    const tint = createAimEdgeTint(
      f.scene,
      { x: 0, y: 122, width: 540, height: 867 },
      199,
    );
    expect(f.raw.textures.createCanvas).toHaveBeenCalledWith(
      "defense-aim-edge-tint-540x867",
      540,
      867,
    );
    expect(f.ctx.fillRect).toHaveBeenCalledTimes(4);
    expect(f.tex.refresh).toHaveBeenCalled();
    expect(f.image.setVisible).toHaveBeenLastCalledWith(false);
    tint.setVisible(true);
    tint.setVisible(true);
    expect(f.image.setVisible).toHaveBeenCalledTimes(2);
    tint.setVisible(false);
    expect(f.image.visible).toBe(false);
  });

  it("reuses an existing texture and survives a missing canvas", () => {
    const reused = fakeScene({ exists: true });
    createAimEdgeTint(reused.scene, { x: 0, y: 0, width: 10, height: 10 }, 1);
    expect(reused.raw.textures.createCanvas).not.toHaveBeenCalled();
    const broken = fakeScene({ ctx: false });
    const tint = createAimEdgeTint(
      broken.scene,
      { x: 0, y: 0, width: 10, height: 10 },
      1,
    );
    expect(tint.image).toBeNull();
    tint.setVisible(true);
  });
});
