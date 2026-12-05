import type Phaser from "phaser";
import type { ScreenRect } from "../ui/layout/screenLayout";
import { interactiveObjectScreenRect } from "../ui/touch/touchButton";

export type CollectInteractiveScreenRectsOptions = {
  /** Game objects to omit (e.g. touch-debug overlay graphics). */
  skip?: Iterable<Phaser.GameObjects.GameObject>;
  camera?: Phaser.Cameras.Scene2D.Camera;
};

type Renderable = Phaser.GameObjects.GameObject & {
  visible?: boolean;
  willRender?: (camera: Phaser.Cameras.Scene2D.Camera) => boolean;
};

/**
 * Same gate Phaser's input hit test uses: an object (and each ancestor the
 * walk already passed) must still render. A closed building menu stays built
 * but hidden, so its hit areas are not candidates.
 */
function rendersForInput(
  go: Phaser.GameObjects.GameObject,
  camera: Phaser.Cameras.Scene2D.Camera | undefined,
): boolean {
  const node = go as Renderable;
  if (camera && typeof node.willRender === "function") {
    return node.willRender(camera);
  }
  return node.visible !== false;
}

/**
 * Walk the scene display list and collect screen rects for every enabled
 * interactive hit area (standard Phaser `input` + `hitArea` setup) that can
 * still receive a tap. Hidden containers are skipped with everything inside
 * them, matching `InputManager.inputCandidate`.
 */
export function collectInteractiveScreenRects(
  scene: Phaser.Scene,
  options?: CollectInteractiveScreenRectsOptions,
): ScreenRect[] {
  const skip = new Set(options?.skip ?? []);
  const seen = new WeakSet<Phaser.GameObjects.GameObject>();
  const out: ScreenRect[] = [];
  const camera = options?.camera ?? scene.cameras?.main;

  const pushObject = (go: Phaser.GameObjects.GameObject): void => {
    if (skip.has(go) || seen.has(go)) return;
    const input = go.input;
    if (!go.active || !input?.enabled || !input.hitArea) return;
    const rect = interactiveObjectScreenRect(go, camera);
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    seen.add(go);
    out.push(rect);
  };

  const visit = (go: Phaser.GameObjects.GameObject): void => {
    if (skip.has(go) || !rendersForInput(go, camera)) return;
    pushObject(go);
    const container = go as Phaser.GameObjects.Container;
    if (!container.list?.length) return;
    for (const child of container.list) {
      visit(child as Phaser.GameObjects.GameObject);
    }
  };

  for (const child of scene.children.list) {
    visit(child as Phaser.GameObjects.GameObject);
  }

  return out;
}
