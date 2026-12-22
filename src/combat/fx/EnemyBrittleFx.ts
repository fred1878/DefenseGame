import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  pvfxPackLoaded,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx - 0.2;

/** Pale ice-crack read on enemy body while Brittle is active. */
export const BRITTLE_ENEMY_TINT = 0x88c8e8;

const SHELL_DISPLAY = 68;
const SHELL_ALPHA = 0.78;

type BrittleFxEnemy = {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
};

type BrittleFxEntry = {
  shell: Phaser.GameObjects.Sprite;
  tinted: boolean;
};

/**
 * While an enemy is Brittle: light ice tint plus a scaled-down frost-armor PVFX loop.
 */
export class EnemyBrittleFxController {
  private readonly entries = new Map<string, BrittleFxEntry>();

  constructor(private readonly scene: Phaser.Scene) {}

  reset(): void {
    for (const entry of this.entries.values()) entry.shell.destroy();
    this.entries.clear();
  }

  tick(
    enemies: BrittleFxEnemy[],
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (!pvfxPackLoaded(this.scene)) {
      this.reset();
      return;
    }
    registerCombatPvfxAnimations(this.scene);
    if (!(this.scene.anims?.exists(PVFX_ANIM.frostArmorLoop) ?? false)) {
      return;
    }

    const brittleNow = new Set<string>();
    const posById = new Map<string, { x: number; y: number }>();

    for (const e of enemies) {
      if (!e.sprite.active) continue;
      const pos = { x: e.sprite.x, y: e.sprite.y };
      posById.set(e.id, pos);
      if (!status.isBrittle(e.id)) {
        this.clearBrittleTint(e, status);
        continue;
      }
      brittleNow.add(e.id);
      this.applyBrittleLook(e, pos, status, registerWorldDraw);
    }

    for (const [id, entry] of this.entries) {
      if (!brittleNow.has(id)) {
        entry.shell.destroy();
        this.entries.delete(id);
      }
    }

    for (const [id, entry] of this.entries) {
      const pos = posById.get(id)!;
      entry.shell.setPosition(pos.x, pos.y + 2);
    }
  }

  /** Drop Brittle tint unless stun or Curse owns the body read. */
  private clearBrittleTint(
    e: BrittleFxEnemy,
    status: EnemySpellStatusMap,
  ): void {
    const entry = this.entries.get(e.id);
    if (entry?.tinted && !status.isStunned(e.id) && !status.isCursed(e.id)) {
      e.sprite.clearTint();
    }
  }

  private applyBrittleLook(
    e: BrittleFxEnemy,
    pos: { x: number; y: number },
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (!status.isStunned(e.id) && !status.isCursed(e.id)) {
      e.sprite.setTint(BRITTLE_ENEMY_TINT);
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
    const shell = this.scene.add
      .sprite(pos.x, pos.y + 2, PVFX_TEXTURE.frostArmor)
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(SHELL_ALPHA)
      .setOrigin(0.5, 0.55)
      .setDisplaySize(SHELL_DISPLAY, SHELL_DISPLAY)
      .play(PVFX_ANIM.frostArmorLoop);
    registerWorldDraw?.(shell);
    this.entries.set(enemyId, { shell, tinted: true });
  }
}
