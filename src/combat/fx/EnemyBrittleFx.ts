import type Phaser from "phaser";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";

/** Cool ice-blue body read while Brittle is active. */
export const BRITTLE_ENEMY_TINT = 0x5eb0f0;

type BrittleFxEnemy = {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
};

/** Brittle: apply a cool blue tint to the enemy sprite (no overlay PVFX). */
export class EnemyBrittleFxController {
  /** Enemy ids we tinted this frame cycle (for clean clear). */
  private readonly tinted = new Set<string>();

  constructor(_scene: Phaser.Scene) {}

  reset(): void {
    this.tinted.clear();
  }

  tick(
    enemies: BrittleFxEnemy[],
    status: EnemySpellStatusMap,
    _registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const brittleNow = new Set<string>();

    for (const e of enemies) {
      if (!e.sprite.active) continue;
      if (!status.isBrittle(e.id)) {
        this.clearBrittleTint(e, status);
        continue;
      }
      brittleNow.add(e.id);
      if (!status.isStunned(e.id) && !status.isCursed(e.id)) {
        e.sprite.setTint(BRITTLE_ENEMY_TINT);
        this.tinted.add(e.id);
      }
    }

    for (const id of this.tinted) {
      if (!brittleNow.has(id)) this.tinted.delete(id);
    }
  }

  private clearBrittleTint(
    e: BrittleFxEnemy,
    status: EnemySpellStatusMap,
  ): void {
    if (
      this.tinted.has(e.id) &&
      !status.isStunned(e.id) &&
      !status.isCursed(e.id)
    ) {
      e.sprite.clearTint();
    }
    this.tinted.delete(e.id);
  }
}
