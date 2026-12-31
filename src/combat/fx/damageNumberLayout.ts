import { damageNumberPose, type ActiveDamageNumber } from "./damageNumbers";
import {
  damageNumbersConfig,
  type DamageNumbersConfig,
} from "../../config/damageNumbers";

export type LayoutView = {
  x: number;
  y: number;
  right: number;
  bottom: number;
};

export type LabelSize = { width: number; height: number };
type LabelBox = { l: number; r: number; t: number; b: number };
type LayoutOffset = { dx: number; dy: number };
export type LiveLabel = { entry: ActiveDamageNumber; size: LabelSize };

const PAD = 3;

function overlapArea(a: LabelBox, b: LabelBox): number {
  const w = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l));
  const h = Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  return w * h;
}

function progress(elapsed: number, duration: number): number {
  const t = Math.min(1, Math.max(0, elapsed / Math.max(1, duration)));
  return t * (2 - t);
}

/**
 * Conservative bounds of everything a label can draw from `fromMs` until it
 * expires. Analytic, so waves and jitter between sampled frames are covered.
 */
export function sweptBounds(
  entry: ActiveDamageNumber,
  size: LabelSize,
  fromMs: number,
  cfg: Readonly<DamageNumbersConfig> = damageNumbersConfig(),
): LabelBox {
  const motion = cfg.styles[entry.kind].motion;
  const elapsed = Math.min(
    motion.durationMs,
    Math.max(0, fromMs - entry.spawnedAtMs),
  );
  const p0 = progress(elapsed, motion.durationMs);
  const x0 = entry.startX + (entry.layoutDx ?? 0) + motion.driftX * p0;
  const x1 = entry.startX + (entry.layoutDx ?? 0) + motion.driftX;
  const y0 = entry.startY + (entry.layoutDy ?? 0) + motion.driftY * p0;
  const y1 = entry.startY + (entry.layoutDy ?? 0) + motion.driftY;
  // Pop eases down to 1, so the scale now is the largest remaining scale.
  const scale = Math.max(
    1,
    damageNumberPose(entry, entry.spawnedAtMs + elapsed, cfg, false).scale,
  );
  const jx = Math.abs(motion.waveAmp ?? 0) + Math.abs(motion.jitterPx ?? 0);
  const jy = Math.abs(motion.jitterPx ?? 0) * 0.6;
  const hw = (size.width * scale) / 2 + PAD;
  const hh = (size.height * scale) / 2 + PAD;
  return {
    l: Math.min(x0, x1) - hw - jx,
    r: Math.max(x0, x1) + hw + jx,
    t: Math.min(y0, y1) - hh - jy,
    b: Math.max(y0, y1) + hh + jy,
  };
}

function shifted(box: LabelBox, dx: number, dy: number): LabelBox {
  return { l: box.l + dx, r: box.r + dx, t: box.t + dy, b: box.b + dy };
}

function clampAxis(lo: number, hi: number, min: number, max: number): number {
  if (lo < min || hi - lo > max - min) return min - lo;
  if (hi > max) return max - hi;
  return 0;
}

type Candidate = {
  layout: LayoutOffset;
  placed: LayoutOffset;
};

type Scored = Candidate & { area: number };

/** Prefer less overlap, then the nearest spot, then the upper one. */
function better(a: Scored, b: Scored): boolean {
  if (a.area !== b.area) return a.area < b.area;
  const da = Math.hypot(a.layout.dx, a.layout.dy);
  const db = Math.hypot(b.layout.dx, b.layout.dy);
  if (da !== db) return da < db;
  return a.layout.dy < b.layout.dy;
}

/**
 * Pick a fixed offset within one label width sideways, one label height up
 * and half a label height down. Camera clamping is applied afterwards.
 * If no allowed spot is free, return the one with the least overlap area.
 */
export function placeDamageNumber(
  entry: ActiveDamageNumber,
  size: LabelSize,
  live: ReadonlyArray<LiveLabel>,
  nowMs: number,
  view?: LayoutView,
): LayoutOffset {
  const cfg = damageNumbersConfig();
  const base = sweptBounds(
    { ...entry, layoutDx: 0, layoutDy: 0 },
    size,
    nowMs,
    cfg,
  );
  const obstacles = live.map((item) =>
    sweptBounds(item.entry, item.size, nowMs, cfg),
  );
  // Keep labels of visible targets on screen. A target far outside the camera
  // stays outside rather than pulling its number into view.
  const clampView =
    view !== undefined &&
    entry.startX >= view.x &&
    entry.startX <= view.right &&
    entry.startY >= view.y &&
    entry.startY <= view.bottom;

  const score = (layout: LayoutOffset): Scored => {
    let placed = layout;
    if (clampView) {
      const b = shifted(base, layout.dx, layout.dy);
      placed = {
        dx: layout.dx + clampAxis(b.l, b.r, view!.x, view!.right),
        dy: layout.dy + clampAxis(b.t, b.b, view!.y, view!.bottom),
      };
    }
    const box = shifted(base, placed.dx, placed.dy);
    let area = 0;
    for (const o of obstacles) area += overlapArea(box, o);
    // Ignore floating-point noise so equal overlaps use the distance tie-break.
    return { layout, placed, area: Math.round(area * 1000) / 1000 };
  };

  let best = score({ dx: 0, dy: 0 });
  if (best.area === 0) return best.placed;
  for (let row = -4; row <= 2; row++) {
    for (let col = -4; col <= 4; col++) {
      const next = score({
        dx: (col * size.width) / 4,
        dy: (row * size.height) / 4,
      });
      if (better(next, best)) best = next;
    }
  }
  return best.placed;
}
