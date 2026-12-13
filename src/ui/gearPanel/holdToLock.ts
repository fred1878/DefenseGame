import type Phaser from "phaser";

/** How long a bag tile or a bag slip must be held to lock or unlock it. */
export const ITEM_LOCK_HOLD_MS = 450;

/**
 * Time a press on a tap zone, so the same zone answers a tap and a hold: the
 * hold fires `onHold` once the finger has stayed on it for `ITEM_LOCK_HOLD_MS`.
 *
 * The zone keeps its own pointerup handler as the tap. It asks the returned
 * guard first, and the guard answers true for the release that ends a hold, so
 * a hold never also selects. A finger that lifts (or slides off) before the
 * threshold only cancels the timer.
 */
export function bindHold(
  scene: Phaser.Scene,
  zone: Phaser.GameObjects.Rectangle,
  onHold: () => void,
): () => boolean {
  let fired = false;
  let timer: Phaser.Time.TimerEvent | null = null;
  const cancel = () => {
    timer?.remove();
    timer = null;
  };
  zone.on("pointerdown", () => {
    fired = false;
    cancel();
    timer =
      scene.time?.delayedCall?.(ITEM_LOCK_HOLD_MS, () => {
        timer = null;
        // A finger already off the tile is a tap, not a hold.
        if (scene.input?.activePointer?.isDown === false) return;
        fired = true;
        onHold();
      }) ?? null;
  });
  zone.on("pointerup", cancel);
  zone.on("pointerout", cancel);
  return () => {
    if (!fired) return false;
    fired = false;
    return true;
  };
}
