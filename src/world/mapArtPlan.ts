import type {
  DefenseMapArtLayer,
  DefensePlaceLayer,
  DefenseScatterLayer,
  DefenseStripLayer,
} from "../config/defense";
import type { GroundTextureKey } from "../content/assets";

/**
 * Pure tile plan for a map's ordered art layers.
 *
 * The game draws from this plan and Config Studio's preview calls the same
 * rules (mirrored in `tools/config-editor/public/map-art-preview.js`, pinned by
 * `mapArtPreview.test.ts`), so the editor cannot show a field the game would
 * not draw.
 *
 * Coordinates are in field tiles, top-left based. Scatter and strip tiles use
 * whole tile steps; a strip's `x`/`y` may be fractional so an even-width lane
 * can sit centred between two tile columns (the night road does).
 */

export type PlannedArtTile = {
  x: number;
  y: number;
  textureKey: GroundTextureKey;
  angle: number;
  flipX: boolean;
  flipY: boolean;
  /** Index of the source layer. */
  layer: number;
  role: "scatter" | "strip" | "edge" | "place";
};

export type PlannedArtOverlay = {
  textureKey: GroundTextureKey;
  /** Centre in field tiles. */
  cx: number;
  cy: number;
  /** Unrotated texture extents, in tiles. */
  widthTiles: number;
  heightTiles: number;
  angle: number;
  layer: number;
};

export type PlannedArtFeature =
  | { kind: "tile"; tile: PlannedArtTile }
  | { kind: "overlay"; overlay: PlannedArtOverlay };

export type MapArtPlan = {
  /** Scatter layers, drawn under decor. */
  ground: PlannedArtTile[];
  /** Strip/place layers and their overlays, drawn above decor, in layer order. */
  features: PlannedArtFeature[];
};

export type MapArtPlanInput = {
  layers: readonly DefenseMapArtLayer[];
  cols: number;
  rows: number;
  /** Drop keys the scene has not loaded; defaults to keeping every key. */
  textureExists?: (key: GroundTextureKey) => boolean;
};

/** Stable per-tile hash for a scatter layer (field coordinates). */
export function floorTileHash(tx: number, ty: number): number {
  let hash = (tx * 374761393 + ty * 668265263) >>> 0;
  hash = (hash ^ (hash >>> 13)) * 1274126177;
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Stable per-tile hash for a strip (position inside that strip). */
export function stripTileHash(tx: number, ty: number): number {
  let hash = (tx * 2246822519 + ty * 3266489917) >>> 0;
  hash = (hash ^ (hash >>> 15)) * 2654435761;
  return (hash ^ (hash >>> 13)) >>> 0;
}

const keyOf = (x: number, y: number): string =>
  `${x.toFixed(2)},${y.toFixed(2)}`;

const inside = (x: number, y: number, cols: number, rows: number): boolean =>
  x >= 0 && y >= 0 && x < cols && y < rows;

function planScatter(
  layer: DefenseScatterLayer,
  index: number,
  keys: GroundTextureKey[],
  cols: number,
  rows: number,
): PlannedArtTile[] {
  const out: PlannedArtTile[] = [];
  if (keys.length === 0) return out;
  const startX = layer.area.x;
  const startY = layer.area.y;
  const endX = startX + layer.area.w;
  const endY = startY + layer.area.h;
  for (let ty = startY; ty < endY; ty++) {
    for (let tx = startX; tx < endX; tx++) {
      if (!inside(tx, ty, cols, rows)) continue;
      const hash = floorTileHash(tx, ty);
      out.push({
        x: tx,
        y: ty,
        textureKey: keys[hash % keys.length]!,
        // Same rotation rule as the original floor builder.
        angle: keys.length > 1 ? ((hash >>> 8) & 3) * 90 : 0,
        flipX: false,
        flipY: false,
        layer: index,
        role: "scatter",
      });
    }
  }
  return out;
}

type StripCell = { x: number; y: number; across: number; along: number };

function stripCells(layer: DefenseStripLayer): StripCell[] {
  const cells: StripCell[] = [];
  for (let along = 0; along < layer.lengthTiles; along++) {
    for (let across = 0; across < layer.widthTiles; across++) {
      const x = layer.axis === "v" ? layer.x + across : layer.x + along;
      const y = layer.axis === "v" ? layer.y + along : layer.y + across;
      cells.push({ x, y, across, along });
    }
  }
  return cells;
}

/** Every cell a strip covers, for the junction check below. */
function stripCoverage(layers: readonly DefenseMapArtLayer[]): Set<string> {
  const covered = new Set<string>();
  for (const layer of layers) {
    if (layer.kind !== "strip") continue;
    for (const cell of stripCells(layer)) covered.add(keyOf(cell.x, cell.y));
  }
  return covered;
}

/**
 * One shoulder tile, or null when a joining strip covers the tile outside it.
 * A shoulder is authored for a vertical lane's left edge: grass on the left.
 * Rotating it 90°/270° moves that fringe to the top/bottom side; a vertical
 * right shoulder keeps its grass outside with flipX.
 */
function planStripEdge(
  layer: DefenseStripLayer,
  cell: StripCell,
  onLow: boolean,
  hash: number,
  edgeKeys: GroundTextureKey[],
  covered: Set<string>,
): { textureKey: GroundTextureKey; angle: number; flipX: boolean } | null {
  const outsideX = layer.axis === "v" ? cell.x + (onLow ? -1 : 1) : cell.x;
  const outsideY = layer.axis === "v" ? cell.y : cell.y + (onLow ? -1 : 1);
  if (covered.has(keyOf(outsideX, outsideY))) return null;
  return {
    textureKey: edgeKeys[hash % edgeKeys.length]!,
    angle: layer.axis === "v" ? 0 : onLow ? 90 : 270,
    flipX: layer.axis === "v" && cell.across === layer.widthTiles - 1,
  };
}

function planStripTracks(
  layer: DefenseStripLayer,
  index: number,
  tracksKey: GroundTextureKey | null,
): PlannedArtFeature | null {
  if (!tracksKey || layer.widthTiles < 3) return null;
  const vertical = layer.axis === "v";
  return {
    kind: "overlay",
    overlay: {
      textureKey: tracksKey,
      cx: layer.x + (vertical ? layer.widthTiles / 2 : layer.lengthTiles / 2),
      cy: layer.y + (vertical ? layer.lengthTiles / 2 : layer.widthTiles / 2),
      widthTiles: layer.widthTiles - 2,
      heightTiles: layer.lengthTiles,
      angle: vertical ? 0 : 90,
      layer: index,
    },
  };
}

function planStrip(
  layer: DefenseStripLayer,
  index: number,
  keys: GroundTextureKey[],
  edgeKeys: GroundTextureKey[],
  tracksKey: GroundTextureKey | null,
  covered: Set<string>,
  cols: number,
  rows: number,
): PlannedArtFeature[] {
  const out: PlannedArtFeature[] = [];
  if (keys.length === 0) return out;
  const useEdges = layer.widthTiles >= 3 && edgeKeys.length > 0;
  for (const cell of stripCells(layer)) {
    if (!inside(cell.x, cell.y, cols, rows)) continue;
    const hash = stripTileHash(cell.across, cell.along);
    const onLow = cell.across === 0;
    const onHigh = cell.across === layer.widthTiles - 1;
    const edge =
      useEdges && (onLow || onHigh)
        ? planStripEdge(layer, cell, onLow, hash, edgeKeys, covered)
        : null;
    out.push({
      kind: "tile",
      tile: edge
        ? {
            x: cell.x,
            y: cell.y,
            ...edge,
            flipY: (hash & 32) !== 0,
            layer: index,
            role: "edge",
          }
        : {
            x: cell.x,
            y: cell.y,
            textureKey: keys[hash % keys.length]!,
            angle: 0,
            flipX: (hash & 16) !== 0,
            flipY: (hash & 32) !== 0,
            layer: index,
            role: "strip",
          },
    });
  }
  const tracks = planStripTracks(layer, index, tracksKey);
  if (tracks) out.push(tracks);
  return out;
}

function planPlace(
  layer: DefensePlaceLayer,
  index: number,
  exists: (key: GroundTextureKey) => boolean,
  cols: number,
  rows: number,
): PlannedArtFeature[] {
  const out: PlannedArtFeature[] = [];
  for (const tile of layer.tiles) {
    if (!exists(tile.textureKey)) continue;
    if (!inside(tile.x, tile.y, cols, rows)) continue;
    out.push({
      kind: "tile",
      tile: {
        x: tile.x,
        y: tile.y,
        textureKey: tile.textureKey,
        angle: tile.angle ?? 0,
        flipX: tile.flipX ?? false,
        flipY: tile.flipY ?? false,
        layer: index,
        role: "place",
      },
    });
  }
  return out;
}

export function planMapArt(input: MapArtPlanInput): MapArtPlan {
  const exists = input.textureExists ?? (() => true);
  const ground: PlannedArtTile[] = [];
  const features: PlannedArtFeature[] = [];
  const covered = stripCoverage(input.layers);

  input.layers.forEach((layer, index) => {
    switch (layer.kind) {
      case "scatter":
        ground.push(
          ...planScatter(
            layer,
            index,
            layer.textureKeys.filter(exists),
            input.cols,
            input.rows,
          ),
        );
        break;
      case "strip": {
        const tracks = layer.tracksTextureKey ?? null;
        features.push(
          ...planStrip(
            layer,
            index,
            layer.textureKeys.filter(exists),
            (layer.edgeTextureKeys ?? []).filter(exists),
            tracks && exists(tracks) ? tracks : null,
            covered,
            input.cols,
            input.rows,
          ),
        );
        break;
      }
      case "place":
        features.push(
          ...planPlace(layer, index, exists, input.cols, input.rows),
        );
        break;
    }
  });

  return { ground, features };
}
