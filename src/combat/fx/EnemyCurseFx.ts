import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  pvfxPackLoaded,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx - 0.25;

/** Purple-black curse read on top of enemy body art. */
export const CURSE_ENEMY_TINT = 0x4a2c66;

const SHADOW_LOOP_DISPLAY = 84;
const SHADOW_LOOP_ALPHA = 0.82;
const WISP_DISPLAY_W = 40;
const WISP_DISPLAY_H = 20;
const WISP_ALPHA = 0.72;
const WISP_TINT = 0x6b44aa;

type CurseFxEntry = {
  shadowLoop: Phaser.GameObjects.Sprite;
  wisp: Phaser.GameObjects.Sprite;
  tinted: boolean;
};

/**
 * While an enemy is cursed: purple-black body tint plus looping shadow PVFX
 * (shadow-cast aura + shadow-bolt wisp).
 */
export class EnemyCurseFxController {
  private readonly entries = new Map<string, CurseFxEntry>();

  constructor(private readonly scene: Phaser.Scene) {}

  reset(): void {
    for (const entry of this.entries.values()) {
      entry.shadowLoop.destroy();
      entry.wisp.destroy();
    }
    this.entries.clear();
  }

  tick(
    enemies: Array<{
      id: string;
      sprite: Phaser.Physics.Arcade.Sprite;
    }>,
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (!pvfxPackLoaded(this.scene)) {
      this.reset();
      return;
    }
    registerCombatPvfxAnimations(this.scene);
    if (
      !(this.scene.anims?.exists(PVFX_ANIM.shadowCastLoop) ?? false) ||
      !(this.scene.anims?.exists(PVFX_ANIM.shadowBoltFlight) ?? false)
    ) {
      return;
    }

    const cursedNow = new Set<string>();
    const posById = new Map<string, { x: number; y: number }>();

    for (const e of enemies) {
      if (!e.sprite.active) continue;
      posById.set(e.id, { x: e.sprite.x, y: e.sprite.y });
      const cursed = status.isCursed(e.id);
      if (!cursed) {
        const entry = this.entries.get(e.id);
        if (entry?.tinted && !status.isStunned(e.id)) {
          e.sprite.clearTint();
        }
        continue;
      }
      cursedNow.add(e.id);
      if (!status.isStunned(e.id)) {
        e.sprite.setTint(CURSE_ENEMY_TINT);
      }
      if (!this.entries.has(e.id)) {
        this.spawnFx(e.id, posById.get(e.id)!, registerWorldDraw);
      }
      this.entries.get(e.id)!.tinted = true;
    }

    for (const [id, entry] of this.entries) {
      if (!cursedNow.has(id)) {
        entry.shadowLoop.destroy();
        entry.wisp.destroy();
        this.entries.delete(id);
      }
    }

    for (const [id, entry] of this.entries) {
      const pos = posById.get(id);
      if (!pos) continue;
      entry.shadowLoop.setPosition(pos.x, pos.y + 4);
      entry.wisp.setPosition(pos.x, pos.y - 10);
    }
  }

  private spawnFx(
    enemyId: string,
    pos: { x: number; y: number },
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const shadowLoop = this.scene.add
      .sprite(pos.x, pos.y + 4, PVFX_TEXTURE.shadowCast)
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(SHADOW_LOOP_ALPHA)
      .setOrigin(0.5, 0.55)
      .setDisplaySize(SHADOW_LOOP_DISPLAY, SHADOW_LOOP_DISPLAY)
      .play(PVFX_ANIM.shadowCastLoop);
    registerWorldDraw?.(shadowLoop);

    const wisp = this.scene.add
      .sprite(pos.x, pos.y - 10, PVFX_TEXTURE.shadowBoltFlight)
      .setDepth(DEPTH + 0.1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(WISP_TINT)
      .setAlpha(WISP_ALPHA)
      .setOrigin(0.5, 0.5)
      .setDisplaySize(WISP_DISPLAY_W, WISP_DISPLAY_H)
      .play(PVFX_ANIM.shadowBoltFlight);
    registerWorldDraw?.(wisp);

    this.entries.set(enemyId, {
      shadowLoop,
      wisp,
      tinted: true,
    });
  }
}
