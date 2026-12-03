import type Phaser from "phaser";
import {
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
  type ParchmentTexture,
} from "../../content/parchment";

/**
 * The spell-bar mockup's aged-paper palette: every Arne16 tone pulled toward
 * sepia vellum. `PARCHMENT` holds Phaser ints, `PARCHMENT_CSS` the same colours
 * as strings for text styles.
 */
const PARCHMENT_HEX = {
  /** Page tone; every paper panel sits on this so torn notches do not show. */
  paper: "#dfcdab",
  /** Panel fill: the tone the parchment art is baked against. */
  paperPanel: "#e3d29a",
  /** Secondary paper: inactive tabs, chips, buttons. */
  paper2: "#c4a685",
  /** Rules and hairlines. */
  paper3: "#a58871",
  ink: "#332a2b",
  ink2: "#463a37",
  ink3: "#6a5a52",
  /** Sealing wax: totals, selection, the Clear action. */
  wax: "#6b3f3f",
  waxBright: "#7d3b3d",
  gold: "#5a443c",
  frost: "#3b5b78",
  arcane: "#5b4a5e",
  positive: "#3f5b48",
  fire: "#7d3b3d",
  lightning: "#6a5630",
  water: "#3c6172",
  physical: "#55595e",
  /** Empty-cell dash. */
  dash: "#7d6c5c",
} as const;

export type ParchmentColor = keyof typeof PARCHMENT_HEX;

export const PARCHMENT_CSS: Readonly<Record<ParchmentColor, string>> =
  PARCHMENT_HEX;

export const PARCHMENT: Readonly<Record<ParchmentColor, number>> =
  Object.fromEntries(
    Object.entries(PARCHMENT_HEX).map(([k, v]) => [
      k,
      Number.parseInt(v.slice(1), 16),
    ]),
  ) as Record<ParchmentColor, number>;

/** Phaser.CANVAS: NineSlice is WebGL only (its canvas renderer is a no-op). */
const CANVAS_RENDERER = 1;

function canDrawNineSlice(scene: Phaser.Scene): boolean {
  return (
    !!scene.add?.nineslice && scene.game?.renderer?.type !== CANVAS_RENDERER
  );
}

/** True once `which` art is loaded and the renderer can stretch it. */
export function canAddParchment(
  scene: Phaser.Scene,
  which: ParchmentTexture,
): boolean {
  return canDrawNineSlice(scene) && !!scene.textures?.exists?.(which);
}

/**
 * Stretch a parchment piece to `w × h` at `x, y` (top-left), 9-slice style.
 * Returns null without the texture or on the Canvas renderer, so callers draw
 * their flat-paper fallback instead of an invisible frame.
 */
export function addParchment(
  scene: Phaser.Scene,
  which: ParchmentTexture,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 1,
): Phaser.GameObjects.NineSlice | null {
  if (!canAddParchment(scene, which)) return null;
  const { inset, scale } = PARCHMENT_SLICE[which];
  const ns = scene.add
    .nineslice(
      x,
      y,
      which,
      undefined,
      Math.max(inset * 2 + 1, w / scale),
      Math.max(inset * 2 + 1, h / scale),
      inset,
      inset,
      inset,
      inset,
    )
    .setOrigin(0, 0)
    .setScale(scale)
    .setAlpha(alpha);
  return ns;
}

/** Flat paper fill for the piece, used when the art cannot draw. */
export function parchmentFill(which: ParchmentTexture): number {
  switch (which) {
    case PARCHMENT_TEXTURE.slot:
    case PARCHMENT_TEXTURE.slotSelected:
      return PARCHMENT.paper2;
    case PARCHMENT_TEXTURE.panel:
      return PARCHMENT.paper2;
    default:
      return PARCHMENT.paperPanel;
  }
}

/**
 * Parchment surface at `x, y` (top-left) with a flat backing under the art: the
 * paper border has transparent torn notches, so anything lighter behind it
 * would show through as un-aged page. Returns the box the caller sized.
 */
export function addPaperBox(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  which: ParchmentTexture = PARCHMENT_TEXTURE.paper,
): Phaser.GameObjects.GameObject[] {
  const parts: Phaser.GameObjects.GameObject[] = [
    scene.add.rectangle(x, y, w, h, parchmentFill(which), 1).setOrigin(0, 0),
  ];
  const art = addParchment(scene, which, x, y, w, h);
  if (art) parts.push(art);
  return parts;
}

/** Rule line between table rows, in the parchment palette. */
export function addPaperRule(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  alpha = 0.35,
): Phaser.GameObjects.Rectangle {
  return scene.add
    .rectangle(x, y, w, 1, PARCHMENT.paper3, alpha)
    .setOrigin(0, 0.5);
}
