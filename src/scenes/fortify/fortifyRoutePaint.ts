import type Phaser from "phaser";
import { defenseGroundTileStep, defenseTileCenter } from "../../config/defense";
import type { PathPoint } from "../../pathfinding/astar";
import type { PlacedStructure } from "../../structures/structureTypes";
import {
  computeFortifyRoutePreview,
  type FortifyRoutePreview,
  type PreviewLane,
  type RoutePreviewInput,
} from "./fortifyRoutePreview";
import type { FortifyRouteMode } from "./fortifyRouteMode";

const COLOR_DETOUR = 0x4dd0e1;
const COLOR_DETOUR_GHOST = 0x80f0ff;
const COLOR_BREACH = 0xff7043;
const COLOR_TRAP_ON_ROUTE = 0x4dd0e1;
const COLOR_MOUNTED_SPIKE = 0xf5c542;

const DASH_LEN = 18;
const GAP_LEN = 12;
const CHEVRON_SPACING = 112;

/** Draw a dashed polyline and return evenly spaced chevron positions + angles. */
function drawDashedPath(
  g: Phaser.GameObjects.Graphics,
  points: readonly PathPoint[],
  dashLen: number,
  gapLen: number,
  chevronEvery: number,
): Array<{ x: number; y: number; angle: number }> {
  const chevrons: Array<{ x: number; y: number; angle: number }> = [];
  let drawing = true;
  let remain = dashLen;
  let nextChevron = chevronEvery * 0.6;
  let walked = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.5) continue;
    const ux = dx / segLen;
    const uy = dy / segLen;
    const angle = Math.atan2(dy, dx);
    let pos = 0;

    while (pos < segLen) {
      const step = Math.min(remain, segLen - pos);
      const x1 = a.x + ux * pos;
      const y1 = a.y + uy * pos;
      const x2 = a.x + ux * (pos + step);
      const y2 = a.y + uy * (pos + step);
      if (drawing) {
        g.lineBetween(x1, y1, x2, y2);
      }
      if (walked + step >= nextChevron) {
        const d = nextChevron - walked;
        chevrons.push({
          x: a.x + ux * (pos + d),
          y: a.y + uy * (pos + d),
          angle,
        });
        nextChevron += chevronEvery;
      }
      pos += step;
      walked += step;
      remain -= step;
      if (remain <= 0.01) {
        drawing = !drawing;
        remain = drawing ? dashLen : gapLen;
      }
    }
  }
  return chevrons;
}

function drawChevron(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
): void {
  const spread = 2.45;
  const lx = x + Math.cos(angle + spread) * size;
  const ly = y + Math.sin(angle + spread) * size;
  const rx = x + Math.cos(angle - spread) * size;
  const ry = y + Math.sin(angle - spread) * size;
  g.lineBetween(lx, ly, x, y);
  g.lineBetween(rx, ry, x, y);
}

function paintLane(
  g: Phaser.GameObjects.Graphics,
  lane: PreviewLane,
  isGhostPreview: boolean,
): void {
  if (lane.path.length < 2) return;
  const isBreach = lane.breach !== null;
  const color = isBreach
    ? COLOR_BREACH
    : isGhostPreview
      ? COLOR_DETOUR_GHOST
      : COLOR_DETOUR;

  // Soft outer glow under the dashed route.
  g.lineStyle(9, color, isBreach ? 0.16 : 0.14);
  drawDashedPath(g, lane.path, DASH_LEN, GAP_LEN, Number.POSITIVE_INFINITY);

  // Crisp foreground dashed route + directional chevrons.
  g.lineStyle(3.5, color, isBreach ? 0.9 : 0.82);
  const chevrons = drawDashedPath(
    g,
    lane.path,
    DASH_LEN,
    GAP_LEN,
    CHEVRON_SPACING,
  );
  g.lineStyle(3, color, 0.95);
  for (const c of chevrons) {
    drawChevron(g, c.x, c.y, c.angle, 9);
  }

  // Spawn entry dot.
  g.fillStyle(color, 0.85);
  g.fillCircle(lane.spawn.x, lane.spawn.y, 6);
  paintBreach(g, lane);
}

/** Explicit breach marker on the exact structure tile enemies will smash through. */
function paintBreach(g: Phaser.GameObjects.Graphics, lane: PreviewLane): void {
  if (!lane.breach) return;
  const { worldX: bx, worldY: by } = lane.breach;
  const r = 18;
  g.fillStyle(COLOR_BREACH, 0.25);
  g.fillCircle(bx, by, r);
  g.lineStyle(3, COLOR_BREACH, 0.95);
  g.strokeCircle(bx, by, r);
  g.lineBetween(bx - 8, by - 8, bx + 8, by + 8);
  g.lineBetween(bx - 8, by + 8, bx + 8, by - 8);
}

export type RoutePaintInput = {
  registry: Phaser.Data.DataManager;
  preview: FortifyRoutePreview;
  structures: readonly PlacedStructure[];
  mode?: FortifyRouteMode;
};

/**
 * Paint predicted enemy routes, breach markers, on-route trap rings, and
 * mounted spike accents onto the Fortify world overlay.
 */
export function paintRoutePreview(
  g: Phaser.GameObjects.Graphics,
  p: RoutePaintInput,
): void {
  const mode = p.mode ?? "on";
  if (mode === "off") return;
  if (mode === "targets") {
    for (const lane of p.preview.lanes) {
      if (lane.path.length >= 2) paintBreach(g, lane);
    }
    return;
  }
  for (const lane of p.preview.lanes) {
    paintLane(g, lane, p.preview.isGhostPreview);
  }

  const step = defenseGroundTileStep(p.registry);
  for (const s of p.structures) {
    if (s.ruined === true) continue;
    const mounted = s.typeId === "spike_trap";
    const onRoute = p.preview.trapsOnRoute.has(s.uid);
    if (!mounted && !onRoute) continue;

    const c = defenseTileCenter(s.tileX, s.tileY, p.registry);
    const left = c.x - step / 2;
    const top = c.y - step / 2;
    if (mounted) {
      g.lineStyle(2.5, COLOR_MOUNTED_SPIKE, 0.92);
      g.strokeRect(left + 4, top + 4, step - 8, step - 8);
      const dx = left + step - 11;
      const dy = top + 11;
      const dr = 5;
      g.fillStyle(COLOR_MOUNTED_SPIKE, 0.95);
      g.fillCircle(dx, dy, dr);
    } else {
      g.lineStyle(2, COLOR_TRAP_ON_ROUTE, 0.65);
      g.strokeRect(left + 5, top + 5, step - 10, step - 10);
    }
  }
}

/** Compute and paint the chosen preview; Off skips all route computation. */
export function renderRoutePreview(
  g: Phaser.GameObjects.Graphics,
  p: RoutePreviewInput & { registry: Phaser.Data.DataManager },
  mode: FortifyRouteMode,
): FortifyRoutePreview {
  if (mode === "off") {
    return {
      lanes: [],
      detourPct: 0,
      breachCount: 0,
      isGhostPreview: false,
      trapsOnRoute: new Set(),
    };
  }
  const preview = computeFortifyRoutePreview(p);
  paintRoutePreview(g, {
    registry: p.registry,
    preview,
    structures: p.structures,
    mode,
  });
  return preview;
}
