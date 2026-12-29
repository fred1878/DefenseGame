import type Phaser from "phaser";
import {
  DAMAGE_NUMBER_KINDS,
  damageNumbersConfig,
  type DamageNumberKind,
} from "../../config/damageNumbers";
import { scaleUiX } from "../../config/uiScale";
import { uiTextResolution } from "../../core/render/displayScale";
import { ensurePlateFont } from "../../ui/hud/plateBitmapFont";
import { WEAK_SPOT_STROKE, damageNumberAppearance } from "./damageNumbers";

/**
 * Glyph atlas for the floating damage numbers.
 *
 * A canvas `Text` re-draws and re-uploads its own texture on every new number,
 * which is the whole cost of a busy AoE frame (~0.05 ms per label). A
 * BitmapText lays out quads from one shared atlas instead, the way the enemy
 * nameplates already work (`plateBitmapFont.ts`).
 *
 * Fill and stroke are baked into the atlas, and a BitmapText can only tint
 * (which would recolour the stroke too), so each kind / crit / incoming
 * combination gets its own small atlas, baked on first use.
 */

/** Every glyph a label can show: digits, the two affixes and "BLOCKED". */
export const DAMAGE_NUMBER_CHARSET = "0123456789-+BLOCKED";

/** Prefix for every damage-number atlas key in the bitmap-font cache. */
export const DAMAGE_NUMBER_FONT_PREFIX = "dg-damage";

export type DamageNumberFont = {
  /** Bitmap-font cache key. */
  key: string;
  /** Display size in CSS px; the atlas is baked at this size × resolution. */
  size: number;
};

/**
 * Bake (or reuse) the atlas for one label variant and return its key and
 * display size. `size` is what `scene.add.bitmapText` and `setFont` take: the
 * atlas is baked at `size × resolution`, so Quads land on whole atlas pixels.
 */
/**
 * Bake every atlas a night can show: each kind at hit, crit and incoming.
 * Call it when the scene is built, so the first hit of a variant does not pay
 * for the bake in a fight. Each atlas is ~0.35 ms median, 3 ms worst.
 */
export function prebakeDamageNumberFonts(scene: Phaser.Scene): void {
  for (const kind of DAMAGE_NUMBER_KINDS) {
    damageNumberFont(scene, kind, false, false);
    damageNumberFont(scene, kind, true, false);
    damageNumberFont(scene, kind, false, true);
  }
  damageNumberFont(scene, "physical", false, false, true);
}

/**
 * Bake (or reuse) the atlas for one label variant and return its key and
 * display size.
 */
export function damageNumberFont(
  scene: Phaser.Scene,
  kind: DamageNumberKind,
  isCrit: boolean,
  incoming: boolean,
  weak = false,
): DamageNumberFont {
  const cfg = damageNumbersConfig();
  const style = cfg.styles[kind];
  const look = damageNumberAppearance(kind, isCrit, incoming, weak, cfg);
  // Every weak-spot number looks the same, so all kinds share one atlas.
  const isWeak = look.variant === "weak";
  const size = scaleUiX(look.fontSize);
  const color = look.fill;
  const res = uiTextResolution(scene);
  const key = [
    DAMAGE_NUMBER_FONT_PREFIX,
    isWeak ? "weak" : kind,
    isCrit ? "crit" : "hit",
    incoming ? "in" : "out",
    Math.round(size * res),
  ].join("-");
  ensurePlateFont(scene, key, {
    fontPx: size,
    color,
    stroke: isWeak ? WEAK_SPOT_STROKE : style.stroke,
    strokeThickness: Math.max(2, scaleUiX(style.strokeThickness)),
    fontFamily: cfg.fontFamily,
    fontWeight: cfg.fontWeight,
    charset: DAMAGE_NUMBER_CHARSET,
  });
  return { key, size };
}
