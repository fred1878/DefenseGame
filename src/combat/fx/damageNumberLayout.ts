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

const PAD = 3;
const STEP_Y = 18;
const STEP_X = 22;
const SAMPLE_MS = 40;

type Box = { l: number; r: number; t: number; b: number };

function overlaps(a: Box, b: Box): boolean {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
}

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Swept bounds of a label from `fromMs` until it expires, including pop scale. */
export function sweptBounds(
  entry: ActiveDamageNumber,
  size: LabelSize,
  fromMs: number,
  cfg?: Readonly<DamageNumbersConfig>,
  reducedMotion = false,
): Box {
  const duration = (cfg ?? damageNumbersConfig()).styles[entry.kind].motion
    .durationMs;
  const end = entry.spawnedAtMs + duration;
  let box: Box | null = null;
  const start = Math.max(fromMs, entry.spawnedAtMs);
  for (let t = start; t <= end + SAMPLE_MS; t += SAMPLE_MS) {
    const pose = damageNumberPose(entry, Math.min(t, end), cfg, reducedMotion);
    const hw = (size.width * pose.scale) / 2 + PAD;
    const hh = (size.height * pose.scale) / 2 + PAD;
    const next = {
      l: pose.x - hw,
      r: pose.x + hw,
      t: pose.y - hh,
      b: pose.y + hh,
    };
    if (!box) box = next;
    else {
      box.l = Math.min(box.l, next.l);
      box.r = Math.max(box.r, next.r);
      box.t = Math.min(box.t, next.t);
      box.b = Math.max(box.b, next.b);
    }
  }
  return (
    box ?? {
      l: entry.startX,
      r: entry.startX,
      t: entry.startY,
      b: entry.startY,
    }
  );
}

function shifted(box: Box, dx: number, dy: number): Box {
  return { l: box.l + dx, r: box.r + dx, t: box.t + dy, b: box.b + dy };
}

function candidates(): Array<{ dx: number; dy: number }> {
  const out = [{ dx: 0, dy: 0 }];
  for (let ring = 1; ring <= 6; ring++) {
    out.push({ dx: 0, dy: -ring * STEP_Y });
    out.push({ dx: -ring * STEP_X, dy: -Math.floor(ring / 2) * STEP_Y });
    out.push({ dx: ring * STEP_X, dy: -Math.floor(ring / 2) * STEP_Y });
    out.push({ dx: -ring * STEP_X, dy: 0 });
    out.push({ dx: ring * STEP_X, dy: 0 });
  }
  return out;
}

const CANDIDATES = candidates();

function inside(box: Box, view: LayoutView | undefined): boolean {
  if (!view) return true;
  return (
    box.l >= view.x &&
    box.r <= view.right &&
    box.t >= view.y &&
    box.b <= view.bottom
  );
}

/**
 * Pick a fixed offset for a new label so its swept path misses other live
 * damage numbers. Existing labels keep their offsets. Deterministic.
 */
export function placeDamageNumber(
  entry: ActiveDamageNumber,
  size: LabelSize,
  live: ReadonlyArray<{ entry: ActiveDamageNumber; size: LabelSize }>,
  nowMs: number,
  view?: LayoutView,
  cfg?: Readonly<DamageNumbersConfig>,
  reducedMotion = false,
): { dx: number; dy: number } {
  const base = sweptBounds(
    { ...entry, layoutDx: 0, layoutDy: 0 },
    size,
    nowMs,
    cfg,
    reducedMotion,
  );
  const others = live
    .filter((item) => item.entry.id !== entry.id)
    .map((item) =>
      sweptBounds(item.entry, item.size, nowMs, cfg, reducedMotion),
    );
  let best = { dx: 0, dy: 0, cost: Infinity };
  for (const c of CANDIDATES) {
    const box = shifted(base, c.dx, c.dy);
    let cost = 0;
    for (const other of others) cost += overlapArea(box, other);
    const offscreen = !inside(
      {
        l: entry.startX + c.dx - size.width / 2,
        r: entry.startX + c.dx + size.width / 2,
        t: entry.startY + c.dy - size.height / 2,
        b: entry.startY + c.dy + size.height / 2,
      },
      view,
    );
    if (cost === 0 && !offscreen) return c;
    const ranked = cost + (offscreen ? 1e6 : 0);
    if (ranked < best.cost) best = { dx: c.dx, dy: c.dy, cost: ranked };
  }
  return { dx: best.dx, dy: best.dy };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return overlaps(a, b);
}
