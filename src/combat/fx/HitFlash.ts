import Phaser from "phaser";
import {
  hitFlashDurationMsFor as hitFlashFamilyDurationMs,
  hitFlashFamilyEntry as hitFlashFamilyConfigEntry,
  hitFlashTintFor as hitFlashFamilyTint,
} from "../../config/hitFlash";
import { presentationFamily, type DamageType } from "../rules/damageTypes";

export { hitFlashDurationMs } from "../../config/hitFlash";

/** Flash tween for a damage type's presentation family (each may differ). */
export function hitFlashDurationMsFor(type: DamageType): number {
  return hitFlashFamilyDurationMs(presentationFamily(type));
}

/** Entry for the type's presentation family (`impact` reads `physical`). */
export function hitFlashFamilyEntry(type: DamageType) {
  return hitFlashFamilyConfigEntry(presentationFamily(type));
}

export function hitFlashTintFor(type: DamageType): number {
  return hitFlashFamilyTint(presentationFamily(type));
}

const TIMER_KEY = "hitFlashTimer";
const TYPE_KEY = "hitFlashType";
const STRENGTH_KEY = "hitFlashStrength";

/** Multiply-style tint at linear flash strength (1 = full hit color, 0 = white / no tint). */
export function hitFlashTintAtStrength(
  damageType: DamageType,
  strength: number,
): number {
  const full = hitFlashTintFor(damageType);
  const fr = (full >> 16) & 0xff;
  const fg = (full >> 8) & 0xff;
  const fb = full & 0xff;
  const r = Math.round(255 - (255 - fr) * strength);
  const g = Math.round(255 - (255 - fg) * strength);
  const b = Math.round(255 - (255 - fb) * strength);
  return (r << 16) | (g << 8) | b;
}

function finishFlash(
  sprite: Phaser.GameObjects.Sprite | Phaser.Physics.Arcade.Sprite,
): void {
  sprite.clearTint();
  sprite.setAlpha(1);
  sprite.setData(TIMER_KEY, undefined);
  sprite.setData(TYPE_KEY, undefined);
  sprite.setData(STRENGTH_KEY, undefined);
}

function applyTint(
  sprite: Phaser.GameObjects.Sprite | Phaser.Physics.Arcade.Sprite,
  damageType: DamageType,
  strength: number,
): void {
  if (strength <= 0) {
    sprite.clearTint();
    sprite.setAlpha(1);
    return;
  }

  const entry = hitFlashFamilyEntry(damageType);

  if (entry.alphaFade) {
    sprite.setAlpha(Math.max(entry.peakAlpha * strength, 0.001));
  } else {
    sprite.setAlpha(1);
  }

  if (entry.mode === "fill") {
    sprite.setTint(entry.tint).setTintMode(Phaser.TintModes.FILL);
    return;
  }

  // Phaser 4: setTint() no longer resets FILL mode, so pick the mode explicitly.
  sprite.setTintMode(Phaser.TintModes.MULTIPLY);
  if (entry.colorFade) {
    sprite.setTint(hitFlashTintAtStrength(damageType, strength));
  } else {
    sprite.setTint(entry.tint);
  }
}

/** Phaser clears tint on `setTexture`; call after facing texture swaps while flash is active. */
export function reapplySpriteHitFlashIfActive(
  sprite: Phaser.GameObjects.Sprite | Phaser.Physics.Arcade.Sprite,
): void {
  if (typeof sprite.getData !== "function") return;
  const damageType = sprite.getData(TYPE_KEY) as DamageType | undefined;
  if (!damageType) return;
  const strength = (sprite.getData(STRENGTH_KEY) as number | undefined) ?? 1;
  applyTint(sprite, damageType, strength);
}

export function flashSpriteTint(
  scene: Phaser.Scene,
  sprite: Phaser.GameObjects.Sprite | Phaser.Physics.Arcade.Sprite,
  damageType: DamageType,
): void {
  const prev = sprite.getData(TIMER_KEY) as Phaser.Tweens.Tween | undefined;
  prev?.stop();

  sprite.setData(TYPE_KEY, damageType);
  const counter = { strength: 1 };
  sprite.setData(STRENGTH_KEY, 1);
  applyTint(sprite, damageType, 1);

  const tween = scene.tweens.add({
    targets: counter,
    strength: 0,
    duration: hitFlashDurationMsFor(damageType),
    ease: "Linear",
    onUpdate: () => {
      sprite.setData(STRENGTH_KEY, counter.strength);
      applyTint(sprite, damageType, counter.strength);
    },
    onComplete: () => finishFlash(sprite),
  });
  // Hit-stop freezes gameplay tweens but lets the hit flash keep fading.
  (tween as unknown as { hitFeelLive?: boolean }).hitFeelLive = true;
  sprite.setData(TIMER_KEY, tween);
}
