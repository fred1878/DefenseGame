/**
 * Tap handling for the talent screen, kept out of the panel class.
 *
 * The panel paints invisible tap rectangles and hit-tests them itself (Phaser
 * zones inside a modal container never get the pointer), so the gesture is a
 * small state machine over those rectangles: a tap is a press and a release on
 * the same target by the same pointer, and two taps on one node learn a rank.
 */

/** One tap rectangle in panel (screen-fixed) coordinates. */
export type TalentTapRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  onTap: () => void;
};

/** Two taps on one node inside this window learn a rank. */
export const DOUBLE_TAP_MS = 600;

const NODE_PREFIX = "node-";

/** Tap rect under a panel-space point, first registration wins. */
export function tapIdAt(
  taps: ReadonlyMap<string, TalentTapRect>,
  x: number,
  y: number,
): string | null {
  for (const [id, tap] of taps) {
    if (
      x >= tap.x - tap.w / 2 &&
      x <= tap.x + tap.w / 2 &&
      y >= tap.y - tap.h / 2 &&
      y <= tap.y + tap.h / 2
    ) {
      return id;
    }
  }
  return null;
}

/** Node id of a node tap id, or null for a chip, nav row or pact gem. */
export function nodeIdOf(tapId: string): string | null {
  return tapId.startsWith(NODE_PREFIX) ? tapId.slice(NODE_PREFIX.length) : null;
}

/** A second tap on the same node inside the window. */
export function isDoubleTap(
  lastTapId: string | null,
  lastTapAt: number,
  tapId: string,
  now: number,
): boolean {
  return (
    nodeIdOf(tapId) !== null &&
    lastTapId === tapId &&
    now - lastTapAt <= DOUBLE_TAP_MS
  );
}

/** What a pointer hands the gesture; a Phaser pointer satisfies it. */
export type TalentPointer = { readonly x: number; readonly y: number };

export type TalentTapGestureOpts = {
  /** The rectangles the last paint registered. */
  taps(): ReadonlyMap<string, TalentTapRect>;
  /** True once the panel is destroyed: no tap runs. */
  stopped(): boolean;
  /** A press landed off a node: put the hover preview away. */
  hideHover(): void;
  /** A tap landed on a node: float its requirement line. */
  showHover(nodeId: string): void;
  /** A second tap on a node: learn a rank on top of the selection. */
  learn(): void;
  /** Clock, for the double-tap window. */
  now?(): number;
};

export type TalentTapGesture = {
  down(pointer: TalentPointer & { id: number }): void;
  up(pointer: TalentPointer & { id: number }): void;
  cancel(): void;
  move(pointer: TalentPointer): void;
};

export function createTalentTapGesture(
  opts: TalentTapGestureOpts,
): TalentTapGesture {
  const now = opts.now ?? Date.now;
  let pressedTapId: string | null = null;
  let pressedPointerId: number | null = null;
  /** Last node tap, for "tap, then tap again to learn". */
  let lastNodeTapId: string | null = null;
  let lastNodeTapAt = 0;

  const follow = (tapId: string): void => {
    const nodeId = nodeIdOf(tapId);
    if (nodeId !== null) opts.showHover(nodeId);
  };

  return {
    down(pointer) {
      const id = opts.stopped()
        ? null
        : tapIdAt(opts.taps(), pointer.x, pointer.y);
      pressedTapId = id;
      pressedPointerId = id === null ? null : pointer.id;
      if (id === null || nodeIdOf(id) === null) opts.hideHover();
    },

    up(pointer) {
      const pressedTap = pressedTapId;
      const pressedPointer = pressedPointerId;
      pressedTapId = null;
      pressedPointerId = null;
      // A tap is a press and a release on the same target by the same pointer,
      // so a drag that ends over a node does not select it.
      if (opts.stopped() || pressedTap === null) return;
      if (pressedPointer !== pointer.id) return;
      if (tapIdAt(opts.taps(), pointer.x, pointer.y) !== pressedTap) return;
      // Tap a node to read it, tap the same node again to learn a rank. The
      // second tap re-selects first so it always spends on the node under the
      // finger, even if the first tap only arrived in this frame.
      const nodeTap = nodeIdOf(pressedTap) !== null;
      const at = now();
      if (isDoubleTap(lastNodeTapId, lastNodeTapAt, pressedTap, at)) {
        lastNodeTapId = null;
        lastNodeTapAt = 0;
        opts.taps().get(pressedTap)?.onTap();
        opts.learn();
        follow(pressedTap);
        return;
      }
      lastNodeTapId = nodeTap ? pressedTap : null;
      lastNodeTapAt = nodeTap ? at : 0;
      opts.taps().get(pressedTap)?.onTap();
      follow(pressedTap);
    },

    cancel() {
      pressedTapId = null;
      pressedPointerId = null;
      lastNodeTapId = null;
      lastNodeTapAt = 0;
    },

    /**
     * Hovering a node floats the same requirement line the card shows, so the
     * price of reaching it reads before a tap spends the point.
     */
    move(pointer) {
      if (opts.stopped()) return;
      const id = tapIdAt(opts.taps(), pointer.x, pointer.y);
      const nodeId = id === null ? null : nodeIdOf(id);
      if (nodeId === null) {
        opts.hideHover();
        return;
      }
      opts.showHover(nodeId);
    },
  };
}
