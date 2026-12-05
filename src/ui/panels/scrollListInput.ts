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

/** Enable hit targets that overlap the viewport; disable the ones that do not. */
export function syncListInputToViewport(
  listContent: Phaser.GameObjects.GameObject,
  viewportTop: number,
  viewportBottom: number,
): void {
  const visit = (go: InputNode): void => {
    const input = go.input;
    if (input?.hitArea) {
      const rect = interactiveObjectScreenRect(go);
      // No measured rect means we cannot tell, so leave the flag alone.
      if (rect != null) {
        const onScreen =
          rect.height > 0 &&
          rect.y < viewportBottom &&
          rect.y + rect.height > viewportTop;
        if (!onScreen) {
          if (input.enabled) {
            input.enabled = false;
            heldOffscreen.add(go);
          }
        } else if (heldOffscreen.has(go)) {
          input.enabled = true;
          heldOffscreen.delete(go);
        }
      }
    }
    for (const child of go.list ?? []) visit(child as InputNode);
  };
  visit(listContent as InputNode);
}
