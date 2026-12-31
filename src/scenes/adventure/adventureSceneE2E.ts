import type Phaser from "phaser";
import { interactiveObjectScreenRect } from "../../ui/touch/touchButton";

function collectFrom(
  objects: readonly Phaser.GameObjects.GameObject[],
  out: Record<string, { x: number; y: number }>,
  camera: Phaser.Cameras.Scene2D.Camera,
): void {
  for (const obj of objects) {
    const testId = obj.getData("testid") as string | undefined;
    if (testId) {
      const rect = interactiveObjectScreenRect(obj, camera);
      if (rect) {
        out[testId] = {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
        };
      }
    }
    const list = (obj as Phaser.GameObjects.Container).list;
    if (Array.isArray(list)) collectFrom(list, out, camera);
  }
}

/** Touch targets for Playwright (`adventure-attack`, `adventure-flee`, interactions). */
export function adventureSceneE2eTapTargets(
  scene: Phaser.Scene,
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  const camera = scene.cameras.main;
  collectFrom(scene.children.list, out, camera);
  return out;
}
