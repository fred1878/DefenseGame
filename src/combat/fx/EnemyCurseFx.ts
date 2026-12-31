import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  pvfxPackLoaded,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { worldDisplayPx } from "../../config/worldScale";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx - 0.25;

/** Purple-black curse read on top of enemy body art. */
export const CURSE_ENEMY_TINT = 0x4a2c66;

const SHADOW_LOOP_DISPLAY = 84;
const SHADOW_LOOP_ALPHA = 0.82;
const IMPACT_DISPLAY_W = 72;
const IMPACT_DISPLAY_H = 36;
const IMPACT_ALPHA = 0.78;
const IMPACT_TINT = 0x8b5fcf;

type CurseFxEnemy = {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
};

type CurseFxEntry = {
  shadowLoop: Phaser.GameObjects.Sprite;
  shadowBurst: Phaser.GameObjects.Sprite;
  tinted: boolean;
};

/**
 * While an enemy is cursed: purple-black body tint plus looping shadow PVFX
 * (`shadow/shadow-cast` loop + `shadow-bolt` impact loop).
 */
export class EnemyCurseFxController {
  private readonly entries = new Map<string, CurseFxEntry>();

  constructor(private readonly scene: Phaser.Scene) {}

  reset(): void {
    for (const entry of this.entries.values()) {
      entry.shadowLoop.destroy();
      entry.shadowBurst.destroy();
    }
    this.entries.clear();
  }

  tick(
    enemies: CurseFxEnemy[],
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
      !(this.scene.anims?.exists(PVFX_ANIM.shadowBoltImpactLoop) ?? false)
    ) {
      return;
    }

    const cursedNow = new Set<string>();
    const posById = new Map<string, { x: number; y: number }>();

    for (const e of enemies) {
      if (!e.sprite.active) continue;
      const pos = { x: e.sprite.x, y: e.sprite.y };
      posById.set(e.id, pos);
      if (!status.isCursed(e.id)) {
        this.clearCurseTint(e, status);
        continue;
      }
      cursedNow.add(e.id);
      this.applyCurseLook(e, pos, status, registerWorldDraw);
    }

    for (const [id, entry] of this.entries) {
      if (!cursedNow.has(id)) {
        entry.shadowLoop.destroy();
        entry.shadowBurst.destroy();
        this.entries.delete(id);
      }
    }

    for (const [id, entry] of this.entries) {
      const pos = posById.get(id)!;
      const actor = worldDisplayPx(1, this.scene.registry);
      entry.shadowLoop.setPosition(pos.x, pos.y + 4 * actor);
      entry.shadowBurst.setPosition(pos.x, pos.y - 6 * actor);
    }
  }

  /** An enemy that is no longer cursed loses the tint, unless stun owns it. */
  private clearCurseTint(e: CurseFxEnemy, status: EnemySpellStatusMap): void {
    const entry = this.entries.get(e.id);
    if (entry?.tinted && !status.isStunned(e.id)) {
      e.sprite.clearTint();
    }
  }

  /** Tint a cursed enemy and make sure its shadow layers exist. */
  private applyCurseLook(
    e: CurseFxEnemy,
    pos: { x: number; y: number },
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (!status.isStunned(e.id)) {
      e.sprite.setTint(CURSE_ENEMY_TINT);
    }
    if (!this.entries.has(e.id)) {
      this.spawnFx(e.id, pos, registerWorldDraw);
    }
    this.entries.get(e.id)!.tinted = true;
  }

  private spawnFx(
    enemyId: string,
    pos: { x: number; y: number },
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const shadowLoop = this.scene.add
      .sprite(
        pos.x,
        pos.y + 4 * worldDisplayPx(1, this.scene.registry),
        PVFX_TEXTURE.shadowCast,
      )
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(SHADOW_LOOP_ALPHA)
      .setOrigin(0.5, 0.55)
      .setDisplaySize(
        worldDisplayPx(SHADOW_LOOP_DISPLAY, this.scene.registry),
        worldDisplayPx(SHADOW_LOOP_DISPLAY, this.scene.registry),
      )
      .play(PVFX_ANIM.shadowCastLoop);
    registerWorldDraw?.(shadowLoop);

    const shadowBurst = this.scene.add
      .sprite(
        pos.x,
        pos.y - 6 * worldDisplayPx(1, this.scene.registry),
        PVFX_TEXTURE.shadowBoltImpact,
      )
      .setDepth(DEPTH + 0.1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(IMPACT_TINT)
      .setAlpha(IMPACT_ALPHA)
      .setOrigin(0.5, 0.5)
      .setDisplaySize(
        worldDisplayPx(IMPACT_DISPLAY_W, this.scene.registry),
        worldDisplayPx(IMPACT_DISPLAY_H, this.scene.registry),
      )
      .play(PVFX_ANIM.shadowBoltImpactLoop);
    registerWorldDraw?.(shadowBurst);

    this.entries.set(enemyId, {
      shadowLoop,
      shadowBurst,
      tinted: true,
    });
  }
}
