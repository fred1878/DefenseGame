import type Phaser from "phaser";
import { PALETTE } from "../ui/theme/uiPalette";
import type { DefenseObstacleRect } from "../config";
import type { EnemyInstance } from "../entities/Enemy";
import type { EnemyTargetKind } from "../ai/brainShared";
import type { NavGrid } from "../pathfinding/grid";

const PATH_COLOR = PALETTE.sky400;
const WALL_TARGET = PALETTE.orange500;
const PLAYER_TARGET = 0x22c55e;
/** The structure an enemy has decided to bash. */
const BREACH_TARGET = 0xef4444;
const BLOCKED_CELL_FILL = 0x334155;
const BLOCKED_CELL_LINE = 0x64748b;
const OBSTACLE_RECT_LINE = PALETTE.sky400;
/** A wraith's held enemy: the line it is fighting along. */
const WRAITH_HOLD = 0xc084fc;

/** One wraith body and the enemy it holds, in world px. */
export type AllyHoldLine = {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
};

export class PathDebugDraw {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(28);
  }

  clear(): void {
    this.g.clear();
  }

  graphics(): Phaser.GameObjects.Graphics {
    return this.g;
  }

  destroy(): void {
    this.g.destroy();
  }

  /** Gameplay blocker rects; optional 16px nav cells at low alpha. */
  drawObstacleZones(grid: NavGrid, obstacles: DefenseObstacleRect[]): void {
    const { cellSize, cols, rows, minX, minY, blocked } = grid;
    this.g.fillStyle(BLOCKED_CELL_FILL, 0.18);
    this.g.lineStyle(1, BLOCKED_CELL_LINE, 0.22);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (blocked[row * cols + col] !== 1) continue;
        const x = minX + col * cellSize;
        const y = minY + row * cellSize;
        this.g.fillRect(x, y, cellSize, cellSize);
        this.g.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
      }
    }

    this.g.lineStyle(2, OBSTACLE_RECT_LINE, 0.85);
    for (const obs of obstacles) {
      const left = obs.x - obs.w / 2;
      const top = obs.y - obs.h / 2;
      this.g.strokeRect(left, top, obs.w, obs.h);
    }
  }

  /** A wraith's held target: a line from the body plus a ring on the enemy. */
  drawAllyHold(line: AllyHoldLine): void {
    this.g.lineStyle(2, WRAITH_HOLD, 0.9);
    this.g.lineBetween(line.x, line.y, line.targetX, line.targetY);
    this.g.strokeCircle(line.targetX, line.targetY, 8);
  }

  drawEnemy(
    enemy: EnemyInstance,
    targetKind: EnemyTargetKind,
    targetX: number,
    targetY: number,
    breachRect?: { x: number; y: number; w: number; h: number } | undefined,
  ): void {
    if (breachRect) {
      this.g.lineStyle(2, BREACH_TARGET, 0.9);
      this.g.strokeRect(
        breachRect.x - breachRect.w / 2,
        breachRect.y - breachRect.h / 2,
        breachRect.w,
        breachRect.h,
      );
      this.g.lineBetween(
        enemy.sprite.x,
        enemy.sprite.y,
        breachRect.x,
        breachRect.y,
      );
    }
    const path = enemy.nav.path;
    if (path.length > 0) {
      this.g.lineStyle(2, PATH_COLOR, 0.75);
      this.g.beginPath();
      this.g.moveTo(enemy.sprite.x, enemy.sprite.y);
      for (let i = enemy.nav.pathIndex; i < path.length; i++) {
        const pt = path[i]!;
        this.g.lineTo(pt.x, pt.y);
      }
      this.g.strokePath();
    }

    const color = targetKind === "wall" ? WALL_TARGET : PLAYER_TARGET;
    this.g.fillStyle(color, 0.9);
    this.g.fillCircle(targetX, targetY, 6);
    this.g.lineStyle(1.5, color, 0.5);
    this.g.strokeCircle(targetX, targetY, 10);
  }
}
