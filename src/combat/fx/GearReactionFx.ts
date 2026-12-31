import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { DamageType } from "../rules/DamageSystem";
import { worldDisplayPx } from "../../config/worldScale";

const GEAR_FX_DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** Tint each gear reaction draws with, by the damage type it deals. */
export const GEAR_FX_COLOR: Record<DamageType, number> = {
  impact: 0xcfd8e3,
  slashing: 0xcfd8e3,
  piercing: 0xcfd8e3,
  bludgeoning: 0xcfd8e3,
  fire: 0xff8a3c,
  frost: 0x8fd8ff,
  lightning: 0x99eeff,
  water: 0x6fc3ff,
  shadow: 0xa77dff,
  arcane: 0xd48cff,
};

/** How long an aura pulse stays on screen (ms). */
const AURA_PULSE_MS = 340;
/** How long a kill detonation stays on screen (ms). */
const DETONATION_MS = 280;

type RingStyle = {
  ms: number;
  fillAlpha: number;
  lineAlpha: number;
  lineWidth: number;
  /** Fraction of the final radius the ring starts at, then tweens to 1. */
  startScale: number;
};

/**
 * One ring that expands to `radiusPx` and fades out. Drawn small and scaled up
 * so the animation is a tween on the object, not a per-frame redraw.
 */
function showExpandingRing(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radiusPx: number,
  color: number,
  style: RingStyle,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (radiusPx <= 0) return;
  const gfx = scene.add.graphics();
  gfx.setDepth(GEAR_FX_DEPTH);
  gfx.setBlendMode(Phaser.BlendModes.ADD);
  gfx.setPosition(x, y);
  gfx.fillStyle(color, style.fillAlpha);
  gfx.fillCircle(0, 0, radiusPx);
  gfx.lineStyle(
    style.lineWidth * worldDisplayPx(1, scene.registry),
    color,
    style.lineAlpha,
  );
  gfx.strokeCircle(0, 0, radiusPx);
  gfx.setScale(style.startScale);
  registerWorldDraw?.(gfx);
  scene.tweens.add({
    targets: gfx,
    scale: 1,
    alpha: 0,
    duration: style.ms,
    ease: "Quad.easeOut",
    onComplete: () => gfx.destroy(),
  });
}

/**
 * Arc-aura feedback: a soft ring at the pulse's real reach, so the player can
 * see the radius the passive damage actually covers.
 */
export function showGearAuraPulseFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radiusPx: number,
  damageType: DamageType,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  showExpandingRing(
    scene,
    x,
    y,
    radiusPx,
    GEAR_FX_COLOR[damageType],
    {
      ms: AURA_PULSE_MS,
      fillAlpha: 0.12,
      lineAlpha: 0.8,
      lineWidth: 3,
      startScale: 0.35,
    },
    registerWorldDraw,
  );
}

/**
 * Soulflare feedback: a bright blast at the victim, sized to the detonation's
 * own radius so the area it actually hit is what the player sees.
 */
export function showGearDetonationFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radiusPx: number,
  damageType: DamageType,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  showExpandingRing(
    scene,
    x,
    y,
    radiusPx,
    GEAR_FX_COLOR[damageType],
    {
      ms: DETONATION_MS,
      fillAlpha: 0.3,
      lineAlpha: 0.95,
      lineWidth: 4,
      startScale: 0.2,
    },
    registerWorldDraw,
  );
}
