import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { fxTextureGuard } from "../../content/fxGuard";
import { worldDisplayPx } from "../../config/worldScale";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;
/** Strong ice-blue stun tint (deep freeze). */
export const DEEP_FREEZE_STUN_TINT = 0x66b8ff;

type StunFxEntry = {
  sprite: Phaser.GameObjects.Sprite;
  mode: "loop" | "release";
  tinted: boolean;
};

/**
 * Display size of the ice-shatter stun FX, in world px. Larger than the 64 px
 * enemy body so the shatter reads clearly at defense zoom.
 */
const STUN_FX_DISPLAY_W = 120;
const STUN_FX_DISPLAY_H = 76;

type EnemyFrame = {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
};

/** Ice-shatter PVFX loop (first 3 frames) + release on stun end. */
export class EnemyIceStunFxController {
  private readonly entries = new Map<string, StunFxEntry>();
  private prevStunned = new Set<string>();

  constructor(private readonly scene: Phaser.Scene) {}

  reset(): void {
    for (const entry of this.entries.values()) entry.sprite.destroy();
    this.entries.clear();
    this.prevStunned.clear();
  }

  tick(
    enemies: EnemyFrame[],
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (
      !fxTextureGuard(this.scene, [PVFX_TEXTURE.iceShatter], "EnemyIceStunFx")
    ) {
      this.reset();
      return;
    }
    registerCombatPvfxAnimations(this.scene);
    const { stunnedNow, posById } = this.scanEnemies(enemies, status);
    this.spawnNewStuns(stunnedNow, posById, registerWorldDraw);
    this.playEndedStuns(stunnedNow, posById, registerWorldDraw);
    this.prevStunned = stunnedNow;
    this.syncEntryPositions(posById);
  }

  private scanEnemies(enemies: EnemyFrame[], status: EnemySpellStatusMap) {
    const stunnedNow = new Set<string>();
    const posById = new Map<string, { x: number; y: number }>();
    for (const e of enemies) {
      if (!e.sprite.active) continue;
      posById.set(e.id, { x: e.sprite.x, y: e.sprite.y });
      const stunned = status.isStunned(e.id);
      if (stunned) {
        stunnedNow.add(e.id);
        if (!this.entries.has(e.id)) {
          e.sprite.setTint(DEEP_FREEZE_STUN_TINT);
        }
      } else if (this.entries.get(e.id)?.tinted) {
        e.sprite.clearTint();
      }
    }
    return { stunnedNow, posById };
  }

  private spawnNewStuns(
    stunnedNow: Set<string>,
    posById: Map<string, { x: number; y: number }>,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    for (const id of stunnedNow) {
      if (!this.prevStunned.has(id) && !this.entries.has(id)) {
        this.spawnLoop(id, posById.get(id)!, registerWorldDraw);
      }
    }
  }

  private playEndedStuns(
    stunnedNow: Set<string>,
    posById: Map<string, { x: number; y: number }>,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    for (const id of this.prevStunned) {
      if (stunnedNow.has(id)) continue;
      const entry = this.entries.get(id);
      if (entry?.mode === "loop") {
        this.playRelease(id, posById.get(id), registerWorldDraw);
      }
    }
  }

  private syncEntryPositions(
    posById: Map<string, { x: number; y: number }>,
  ): void {
    for (const [id, entry] of this.entries) {
      const pos = posById.get(id);
      if (!pos) continue;
      entry.sprite.setPosition(pos.x, pos.y);
    }
  }

  private spawnLoop(
    enemyId: string,
    pos: { x: number; y: number },
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (!(this.scene.anims?.exists(PVFX_ANIM.iceShatterStunLoop) ?? false))
      return;
    const sprite = this.scene.add
      .sprite(pos.x, pos.y, PVFX_TEXTURE.iceShatter)
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.9)
      .setDisplaySize(
        worldDisplayPx(STUN_FX_DISPLAY_W, this.scene.registry),
        worldDisplayPx(STUN_FX_DISPLAY_H, this.scene.registry),
      )
      .play(PVFX_ANIM.iceShatterStunLoop);
    registerWorldDraw?.(sprite);
    this.entries.set(enemyId, { sprite, mode: "loop", tinted: true });
  }

  private playRelease(
    enemyId: string,
    pos: { x: number; y: number } | undefined,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const entry = this.entries.get(enemyId)!;
    const { x, y } = pos ?? { x: entry.sprite.x, y: entry.sprite.y };
    entry.sprite.destroy();
    if (!(this.scene.anims?.exists(PVFX_ANIM.iceShatterRelease) ?? false)) {
      this.entries.delete(enemyId);
      return;
    }
    const sprite = this.scene.add
      .sprite(x, y, PVFX_TEXTURE.iceShatter)
      .setDepth(DEPTH)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.9)
      .setDisplaySize(
        worldDisplayPx(STUN_FX_DISPLAY_W, this.scene.registry),
        worldDisplayPx(STUN_FX_DISPLAY_H, this.scene.registry),
      )
      .play(PVFX_ANIM.iceShatterRelease);
    registerWorldDraw?.(sprite);
    this.entries.set(enemyId, { sprite, mode: "release", tinted: false });
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      const current = this.entries.get(enemyId);
      if (current?.sprite === sprite) this.entries.delete(enemyId);
      sprite.destroy();
    });
  }
}
