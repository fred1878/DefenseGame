import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";
import { COMBAT_FX_TEXTURE, SPRITE_DISPLAY } from "../../content/assets";

/** Deathless' twin bolts: the fireball and the shadow bolt thrown with it. */
export type DeathlessBoltKind = "fire" | "shadow";

/** Shadow damage's colour (`damage-numbers.json`), used to tint the second bolt. */
const SHADOW_TINT = 0xa77dff;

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
  const side = worldDisplayPx(SPRITE_DISPLAY.fireBolt, scene.registry);
  const bolt = scene.add
    .image(from.x, from.y, key)
    .setDisplaySize(side, side)
    .setDepth(DEFENSE_RENDER_DEPTH.projectile)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setRotation(Math.atan2(to.y - from.y, to.x - from.x) + BOLT_ROT_OFFSET);
  if (kind === "shadow") bolt.setTint(SHADOW_TINT);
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
