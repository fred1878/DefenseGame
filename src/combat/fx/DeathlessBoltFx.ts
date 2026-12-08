import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";
import { COMBAT_FX_TEXTURE, SPRITE_DISPLAY } from "../../content/assets";
import {
  assertPvfxClipReady,
  projectileTextureRotationOffset,
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import { playShadowBoltImpactFx } from "./SpellShadowBoltImpactFx";

/** Deathless' twin bolts: the fireball and the shadow bolt thrown with it. */
export type DeathlessBoltKind = "fire" | "shadow";

/** The fire-bolt slice faces upper-right at rotation 0. */
const BOLT_ROT_OFFSET = Math.PI / 4;

/** Display px per second: fast, but slow enough to read as a flying shot. */
const BOLT_SPEED_PX_PER_S = 1100;
const MIN_FLIGHT_MS = 90;

const SHADOW_FLIGHT_SCALE = 1.85;

function shadowFlightDisplaySize(): { w: number; h: number } {
  const entry = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.shadowBoltFlight,
  )!;
  return {
    w: entry.frameWidth * SHADOW_FLIGHT_SCALE,
    h: entry.frameHeight * SHADOW_FLIGHT_SCALE,
  };
}

function playFireDeathlessBoltFx(
  scene: Phaser.Scene,
  from: { x: number; y: number },
  to: { x: number; y: number },
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const key = COMBAT_FX_TEXTURE.spellFireBolt;
  if (!scene.textures.exists(key)) return;
  const side = worldDisplayPx(SPRITE_DISPLAY.fireBolt, scene.registry);
  const angle = Math.atan2(to.y - from.y, to.x - from.x) + BOLT_ROT_OFFSET;
  const bolt = scene.add
    .image(from.x, from.y, key)
    .setDisplaySize(side, side)
    .setDepth(DEFENSE_RENDER_DEPTH.projectile)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setRotation(angle);
  registerWorldDraw?.(bolt);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  scene.tweens.add({
    targets: bolt,
    x: to.x,
    y: to.y,
    duration: Math.max(MIN_FLIGHT_MS, (dist / BOLT_SPEED_PX_PER_S) * 1000),
    ease: "Linear",
    onComplete: () => bolt.destroy(),
  });
}

function playShadowDeathlessBoltFx(
  scene: Phaser.Scene,
  from: { x: number; y: number },
  to: { x: number; y: number },
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.shadowBoltFlight,
    PVFX_ANIM.shadowBoltFlight,
    "deathless shadow bolt flight",
  );
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.shadowBoltImpact,
    PVFX_ANIM.shadowBoltImpact,
    "deathless shadow bolt impact",
  );
  registerCombatPvfxAnimations(scene);
  const { w, h } = shadowFlightDisplaySize();
  const angle =
    Math.atan2(to.y - from.y, to.x - from.x) +
    (projectileTextureRotationOffset(PVFX_TEXTURE.shadowBoltFlight) ?? 0);
  const bolt = scene.add
    .sprite(from.x, from.y, PVFX_TEXTURE.shadowBoltFlight)
    .setDepth(DEFENSE_RENDER_DEPTH.projectile)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.92)
    .setDisplaySize(w, h)
    .setRotation(angle)
    .play(PVFX_ANIM.shadowBoltFlight);
  registerWorldDraw?.(bolt);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  scene.tweens.add({
    targets: bolt,
    x: to.x,
    y: to.y,
    duration: Math.max(MIN_FLIGHT_MS, (dist / BOLT_SPEED_PX_PER_S) * 1000),
    ease: "Linear",
    onUpdate: () => {
      bolt.setRotation(
        Math.atan2(to.y - bolt.y, to.x - bolt.x) +
          (projectileTextureRotationOffset(PVFX_TEXTURE.shadowBoltFlight) ?? 0),
      );
    },
    onComplete: () => {
      const impactAngle = Math.atan2(to.y - from.y, to.x - from.x);
      bolt.destroy();
      playShadowBoltImpactFx(scene, to.x, to.y, impactAngle, registerWorldDraw);
    },
  });
}

/**
 * Fly one Deathless bolt from the caster to the target it just hit. The talent
 * lands its damage instantly, so this is the visible shot only: it never
 * touches damage rules and destroys itself when it arrives.
 */
export function playDeathlessBoltFx(
  scene: Phaser.Scene,
  from: { x: number; y: number },
  to: { x: number; y: number },
  kind: DeathlessBoltKind,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (kind === "shadow") {
    playShadowDeathlessBoltFx(scene, from, to, registerWorldDraw);
    return;
  }
  playFireDeathlessBoltFx(scene, from, to, registerWorldDraw);
}
