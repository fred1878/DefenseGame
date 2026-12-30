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

function labelBoxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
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

type Prepared = {
  base: LabelBox;
  obstacles: Array<{ id: number; spawnedAtMs: number; box: LabelBox }>;
  candidates: LayoutOffset[];
};

function prepare(
  entry: ActiveDamageNumber,
  size: LabelSize,
  live: ReadonlyArray<LiveLabel>,
  nowMs: number,
  view: LayoutView | undefined,
): Prepared {
  const cfg = damageNumbersConfig();
  const base = sweptBounds(
    { ...entry, layoutDx: 0, layoutDy: 0 },
    size,
    nowMs,
    cfg,
  );
  const obstacles = live.map((item) => ({
    id: item.entry.id,
    spawnedAtMs: item.entry.spawnedAtMs,
    box: sweptBounds(item.entry, item.size, nowMs, cfg),
  }));

  const raw: LayoutOffset[] = [{ dx: 0, dy: 0 }];
  if (entry.layoutDx !== undefined) {
    raw.unshift({ dx: entry.layoutDx, dy: entry.layoutDy! });
  }
  const w = base.r - base.l;
  const h = base.b - base.t;
  // A grid sized to the label, plus positions directly beside each live label.
  for (let row = -5; row <= 3; row++) {
    for (let col = -3; col <= 3; col++) {
      raw.push({ dx: (col * w) / 2, dy: (row * h) / 2 });
    }
  }
  for (const o of obstacles) {
    raw.push(
      // A fraction of a pixel keeps floating-point rounding from touching edges.
      { dx: 0, dy: o.box.t - base.b - 0.01 },
      { dx: 0, dy: o.box.b - base.t + 0.01 },
      { dx: o.box.l - base.r - 0.01, dy: 0 },
      { dx: o.box.r - base.l + 0.01, dy: 0 },
    );
  }

  // Keep labels of visible targets on screen. A target far outside the camera
  // stays outside rather than pulling its number into view.
  const clampView =
    view !== undefined &&
    entry.startX >= view.x &&
    entry.startX <= view.right &&
    entry.startY >= view.y &&
    entry.startY <= view.bottom;
  const keepInView = (c: LayoutOffset): LayoutOffset => {
    if (!clampView) return c;
    const b = shifted(base, c.dx, c.dy);
    return {
      dx: c.dx + clampAxis(b.l, b.r, view!.x, view!.right),
      dy: c.dy + clampAxis(b.t, b.b, view!.y, view!.bottom),
    };
  };
  const first = keepInView(raw[0]!);
  const rest = raw
    .slice(1)
    .map(keepInView)
    // Prefer nearby spots, and upward rather than downward.
    .map((c, i) => ({
      c,
      i,
      d: Math.hypot(c.dx, c.dy) + (c.dy > 0 ? c.dy * 0.5 : 0),
    }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.c);
  return {
    base,
    obstacles,
    candidates: [first, ...rest],
  };
}

/**
 * Pick a fixed offset for a label so its remaining swept path misses every
 * other live damage number. Returns null when there is no free spot.
 */
export function placeDamageNumber(
  entry: ActiveDamageNumber,
  size: LabelSize,
  live: ReadonlyArray<LiveLabel>,
  nowMs: number,
  view?: LayoutView,
): LayoutOffset | null {
  const p = prepare(entry, size, live, nowMs, view);
  for (const c of p.candidates) {
    const box = shifted(p.base, c.dx, c.dy);
    if (!p.obstacles.some((o) => labelBoxesOverlap(box, o.box))) return c;
  }
  return null;
}

/**
 * When no spot is free, choose the spot that displaces the fewest and oldest
 * labels. The caller must remove (or merge) every returned label.
 */
export function displacementForDamageNumber(
  entry: ActiveDamageNumber,
  size: LabelSize,
  live: ReadonlyArray<LiveLabel>,
  nowMs: number,
  view?: LayoutView,
): LayoutOffset & { removeIds: number[] } {
  const p = prepare(entry, size, live, nowMs, view);
  let best = {
    ...p.candidates[0]!,
    removeIds: [] as number[],
    count: Infinity,
    newest: Infinity,
  };
  for (const c of p.candidates) {
    const box = shifted(p.base, c.dx, c.dy);
    const hits = p.obstacles.filter((o) => labelBoxesOverlap(box, o.box));
    let newest = -Infinity;
    for (const hit of hits) newest = Math.max(newest, hit.spawnedAtMs);
    if (
      hits.length < best.count ||
      (hits.length === best.count && newest < best.newest)
    ) {
      best = {
        dx: c.dx,
        dy: c.dy,
        removeIds: hits.map((h) => h.id),
        count: hits.length,
        newest,
      };
    }
  }
  return { dx: best.dx, dy: best.dy, removeIds: best.removeIds };
}
