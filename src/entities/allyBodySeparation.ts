import type { DefensePlayBounds } from "./entityPhysics";

/**
 * Risen bodies are solid on the ground the ally controller walks them on. The
 * controller moves allies by position (their Arcade bodies are inert so it owns
 * every step), which means Arcade colliders never separate them; overlap is
 * resolved here instead, after each frame's movement, as a deterministic
 * circle push-out.
 */
export type CircleBody = { x: number; y: number; radius: number };

/** Axis-aligned solid footprint in world px (rocks, standing structures). */
export type SolidRect = { x: number; y: number; w: number; h: number };

/**
 * Uniform grid over the solid rects: a body tests the few cells its radius
 * touches instead of every rock on the map. Build one per frame from the map's
 * rects and pass it with the same rect list it was built from.
 */
export type SolidRectIndex = {
  cellPx: number;
  minX: number;
  minY: number;
  cols: number;
  rows: number;
  /** Rect indices per cell; null for a cell with no geometry. */
  cells: (number[] | null)[];
};

/** What a body must stay clear of, and where it may stand. */
export type SolidSpace = {
  bounds?: DefensePlayBounds | undefined;
  obstacles?: readonly SolidRect[] | undefined;
  /** Broad phase for `obstacles`; the linear scan runs when it is absent. */
  rectIndex?: SolidRectIndex | undefined;
  /** Bodies that may not overlap but never move (the hero, a standing zombie). */
  blockers?: readonly CircleBody[] | undefined;
};

/**
 * Passes stop as soon as nothing overlaps, so a clear field costs one pass; the
 * cap settles a pile of three or four bodies on the same spot.
 */
const MAX_SEPARATION_PASSES = 8;
/** Below this the two centers count as coincident and are split along +x. */
const CENTER_EPSILON = 0.001;
/** Nearest-free-spot probes: 16 headings per ring, one body radius apart. */
const FREE_SPOT_HEADINGS = 16;
const FREE_SPOT_RINGS = 30;

/**
 * Push every body clear of every other body in `bodies`. A pair splits its
 * overlap evenly, so a crowd balances instead of one body always winning.
 */
export function separateSolidBodies(bodies: CircleBody[]): void {
  if (bodies.length < 2) return;
  for (let pass = 0; pass < MAX_SEPARATION_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < bodies.length; i++) {
      const solid = bodies[i]!;
      for (let j = i + 1; j < bodies.length; j++) {
        if (pushApart(solid, bodies[j]!, 0.5)) moved = true;
      }
    }
    if (!moved) return;
  }
}

/**
 * Move one body clear of `anchors`: bodies it may not overlap but must never
 * move. The body takes the whole gap, so it is shoved aside instead of stopping
 * them dead. The caller runs this every frame, so one pass is enough: a second
 * anchor can re-open a sliver of the first overlap and the next frame closes it.
 */
export function pushBodyOutOfAnchors(
  body: CircleBody,
  anchors: readonly CircleBody[],
): void {
  for (const anchor of anchors) pushApart(body, anchor, 1);
}

/** Move `a` (and `b` by the rest of the gap); true when the circles overlapped. */
function pushApart(a: CircleBody, b: CircleBody, aShare: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const min = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return false;
  const d = Math.sqrt(d2);
  const coincident = d < CENTER_EPSILON;
  const nx = coincident ? 1 : dx / d;
  const ny = coincident ? 0 : dy / d;
  const gap = min - d;
  a.x += nx * gap * aShare;
  a.y += ny * gap * aShare;
  if (aShare < 1) {
    b.x -= nx * gap * (1 - aShare);
    b.y -= ny * gap * (1 - aShare);
  }
  return true;
}

/** Cell width of the rect broad phase, in world px. */
const RECT_INDEX_CELL_PX = 96;

/** Build the broad phase; undefined when the map has no solid rects. */
export function createSolidRectIndex(
  rects: readonly SolidRect[] | undefined,
): SolidRectIndex | undefined {
  if (!rects || rects.length === 0) return undefined;
  const { minX, minY, maxX, maxY } = rectBounds(rects);
  const cols = Math.max(1, Math.ceil((maxX - minX) / RECT_INDEX_CELL_PX));
  const rows = Math.max(1, Math.ceil((maxY - minY) / RECT_INDEX_CELL_PX));
  const cells: (number[] | null)[] = new Array<number[] | null>(
    cols * rows,
  ).fill(null);
  const index: SolidRectIndex = {
    cellPx: RECT_INDEX_CELL_PX,
    minX,
    minY,
    cols,
    rows,
    cells,
  };
  for (let i = 0; i < rects.length; i++) markRectCells(index, rects[i]!, i);
  return index;
}

/** Extent of every rect's footprint. */
function rectBounds(rects: readonly SolidRect[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    if (!rect) continue;
    minX = Math.min(minX, rect.x - rect.w / 2);
    minY = Math.min(minY, rect.y - rect.h / 2);
    maxX = Math.max(maxX, rect.x + rect.w / 2);
    maxY = Math.max(maxY, rect.y + rect.h / 2);
  }
  return { minX, minY, maxX, maxY };
}

/** Add one rect to every cell its footprint touches. */
function markRectCells(
  index: SolidRectIndex,
  rect: SolidRect,
  rectIndex: number,
): void {
  const { minX, minY, cols, rows, cells } = index;
  if (!rect) return;
  const c0 = cellOf(rect.x - rect.w / 2 - minX, cols);
  const c1 = cellOf(rect.x + rect.w / 2 - minX, cols);
  const r0 = cellOf(rect.y - rect.h / 2 - minY, rows);
  const r1 = cellOf(rect.y + rect.h / 2 - minY, rows);
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const bucket = cells[row * cols + col];
      if (bucket) bucket.push(rectIndex);
      else cells[row * cols + col] = [rectIndex];
    }
  }
}

/** Cell that holds `offset` px from the grid origin, clamped to the grid. */
function cellOf(offset: number, count: number): number {
  const cell = Math.floor(offset / RECT_INDEX_CELL_PX);
  return cell < 0 ? 0 : cell >= count ? count - 1 : cell;
}

/**
 * A solid rock or structure is a wall: the body is pushed out of the rect along
 * its shortest exit, so a shove can never leave it inside geometry. With a
 * broad phase only the cells the body touches are tested.
 */
export function pushBodyOutOfRects(
  body: CircleBody,
  rects: readonly SolidRect[],
  index?: SolidRectIndex,
): void {
  if (rects.length === 0) return;
  // Two passes: the exit from one rect can enter the neighbour beside it.
  for (let pass = 0; pass < 2; pass++) {
    const moved = index
      ? pushOutOfIndexedRects(body, rects, index)
      : pushOutOfListedRects(body, rects);
    if (!moved) return;
  }
}

/** Push the body out of every rect in the list; true when it moved. */
function pushOutOfListedRects(
  body: CircleBody,
  rects: readonly SolidRect[],
): boolean {
  let moved = false;
  for (const rect of rects) {
    if (pushOutOfRect(body, rect)) moved = true;
  }
  return moved;
}

/** Push the body out of the rects in the cells its bounds touch. */
function pushOutOfIndexedRects(
  body: CircleBody,
  rects: readonly SolidRect[],
  index: SolidRectIndex,
): boolean {
  const { minX, minY, cols, rows, cells } = index;
  const c0 = cellOf(body.x - body.radius - minX, cols);
  const c1 = cellOf(body.x + body.radius - minX, cols);
  const r0 = cellOf(body.y - body.radius - minY, rows);
  const r1 = cellOf(body.y + body.radius - minY, rows);
  let moved = false;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const bucket = cells[row * cols + col];
      if (!bucket) continue;
      for (const rectIndex of bucket) {
        const rect = rects[rectIndex];
        if (!rect) continue;
        if (pushOutOfRect(body, rect)) moved = true;
      }
    }
  }
  return moved;
}

/** True when the body stands inside the field and clear of every solid. */
export function bodyIsFree(body: CircleBody, space: SolidSpace): boolean {
  const b = space.bounds;
  if (
    b &&
    (body.x < b.minX || body.x > b.maxX || body.y < b.minY || body.y > b.maxY)
  ) {
    return false;
  }
  // The rect test lives in its own function so this check stays small enough
  // to inline into the ring search, which calls it once per probe.
  if (space.obstacles?.length && rectBlocks(body, space)) return false;
  for (const blocker of space.blockers ?? []) {
    const min = body.radius + blocker.radius;
    const dx = body.x - blocker.x;
    const dy = body.y - blocker.y;
    if (dx * dx + dy * dy < min * min) return false;
  }
  return true;
}

/** True when an obstacle rect overlaps the body (broad phase when present). */
function rectBlocks(body: CircleBody, space: SolidSpace): boolean {
  const rects = space.obstacles!;
  const index = space.rectIndex;
  if (index) return indexedRectTouches(body, rects, index);
  for (const rect of rects) {
    if (!rect) continue;
    if (circleTouchesRect(body, rect)) return true;
  }
  return false;
}

/** True when any rect in the cells the body touches overlaps it. */
function indexedRectTouches(
  body: CircleBody,
  rects: readonly SolidRect[],
  index: SolidRectIndex,
): boolean {
  const { minX, minY, cols, rows, cells } = index;
  const c0 = cellOf(body.x - body.radius - minX, cols);
  const c1 = cellOf(body.x + body.radius - minX, cols);
  const r0 = cellOf(body.y - body.radius - minY, rows);
  const r1 = cellOf(body.y + body.radius - minY, rows);
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const bucket = cells[row * cols + col];
      if (!bucket) continue;
      for (const rectIndex of bucket) {
        if (circleTouchesRect(body, rects[rectIndex]!)) return true;
      }
    }
  }
  return false;
}

/** True when the circle overlaps the rect (an exact touch is clear). */
function circleTouchesRect(body: CircleBody, rect: SolidRect): boolean {
  const nx = clamp(body.x, rect.x - rect.w / 2, rect.x + rect.w / 2);
  const ny = clamp(body.y, rect.y - rect.h / 2, rect.y + rect.h / 2);
  const dx = body.x - nx;
  const dy = body.y - ny;
  return dx * dx + dy * dy < body.radius * body.radius;
}

/** Push the body out of one rect along the shortest exit; true when it moved. */
function pushOutOfRect(body: CircleBody, rect: SolidRect): boolean {
  const hw = rect.w / 2;
  const hh = rect.h / 2;
  const nx = clamp(body.x, rect.x - hw, rect.x + hw);
  const ny = clamp(body.y, rect.y - hh, rect.y + hh);
  const dx = body.x - nx;
  const dy = body.y - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= body.radius * body.radius) return false;
  if (d2 > CENTER_EPSILON * CENTER_EPSILON) {
    const d = Math.sqrt(d2);
    const push = body.radius - d;
    body.x += (dx / d) * push;
    body.y += (dy / d) * push;
    return true;
  }
  // Centre inside the footprint: leave through the nearest face.
  const left = body.x - (rect.x - hw);
  const right = rect.x + hw - body.x;
  const top = body.y - (rect.y - hh);
  const bottom = rect.y + hh - body.y;
  const exit = Math.min(left, right, top, bottom);
  if (exit === left) body.x = rect.x - hw - body.radius;
  else if (exit === right) body.x = rect.x + hw + body.radius;
  else if (exit === top) body.y = rect.y - hh - body.radius;
  else body.y = rect.y + hh + body.radius;
  return true;
}

/**
 * Nearest clear point around the body, searched in rings so the result is
 * deterministic. Used when the plain push-out cannot win: a field edge turns a
 * shove back into the hero, or a rock and a body pin a third body in a corner.
 */
export function nearestFreeSpot(
  body: CircleBody,
  space: SolidSpace,
): { x: number; y: number } | null {
  const step = Math.max(6, body.radius);
  const probe: CircleBody = { x: 0, y: 0, radius: body.radius };
  for (let ring = 1; ring <= FREE_SPOT_RINGS; ring++) {
    const reach = ring * step;
    for (let i = 0; i < FREE_SPOT_HEADINGS; i++) {
      const angle = (i / FREE_SPOT_HEADINGS) * Math.PI * 2;
      probe.x = body.x + Math.cos(angle) * reach;
      probe.y = body.y + Math.sin(angle) * reach;
      if (bodyIsFree(probe, space)) return { x: probe.x, y: probe.y };
    }
  }
  return null;
}

/**
 * Settle one body after this frame's movement: clear of obstacles, clear of the
 * anchors it may not overlap, inside the field. If those rules conflict (a
 * clamp would put it back inside the hero or a rock), take the nearest free
 * spot instead of leaving it in an invalid place. `safe` is the last place this
 * body stood clear; it is updated in place and used when the ring search finds
 * nothing. Returns true when the body needed that rescue.
 */
export function settleSolidBody(
  body: CircleBody,
  space: SolidSpace,
  safe?: { x: number; y: number },
): boolean {
  if (space.obstacles) {
    pushBodyOutOfRects(body, space.obstacles, space.rectIndex);
  }
  if (space.blockers?.length) pushBodyOutOfAnchors(body, space.blockers);
  // Only the field edge can undo a push-out, so a body the clamp leaves alone
  // is settled: skip the free check that every clear body would pay for.
  if (!clampToBounds(body, space.bounds) || bodyIsFree(body, space)) {
    rememberFree(body, safe);
    return false;
  }
  const spot = nearestFreeSpot(body, space);
  if (spot) {
    body.x = spot.x;
    body.y = spot.y;
  } else if (safe) {
    // Every probe was solid: go back to the last place this body was clear.
    body.x = safe.x;
    body.y = safe.y;
    clampToBounds(body, space.bounds);
  }
  rememberFree(body, safe);
  return true;
}

/** Keep the last position known to be clear, for the rescue fallback. */
function rememberFree(body: CircleBody, safe?: { x: number; y: number }): void {
  if (!safe) return;
  safe.x = body.x;
  safe.y = body.y;
}

/** Keep the centre inside the field; true when it had to move. */
function clampToBounds(
  body: CircleBody,
  bounds: DefensePlayBounds | undefined,
): boolean {
  if (!bounds) return false;
  const x = clamp(body.x, bounds.minX, bounds.maxX);
  const y = clamp(body.y, bounds.minY, bounds.maxY);
  if (x === body.x && y === body.y) return false;
  body.x = x;
  body.y = y;
  return true;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}
