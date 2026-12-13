import type Phaser from "phaser";

/** True when a pointer sits over the scene's own interactive object or a child. */
export function isPointerOverInteractive(
  scene: Phaser.Scene,
  pointer: Phaser.Input.Pointer,
): boolean {
  const hits = scene.input.hitTestPointer(pointer);
  for (const hit of hits) {
    if (hasInteractiveInput(hit as Phaser.GameObjects.GameObject)) return true;
  }
  return false;
}

/** True when the object, or a container above it, takes input. */
function hasInteractiveInput(obj: Phaser.GameObjects.GameObject): boolean {
  let node: Phaser.GameObjects.GameObject | null = obj;
  while (node) {
    if (node.input?.enabled) return true;
    const parent: Phaser.GameObjects.Container | null =
      (
        node as Phaser.GameObjects.GameObject & {
          parentContainer?: Phaser.GameObjects.Container;
        }
      ).parentContainer ?? null;
    node = parent;
  }
  return false;
}
