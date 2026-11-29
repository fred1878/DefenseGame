import type Phaser from "phaser";

/** Mockup `.danger-vignette`: inset 0 0 90px 30px rgba(170, 20, 20, .5). */
const TINT_RGB = "170, 20, 20";
const TINT_ALPHA = 0.5;
/** Solid band (spread) then fade (blur), in game px. */
const SPREAD_PX = 14;
const FADE_PX = 76;

export type AimEdgeTint = {
  image: Phaser.GameObjects.Image | null;
  setVisible: (on: boolean) => void;
};

/** Alpha of the red edge at `d` px from the nearest edge (1 = full tint). */
export function aimEdgeTintStrength(d: number): number {
  if (d <= SPREAD_PX) return 1;
  if (d >= SPREAD_PX + FADE_PX) return 0;
  const t = (d - SPREAD_PX) / FADE_PX;
  return (1 - t) * (1 - t);
}

/**
 * Red vignette around the play area while a ground spell is being aimed.
 * Drawn once into a canvas texture; toggling it only flips visibility.
 */
export function createAimEdgeTint(
  scene: Phaser.Scene,
  rect: { x: number; y: number; width: number; height: number },
  depth: number,
): AimEdgeTint {
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const key = `defense-aim-edge-tint-${w}x${h}`;
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, w, h);
    const ctx = tex?.getContext();
    if (!tex || !ctx) return { image: null, setVisible: () => {} };
    const band = SPREAD_PX + FADE_PX;
    const stops = (g: CanvasGradient) => {
      for (let i = 0; i <= 8; i++) {
        const d = (i / 8) * band;
        g.addColorStop(
          i / 8,
          `rgba(${TINT_RGB}, ${(TINT_ALPHA * aimEdgeTintStrength(d)).toFixed(3)})`,
        );
      }
    };
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      stops(g);
      ctx.fillStyle = g;
      ctx.fillRect(
        Math.min(x0, x1),
        Math.min(y0, y1),
        Math.abs(x1 - x0) || w,
        Math.abs(y1 - y0) || h,
      );
    };
    edge(0, 0, band, 0);
    edge(w, 0, w - band, 0);
    edge(0, 0, 0, band);
    edge(0, h, 0, h - band);
    tex.refresh();
  }
  const image = scene.add
    .image(rect.x, rect.y, key)
    .setOrigin(0, 0)
    .setScrollFactor(0)
    .setDepth(depth)
    .setVisible(false);
  return {
    image,
    setVisible: (on) => {
      if (image.visible !== on) image.setVisible(on);
    },
  };
}
