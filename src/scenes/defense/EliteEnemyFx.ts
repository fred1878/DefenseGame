import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { EnemyInstance } from "../../entities/Enemy";

/**
 * Elite readability. A wave group at `gameplay.json -> waves.eliteHpMul` marks
 * its enemies `elite`, which until now showed only as the nameplate prefix
 * "Elite". Elites now also stand 10% larger and carry a pulsing amber aura
 * under their feet, so the threat is obvious before the plate is read.
 */
export const ELITE_SPRITE_SCALE = 1.1;

const AURA_FILL = 0xffb347;
/** A soft fill alone disappeared over the dark field; the rim carries the read. */
const AURA_ALPHA_MIN = 0.16;
const AURA_ALPHA_MAX = 0.32;
const AURA_RIM = 0xffc766;
const AURA_RIM_PX = 3;
const AURA_RIM_ALPHA = 0.85;
const AURA_RADIUS_RATIO = 0.52;
const AURA_SCALE_MAX = 1.08;
const AURA_PULSE_MS = 900;

function ensureAura(
  scene: Phaser.Scene,
  enemy: EnemyInstance,
  spriteSide: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): Phaser.GameObjects.Arc {
  const existing = enemy.eliteAura;
  if (existing) {
    const radius = spriteSide * AURA_RADIUS_RATIO;
    if (existing.radius !== radius) existing.setRadius(radius);
    return existing;
  }
  const aura = scene.add
    .circle(
      enemy.sprite.x,
      enemy.sprite.y,
      spriteSide * AURA_RADIUS_RATIO,
      AURA_FILL,
      AURA_ALPHA_MIN,
    )
    .setDepth(DEFENSE_RENDER_DEPTH.enemy - 0.5)
    .setStrokeStyle(AURA_RIM_PX, AURA_RIM, AURA_RIM_ALPHA)
    .setBlendMode(Phaser.BlendModes.ADD);
  registerWorldDraw?.(aura);
  enemy.eliteAura = aura;
  return aura;
}

/**
 * Apply (or clear) the elite look for a freshly spawned or pooled shell. Called
 * from `reconfigureEnemyInstance`'s owner, so a shell recycled from an elite
 * into a normal enemy loses the aura and the extra size.
 */
export function syncEliteEnemyLook(
  scene: Phaser.Scene,
  enemy: EnemyInstance,
  elite: boolean,
  spriteSide: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!elite) {
    hideEliteAura(enemy);
    return;
  }
  enemy.sprite.setDisplaySize(
    spriteSide * ELITE_SPRITE_SCALE,
    spriteSide * ELITE_SPRITE_SCALE,
  );
  const aura = ensureAura(scene, enemy, spriteSide, registerWorldDraw);
  aura
    .setVisible(true)
    .setActive(true)
    .setAlpha(AURA_ALPHA_MIN)
    .setScale(1)
    .setPosition(enemy.sprite.x, enemy.sprite.y);
  scene.tweens.killTweensOf(aura);
  scene.tweens.add({
    targets: aura,
    alpha: AURA_ALPHA_MAX,
    scale: AURA_SCALE_MAX,
    duration: AURA_PULSE_MS,
    yoyo: true,
    repeat: -1,
    ease: "Sine.easeInOut",
  });
}

/** Keep the aura glued to its enemy (called from the per-frame nameplate sync). */
export function syncEliteAura(enemy: EnemyInstance): void {
  const aura = enemy.eliteAura;
  if (!aura?.visible) return;
  aura.setPosition(enemy.sprite.x, enemy.sprite.y);
}

/** Death / pool hide: stop showing the aura without tearing it down. */
export function hideEliteAura(enemy: EnemyInstance): void {
  const aura = enemy.eliteAura;
  if (!aura) return;
  aura.setVisible(false).setActive(false);
}

/** Scene shutdown: drop the aura and its pulse for a shell being destroyed. */
export function destroyEliteAura(enemy: EnemyInstance): void {
  const aura = enemy.eliteAura;
  if (!aura) return;
  aura.scene?.tweens?.killTweensOf(aura);
  aura.destroy();
  enemy.eliteAura = null;
}
