import type Phaser from "phaser";
import {
  SCORCHED_GROUND_EMBER_FPS,
  SCORCHED_GROUND_EMBER_FRAMES,
  SCORCHED_GROUND_EMBER_KEY,
  scorchedCellKey,
  scorchedGroundEmberPlacement,
  scorchedGroundTilePlacement,
  type ScorchedGroundTileEdge,
} from "../../content/scorchedGroundAssets";

/** Scorched tiles sit above map ground art (-8) and below wall-band markers. */
export const SCORCHED_GROUND_DEPTH = -7;

export type ScorchedGroundSpritesInput = {
  scene: Phaser.Scene;
  /** Field width in tiles. */
  cols: number;
  /** Field row indices in front of the wall foot. */
  scorchedRows: readonly number[];
  /** Cells with road art under them; the rest are grass/floor. */
  roadCells: ReadonlySet<string>;
  /** Top-left corner of field tile (0, 0) in world px. */
  originX: number;
  originY: number;
  /** World px per 64×64 tile cell. */
  step: number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

type Ember = { sprite: Phaser.GameObjects.Sprite; phase: number };

/**
 * Scorched Ground tiles on the rows in front of the wall foot, plus the 4 fps
 * ember overlay on top of every scorched cell. Tiles are chosen by the ground
 * under them: floor tiles on grass, road tiles on road. The outer rows use the
 * fringed edge tiles so the strip blends into the normal map, and inner cells
 * rotate and mirror so the tiles do not read as a grid. Visual only; placement
 * and pathfinding do not change.
 */
export class ScorchedGroundSprites {
  private readonly tiles: Phaser.GameObjects.Image[] = [];
  private readonly embers: Ember[] = [];
  private frame = 0;
  private elapsedMs = 0;
  private broken = false;

  constructor(input: ScorchedGroundSpritesInput) {
    const topRow = Math.min(...input.scorchedRows);
    const bottomRow = Math.max(...input.scorchedRows);
    let index = 0;
    for (const row of input.scorchedRows) {
      for (let col = 0; col < input.cols; col++) {
        const edge: ScorchedGroundTileEdge =
          row === topRow ? "top" : row === bottomRow ? "bottom" : "none";
        this.addCell(input, col, row, edge, index);
        index += 1;
      }
    }
  }

  private addCell(
    input: ScorchedGroundSpritesInput,
    col: number,
    row: number,
    edge: ScorchedGroundTileEdge,
    index: number,
  ): void {
    const { scene, roadCells, originX, originY, step } = input;
    const x = originX + (col + 0.5) * step;
    const y = originY + (row + 0.5) * step;
    const road = roadCells.has(scorchedCellKey(col, row));
    const placement = scorchedGroundTilePlacement(col, row, road, edge);
    const tile = scene.add
      .image(x, y, placement.key)
      .setOrigin(0.5)
      .setDisplaySize(step, step)
      .setDepth(SCORCHED_GROUND_DEPTH)
      .setName(`scorchedGroundTile_${index}`);
    if (placement.angle !== 0) tile.setAngle(placement.angle);
    if (placement.flipX) tile.setFlipX(true);
    if (placement.flipY) tile.setFlipY(true);
    input.registerWorldDraw(tile);
    this.tiles.push(tile);

    const emberPlacement = scorchedGroundEmberPlacement(col, row);
    const ember = scene.add
      .sprite(x, y, SCORCHED_GROUND_EMBER_KEY, emberPlacement.phase)
      .setOrigin(0.5)
      .setDisplaySize(step, step)
      .setDepth(SCORCHED_GROUND_DEPTH)
      .setName(`scorchedGroundEmber_${index}`);
    if (emberPlacement.quarterTurns > 0) {
      ember.setAngle(emberPlacement.quarterTurns * 90);
    }
    if (emberPlacement.flipX) ember.setFlipX(true);
    if (emberPlacement.flipY) ember.setFlipY(true);
    input.registerWorldDraw(ember);
    this.embers.push({ sprite: ember, phase: emberPlacement.phase });
  }

  /**
   * Dim the scorched tiles and stop the embers while the wall is down; clear
   * the tint and restart the ember loop when the wall is back.
   */
  setBroken(broken: boolean): void {
    if (broken === this.broken) return;
    this.broken = broken;
    for (const tile of this.tiles) {
      if (broken) tile.setTint(0x6b6b6b);
      else tile.clearTint();
    }
    for (const ember of this.embers) {
      ember.sprite.setVisible(!broken);
      if (!broken) {
        ember.sprite.setFrame(
          (this.frame + ember.phase) % SCORCHED_GROUND_EMBER_FRAMES,
        );
      }
    }
  }

  /** Advance the ember overlay loop at 4 fps. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    if (dt === 0 || this.broken || this.embers.length === 0) return;
    this.elapsedMs += dt;
    const frameMs = 1000 / SCORCHED_GROUND_EMBER_FPS;
    let changed = false;
    while (this.elapsedMs >= frameMs) {
      this.elapsedMs -= frameMs;
      this.frame = (this.frame + 1) % SCORCHED_GROUND_EMBER_FRAMES;
      changed = true;
    }
    if (!changed) return;
    for (const ember of this.embers) {
      ember.sprite.setFrame(
        (this.frame + ember.phase) % SCORCHED_GROUND_EMBER_FRAMES,
      );
    }
  }
}
