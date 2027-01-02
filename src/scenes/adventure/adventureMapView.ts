import type Phaser from "phaser";
import { GAME } from "../../config";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { capitalisedIdLabel } from "../../core/idLabel";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiSmallLabelShadow, uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import {
  ADVENTURE_MAP_RECT as MAP,
  type AdventureMapLayout,
  adventureMapLayout,
} from "./adventureLayout";
import {
  ADVENTURE_TILE_SIZE,
  buildAdventureTrailGeometry,
  buildAdventureWangGrid,
  buildAdventureWangVertices,
  buildBuildingBlockGrid,
} from "./adventureWangGrid";
import { paintSmoothGround } from "./adventureGroundSmooth";
import {
  isCinderfordTileset,
  varyCinderfordCobbles,
} from "./cinderfordCobbles";
import {
  adventureGroundOrigin,
  adventureVergeMarginTiles,
  adventureWorldRect,
} from "./adventureWorld";
import {
  adventureDecorNames,
  adventureDecorPath,
  adventurePatchTilesetPath,
  adventureThemeName,
  adventureVergeExtraSprites,
  buildPatchVertices,
  edgeFrameDecor,
  expandPropSpriteVariants,
  propInstanceVariation,
  scatterAdventureDecor,
  scatterVergeDecor,
  vergeShadeColor,
  wangIndexFromVertices,
} from "./adventureDecor";

export type AdventureMapViewHandle = {
  playerHpText: Phaser.GameObjects.Text;
};

/** Top HUD rows, kept inside the Defense top band above its frame edge. */
export const ADVENTURE_TOP_HUD_Y = {
  title: 36,
  activity: 64,
  route: 84,
  hpRoute: 101,
  hp: 92,
  objective: 120,
  info: 142,
} as const;

/** Texture key for one map's scenic intro backdrop image (`artImage`). */
export function adventureMapArtKey(mapId: string): string {
  return `adv_art_${mapId.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** Shared texture key for a Wang tileset spritesheet path. */
export function adventureTilesetKey(tilesetPath: string): string {
  return `adv_ts_${tilesetPath.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** Shared texture key for a map-object prop image path. */
export function adventurePropKey(propPath: string): string {
  return `adv_prop_${propPath.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** All `[textureKey, assetPath]` pairs an adventure map needs preloaded. */
export function adventurePreloadEntries(
  map: AdventureMapDef,
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (map.artImage) out.push([adventureMapArtKey(map.id), map.artImage]);
  if (map.tileset) out.push([adventureTilesetKey(map.tileset), map.tileset]);
  const patch = adventurePatchTilesetPath(map.tileset);
  if (patch) out.push([adventureTilesetKey(patch), patch]);
  for (const name of adventureDecorNames(map.tileset)) {
    out.push([
      adventurePropKey(adventureDecorPath(name)),
      adventureDecorPath(name),
    ]);
  }
  for (const prop of expandPropSpriteVariants(map.propSprites)) {
    out.push([adventurePropKey(prop), prop]);
  }
  for (const lm of map.landmarks ?? []) {
    out.push([adventurePropKey(lm.sprite), lm.sprite]);
  }
  const verge = adventureVergeMarginTiles(adventureWorldRect(map));
  if (verge.padCols > 0 || verge.padRows > 0) {
    const seen = new Set(out.map((entry) => entry[0]));
    for (const sprite of adventureVergeExtraSprites(map.tileset)) {
      const key = adventurePropKey(sprite);
      if (!seen.has(key)) {
        seen.add(key);
        out.push([key, sprite]);
      }
    }
  }
  return out;
}

/** Baked CanvasTexture key for one map's tiled Wang ground. */
export function adventureBakedGroundKey(mapId: string): string {
  return `adv_ground_${mapId.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** Baked CanvasTexture key for one narrow/small map's non-playable verge. */
export function adventureBakedVergeKey(mapId: string): string {
  return `adv_verge_${mapId.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** Position of one spawn-zone label: beside the marker, away from the hero. */
export function zoneLabelPlacement(
  point: { x: number; y: number },
  heroX: number,
  labelWidth: number,
  bounds: { x: number; w: number } = MAP,
): { x: number; y: number; originX: number } {
  const gap = 72;
  const minX = bounds.x + 8;
  const maxX = bounds.x + bounds.w - 8;
  const preferRight = point.x >= heroX;
  if (preferRight && point.x + gap + labelWidth <= maxX) {
    return { x: point.x + gap, y: point.y, originX: 0 };
  }
  if (!preferRight && point.x - gap - labelWidth >= minX) {
    return { x: point.x - gap, y: point.y, originX: 1 };
  }
  return {
    x: Math.min(maxX - labelWidth, Math.max(minX, point.x - labelWidth / 2)),
    y: point.y + 46,
    originX: 0,
  };
}

/**
 * Clip map art to the rounded map rect. Phaser 4 geometry masks are
 * Canvas-only, so clip with a Mask filter under WebGL. The image focuses on the
 * context so the mask uses screen coordinates, like the map rect.
 */
export function maskAdventureMapArt(
  scene: Phaser.Scene,
  img: Phaser.GameObjects.Image,
): void {
  const maskG = scene.make.graphics({ x: 0, y: 0 }, false);
  maskG.fillStyle(0xffffff, 1).fillRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
  img.enableFilters();
  img.filtersFocusContext = true;
  const filters = img.filters;
  if (filters) filters.internal.addMask(maskG);
  else img.setMask(maskG.createGeometryMask());
}

function drawBakedGroundTiles(
  ctx: CanvasRenderingContext2D,
  grid: readonly (readonly number[])[],
  src: CanvasImageSource,
  patchSrc: CanvasImageSource | null,
  patchVerts: number[][] | null,
  hasBlocks: boolean,
): void {
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r]!;
    for (let c = 0; c < row.length; c++) {
      const rawFrame = row[c]!;
      const chosen = hasBlocks
        ? chooseBlockTile(rawFrame, src, patchSrc, c, r)
        : chooseGroundFrame(rawFrame, src, patchSrc, patchVerts, c, r);
      const sx = (chosen.frame % 4) * ADVENTURE_TILE_SIZE;
      const sy = Math.floor(chosen.frame / 4) * ADVENTURE_TILE_SIZE;
      ctx.drawImage(
        chosen.sheet,
        sx,
        sy,
        ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
        c * ADVENTURE_TILE_SIZE,
        r * ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
      );
    }
  }
}

function drawBakedVergeTiles(
  ctx: CanvasRenderingContext2D,
  totalCols: number,
  totalRows: number,
  src: CanvasImageSource,
  patchSrc: CanvasImageSource | null,
  hasBlocks: boolean,
): void {
  ctx.imageSmoothingEnabled = false;
  const vergeFrame = hasBlocks ? 15 : 0;
  const sx = (vergeFrame % 4) * ADVENTURE_TILE_SIZE;
  const sy = Math.floor(vergeFrame / 4) * ADVENTURE_TILE_SIZE;
  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const sheet = hasBlocks
        ? chooseBlockTile(15, src, patchSrc, c, r).sheet
        : src;
      ctx.drawImage(
        sheet,
        sx,
        sy,
        ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
        c * ADVENTURE_TILE_SIZE,
        r * ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
        ADVENTURE_TILE_SIZE,
      );
    }
  }
}

function chooseBlockTile(
  frame: number,
  src: CanvasImageSource,
  patchSrc: CanvasImageSource | null,
  col: number,
  row: number,
): { frame: number; sheet: CanvasImageSource } {
  if (
    frame === 15 &&
    patchSrc &&
    (Math.floor(col / 3) + Math.floor(row / 4)) % 2 === 1
  ) {
    return { frame: 15, sheet: patchSrc };
  }
  return { frame, sheet: src };
}

function chooseGroundFrame(
  trailFrame: number,
  src: CanvasImageSource,
  patchSrc: CanvasImageSource | null,
  patchVerts: number[][] | null,
  col: number,
  row: number,
): { frame: number; sheet: CanvasImageSource } {
  if (trailFrame !== 0 || !patchSrc || !patchVerts) {
    return { frame: trailFrame, sheet: src };
  }
  const patchFrame = wangIndexFromVertices(patchVerts, col, row);
  if (patchFrame === 0) return { frame: trailFrame, sheet: src };
  return { frame: patchFrame, sheet: patchSrc };
}

/** One baked ground or verge texture and its estimated RGBA memory. */
type BakedGroundTexture = { key: string; bytes: number };

/** One map's baked textures, oldest bake first. */
type BakedGroundEntry = { mapId: string; textures: BakedGroundTexture[] };

/** Baked ground and verge textures per scene, oldest map first. */
const bakedGroundByScene = new WeakMap<Phaser.Scene, BakedGroundEntry[]>();

/** Scenes that already listen for shutdown to release their baked textures. */
const bakedGroundShutdownHooked = new WeakSet<Phaser.Scene>();

/** Scenes that keep their baked textures when they restart on another map. */
const keepBakedGroundOnShutdown = new WeakSet<Phaser.Scene>();

/** Estimated RGBA bytes per pixel of a baked canvas texture. */
const BAKED_GROUND_BYTES_PER_PIXEL = 4;

/**
 * Memory budget for baked ground and verge textures in one scene (24 MiB).
 * Fits two large maps such as 52×50 tiles, or two narrow maps with a verge.
 */
export const ADVENTURE_BAKED_GROUND_CACHE_BUDGET_BYTES = 24 * 1024 * 1024;

/** Estimated RGBA memory of one baked texture. */
function bakedTexture(
  key: string,
  width: number,
  height: number,
): BakedGroundTexture {
  return {
    key,
    bytes: width * height * BAKED_GROUND_BYTES_PER_PIXEL,
  };
}

/**
 * Keeps this scene's baked textures when it restarts on another adventure map.
 * Without this call, shutdown releases them (for example when returning to Town).
 */
export function keepAdventureBakedGroundOnRestart(scene: Phaser.Scene): void {
  keepBakedGroundOnShutdown.add(scene);
}

/** Releases this scene's baked textures and cache entries on shutdown. */
function onBakedGroundShutdown(scene: Phaser.Scene): void {
  bakedGroundShutdownHooked.delete(scene);
  if (keepBakedGroundOnShutdown.delete(scene)) return;
  const entries = bakedGroundByScene.get(scene)!;
  bakedGroundByScene.delete(scene);
  for (const entry of entries) {
    for (const texture of entry.textures) {
      scene.textures.remove?.(texture.key);
    }
  }
}

/** Registers one shutdown listener per scene to release its baked textures. */
function hookBakedGroundShutdown(scene: Phaser.Scene): void {
  if (bakedGroundShutdownHooked.has(scene)) return;
  const events = scene.events;
  if (!events?.once) return;
  bakedGroundShutdownHooked.add(scene);
  events.once("shutdown", () => onBakedGroundShutdown(scene));
}

/** Total estimated memory of a scene's baked textures. */
function bakedGroundBytes(entries: BakedGroundEntry[]): number {
  let total = 0;
  for (const entry of entries) {
    for (const texture of entry.textures) total += texture.bytes;
  }
  return total;
}

/**
 * Drops least-recently-used maps until the baked textures fit the memory
 * budget. The map just baked stays even if it alone is over budget. Textures
 * still drawn on the scene stay until a later bake can drop them.
 */
function evictBakedGround(
  scene: Phaser.Scene,
  entries: BakedGroundEntry[],
): void {
  let bytes = bakedGroundBytes(entries);
  while (bytes > ADVENTURE_BAKED_GROUND_CACHE_BUDGET_BYTES) {
    const evictable = entries.findIndex(
      (entry, index) =>
        index < entries.length - 1 &&
        !entry.textures.some((texture) => isTextureInUse(scene, texture.key)),
    );
    if (evictable < 0) break;
    const oldest = entries.splice(evictable, 1)[0]!;
    for (const texture of oldest.textures) {
      bytes -= texture.bytes;
      scene.textures.remove?.(texture.key);
    }
  }
}

/**
 * Marks a map as most recently used and releases old maps' baked textures
 * above the memory budget, so long routes do not keep every map's canvas alive.
 */
function trackBakedGround(
  scene: Phaser.Scene,
  mapId: string,
  texture?: BakedGroundTexture,
): void {
  hookBakedGroundShutdown(scene);
  const entries = bakedGroundByScene.get(scene) ?? [];
  let entry = entries.find((item) => item.mapId === mapId);
  if (entry) {
    entries.splice(entries.indexOf(entry), 1);
  } else {
    entry = { mapId, textures: [] };
  }
  if (texture) entry.textures.push(texture);
  entries.push(entry);
  bakedGroundByScene.set(scene, entries);
  evictBakedGround(scene, entries);
}

/** Whether any display object on the scene still draws with `key`. */
function isTextureInUse(scene: Phaser.Scene, key: string): boolean {
  const children: unknown[] = scene.children?.list ?? [];
  return children.some(
    (child) => (child as { texture?: { key?: string } }).texture?.key === key,
  );
}

function bakeWangGroundTexture(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
  layout: AdventureMapLayout,
): string | null {
  const tilesetPath = boot.map.tileset;
  if (!tilesetPath) return null;
  const tsKey = adventureTilesetKey(tilesetPath);
  if (!scene.textures.exists(tsKey)) return null;

  const bakedKey = adventureBakedGroundKey(boot.map.id);
  if (scene.textures.exists(bakedKey)) {
    trackBakedGround(scene, boot.map.id);
    return bakedKey;
  }

  const width = layout.world.cols * ADVENTURE_TILE_SIZE;
  const height = layout.world.rows * ADVENTURE_TILE_SIZE;
  const canvasTex = scene.textures.createCanvas?.(bakedKey, width, height);
  if (!canvasTex) return null;

  const ctx = canvasTex.getContext();
  const src = scene.textures.get(tsKey).getSourceImage() as CanvasImageSource;
  if (!ctx || !src) return null;

  const hasBlocks = (boot.map.buildingBlocks?.length ?? 0) > 0;
  const grid = hasBlocks
    ? buildBuildingBlockGrid(
        boot.map.buildingBlocks!,
        layout.world.cols,
        layout.world.rows,
      )
    : buildAdventureWangGrid(boot.map, layout);
  const patchPath = adventurePatchTilesetPath(tilesetPath);
  const patchKey = patchPath ? adventureTilesetKey(patchPath) : null;
  const patchSrc =
    patchKey && scene.textures.exists(patchKey)
      ? (scene.textures.get(patchKey).getSourceImage() as CanvasImageSource)
      : null;
  const patchVerts = patchSrc
    ? buildPatchVertices(
        boot.map.id,
        layout.world.cols,
        layout.world.rows,
        grid,
      )
    : null;
  const theme = adventureThemeName(tilesetPath);
  const smooth = hasBlocks
    ? false
    : paintSmoothGround(ctx, {
        width,
        height,
        baseSrc: src,
        trailVerts: buildAdventureWangVertices(boot.map, layout),
        patchSrc,
        patchVerts,
        trailGeometry: buildAdventureTrailGeometry(boot.map, layout),
        mapId: boot.map.id,
        architectural: theme === "stone_underground" || theme === "churchyard",
      });
  if (smooth) {
    canvasTex.refresh();
    trackBakedGround(scene, boot.map.id, bakedTexture(bakedKey, width, height));
    return bakedKey;
  }

  drawBakedGroundTiles(ctx, grid, src, patchSrc, patchVerts, hasBlocks);
  if (hasBlocks && isCinderfordTileset(tilesetPath)) {
    varyCinderfordCobbles(ctx, src, grid);
  }
  canvasTex.refresh();
  trackBakedGround(scene, boot.map.id, bakedTexture(bakedKey, width, height));
  return bakedKey;
}

function bakeWangVergeTexture(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
  layout: AdventureMapLayout,
  padCols: number,
  padRows: number,
): string | null {
  const tilesetPath = boot.map.tileset;
  if (!tilesetPath) return null;
  const tsKey = adventureTilesetKey(tilesetPath);
  if (!scene.textures.exists(tsKey)) return null;

  const vergeKey = adventureBakedVergeKey(boot.map.id);
  if (scene.textures.exists(vergeKey)) {
    trackBakedGround(scene, boot.map.id);
    return vergeKey;
  }

  const totalCols = layout.world.cols + padCols * 2;
  const totalRows = layout.world.rows + padRows * 2;
  const width = totalCols * ADVENTURE_TILE_SIZE;
  const height = totalRows * ADVENTURE_TILE_SIZE;
  const canvasTex = scene.textures.createCanvas?.(vergeKey, width, height);
  if (!canvasTex) return null;

  const ctx = canvasTex.getContext();
  const src = scene.textures.get(tsKey).getSourceImage() as CanvasImageSource;
  if (!ctx || !src) return null;

  const emptyGrid = Array.from({ length: totalRows }, () =>
    Array.from({ length: totalCols }, () => 0),
  );
  const emptyVerts = Array.from({ length: totalRows + 1 }, () =>
    Array.from({ length: totalCols + 1 }, () => 0),
  );
  const patchPath = adventurePatchTilesetPath(tilesetPath);
  const patchKey = patchPath ? adventureTilesetKey(patchPath) : null;
  const patchSrc =
    patchKey && scene.textures.exists(patchKey)
      ? (scene.textures.get(patchKey).getSourceImage() as CanvasImageSource)
      : null;
  const patchVerts = patchSrc
    ? buildPatchVertices(
        `${boot.map.id}:verge`,
        totalCols,
        totalRows,
        emptyGrid,
      )
    : null;
  const theme = adventureThemeName(tilesetPath);
  const hasBlocks = (boot.map.buildingBlocks?.length ?? 0) > 0;
  const smooth = hasBlocks
    ? false
    : paintSmoothGround(ctx, {
        width,
        height,
        baseSrc: src,
        trailVerts: emptyVerts,
        patchSrc,
        patchVerts,
        mapId: `${boot.map.id}:verge`,
        architectural: theme === "stone_underground" || theme === "churchyard",
      });
  if (smooth) {
    canvasTex.refresh();
    trackBakedGround(scene, boot.map.id, bakedTexture(vergeKey, width, height));
    return vergeKey;
  }

  drawBakedVergeTiles(ctx, totalCols, totalRows, src, patchSrc, hasBlocks);
  canvasTex.refresh();
  trackBakedGround(scene, boot.map.id, bakedTexture(vergeKey, width, height));
  return vergeKey;
}

function drawAdventureVerge(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
  layout: AdventureMapLayout,
): void {
  const { padCols, padRows } = adventureVergeMarginTiles(layout.world);
  if (padCols <= 0 && padRows <= 0) return;

  const vergeKey = bakeWangVergeTexture(scene, boot, layout, padCols, padRows);
  if (!vergeKey) return;

  const origin = adventureGroundOrigin(boot.map, layout.world);
  const groundW = layout.world.cols * ADVENTURE_TILE_SIZE;
  const groundH = layout.world.rows * ADVENTURE_TILE_SIZE;
  scene.add
    .image(origin.x + groundW / 2, origin.y + groundH / 2, vergeKey)
    .setDepth(0.8);
  if (boot.map.buildingBlocks?.length) return;

  const scattered = scatterVergeDecor({
    map: boot.map,
    origin,
    cols: layout.world.cols,
    rows: layout.world.rows,
    padCols,
    padRows,
    tile: ADVENTURE_TILE_SIZE,
  });
  for (const item of scattered.decor) {
    const key = adventurePropKey(adventureDecorPath(item.key));
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(item.x, item.y, key)
      .setScale(item.scale)
      .setFlipX(item.flipX)
      .setTint(item.tint)
      .setAlpha(0.9)
      .setDepth(1.52);
  }
  for (const item of scattered.props) {
    const key = adventurePropKey(item.key);
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(item.x, item.y, key)
      .setDisplaySize(46 * item.scale, 46 * item.scale)
      .setFlipX(item.flipX)
      .setTint(item.tint)
      .setAlpha(0.92)
      .setDepth(1.55);
  }
  for (const lm of scattered.landmarks) {
    const key = adventurePropKey(lm.sprite);
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(lm.x, lm.y, key)
      .setDisplaySize(lm.w, lm.h)
      .setFlipX(lm.flipX)
      .setTint(lm.tint)
      .setAlpha(0.92)
      .setDepth(1.58);
  }
  for (const item of scattered.border) {
    const key = adventurePropKey(item.key);
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(item.x, item.y, key)
      .setDisplaySize(48 * item.scale, 48 * item.scale)
      .setFlipX(item.flipX)
      .setTint(item.tint)
      .setAlpha(0.96)
      .setDepth(1.62);
  }

  drawVergeShade(scene, {
    origin,
    groundW,
    groundH,
    padCols,
    padRows,
    tileset: boot.map.tileset,
  });
}

function drawVergeShade(
  scene: Phaser.Scene,
  opts: {
    origin: { x: number; y: number };
    groundW: number;
    groundH: number;
    padCols: number;
    padRows: number;
    tileset: string | undefined;
  },
): void {
  const { origin, groundW, groundH, padCols, padRows, tileset } = opts;
  const padW = padCols * ADVENTURE_TILE_SIZE;
  const padH = padRows * ADVENTURE_TILE_SIZE;
  const outerX = origin.x - padW;
  const outerY = origin.y - padH;
  const outerW = groundW + padW * 2;
  const shade = scene.add.graphics().setDepth(1.7);
  const tint = vergeShadeColor(tileset);
  const bands: ReadonlyArray<{ inset: number; alpha: number }> = [
    { inset: 0, alpha: 0.14 },
    { inset: ADVENTURE_TILE_SIZE * 0.85, alpha: 0.14 },
    { inset: ADVENTURE_TILE_SIZE * 2.0, alpha: 0.16 },
  ];
  for (const band of bands) {
    shade.fillStyle(tint, band.alpha);
    if (padH > band.inset) {
      const h = padH - band.inset;
      shade.fillRect(outerX, outerY, outerW, h);
      shade.fillRect(outerX, origin.y + groundH + band.inset, outerW, h);
    }
    if (padW > band.inset) {
      const w = padW - band.inset;
      shade.fillRect(outerX, origin.y, w, groundH);
      shade.fillRect(origin.x + groundW + band.inset, origin.y, w, groundH);
    }
  }
}

function drawAdventureLandmarks(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  map: AdventureMapDef,
  layout: AdventureMapLayout,
): void {
  for (const lm of map.landmarks ?? []) {
    const key = adventurePropKey(lm.sprite);
    if (!scene.textures.exists(key)) continue;
    const x = layout.world.x + lm.x * layout.world.w;
    const y = layout.world.y + lm.y * layout.world.h;
    if (lm.solid) {
      g.fillStyle(0x070d0a, 0.44).fillEllipse(
        x,
        y + lm.h * 0.28,
        lm.w * 0.84,
        lm.h * 0.46,
      );
    }
    scene.add
      .image(x, y, key)
      .setDisplaySize(lm.w, lm.h)
      .setDepth(lm.solid ? 2.3 : 1.3);
  }
}

function drawStageProps(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  mapId: string,
  propSprites: readonly string[] | undefined,
  accent: number,
  props: readonly { x: number; y: number; w: number; h: number }[],
): void {
  const loadedKeys = expandPropSpriteVariants(propSprites)
    .map((p) => adventurePropKey(p))
    .filter((k) => scene.textures.exists(k));

  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!;
    const vary = propInstanceVariation(mapId, i);
    const key =
      loadedKeys.length > 0
        ? loadedKeys[(i + vary.variantIndex) % loadedKeys.length]
        : undefined;
    if (key) {
      g.fillStyle(0x070d0a, 0.42).fillEllipse(
        prop.x,
        prop.y + prop.h * 0.28,
        prop.w * 0.92,
        prop.h * 0.52,
      );
      scene.add
        .image(prop.x, prop.y, key)
        .setDisplaySize(prop.w, prop.h)
        .setFlipX(vary.flipX)
        .setTint(vary.tint)
        .setDepth(2.2);
    } else {
      g.fillStyle(0x26362e, 1).fillEllipse(prop.x, prop.y, prop.w, prop.h);
      g.lineStyle(3, accent, 1).strokeEllipse(prop.x, prop.y, prop.w, prop.h);
      g.fillStyle(0x344d3e, 0.75).fillEllipse(
        prop.x - prop.w * 0.12,
        prop.y - prop.h * 0.14,
        prop.w * 0.45,
        prop.h * 0.35,
      );
    }
  }
}

function drawSpawnZones(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  boot: AdventureBootstrapOk,
  layout: AdventureMapLayout,
): void {
  for (const zone of boot.map.spawnZones) {
    const point = layout.zonePosition(zone);
    g.fillStyle(0x4a2e23, 0.7).fillCircle(point.x, point.y, 34);
    g.lineStyle(3, 0xc08a53, 0.95).strokeCircle(point.x, point.y, 34);
    const label = scene.add
      .text(
        0,
        0,
        capitalisedIdLabel(zone),
        uiTextStyle(scene, {
          fontSize: "13px",
          color: PALETTE_CSS.amber200,
          shadow: uiSmallLabelShadow(),
        }),
      )
      .setDepth(3);
    const place = zoneLabelPlacement(
      point,
      layout.playerStart.x,
      label.width,
      layout.world,
    );
    label.setPosition(place.x, place.y).setOrigin(place.originX, 0.5);
    const padX = 6;
    scene.add
      .graphics()
      .setDepth(2.5)
      .fillStyle(0x0d1612, 0.76)
      .fillRoundedRect(
        place.x - place.originX * label.width - padX,
        place.y - label.height / 2 - 2,
        label.width + padX * 2,
        label.height + 4,
        6,
      );
  }
}

/**
 * Draw the adventure stage: Wang-tiled ground (`tileset`) with trail following
 * the map's layout data and map-object props (`propSprites`) at the exact
 * obstacle hit areas. Falls back to the ground colour plate + procedural trail
 * when a map has no tileset. The scenic `artImage` backdrop is shown on the
 * entry intro card only.
 */
export function drawAdventureMap(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
): AdventureMapViewHandle {
  const layout = adventureMapLayout(boot.map);
  scene.cameras.main.setBackgroundColor("#0d1612");
  const bg = scene.add.graphics().setDepth(0).setScrollFactor(0);
  bg.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);

  drawAdventureVerge(scene, boot, layout);
  const bakedKey = bakeWangGroundTexture(scene, boot, layout);
  if (bakedKey) {
    const origin = adventureGroundOrigin(boot.map, layout.world);
    const groundW = layout.world.cols * ADVENTURE_TILE_SIZE;
    const groundH = layout.world.rows * ADVENTURE_TILE_SIZE;
    scene.add
      .image(origin.x + groundW / 2, origin.y + groundH / 2, bakedKey)
      .setDepth(1);
    // Viewport clipping is handled by screen-space cover bands, so the ground
    // can scroll with the follow camera instead of staying clipped to its spawn rect.
  } else {
    bg.fillStyle(layout.ground, 1).fillRoundedRect(
      layout.world.x,
      layout.world.y,
      layout.world.w,
      layout.world.h,
      28,
    );
  }

  const g = scene.add.graphics().setDepth(2);
  // Border is drawn in screen space by the camera frame so it stays around the
  // viewport while a larger map scrolls underneath.

  const start = layout.playerStart;
  if (!bakedKey) {
    const firstZone = boot.map.spawnZones[0];
    const trailEnd = firstZone
      ? layout.zonePosition(firstZone)
      : { x: MAP.x + MAP.w - 80, y: MAP.y + 110 };
    g.lineStyle(12, layout.accent, 0.75);
    g.beginPath();
    g.moveTo(start.x, start.y);
    g.lineTo(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2);
    g.lineTo(trailEnd.x, trailEnd.y);
    g.strokePath();
  }

  g.fillStyle(0xcaa76a, 0.78);
  g.fillCircle(start.x, start.y, 7);

  drawAdventureDecor(scene, boot.map, layout);
  const regularPropCount = boot.map.props
    ? boot.map.props.length
    : layout.props.length;
  drawStageProps(
    scene,
    g,
    boot.map.id,
    boot.map.propSprites,
    layout.accent,
    layout.props.slice(0, regularPropCount),
  );
  drawAdventureLandmarks(scene, g, boot.map, layout);
  drawSpawnZones(scene, g, boot, layout);

  const centerX = GAME.width / 2;
  const routeObjective = boot.route?.objective;
  scene.add
    .text(
      centerX,
      ADVENTURE_TOP_HUD_Y.title,
      boot.map.locationLabel,
      uiTextStyle(scene, {
        fontSize: "26px",
        color: "#e8c46a",
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(200);
  scene.add
    .text(
      centerX,
      ADVENTURE_TOP_HUD_Y.activity,
      boot.activity.label,
      uiTextStyle(scene, {
        fontSize: "16px",
        color: PALETTE_CSS.zinc300,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(200);
  if (routeObjective) {
    scene.add
      .text(
        centerX,
        ADVENTURE_TOP_HUD_Y.route,
        routeObjective,
        uiTextStyle(scene, {
          fontSize: "12px",
          color: PALETTE_CSS.amber200,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(200);
  }
  const playerHpText = scene.add
    .text(
      centerX,
      routeObjective ? ADVENTURE_TOP_HUD_Y.hpRoute : ADVENTURE_TOP_HUD_Y.hp,
      `HP ${boot.playerHp}/${boot.playerHpMax}`,
      uiTextStyle(scene, {
        fontSize: "13px",
        color: PALETTE_CSS.green400,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(200);
  return { playerHpText };
}

/** Screen-space frame and cover bands that hide world art outside the map viewport. */
export function drawAdventureViewportFrame(
  scene: Phaser.Scene,
  accent: number,
): void {
  const cover = scene.add.graphics().setDepth(40).setScrollFactor(0);
  cover.fillStyle(0x0d1612, 1);
  cover.fillRect(0, 0, GAME.width, MAP.y);
  cover.fillRect(0, MAP.y + MAP.h, GAME.width, GAME.height - (MAP.y + MAP.h));
  cover.fillRect(0, MAP.y, MAP.x, MAP.h);
  cover.fillRect(MAP.x + MAP.w, MAP.y, GAME.width - (MAP.x + MAP.w), MAP.h);
  const frame = scene.add.graphics().setDepth(41).setScrollFactor(0);
  frame
    .lineStyle(3, accent, 1)
    .strokeRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
}

function drawAdventureDecor(
  scene: Phaser.Scene,
  map: AdventureMapDef,
  layout: AdventureMapLayout,
): void {
  if (!map.tileset) return;
  const origin = adventureGroundOrigin(map, layout.world);
  const grid = buildAdventureWangGrid(map, layout);
  const anchors = [
    layout.playerStart,
    ...map.spawnZones.map((zone) => layout.zonePosition(zone)),
  ];
  const scatter = scatterAdventureDecor({
    map,
    origin,
    cols: layout.world.cols,
    rows: layout.world.rows,
    tile: ADVENTURE_TILE_SIZE,
    trail: grid,
    props: layout.props,
    anchors,
  });
  for (const item of scatter) {
    const key = adventurePropKey(adventureDecorPath(item.key));
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(item.x, item.y, key)
      .setScale(item.scale)
      .setFlipX(item.flipX)
      .setTint(item.tint)
      .setDepth(1.4);
  }
  if (map.buildingBlocks?.length) return;
  const edges = edgeFrameDecor({
    map,
    origin,
    cols: layout.world.cols,
    rows: layout.world.rows,
    tile: ADVENTURE_TILE_SIZE,
    trail: grid,
  });
  for (const item of edges) {
    const key = adventurePropKey(item.key);
    if (!scene.textures.exists(key)) continue;
    scene.add
      .image(item.x, item.y, key)
      .setDisplaySize(36 * item.scale, 36 * item.scale)
      .setFlipX(item.flipX)
      .setTint(item.tint)
      .setDepth(1.5)
      .setAlpha(0.92);
  }
}
