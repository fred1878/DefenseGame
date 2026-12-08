/**
 * Risen bodies are solid on the ground the ally controller walks them on. The
 * controller moves allies by position (their Arcade bodies are inert so it owns
 * every step), which means Arcade colliders never separate them; overlap is
 * resolved here instead, after each frame's movement, as a deterministic
 * circle push-out.
 */
export type CircleBody = { x: number; y: number; radius: number };

/**
 * Passes stop as soon as nothing overlaps, so a clear field costs one pass; the
 * cap settles a pile of three or four bodies on the same spot.
 */
const MAX_SEPARATION_PASSES = 8;
/** Below this the two centers count as coincident and are split along +x. */
const CENTER_EPSILON = 0.001;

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
