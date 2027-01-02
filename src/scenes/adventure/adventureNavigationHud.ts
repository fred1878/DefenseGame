import type Phaser from "phaser";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import { uiSmallLabelShadow, uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import { ADVENTURE_MAP_RECT as MAP } from "./adventureLayout";
import { ADVENTURE_TILE_SIZE, type AdventureWorldRect } from "./adventureWorld";

export const ADVENTURE_NAV_REDRAW_MS = 100;

export type MinimapRect = { x: number; y: number; w: number; h: number };

export type EdgeArrowIndicator = {
  x: number;
  y: number;
  angle: number;
  count: number;
};

export type AdventureNavExitPoint = {
  x: number;
  y: number;
  remaining: number;
};

export type AdventureNavSnapshot = {
  scroll: { x: number; y: number };
  player: { x: number; y: number };
  enemies: readonly { x: number; y: number }[];
  exits: readonly AdventureNavExitPoint[];
};

const MINIMAP_MAX_W = 104;
const MINIMAP_MAX_H = 84;
const MINIMAP_MIN_SIDE = 24;
const MINIMAP_MARGIN = 10;
const NAV_DEPTH = 43;
const BORDER_COLOR = 0xb08a4a;
const EXIT_COLOR = 0xf2c166;
const POI_COLOR = 0x7dd3c0;
const STRUCTURE_COLOR = 0x35483d;
const ENEMY_COLOR = PALETTE.red500;
const PLAYER_COLOR = PALETTE.white;

/**
 * Compact top-right minimap rectangle inside `ADVENTURE_MAP_RECT`, scaled to
 * the map's aspect ratio so wide roads read as slim horizontal bars and tall
 * culverts read as slim vertical bars.
 */
export function computeAdventureMinimapLayout(
  world: AdventureWorldRect,
): MinimapRect {
  const aspect = world.w / Math.max(1, world.h);
  let w: number;
  let h: number;
  if (aspect >= MINIMAP_MAX_W / MINIMAP_MAX_H) {
    w = MINIMAP_MAX_W;
    h = Math.max(MINIMAP_MIN_SIDE, Math.round(MINIMAP_MAX_W / aspect));
  } else {
    h = MINIMAP_MAX_H;
    w = Math.max(MINIMAP_MIN_SIDE, Math.round(MINIMAP_MAX_H * aspect));
  }
  return {
    x: MAP.x + MAP.w - MINIMAP_MARGIN - w,
    y: MAP.y + MINIMAP_MARGIN,
    w,
    h,
  };
}

/** Map a world-space point into the minimap rectangle, clamped inside padding. */
export function worldToAdventureMinimap(
  world: AdventureWorldRect,
  rect: MinimapRect,
  pt: { x: number; y: number },
): { x: number; y: number } {
  const pad = 3;
  const nx = Math.min(1, Math.max(0, (pt.x - world.x) / Math.max(1, world.w)));
  const ny = Math.min(1, Math.max(0, (pt.y - world.y) / Math.max(1, world.h)));
  return {
    x: rect.x + pad + nx * Math.max(1, rect.w - pad * 2),
    y: rect.y + pad + ny * Math.max(1, rect.h - pad * 2),
  };
}

/**
 * Screen-space edge arrow for one off-screen world target, or null when the
 * target is already inside the visible viewport rectangle `view`.
 */
export function computeOffscreenArrow(
  view: MinimapRect,
  target: { x: number; y: number },
  inset = 16,
): { x: number; y: number; angle: number } | null {
  if (
    target.x >= view.x &&
    target.x <= view.x + view.w &&
    target.y >= view.y &&
    target.y <= view.y + view.h
  ) {
    return null;
  }
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  const halfW = view.w / 2 - inset;
  const halfH = view.h / 2 - inset;
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(scaleX, scaleY);
  return {
    x: MAP.x + MAP.w / 2 + dx * t,
    y: MAP.y + MAP.h / 2 + dy * t,
    angle: Math.atan2(dy, dx),
  };
}

/**
 * Group off-screen enemy points into up to `maxArrows` directional buckets
 * (8 compass sectors) so the viewport edge stays clean even with big packs.
 */
export function clusterOffscreenTargets(
  view: MinimapRect,
  points: readonly { x: number; y: number }[],
  maxArrows = 4,
): EdgeArrowIndicator[] {
  const buckets = new Map<
    number,
    { sumX: number; sumY: number; count: number }
  >();
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  for (const pt of points) {
    if (!computeOffscreenArrow(view, pt)) continue;
    const angle = Math.atan2(pt.y - cy, pt.x - cx);
    const sector = Math.round((angle / (Math.PI / 4) + 8) % 8) % 8;
    const entry = buckets.get(sector) ?? { sumX: 0, sumY: 0, count: 0 };
    entry.sumX += pt.x;
    entry.sumY += pt.y;
    entry.count += 1;
    buckets.set(sector, entry);
  }
  const ranked = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, maxArrows);
  const out: EdgeArrowIndicator[] = [];
  for (const bucket of ranked) {
    const avg = {
      x: bucket.sumX / bucket.count,
      y: bucket.sumY / bucket.count,
    };
    const arrow = computeOffscreenArrow(view, avg)!;
    out.push({ ...arrow, count: bucket.count });
  }
  return out;
}

/**
 * Nudge an off-screen edge arrow clear of the top-right minimap box so chevrons
 * and count badges never draw on top of the minimap.
 */
export function avoidMinimapOverlap(
  pt: { x: number; y: number; angle: number },
  minimap: MinimapRect,
  pad = 12,
): { x: number; y: number; angle: number } {
  const inX = pt.x >= minimap.x - pad && pt.x <= minimap.x + minimap.w + pad;
  const inY = pt.y >= minimap.y - pad && pt.y <= minimap.y + minimap.h + pad;
  if (!inX || !inY) return pt;
  const distLeft = Math.abs(pt.x - (minimap.x - pad));
  const distBelow = Math.abs(pt.y - (minimap.y + minimap.h + pad));
  if (distLeft <= distBelow) {
    return { x: minimap.x - pad, y: pt.y, angle: pt.angle };
  }
  return { x: pt.x, y: minimap.y + minimap.h + pad, angle: pt.angle };
}

function drawChevron(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  color: number,
  size: number,
): void {
  const tipX = x + Math.cos(angle) * size;
  const tipY = y + Math.sin(angle) * size;
  const leftAngle = angle + Math.PI * 0.78;
  const rightAngle = angle - Math.PI * 0.78;
  const lx = x + Math.cos(leftAngle) * size;
  const ly = y + Math.sin(leftAngle) * size;
  const rx = x + Math.cos(rightAngle) * size;
  const ry = y + Math.sin(rightAngle) * size;
  g.fillStyle(0x0b120e, 0.85).fillCircle(x, y, size + 2);
  g.fillStyle(color, 0.96).fillTriangle(tipX, tipY, lx, ly, rx, ry);
}

/**
 * Multi-screen adventure navigation HUD: a compact top-right minimap plus
 * viewport-edge chevrons pointing to off-screen exits and enemy groups.
 */
export class AdventureNavigationHud {
  private readonly world: AdventureWorldRect;
  private readonly rect: MinimapRect;
  private readonly staticG: Phaser.GameObjects.Graphics;
  private readonly dynamicG: Phaser.GameObjects.Graphics;
  private readonly badges: Phaser.GameObjects.Text[] = [];
  private readonly scene: Phaser.Scene;
  private elapsedMs = ADVENTURE_NAV_REDRAW_MS;

  constructor(
    scene: Phaser.Scene,
    map: AdventureMapDef,
    world: AdventureWorldRect,
  ) {
    this.scene = scene;
    this.world = world;
    this.rect = computeAdventureMinimapLayout(world);
    this.staticG = scene.add.graphics().setDepth(NAV_DEPTH).setScrollFactor(0);
    this.dynamicG = scene.add
      .graphics()
      .setDepth(NAV_DEPTH + 0.1)
      .setScrollFactor(0);

    // Static minimap backdrop + trail sketch
    this.staticG
      .fillStyle(0x0b130f, 0.8)
      .fillRoundedRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h, 6);
    this.staticG
      .lineStyle(1.5, BORDER_COLOR, 0.9)
      .strokeRoundedRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h, 6);

    for (const trail of map.trails ?? []) {
      if (trail.length < 2) continue;
      this.staticG.lineStyle(1.5, 0x8d7b56, 0.55);
      this.staticG.beginPath();
      for (let i = 0; i < trail.length; i++) {
        const p = trail[i]!;
        const mp = worldToAdventureMinimap(this.world, this.rect, {
          x: this.world.x + p.x * this.world.w,
          y: this.world.y + p.y * this.world.h,
        });
        if (i === 0) this.staticG.moveTo(mp.x, mp.y);
        else this.staticG.lineTo(mp.x, mp.y);
      }
      this.staticG.strokePath();
    }

    // Light structure footprints + crisp POI diamonds on the static minimap layer
    for (const b of map.buildingBlocks ?? []) {
      const mp = worldToAdventureMinimap(this.world, this.rect, {
        x: this.world.x + (b.col + b.cols / 2) * ADVENTURE_TILE_SIZE,
        y: this.world.y + (b.row + b.rows / 2) * ADVENTURE_TILE_SIZE,
      });
      const sw = Math.max(
        2,
        ((b.cols * ADVENTURE_TILE_SIZE) / this.world.w) * (this.rect.w - 4),
      );
      const sh = Math.max(
        2,
        ((b.rows * ADVENTURE_TILE_SIZE) / this.world.h) * (this.rect.h - 4),
      );
      this.staticG
        .fillStyle(STRUCTURE_COLOR, 0.78)
        .fillRect(mp.x - sw / 2, mp.y - sh / 2, sw, sh);
    }
    for (const lm of map.landmarks ?? []) {
      const mp = worldToAdventureMinimap(this.world, this.rect, {
        x: this.world.x + lm.x * this.world.w,
        y: this.world.y + lm.y * this.world.h,
      });
      if (lm.solid) {
        const sw = Math.max(2, (lm.w / this.world.w) * (this.rect.w - 4));
        const sh = Math.max(2, (lm.h / this.world.h) * (this.rect.h - 4));
        this.staticG
          .fillStyle(STRUCTURE_COLOR, 0.72)
          .fillRect(mp.x - sw / 2, mp.y - sh / 2, sw, sh);
      }
      if (lm.poi) {
        const r = 2.6;
        this.staticG.fillStyle(0x0b130f, 0.95).fillCircle(mp.x, mp.y, r + 1);
        this.staticG
          .fillStyle(POI_COLOR, 0.95)
          .fillTriangle(mp.x, mp.y - r, mp.x + r, mp.y, mp.x, mp.y + r)
          .fillTriangle(mp.x, mp.y - r, mp.x - r, mp.y, mp.x, mp.y + r);
      }
    }
  }

  update(
    deltaMs: number,
    snap: AdventureNavSnapshot | (() => AdventureNavSnapshot),
  ): void {
    this.elapsedMs += deltaMs;
    if (this.elapsedMs < ADVENTURE_NAV_REDRAW_MS) return;
    this.elapsedMs = 0;
    const snapshot = typeof snap === "function" ? snap() : snap;

    this.dynamicG.clear();
    for (const badge of this.badges) badge.setVisible(false);

    // Camera viewport rect on minimap
    const viewWorld: MinimapRect = {
      x: MAP.x + snapshot.scroll.x,
      y: MAP.y + snapshot.scroll.y,
      w: MAP.w,
      h: MAP.h,
    };
    const tl = worldToAdventureMinimap(this.world, this.rect, {
      x: viewWorld.x,
      y: viewWorld.y,
    });
    const br = worldToAdventureMinimap(this.world, this.rect, {
      x: viewWorld.x + viewWorld.w,
      y: viewWorld.y + viewWorld.h,
    });
    this.dynamicG
      .lineStyle(1, 0xffffff, 0.35)
      .strokeRect(
        tl.x,
        tl.y,
        Math.max(4, br.x - tl.x),
        Math.max(4, br.y - tl.y),
      );

    let badgeIndex = 0;
    const placeBadge = (
      x: number,
      y: number,
      text: string,
      color: string,
    ): void => {
      let label = this.badges[badgeIndex];
      if (!label) {
        label = this.scene.add
          .text(
            x,
            y,
            text,
            uiTextStyle(this.scene, {
              fontSize: "10px",
              color,
              shadow: uiSmallLabelShadow(),
            }),
          )
          .setOrigin(0.5)
          .setScrollFactor(0)
          .setDepth(NAV_DEPTH + 0.2);
        this.badges.push(label);
      } else {
        label.setPosition(x, y).setText(text).setColor(color).setVisible(true);
      }
      badgeIndex += 1;
    };

    // Exits on minimap + off-screen gold edge arrows
    for (const ex of snapshot.exits) {
      const mp = worldToAdventureMinimap(this.world, this.rect, ex);
      const sz = ex.remaining > 0 ? 5 : 4;
      this.dynamicG
        .fillStyle(EXIT_COLOR, 1)
        .fillRect(mp.x - sz / 2, mp.y - sz / 2, sz, sz);
      const rawArrow = computeOffscreenArrow(viewWorld, ex);
      if (rawArrow) {
        const arrow = avoidMinimapOverlap(rawArrow, this.rect);
        drawChevron(
          this.dynamicG,
          arrow.x,
          arrow.y,
          arrow.angle,
          EXIT_COLOR,
          8,
        );
        if (ex.remaining > 0) {
          placeBadge(
            arrow.x - Math.cos(arrow.angle) * 14,
            arrow.y - Math.sin(arrow.angle) * 14,
            String(ex.remaining),
            PALETTE_CSS.amber200,
          );
        }
      }
    }

    // Living enemies on minimap + off-screen red edge arrows
    for (const enemy of snapshot.enemies) {
      const mp = worldToAdventureMinimap(this.world, this.rect, enemy);
      this.dynamicG.fillStyle(ENEMY_COLOR, 0.95).fillCircle(mp.x, mp.y, 2.2);
    }
    for (const rawCluster of clusterOffscreenTargets(
      viewWorld,
      snapshot.enemies,
    )) {
      const cluster = avoidMinimapOverlap(rawCluster, this.rect);
      drawChevron(
        this.dynamicG,
        cluster.x,
        cluster.y,
        cluster.angle,
        ENEMY_COLOR,
        7,
      );
      if (rawCluster.count > 1) {
        placeBadge(
          cluster.x - Math.cos(cluster.angle) * 13,
          cluster.y - Math.sin(cluster.angle) * 13,
          String(rawCluster.count),
          PALETTE_CSS.red400,
        );
      }
    }

    // Hero dot on minimap
    const heroPt = worldToAdventureMinimap(
      this.world,
      this.rect,
      snapshot.player,
    );
    this.dynamicG.fillStyle(0x0b130f, 1).fillCircle(heroPt.x, heroPt.y, 3.6);
    this.dynamicG
      .fillStyle(PLAYER_COLOR, 1)
      .fillCircle(heroPt.x, heroPt.y, 2.4);
  }

  destroy(): void {
    this.staticG.destroy();
    this.dynamicG.destroy();
    for (const badge of this.badges) badge.destroy();
    this.badges.length = 0;
  }
}
