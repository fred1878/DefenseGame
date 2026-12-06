import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertBurnStatusFxReady,
  BURN_STATUS_FX_ANIM,
  BURN_STATUS_FX_TEXTURE,
} from "../../content/burnStatusFxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;

type BurnLayerSpec = {
  texture: string;
  anim: string;
  displayW: number;
  displayH: number;
  originX: number;
  originY: number;
  offsetX: number;
  offsetY: number;
  alpha: number;
};

const BURN_LAYERS: readonly BurnLayerSpec[] = [
  {
    texture: BURN_STATUS_FX_TEXTURE.ogaFire2,
    anim: BURN_STATUS_FX_ANIM.ogaFire2,
    displayW: 20,
    displayH: 20,
    originX: 0.5,
    originY: 1,
    offsetX: -10,
    offsetY: 6,
    alpha: 0.88,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.ogaFlameD,
    anim: BURN_STATUS_FX_ANIM.ogaFlameD,
    displayW: 14,
    displayH: 20,
    originX: 0.5,
    originY: 1,
    offsetX: 12,
    offsetY: 4,
    alpha: 0.9,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.candle,
    anim: BURN_STATUS_FX_ANIM.candle,
    displayW: 14,
    displayH: 18,
    originX: 0.5,
    originY: 1,
    offsetX: 0,
    offsetY: -6,
    alpha: 0.75,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.motesEmber,
    anim: BURN_STATUS_FX_ANIM.motesEmber,
    displayW: 22,
    displayH: 22,
    originX: 0.5,
    originY: 0.65,
    offsetX: -14,
    offsetY: -10,
    alpha: 0.55,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.risingEmbers,
    anim: BURN_STATUS_FX_ANIM.risingEmbers,
    displayW: 20,
    displayH: 26,
    originX: 0.5,
    originY: 0.9,
    offsetX: 16,
    offsetY: -8,
    alpha: 0.5,
  },
];

type EnemyBurnEntry = {
  layers: Phaser.GameObjects.Sprite[];
};

/** Small additive flame layers following burning enemies. */
export class EnemyBurnFxController {
  private readonly entries = new Map<string, EnemyBurnEntry>();
  private prevBurning = new Set<string>();

  constructor(private readonly scene: Phaser.Scene) {}

  reset(): void {
    for (const entry of this.entries.values()) {
      for (const layer of entry.layers) layer.destroy();
    }
    this.entries.clear();
    this.prevBurning.clear();
  }

  tick(
    enemies: Array<{
      id: string;
      sprite: Phaser.Physics.Arcade.Sprite;
    }>,
    status: EnemySpellStatusMap,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const burningNow = new Set<string>();
    const posById = new Map<string, { x: number; y: number }>();
    for (const e of enemies) {
      if (!e.sprite.active) continue;
      posById.set(e.id, { x: e.sprite.x, y: e.sprite.y });
      if (status.isBurning(e.id)) burningNow.add(e.id);
    }

    if (burningNow.size > 0) {
      assertBurnStatusFxReady(this.scene, "enemy burn FX");
    }

    for (const id of burningNow) {
      if (!this.prevBurning.has(id) && !this.entries.has(id)) {
        this.spawnLayers(id, posById.get(id)!, registerWorldDraw);
      }
    }

    for (const id of this.prevBurning) {
      if (!burningNow.has(id)) {
        this.destroyEntry(id);
      }
    }

    this.prevBurning = burningNow;

    for (const [id, entry] of this.entries) {
      const pos = posById.get(id);
      if (!pos) continue;
      for (let i = 0; i < entry.layers.length; i++) {
        const spec = BURN_LAYERS[i]!;
        const layer = entry.layers[i]!;
        layer.setPosition(pos.x + spec.offsetX, pos.y + spec.offsetY);
      }
    }
  }

  private spawnLayers(
    enemyId: string,
    pos: { x: number; y: number },
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const layers: Phaser.GameObjects.Sprite[] = [];
    for (const spec of BURN_LAYERS) {
      const sprite = this.scene.add
        .sprite(pos.x + spec.offsetX, pos.y + spec.offsetY, spec.texture)
        .setDepth(DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(spec.alpha)
        .setOrigin(spec.originX, spec.originY)
        .setDisplaySize(spec.displayW, spec.displayH)
        .play(spec.anim);
      registerWorldDraw?.(sprite);
      layers.push(sprite);
    }
    this.entries.set(enemyId, { layers });
  }

  private destroyEntry(enemyId: string): void {
    const entry = this.entries.get(enemyId);
    if (!entry) return;
    for (const layer of entry.layers) layer.destroy();
    this.entries.delete(enemyId);
  }
}
