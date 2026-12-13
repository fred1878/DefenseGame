import type Phaser from "phaser";
import {
  defenseFieldTiles,
  defenseGroundTileStep,
  defenseHalfWidth,
  defenseTileCenter,
} from "../../config/defense";
import { worldUnit } from "../../config/worldScale";
import {
  type PlacementError,
  placementErrorText,
} from "../../structures/placement";
import { structureWorldRect } from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  levelStats,
  type StructureTypeId,
} from "../../structures/structureTypes";
import { themeInt } from "../../ui/theme/dgTheme";
import {
  type OverlayTile,
  overlayTiles,
  paintOverlayTile,
  strokeBlockedRegions,
} from "./fortifyOverlay";

/** Buildable band, forbidden ground, selection, turret reach. */
const BAND_FREE = themeInt("statePositive");
const BAND_BLOCKED = themeInt("stateNegative");
const SELECT_COLOR = themeInt("accentGoldBright");
const RANGE_COLOR = themeInt("schoolFrost");
const BLAST_COLOR = themeInt("accentGold");

type TileRef = { tileX: number; tileY: number };
type Corner = (tileX: number, tileY: number) => { left: number; top: number };
type Box = { w: number; h: number };

/** Everything the field overlay reads from the editor (keeps it scene-free). */
export type FieldOverlayInput = {
  registry: Phaser.Data.DataManager;
  /** Empty-layout verdict per tile (band, rocks, hero clearing). */
  terrain: readonly (PlacementError | null)[];
  /** Verdict for what is being placed, or null when nothing is. */
  placing: readonly (PlacementError | null)[] | null;
  band: { rowMin: number; rowMax: number };
  occupied: (tileX: number, tileY: number) => boolean;
  selected: { typeId: StructureTypeId; tileX: number; tileY: number } | null;
};

/** What the placement ghost shows: where it is, its size, and the refusal. */
export type GhostPaint = {
  registry: Phaser.Data.DataManager;
  tile: TileRef | null;
  size: Box | null;
  problem: PlacementError | null;
  zoom: number;
};

/** What turret reach is drawn for: a selected turret, or the armed type. */
export type RangePaint = {
  registry: Phaser.Data.DataManager;
  typeId: StructureTypeId | null;
  level: number;
  tile: TileRef | null;
};

/**
 * Repaint the whole field overlay: tile fills, forbidden-region outlines, the
 * band grid, the selection box, turret reach and the placement ghost.
 * Returns the overlay kind of every tile (e2e reads it).
 */
export function paintFieldOverlay(
  g: Phaser.GameObjects.Graphics,
  p: FieldOverlayInput,
): OverlayTile[] {
  const step = defenseGroundTileStep(p.registry);
  const { cols, rows } = defenseFieldTiles();
  const tiles = overlayTiles(p.terrain, p.placing, (i) =>
    p.occupied(i % cols, Math.floor(i / cols)),
  );
  const corner: Corner = (tileX, tileY) => {
    const c = defenseTileCenter(tileX, tileY, p.registry);
    return { left: c.x - step / 2, top: c.y - step / 2 };
  };
  g.clear();
  paintTiles(g, tiles, {
    cols,
    rows,
    step,
    corner,
    armed: p.placing !== null,
  });
  // One outline per forbidden region (rock halo, hero clearing).
  strokeBlockedRegions(g, tiles, cols, BAND_BLOCKED, corner, step);
  paintBandGrid(g, p.band, p.registry, step);
  if (p.selected) strokeSelection(g, p.selected, p.registry);
  return tiles;
}

/** Fill every tile for its overlay kind. */
function paintTiles(
  g: Phaser.GameObjects.Graphics,
  tiles: readonly OverlayTile[],
  p: {
    cols: number;
    rows: number;
    step: number;
    corner: Corner;
    armed: boolean;
  },
): void {
  for (let ty = 0; ty < p.rows; ty++) {
    for (let tx = 0; tx < p.cols; tx++) {
      const { left, top } = p.corner(tx, ty);
      paintOverlayTile(g, tiles[ty * p.cols + tx]!, left, top, p.step, {
        free: BAND_FREE,
        blocked: BAND_BLOCKED,
        armed: p.armed,
      });
    }
  }
}

/** Grid lines over the build band only, so the band edge reads clearly. */
function paintBandGrid(
  g: Phaser.GameObjects.Graphics,
  band: { rowMin: number; rowMax: number },
  registry: Phaser.Data.DataManager,
  step: number,
): void {
  const cols = defenseFieldTiles().cols;
  g.lineStyle(1, 0xffffff, 0.12);
  for (let ty = band.rowMin; ty <= band.rowMax + 1; ty++) {
    const y = defenseTileCenter(0, ty, registry).y - step / 2;
    g.lineBetween(
      -defenseHalfWidth(registry),
      y,
      defenseHalfWidth(registry),
      y,
    );
  }
  for (let tx = 0; tx <= cols; tx++) {
    const x = defenseTileCenter(tx, 0, registry).x - step / 2;
    const top = defenseTileCenter(0, band.rowMin, registry).y - step / 2;
    const bottom = defenseTileCenter(0, band.rowMax + 1, registry).y - step / 2;
    g.lineBetween(x, top, x, bottom);
  }
}

/** Gold box around the selected structure. */
function strokeSelection(
  g: Phaser.GameObjects.Graphics,
  sel: { typeId: StructureTypeId; tileX: number; tileY: number },
  registry: Phaser.Data.DataManager,
): void {
  const r = structureWorldRect(
    getStructuresConfig(),
    sel.typeId,
    sel.tileX,
    sel.tileY,
    registry,
  );
  g.lineStyle(3, SELECT_COLOR, 0.95);
  g.strokeRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h);
}

/**
 * The armed (or moving) footprint at the ghost tile: green when a tap would
 * build there, red with the refusal reason above it otherwise.
 */
export function paintGhost(
  g: Phaser.GameObjects.Graphics,
  label: Phaser.GameObjects.Text | null,
  p: GhostPaint,
): void {
  const size = p.size;
  const t = p.tile;
  const { cols, rows } = defenseFieldTiles();
  const inField =
    t && t.tileX >= 0 && t.tileY >= 0 && t.tileX < cols && t.tileY < rows;
  if (!size || !t || !inField) {
    label?.setVisible(false);
    return;
  }
  const reg = p.registry;
  const step = defenseGroundTileStep(reg);
  const c = defenseTileCenter(t.tileX, t.tileY, reg);
  const left = c.x - step / 2;
  const top = c.y - step / 2;
  const w = step * size.w;
  const h = step * size.h;
  const problem = p.problem;
  const color = problem ? BAND_BLOCKED : BAND_FREE;
  g.fillStyle(color, problem ? 0.4 : 0.3);
  g.fillRect(left, top, w, h);
  g.lineStyle(3, color, 0.95);
  g.strokeRect(left, top, w, h);
  if (!label || !problem) {
    label?.setVisible(false);
    return;
  }
  label
    .setText(placementErrorText(problem))
    .setPosition(left + w / 2, top - 10)
    .setVisible(true);
  // Dark plate behind the reason (drawn here: Text backgrounds misfit the pixel font).
  const b = label.getBounds();
  const padX = 10 / p.zoom;
  const padY = 5 / p.zoom;
  g.fillStyle(0x140a0a, 0.9);
  g.fillRect(b.x - padX, b.y - padY, b.width + 2 * padX, b.height + 2 * padY);
  g.lineStyle(2, BAND_BLOCKED, 0.95);
  g.strokeRect(b.x - padX, b.y - padY, b.width + 2 * padX, b.height + 2 * padY);
}

/**
 * Turret reach: the filled circle, its minimum-range ring when it has one, and
 * the burst ring of a catapult stone. The stone lands anywhere in the reach, so
 * the burst draws half way up the reachable band as a size read against it.
 */
export function paintRangePreview(
  g: Phaser.GameObjects.Graphics,
  p: RangePaint,
): void {
  const typeId = p.typeId;
  const tile = p.tile;
  if (!typeId || !tile) return;
  const cfg = getStructuresConfig();
  const stats = levelStats(cfg.types[typeId], p.level);
  if (!stats.rangeWu) return;
  const { x, y } = structureWorldRect(
    cfg,
    typeId,
    tile.tileX,
    tile.tileY,
    p.registry,
  );
  const range = worldUnit(stats.rangeWu, p.registry);
  g.fillStyle(RANGE_COLOR, 0.08);
  g.fillCircle(x, y, range);
  g.lineStyle(2, RANGE_COLOR, 0.7);
  g.strokeCircle(x, y, range);
  if (stats.minRangeWu) {
    g.lineStyle(2, RANGE_COLOR, 0.45);
    g.strokeCircle(x, y, worldUnit(stats.minRangeWu, p.registry));
  }
  if (stats.radiusWu) {
    // The stone lands anywhere in the reach, so the burst is a size read: it
    // draws at mid-reach towards the wall, where the reach is wide enough to
    // show it clear of the sprite.
    const mid = (worldUnit(stats.minRangeWu ?? 0, p.registry) + range) / 2;
    g.lineStyle(2, BLAST_COLOR, 0.6);
    g.strokeCircle(x, y - mid, worldUnit(stats.radiusWu, p.registry));
  }
}
