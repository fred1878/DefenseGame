import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_ICE_SHATTER_ASPECT,
  PVFX_TEXTURE,
  pvfxPackLoaded,
} from "../../content/combatPvfxAssets";
import {
  assertFrostNovaFxReady,
  FROST_NOVA_BURST_ALPHA,
  FROST_NOVA_BURST_FRAME_INDICES,
  FROST_NOVA_FX_TEXTURE,
} from "../../content/frostNovaFxAssets";
import { worldUnit } from "../../config/worldScale";
import { playConeOfFireIncinerateFx } from "./ConeOfFireIncinerateFx";
import { meleeFxPlaybackTimeScale } from "./meleeFxTiming";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const SPELL_CONE_FX_DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/**
 * Cold cone: a fan of `ice/frost-nova` spikes flares out along the wedge, each
 * blast wider than the last, with `ice/ice-shatter` debris travelling from the
 * caster over it. The art alone carries the effect — nothing is painted on the
 * ground, so no flat sprite is left sitting in the wedge.
 *
 * `ice/ice-shatter` is sparse shrapnel art (small shards inside a 100×64
 * cell), so it only reads as sparkle — the frost-nova spikes carry the mass.
 */
const COLD_WAVE = [
  { at: 0.3, alpha: 0.8 },
  { at: 0.6, alpha: 0.75 },
  { at: 0.9, alpha: 0.65 },
] as const;

/**
 * Blast diameter = cone width at that distance × this. The nova ring only
 * fills ~60% of its 120×76 cell, so this overscan makes the spikes span most
 * of the arc.
 */
const COLD_WAVE_FILL = 1.2;
/** Extra squash on the 120×76 nova sheet for the top-down camera. */
const COLD_WAVE_ASPECT = 0.5;
const COLD_WAVE_STAGGER_MS = 60;
/**
 * Own clip for the wave: the shared nova burst flares and fades in ~275 ms —
 * too fast for frozen ground that has to sit for the cast. 26 fps holds the
 * spikes ~615 ms. Sprite `anims.timeScale` is not reliable here, so the speed
 * lives in the clip itself.
 */
const COLD_WAVE_ANIM = "pvfx_frost_nova_cone_wave";
const COLD_WAVE_FRAME_RATE = 26;

/**
 * Shard rings: `spread` is the fraction of the cone arc the ring covers.
 * Kept well inside the arc and small, because the shatter sheet's debris drifts
 * to one side of its cell and would otherwise trail outside the wedge.
 */
const COLD_SHARD_RINGS = [
  { at: 0.35, spread: 0.5, count: 3, size: 0.38, alpha: 0.95 },
  { at: 0.6, spread: 0.66, count: 4, size: 0.44, alpha: 0.9 },
  { at: 0.85, spread: 0.78, count: 3, size: 0.46, alpha: 0.82 },
] as const;

/** Shards spawn this near the caster, then travel out to their ring. */
const COLD_START_FRACTION = 0.16;
const COLD_RING_STAGGER_MS = 45;
const COLD_RING_LIFETIME_MS = 640;
/** Fraction of the shard lifetime spent fading in, then holding to full alpha. */
const COLD_FADE_IN_FRACTION = 0.2;
const COLD_HOLD_FRACTION = 0.5;
/** Jitter (fraction of the ring slot) that keeps the shards off a neat grid. */
const COLD_ANGULAR_JITTER = 0.35;
const COLD_RADIAL_JITTER = 0.16;
const COLD_SIZE_JITTER = 0.18;

/** Fallback wedge, drawn only when the PVFX pack is not loaded. */
const CONE_FILL = 0xff6622;
const CONE_EDGE = 0xff4422;
const CONE_FX_HOLD_MS = 320;

export type SpellConeStyle = "fire" | "frost" | (string & {});

/**
 * Shape a spell cone with real art: three incinerate streams for fire and a
 * frost wave with ice debris for frost. Other damage types and builds without
 * the PVFX pack keep the procedural wedge.
 */
export function showSpellConeFx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
  style: SpellConeStyle = "frost",
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!pvfxPackLoaded(scene)) {
    showConeWedge(scene, originX, originY, facingRad, coneRangeWu, coneArcDeg);
    return;
  }
  if (style === "fire") {
    playConeOfFireIncinerateFx(
      scene,
      originX,
      originY,
      facingRad,
      coneRangeWu,
      registerWorldDraw,
    );
    return;
  }
  if (style === "frost") {
    showColdConeArt(
      scene,
      originX,
      originY,
      facingRad,
      coneRangeWu,
      coneArcDeg,
      registerWorldDraw,
    );
    return;
  }
  showConeWedge(scene, originX, originY, facingRad, coneRangeWu, coneArcDeg);
}

/** One shard's travel path inside a ring tween. */
type ColdShardTravel = {
  sprite: Phaser.GameObjects.Sprite;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  peakAlpha: number;
};

/** Deterministic `-0.5…0.5` jitter so the fan never repeats frame for frame. */
function coldJitter(ring: number, burst: number, seed: number): number {
  return Math.sin(ring * 12.9898 + burst * 78.233 + seed * 37.719) * 0.5;
}

/** Fade in, hold, fade out over one shard lifetime. */
function coldShardAlpha(progress: number, peakAlpha: number): number {
  if (progress <= COLD_FADE_IN_FRACTION) {
    return peakAlpha * (progress / COLD_FADE_IN_FRACTION);
  }
  if (progress <= COLD_HOLD_FRACTION) return peakAlpha;
  const fade = (progress - COLD_HOLD_FRACTION) / (1 - COLD_HOLD_FRACTION);
  return peakAlpha * (1 - fade);
}

/** Register the slowed cone clip once per scene. */
function ensureColdWaveAnim(scene: Phaser.Scene): void {
  if (scene.anims.exists(COLD_WAVE_ANIM)) return;
  scene.anims.create({
    key: COLD_WAVE_ANIM,
    frames: FROST_NOVA_BURST_FRAME_INDICES.map((frame) => ({
      key: FROST_NOVA_FX_TEXTURE.burst,
      frame,
    })),
    frameRate: COLD_WAVE_FRAME_RATE,
    repeat: 0,
  });
}

/** Frost-nova carpet: one blast per step, wider the farther it lands. */
function showColdWave(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  rangePx: number,
  halfArcRad: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertFrostNovaFxReady(scene, "cone_of_cold");
  ensureColdWaveAnim(scene);
  for (let step = 0; step < COLD_WAVE.length; step++) {
    const spec = COLD_WAVE[step]!;
    const distance = rangePx * spec.at;
    const width = 2 * distance * Math.sin(halfArcRad) * COLD_WAVE_FILL;
    const sprite = spawnOneShotSpriteFx(
      scene,
      {
        texture: FROST_NOVA_FX_TEXTURE.burst,
        anim: COLD_WAVE_ANIM,
        x: originX + Math.cos(facingRad) * distance,
        y: originY + Math.sin(facingRad) * distance,
        depth: SPELL_CONE_FX_DEPTH,
        alpha: spec.alpha * FROST_NOVA_BURST_ALPHA,
        width,
        height: width * COLD_WAVE_ASPECT,
        rotationRad: facingRad,
        blendMode: null,
      },
      registerWorldDraw,
    );
    const revealDelay = step * COLD_WAVE_STAGGER_MS;
    const startAlpha = sprite.alpha;
    sprite.setAlpha(0);
    scene.tweens.add({
      targets: sprite,
      alpha: startAlpha,
      delay: revealDelay,
      duration: 70,
      ease: "Quad.easeOut",
    });
  }
}

function showColdConeArt(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.iceShatter,
    PVFX_ANIM.iceShatterRelease,
    "cone_of_cold",
  );
  const rangePx = worldUnit(coneRangeWu, scene.registry);
  const halfArcRad = Phaser.Math.DegToRad(coneArcDeg / 2);
  showColdWave(
    scene,
    originX,
    originY,
    facingRad,
    rangePx,
    halfArcRad,
    registerWorldDraw,
  );

  const animMs = scene.anims.get(PVFX_ANIM.iceShatterRelease)?.duration ?? 0;
  const timeScale = meleeFxPlaybackTimeScale(animMs, COLD_RING_LIFETIME_MS);
  for (let ring = 0; ring < COLD_SHARD_RINGS.length; ring++) {
    const spec = COLD_SHARD_RINGS[ring]!;
    const halfArc = halfArcRad * spec.spread;
    const travel: ColdShardTravel[] = [];
    for (let burst = 0; burst < spec.count; burst++) {
      const slot = burst / (spec.count - 1);
      const aim =
        facingRad +
        (slot * 2 - 1) * halfArc +
        coldJitter(ring, burst, 1) * halfArc * COLD_ANGULAR_JITTER;
      const distance =
        rangePx *
        spec.at *
        (1 + coldJitter(ring, burst, 2) * COLD_RADIAL_JITTER);
      const size =
        rangePx *
        spec.size *
        (1 + coldJitter(ring, burst, 3) * COLD_SIZE_JITTER);
      const startX = originX + Math.cos(aim) * rangePx * COLD_START_FRACTION;
      const startY = originY + Math.sin(aim) * rangePx * COLD_START_FRACTION;
      const sprite = spawnOneShotSpriteFx(
        scene,
        {
          texture: PVFX_TEXTURE.iceShatter,
          anim: PVFX_ANIM.iceShatterRelease,
          x: startX,
          y: startY,
          depth: SPELL_CONE_FX_DEPTH,
          alpha: 0,
          width: size,
          height: size * PVFX_ICE_SHATTER_ASPECT,
          rotationRad: aim,
          blendMode: null,
        },
        registerWorldDraw,
      );
      if (timeScale !== 1) sprite.anims.timeScale = timeScale;
      travel.push({
        sprite,
        startX,
        startY,
        endX: originX + Math.cos(aim) * distance,
        endY: originY + Math.sin(aim) * distance,
        peakAlpha: spec.alpha,
      });
    }
    // One tween per ring drives travel and the alpha bell of every shard in it.
    const progress = { t: 0 };
    scene.tweens.add({
      targets: progress,
      t: 1,
      delay: ring * COLD_RING_STAGGER_MS,
      duration: COLD_RING_LIFETIME_MS,
      ease: "Sine.easeOut",
      onUpdate: () => {
        for (const burst of travel) {
          if (!burst.sprite.active) continue;
          burst.sprite.x =
            burst.startX + (burst.endX - burst.startX) * progress.t;
          burst.sprite.y =
            burst.startY + (burst.endY - burst.startY) * progress.t;
          burst.sprite.alpha = coldShardAlpha(progress.t, burst.peakAlpha);
        }
      },
    });
  }
}

function showConeWedge(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
): void {
  const range = worldUnit(coneRangeWu, scene.registry);
  const half = Phaser.Math.DegToRad(coneArcDeg / 2);
  const start = facingRad - half;
  const end = facingRad + half;

  const gfx = scene.add.graphics();
  gfx.setDepth(SPELL_CONE_FX_DEPTH);
  gfx.fillStyle(CONE_FILL, 0.55);
  gfx.beginPath();
  gfx.moveTo(originX, originY);
  gfx.arc(originX, originY, range, start, end, false);
  gfx.closePath();
  gfx.fillPath();
  gfx.lineStyle(2, CONE_EDGE, 0.75);
  gfx.beginPath();
  gfx.moveTo(originX, originY);
  gfx.arc(originX, originY, range, start, end, false);
  gfx.closePath();
  gfx.strokePath();

  const fadeMs = Math.max(120, CONE_FX_HOLD_MS - 60);
  scene.tweens.add({
    targets: gfx,
    alpha: 0,
    duration: fadeMs,
    delay: 50,
    ease: "Quad.easeOut",
    onComplete: () => gfx.destroy(),
  });
}
