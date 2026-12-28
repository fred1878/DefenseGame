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
 *
 * The fan is laid out from the same wedge the damage uses (origin = the caster,
 * `range`, `coneArcDeg`), so the fire fills the hit area instead of hovering in
 * part of it: the first flame erupts at the caster, the last flame's tip sits
 * on the range arc, and every flame's body stays between the two arc walls.
 */

/**
 * Ring layout: `at` is the flame centre's distance as a fraction of the cone
 * range and `count` how many flames share the ring. Each ring is as wide as the
 * cone is at the ring's near edge, so counts widen 1 → 6.
 */
const FIRE_CONE_FLAME_RINGS = [
  { at: 0.12, count: 1 },
  { at: 0.28, count: 2 },
  { at: 0.44, count: 3 },
  { at: 0.6, count: 4 },
  { at: 0.76, count: 5 },
  { at: 0.9, count: 6 },
] as const;

/**
 * Flame length (along its tongues) over its width. The sheet is 64×40 (0.625);
 * a little stretch along the tongues lets the rings overlap into one fire
 * instead of leaving dark gaps between thin arcs.
 */
const FIRE_CONE_FLAME_ASPECT = 1.3;
/**
 * The sheet draws the flame tongues pointing up (−Y) at rotation 0. Turning the
 * sprite by the aim plus a quarter turn points the tongues along the aim, with
 * the wide base across it and toward the caster.
 */
const FIRE_CONE_ART_UP_TURN_RAD = Math.PI / 2;
/** Flames spawn this near the caster, then travel out to their slot. */
const FIRE_CONE_START_FRACTION = 0.04;
/**
 * Share of the cone width at a ring's near edge the flames fill. Over 1 so the
 * outer flames of each ring sit on the arc walls and their tips may poke a
 * little past them: that fills the wedge out to its edges instead of leaving a
 * bare band along each wall.
 */
const FIRE_CONE_FILL = 1.08;
/** Arcs wider than this are treated as this wide when sizing flames. */
const FIRE_CONE_MAX_HALF_ARC_RAD = Phaser.Math.DegToRad(75);
const FIRE_CONE_RING_STAGGER_MS = 30;
const FIRE_CONE_RING_LIFETIME_MS = 560;
/** Fraction of the flame lifetime spent fading in, then holding to full alpha. */
const FIRE_CONE_FADE_IN_FRACTION = 0.15;
const FIRE_CONE_HOLD_FRACTION = 0.8;
/** Small jitter (fraction of the free room) that keeps the flames off a grid. */
const FIRE_CONE_LATERAL_JITTER = 0.2;
const FIRE_CONE_RADIAL_JITTER = 0.02;

/**
 * Longest a fan stays on screen: the last ring's flame plays out. A channel
 * that stops keeps its last fan on screen for this long.
 */
export const FIRE_CONE_FAN_LIFETIME_MS =
  FIRE_CONE_RING_STAGGER_MS * (FIRE_CONE_FLAME_RINGS.length - 1) +
  FIRE_CONE_RING_LIFETIME_MS;

/** One flame's resting place, in the aim's frame (x along it, y across it). */
export type FireConeFlameSlot = {
  ring: number;
  /** Distance of the flame centre along the aim, in px. */
  along: number;
  /** Offset of the flame centre across the aim, in px. */
  across: number;
  /** Flame width across its tongues' axis (the sprite's long side), in px. */
  width: number;
  /** Flame length along its tongues (the sprite's short side), in px. */
  length: number;
};

/** Deterministic `-0.5…0.5` jitter so the fan never repeats frame for frame. */
function fireJitter(ring: number, slot: number, seed: number): number {
  return Math.sin(ring * 12.9898 + slot * 78.233 + seed * 37.719) * 0.5;
}

/**
 * Where every flame of one fan rests for a cone of `rangePx` and `coneArcDeg`.
 * Flames are sized so a ring fits across the cone at its near edge, and the
 * ring distances leave the outermost tip on the range arc: the fire covers the
 * wedge the damage hits, no more and no less.
 */
export function fireConeFlameLayout(
  rangePx: number,
  coneArcDeg: number,
): FireConeFlameSlot[] {
  const halfArc = Math.min(
    Phaser.Math.DegToRad(coneArcDeg / 2),
    FIRE_CONE_MAX_HALF_ARC_RAD,
  );
  const wall = Math.tan(halfArc);
  const slots: FireConeFlameSlot[] = [];
  FIRE_CONE_FLAME_RINGS.forEach((spec, ring) => {
    const centre = rangePx * spec.at;
    // width = fill * 2·wall·(near edge) / count, and near edge = centre −
    // length / 2 with length = aspect · width: solve for the width.
    const width =
      (2 * FIRE_CONE_FILL * wall * centre) /
      (spec.count + FIRE_CONE_FILL * wall * FIRE_CONE_FLAME_ASPECT);
    const length = width * FIRE_CONE_FLAME_ASPECT;
    const room = 2 * FIRE_CONE_FILL * wall * (centre - length / 2);
    const slack = Math.max(0, room - width * spec.count) / spec.count;
    for (let slot = 0; slot < spec.count; slot++) {
      const t = spec.count === 1 ? 0 : slot / (spec.count - 1) - 0.5;
      const lateral =
        t * (room - width) +
        fireJitter(ring, slot, 1) * slack * 2 * FIRE_CONE_LATERAL_JITTER;
      // The flame's outer corners must stay on the range arc: cap the reach by
      // the corner radius, then take the along-the-aim share left after the
      // lateral offset.
      const reach =
        Math.sqrt(Math.max(0, rangePx ** 2 - (width / 2) ** 2)) - length / 2;
      const wanted =
        centre + fireJitter(ring, slot, 2) * rangePx * FIRE_CONE_RADIAL_JITTER;
      const along = Math.min(
        wanted,
        Math.sqrt(Math.max(0, reach ** 2 - lateral ** 2)),
      );
      slots.push({ ring, along, across: lateral, width, length });
    }
  });
  return slots;
}

type FireFlameTravel = {
  sprite: Phaser.GameObjects.Sprite;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

/**
 * Flames burst out of the caster and settle on their slot: fast early, slow
 * late, reaching exactly 1 at the end. The fade runs on the plain clock, so the
 * flame is still at full alpha when it lands on the range arc.
 */
function burstOut(progress: number): number {
  const slope = 2 ** -10;
  return (1 - 2 ** (-10 * progress)) / (1 - slope);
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
 * One fire cone wave: four rings of flames running out along the aim. Returns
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
  if (!scene.textures.exists(PVFX_TEXTURE.groundFlames)) return [];
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.groundFlames,
    PVFX_ANIM.groundFlamesLoop,
    "cone_of_fire",
  );
  const spawned: Phaser.GameObjects.Sprite[] = [];
  const startDistance = rangePx * FIRE_CONE_START_FRACTION;
  const rings: FireFlameTravel[][] = FIRE_CONE_FLAME_RINGS.map(() => []);

  for (const slot of fireConeFlameLayout(rangePx, coneArcDeg)) {
    // Every flame runs out along its own ray from the caster to its slot.
    const ray = facingRad + Math.atan2(slot.across, slot.along);
    const endDistance = Math.hypot(slot.along, slot.across);
    const startX = originX + Math.cos(ray) * startDistance;
    const startY = originY + Math.sin(ray) * startDistance;
    const sprite = scene.add
      .sprite(startX, startY, PVFX_TEXTURE.groundFlames)
      .setDepth(DEFENSE_RENDER_DEPTH.playerCombatFx)
      .setAlpha(0)
      .setDisplaySize(slot.width, slot.length)
      .setRotation(ray + FIRE_CONE_ART_UP_TURN_RAD)
      .setBlendMode(Phaser.BlendModes.ADD)
      .play(PVFX_ANIM.groundFlamesLoop);
    registerWorldDraw?.(sprite);
    spawned.push(sprite);
    rings[slot.ring]!.push({
      sprite,
      startX,
      startY,
      endX: originX + Math.cos(ray) * endDistance,
      endY: originY + Math.sin(ray) * endDistance,
    });
  }

  for (let ring = 0; ring < rings.length; ring++) {
    const travel = rings[ring]!;
    // One tween per ring drives travel and the alpha bell of every flame in it.
    const progress = { value: 0 };
    scene.tweens.add({
      targets: progress,
      value: 1,
      delay: ring * FIRE_CONE_RING_STAGGER_MS,
      duration: FIRE_CONE_RING_LIFETIME_MS,
      ease: "Linear",
      onUpdate: () => {
        for (const flame of travel) {
          if (!flame.sprite.active) continue;
          const travelled = burstOut(progress.value);
          flame.sprite.x =
            flame.startX + (flame.endX - flame.startX) * travelled;
          flame.sprite.y =
            flame.startY + (flame.endY - flame.startY) * travelled;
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
