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
  ADVENTURE_GRID_COLS,
  ADVENTURE_GRID_ROWS,
  ADVENTURE_TILE_SIZE,
  buildAdventureWangGrid,
} from "./adventureWangGrid";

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
  for (const prop of map.propSprites ?? []) {
    out.push([adventurePropKey(prop), prop]);
  }
  return out;
}

/** Baked CanvasTexture key for one map's tiled Wang ground. */
export function adventureBakedGroundKey(mapId: string): string {
  return `adv_ground_${mapId.replace(/[^a-z0-9]+/gi, "_")}`;
}

/** Position of one spawn-zone label: beside the marker, away from the hero. */
export function zoneLabelPlacement(
  point: { x: number; y: number },
  heroX: number,
  labelWidth: number,
): { x: number; y: number; originX: number } {
  const gap = 72;
  const minX = MAP.x + 8;
  const maxX = MAP.x + MAP.w - 8;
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
  if (scene.textures.exists(bakedKey)) return bakedKey;

  const width = ADVENTURE_GRID_COLS * ADVENTURE_TILE_SIZE;
  const height = ADVENTURE_GRID_ROWS * ADVENTURE_TILE_SIZE;
  const canvasTex = scene.textures.createCanvas?.(bakedKey, width, height);
  if (!canvasTex) return null;

  const ctx = canvasTex.getContext();
  const src = scene.textures.get(tsKey).getSourceImage() as CanvasImageSource;
  if (!ctx || !src) return null;

  const grid = buildAdventureWangGrid(boot.map, layout);
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r]!;
    for (let c = 0; c < row.length; c++) {
      const frame = row[c]!;
      const sx = (frame % 4) * ADVENTURE_TILE_SIZE;
      const sy = Math.floor(frame / 4) * ADVENTURE_TILE_SIZE;
      ctx.drawImage(
        src,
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
  canvasTex.refresh();
  return bakedKey;
}

function drawStageProps(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  propSprites: readonly string[] | undefined,
  accent: number,
  props: readonly { x: number; y: number; w: number; h: number }[],
): void {
  const loadedKeys = (propSprites ?? [])
    .map((p) => adventurePropKey(p))
    .filter((k) => scene.textures.exists(k));

  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!;
    const key =
      loadedKeys.length > 0 ? loadedKeys[i % loadedKeys.length] : undefined;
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
    const place = zoneLabelPlacement(point, layout.playerStart.x, label.width);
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
  const bg = scene.add.graphics().setDepth(0);
  bg.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);

  const bakedKey = bakeWangGroundTexture(scene, boot, layout);
  if (bakedKey) {
    const img = scene.add
      .image(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, bakedKey)
      .setDepth(1);
    maskAdventureMapArt(scene, img);
  } else {
    bg.fillStyle(layout.ground, 1).fillRoundedRect(
      MAP.x,
      MAP.y,
      MAP.w,
      MAP.h,
      28,
    );
  }

  const g = scene.add.graphics().setDepth(2);
  g.lineStyle(3, layout.accent, 1).strokeRoundedRect(
    MAP.x,
    MAP.y,
    MAP.w,
    MAP.h,
    28,
  );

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

  drawStageProps(scene, g, boot.map.propSprites, layout.accent, layout.props);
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
    .setDepth(200);
  return { playerHpText };
}
