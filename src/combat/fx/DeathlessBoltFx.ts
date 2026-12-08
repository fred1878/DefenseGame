import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";
import { COMBAT_FX_TEXTURE, SPRITE_DISPLAY } from "../../content/assets";

/** Deathless' twin bolts: the fireball and the shadow bolt thrown with it. */
export type DeathlessBoltKind = "fire" | "shadow";

/**
 * The shadow bolt's core is paler than shadow damage's own violet (0xa77dff):
 * the wraith ally beside the player is tinted 0xc9b6ff, and a bolt at the
 * damage colour sank into it. The deeper violet moves to the aura underneath.
 */
const SHADOW_CORE_TINT = 0xf0e6ff;
const SHADOW_AURA_TINT = 0x7b4dff;
const SHADOW_AURA_ALPHA = 0.5;
/** A little larger than the fireball, so the eye finds it at night. */
const SHADOW_SIZE_MULT = 1.25;
/** Aura radius as a share of the bolt's displayed size. */
const SHADOW_AURA_RADIUS_MULT = 0.9;

/** The fire-bolt slice faces upper-right at rotation 0. */
const BOLT_ROT_OFFSET = Math.PI / 4;

/** Display px per second: fast, but slow enough to read as a flying shot. */
const BOLT_SPEED_PX_PER_S = 1100;
const MIN_FLIGHT_MS = 90;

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
  const key = COMBAT_FX_TEXTURE.spellFireBolt;
  if (!scene.textures.exists(key)) return;
  const shadow = kind === "shadow";
  const base = worldDisplayPx(SPRITE_DISPLAY.fireBolt, scene.registry);
  const side = shadow ? base * SHADOW_SIZE_MULT : base;
  // The shadow bolt is a pale core over a violet aura: bright enough to stand
  // off the dark field, and not the same lavender as the wraiths beside it.
  const aura = shadow
    ? scene.add
        .circle(
          from.x,
          from.y,
          side * SHADOW_AURA_RADIUS_MULT,
          SHADOW_AURA_TINT,
          SHADOW_AURA_ALPHA,
        )
        .setDepth(DEFENSE_RENDER_DEPTH.projectile - 1)
        .setBlendMode(Phaser.BlendModes.ADD)
    : null;
  const bolt = scene.add
    .image(from.x, from.y, key)
    .setDisplaySize(side, side)
    .setDepth(DEFENSE_RENDER_DEPTH.projectile)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setRotation(Math.atan2(to.y - from.y, to.x - from.x) + BOLT_ROT_OFFSET);
  if (shadow) bolt.setTint(SHADOW_CORE_TINT);
  if (aura) registerWorldDraw?.(aura);
  registerWorldDraw?.(bolt);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  scene.tweens.add({
    targets: aura ? [aura, bolt] : bolt,
    x: to.x,
    y: to.y,
    duration: Math.max(MIN_FLIGHT_MS, (dist / BOLT_SPEED_PX_PER_S) * 1000),
    ease: "Linear",
    onComplete: () => {
      bolt.destroy();
      aura?.destroy();
    },
  });
}
