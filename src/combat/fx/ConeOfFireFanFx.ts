import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldUnit } from "../../config/worldScale";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";

/**
 * Fire cone: rings of `fire/ground-flames` that run out from the caster along
 * the aim, each ring farther and wider than the last. The art alone carries the
 * effect — nothing is painted on the ground and no explosion sprite is used.
 */

/**
 * Ring layout: `at` is the landing distance as a fraction of the cone range,
 * `spread` the fraction of the cone arc the ring covers, and `size` the flame
 * width as a fraction of the range. Counts widen 3 → 4 → 3 with the ring.
 */
const FIRE_CONE_FLAME_RINGS = [
  { at: 0.32, spread: 0.5, count: 3, size: 0.34 },
  { at: 0.55, spread: 0.66, count: 4, size: 0.38 },
  { at: 0.78, spread: 0.78, count: 3, size: 0.42 },
] as const;

/** Ground-flame sheet is 64×40. */
const FIRE_CONE_FLAME_ASPECT = 0.625;
/** Flames spawn this near the caster, then travel out to their ring. */
const FIRE_CONE_START_FRACTION = 0.3;
const FIRE_CONE_RING_STAGGER_MS = 40;
const FIRE_CONE_RING_LIFETIME_MS = 560;
/** Fraction of the flame lifetime spent fading in, then holding to full alpha. */
const FIRE_CONE_FADE_IN_FRACTION = 0.2;
const FIRE_CONE_HOLD_FRACTION = 0.5;
/** Jitter (fraction of the ring slot) that keeps the flames off a neat grid. */
const FIRE_CONE_ANGULAR_JITTER = 0.35;
const FIRE_CONE_RADIAL_JITTER = 0.16;
const FIRE_CONE_SIZE_JITTER = 0.18;

/**
 * Longest a fan stays on screen: the last ring's flame plays out. A channel
 * that stops keeps its last fan on screen for this long.
 */
export const FIRE_CONE_FAN_LIFETIME_MS =
  FIRE_CONE_RING_STAGGER_MS * (FIRE_CONE_FLAME_RINGS.length - 1) +
  FIRE_CONE_RING_LIFETIME_MS;

type FireFlameTravel = {
  sprite: Phaser.GameObjects.Sprite;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

/** Deterministic `-0.5…0.5` jitter so the fan never repeats frame for frame. */
function fireJitter(ring: number, slot: number, seed: number): number {
  return Math.sin(ring * 12.9898 + slot * 78.233 + seed * 37.719) * 0.5;
}

/** Fade in, hold, fade out over one flame lifetime. */
function flameAlpha(progress: number): number {
  if (progress <= FIRE_CONE_FADE_IN_FRACTION) {
    return progress / FIRE_CONE_FADE_IN_FRACTION;
  }
  if (progress <= FIRE_CONE_HOLD_FRACTION) return 1;
  return (
    1 - (progress - FIRE_CONE_HOLD_FRACTION) / (1 - FIRE_CONE_HOLD_FRACTION)
  );
}

/**
 * One fire cone wave: three rings of flames running out along the aim. Returns
 * every sprite it spawned so the caller can tear them down.
 */
export function spawnFireConeFan(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  rangePx: number,
  coneArcDeg: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): Phaser.GameObjects.Sprite[] {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.groundFlames,
    PVFX_ANIM.groundFlamesLoop,
    "cone_of_fire",
  );
  const spawned: Phaser.GameObjects.Sprite[] = [];
  const halfArcRad = Phaser.Math.DegToRad(coneArcDeg / 2);
  const startDistance = rangePx * FIRE_CONE_START_FRACTION;

  for (let ring = 0; ring < FIRE_CONE_FLAME_RINGS.length; ring++) {
    const spec = FIRE_CONE_FLAME_RINGS[ring]!;
    const halfArc = halfArcRad * spec.spread;
    const travel: FireFlameTravel[] = [];
    for (let slot = 0; slot < spec.count; slot++) {
      const t = slot / (spec.count - 1);
      const aim =
        facingRad +
        (t * 2 - 1) * halfArc +
        fireJitter(ring, slot, 1) * halfArc * FIRE_CONE_ANGULAR_JITTER;
      const size =
        rangePx *
        spec.size *
        (1 + fireJitter(ring, slot, 3) * FIRE_CONE_SIZE_JITTER);
      // Land on the ring, but never let the flame's tip cross the cone tip.
      const endDistance = Math.min(
        rangePx *
          spec.at *
          (1 + fireJitter(ring, slot, 2) * FIRE_CONE_RADIAL_JITTER),
        Math.max(startDistance, rangePx - size / 2),
      );
      const startX = originX + Math.cos(aim) * startDistance;
      const startY = originY + Math.sin(aim) * startDistance;
      const sprite = scene.add
        .sprite(startX, startY, PVFX_TEXTURE.groundFlames)
        .setDepth(DEFENSE_RENDER_DEPTH.playerCombatFx)
        .setAlpha(0)
        .setDisplaySize(size, size * FIRE_CONE_FLAME_ASPECT)
        .setRotation(aim)
        .setBlendMode(Phaser.BlendModes.ADD)
        .play(PVFX_ANIM.groundFlamesLoop);
      registerWorldDraw?.(sprite);
      spawned.push(sprite);
      travel.push({
        sprite,
        startX,
        startY,
        endX: originX + Math.cos(aim) * endDistance,
        endY: originY + Math.sin(aim) * endDistance,
      });
    }
    // One tween per ring drives travel and the alpha bell of every flame in it.
    const progress = { value: 0 };
    scene.tweens.add({
      targets: progress,
      value: 1,
      delay: ring * FIRE_CONE_RING_STAGGER_MS,
      duration: FIRE_CONE_RING_LIFETIME_MS,
      ease: "Sine.easeOut",
      onUpdate: () => {
        for (const flame of travel) {
          if (!flame.sprite.active) continue;
          flame.sprite.x =
            flame.startX + (flame.endX - flame.startX) * progress.value;
          flame.sprite.y =
            flame.startY + (flame.endY - flame.startY) * progress.value;
          flame.sprite.alpha = flameAlpha(progress.value);
        }
      },
      onComplete: () => {
        for (const flame of travel) flame.sprite.destroy();
      },
    });
  }

  return spawned;
}

/**
 * Same wave, placed from gameplay units: the one-shot fire cone cast. The
 * channel throws {@link spawnFireConeFan} itself so it can tear the fan down.
 */
export function playConeOfFireFan(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  spawnFireConeFan(
    scene,
    originX,
    originY,
    facingRad,
    worldUnit(coneRangeWu, scene.registry),
    coneArcDeg,
    registerWorldDraw,
  );
}
