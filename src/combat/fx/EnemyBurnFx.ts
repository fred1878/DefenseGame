import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertBurnStatusFxReady,
  BURN_STATUS_FX_ANIM,
  BURN_STATUS_FX_TEXTURE,
} from "../../content/burnStatusFxAssets";
import type { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { worldDisplayPx } from "../../config/worldScale";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;

/** ~half of a typical grunt body width for flame orbit. */
const BURN_OFFSET_RADIUS_MIN_PX = 5;
const BURN_OFFSET_RADIUS_MAX_PX = 15;

/** Re-roll attachment points so flames do not sit in a fixed clump. */
const BURN_OFFSET_REROLL_MS = 950;
const BURN_OFFSET_REROLL_JITTER_MS = 350;

type BurnLayerSpec = {
  texture: string;
  anim: string;
  displayW: number;
  displayH: number;
  originX: number;
  originY: number;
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
    alpha: 0.88,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.ogaFlameD,
    anim: BURN_STATUS_FX_ANIM.ogaFlameD,
    displayW: 14,
    displayH: 20,
    originX: 0.5,
    originY: 1,
    alpha: 0.9,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.candle,
    anim: BURN_STATUS_FX_ANIM.candle,
    displayW: 14,
    displayH: 18,
    originX: 0.5,
    originY: 1,
    alpha: 0.75,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.motesEmber,
    anim: BURN_STATUS_FX_ANIM.motesEmber,
    displayW: 22,
    displayH: 22,
    originX: 0.5,
    originY: 0.65,
    alpha: 0.55,
  },
  {
    texture: BURN_STATUS_FX_TEXTURE.risingEmbers,
    anim: BURN_STATUS_FX_ANIM.risingEmbers,
    displayW: 20,
    displayH: 26,
    originX: 0.5,
    originY: 0.9,
    alpha: 0.5,
  },
];

type LayerOffset = { offsetX: number; offsetY: number };

type EnemyBurnEntry = {
  layers: Phaser.GameObjects.Sprite[];
  offsets: LayerOffset[];
  rerollGen: number;
  nextRerollAt: number;
};

function hashMix(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function layerOffsetFor(
  enemyId: string,
  layerIndex: number,
  rerollGen: number,
): LayerOffset {
  const h = hashMix(`${enemyId}:${layerIndex}:${rerollGen}`);
  const baseAngle = (layerIndex / BURN_LAYERS.length) * Math.PI * 2;
  const angleJitter = ((h & 0xffff) / 0xffff - 0.5) * 1.15;
  const angle = baseAngle + angleJitter;
  const t = ((h >>> 16) & 0xffff) / 0xffff;
  const radius =
    BURN_OFFSET_RADIUS_MIN_PX +
    t * (BURN_OFFSET_RADIUS_MAX_PX - BURN_OFFSET_RADIUS_MIN_PX);
  return {
    offsetX: Math.cos(angle) * radius,
    offsetY: Math.sin(angle) * radius * 0.55 - 3,
  };
}

function burnOffsetsForEnemy(
  enemyId: string,
  rerollGen: number,
): LayerOffset[] {
  return BURN_LAYERS.map((_, i) => layerOffsetFor(enemyId, i, rerollGen));
}

function nextRerollAtMs(
  now: number,
  enemyId: string,
  rerollGen: number,
): number {
  const jitter =
    (hashMix(`${enemyId}:reroll:${rerollGen}`) % BURN_OFFSET_REROLL_JITTER_MS) -
    BURN_OFFSET_REROLL_JITTER_MS / 2;
  return now + BURN_OFFSET_REROLL_MS + jitter;
}

function collectBurningEnemies(
  enemies: Array<{
    id: string;
    sprite: Phaser.Physics.Arcade.Sprite;
  }>,
  status: EnemySpellStatusMap,
): {
  burningNow: Set<string>;
  posById: Map<string, { x: number; y: number }>;
} {
  const burningNow = new Set<string>();
  const posById = new Map<string, { x: number; y: number }>();
  for (const e of enemies) {
    if (!e.sprite.active) continue;
    posById.set(e.id, { x: e.sprite.x, y: e.sprite.y });
    if (status.isBurning(e.id)) burningNow.add(e.id);
  }
  return { burningNow, posById };
}

function maybeRerollBurnOffsets(
  entry: EnemyBurnEntry,
  enemyId: string,
  now: number,
): void {
  if (now < entry.nextRerollAt) return;
  entry.rerollGen += 1;
  entry.offsets = burnOffsetsForEnemy(enemyId, entry.rerollGen);
  entry.nextRerollAt = nextRerollAtMs(now, enemyId, entry.rerollGen);
}

function syncBurnLayerPositions(
  scene: Phaser.Scene,
  entry: EnemyBurnEntry,
  pos: { x: number; y: number },
): void {
  const actor = worldDisplayPx(1, scene.registry);
  for (let i = 0; i < entry.layers.length; i++) {
    const off = entry.offsets[i]!;
    entry.layers[i]!.setPosition(
      pos.x + off.offsetX * actor,
      pos.y + off.offsetY * actor,
    );
  }
}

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
    const { burningNow, posById } = collectBurningEnemies(enemies, status);
    if (burningNow.size > 0) {
      assertBurnStatusFxReady(this.scene, "enemy burn FX");
    }
    const now = this.scene.time?.now ?? 0;
    this.syncBurnEntries(burningNow, posById, now, registerWorldDraw);
    this.followBurnEntries(posById, now);
  }

  private syncBurnEntries(
    burningNow: Set<string>,
    posById: Map<string, { x: number; y: number }>,
    now: number,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    for (const id of burningNow) {
      if (!this.prevBurning.has(id) && !this.entries.has(id)) {
        this.spawnLayers(id, posById.get(id)!, now, registerWorldDraw);
      }
    }
    for (const id of this.prevBurning) {
      if (!burningNow.has(id)) this.destroyEntry(id);
    }
    this.prevBurning = burningNow;
  }

  private followBurnEntries(
    posById: Map<string, { x: number; y: number }>,
    now: number,
  ): void {
    for (const [id, entry] of this.entries) {
      const pos = posById.get(id)!;
      maybeRerollBurnOffsets(entry, id, now);
      syncBurnLayerPositions(this.scene, entry, pos);
    }
  }

  private spawnLayers(
    enemyId: string,
    pos: { x: number; y: number },
    now: number,
    registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    const rerollGen = 0;
    const offsets = burnOffsetsForEnemy(enemyId, rerollGen);
    const layers: Phaser.GameObjects.Sprite[] = [];
    for (let i = 0; i < BURN_LAYERS.length; i++) {
      const spec = BURN_LAYERS[i]!;
      const off = offsets[i]!;
      const actor = worldDisplayPx(1, this.scene.registry);
      const sprite = this.scene.add
        .sprite(
          pos.x + off.offsetX * actor,
          pos.y + off.offsetY * actor,
          spec.texture,
        )
        .setDepth(DEPTH)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(spec.alpha)
        .setOrigin(spec.originX, spec.originY)
        .setDisplaySize(
          worldDisplayPx(spec.displayW, this.scene.registry),
          worldDisplayPx(spec.displayH, this.scene.registry),
        )
        .play(spec.anim);
      registerWorldDraw?.(sprite);
      layers.push(sprite);
    }
    this.entries.set(enemyId, {
      layers,
      offsets,
      rerollGen,
      nextRerollAt: nextRerollAtMs(now, enemyId, rerollGen),
    });
  }

  private destroyEntry(enemyId: string): void {
    const entry = this.entries.get(enemyId)!;
    for (const layer of entry.layers) layer.destroy();
    this.entries.delete(enemyId);
  }
}
