import type Phaser from "phaser";
import { interactiveObjectScreenRect } from "../touch/touchButton";

/**
 * Rows scrolled out of a masked list stay `visible`, so Phaser still hit-tests
 * them and the touch overlay still outlines them. Remember the ones this pass
 * turns off so a later scroll can turn those back on without enabling a
 * control the panel itself disabled.
 */
const heldOffscreen = new WeakSet<Phaser.GameObjects.GameObject>();

type InputNode = Phaser.GameObjects.GameObject & {
  input?: { enabled: boolean; hitArea?: unknown } | null;
  list?: Phaser.GameObjects.GameObject[];
};

function overlapsViewport(
  rect: { y: number; height: number },
  viewportTop: number,
  viewportBottom: number,
): boolean {
  return (
    rect.height > 0 &&
    rect.y < viewportBottom &&
    rect.y + rect.height > viewportTop
  );
}

/** Turn one hit target off when it misses the viewport, and back on when it returns. */
function syncHitToViewport(
  go: InputNode,
  input: { enabled: boolean },
  viewportTop: number,
  viewportBottom: number,
): void {
  const rect = interactiveObjectScreenRect(go);
  // No measured rect means we cannot tell, so leave the flag alone.
  if (rect == null) return;
  if (!overlapsViewport(rect, viewportTop, viewportBottom)) {
    if (!input.enabled) return;
    input.enabled = false;
    heldOffscreen.add(go);
    return;
  }
  if (!heldOffscreen.has(go)) return;
  input.enabled = true;
  heldOffscreen.delete(go);
}

/** Enable hit targets that overlap the viewport; disable the ones that do not. */
export function syncListInputToViewport(
  listContent: Phaser.GameObjects.GameObject,
  viewportTop: number,
  viewportBottom: number,
): void {
  const visit = (go: InputNode): void => {
    const input = go.input;
    if (input?.hitArea) {
      syncHitToViewport(go, input, viewportTop, viewportBottom);
    }
    for (const child of go.list ?? []) visit(child as InputNode);
  };
  visit(listContent as InputNode);
}
