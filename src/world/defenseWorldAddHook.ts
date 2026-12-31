import type Phaser from "phaser";
import { adoptDefenseWorldObject } from "./defenseWorldLayer";

const SUPPRESS_WORLD_ADOPT_KEY = "defenseSuppressWorldAdopt";
/** Marks a factory method this hook already wrapped, so a re-install cannot nest it. */
const WRAPPED_FACTORY_FLAG = "defenseWorldAdoptWrapped";
export const DEFENSE_WORLD_LAYER_REGISTRY_KEY = "defenseWorldLayer";

/** HUD / overlay factories use scrollFactor 0 after create; skip auto-adopt while active. */
export function runDefenseUiFactory<T>(scene: Phaser.Scene, fn: () => T): T {
  scene.registry.set(SUPPRESS_WORLD_ADOPT_KEY, true);
  try {
    return fn();
  } finally {
    scene.registry.remove(SUPPRESS_WORLD_ADOPT_KEY);
  }
}

/** Factories that create play-area world display objects during Defense. */
const ADD_WORLD_FACTORY_METHODS = [
  "existing",
  "graphics",
  "image",
  "sprite",
  "particles",
  "circle",
  "rectangle",
  "ellipse",
  "arc",
  "line",
  "text",
  // Damage numbers are BitmapText; without this the UI camera drew each one a
  // second time at its world coordinates (a ghost up and left of the hit).
  "bitmapText",
  "tileSprite",
  "renderTexture",
  "zone",
  "star",
  "polygon",
  "mesh",
  "nineslice",
] as const;

const PHYSICS_ADD_WORLD_METHODS = [
  "sprite",
  "staticSprite",
  "image",
  "staticImage",
] as const;

function adoptCreatedWorldObject(
  scene: Phaser.Scene,
  go: Phaser.GameObjects.GameObject,
): void {
  if (scene.registry.get(SUPPRESS_WORLD_ADOPT_KEY) === true) return;
  const worldLayer = scene.registry.get(DEFENSE_WORLD_LAYER_REGISTRY_KEY) as
    | Phaser.GameObjects.Layer
    | undefined;
  if (worldLayer) adoptDefenseWorldObject(go, worldLayer);
}

function isWrappedFactory(fn: unknown): boolean {
  return (
    typeof fn === "function" &&
    (fn as unknown as Record<string, unknown>)[WRAPPED_FACTORY_FLAG] === true
  );
}

function wrapFactoryMethod<T extends Phaser.GameObjects.GameObject>(
  scene: Phaser.Scene,
  original: (...args: unknown[]) => T,
): (...args: unknown[]) => T {
  const wrapped = (...args: unknown[]): T => {
    const go = original(...args);
    adoptCreatedWorldObject(scene, go);
    return go;
  };
  (wrapped as unknown as Record<string, unknown>)[WRAPPED_FACTORY_FLAG] = true;
  return wrapped;
}

function patchFactoryRecord(
  scene: Phaser.Scene,
  target: object,
  methodNames: readonly string[],
): void {
  const record = target as Record<string, unknown>;
  for (const name of methodNames) {
    const original = record[name];
    if (typeof original !== "function" || isWrappedFactory(original)) {
      continue;
    }
    const bound = (...args: unknown[]) =>
      (original as (...args: unknown[]) => Phaser.GameObjects.GameObject).apply(
        target,
        args,
      );
    record[name] = wrapFactoryMethod(scene, bound);
  }
}

/** Point the hook at this run's world layer (DefenseScene is restarted across nights). */
export function setDefenseWorldLayerTarget(
  scene: Phaser.Scene,
  worldLayer: Phaser.GameObjects.Layer,
): void {
  scene.registry.set(DEFENSE_WORLD_LAYER_REGISTRY_KEY, worldLayer);
}

/**
 * New `scene.add.*` / `scene.physics.add.*` display objects are parented under the
 * defense world layer so the UI camera (one `ignore` on the layer) never draws them.
 *
 * Runs every Defense run, not once per game: a scene restart rebuilds the
 * `add` / `physics.add` factories, so the previous run's wrappers are gone. Each
 * wrapper is tagged, so patching an already-wrapped factory is a no-op.
 */
export function installDefenseWorldLayerHook(
  scene: Phaser.Scene,
  worldLayer: Phaser.GameObjects.Layer,
): void {
  setDefenseWorldLayerTarget(scene, worldLayer);
  patchFactoryRecord(scene, scene.add, ADD_WORLD_FACTORY_METHODS);
  patchFactoryRecord(scene, scene.physics.add, PHYSICS_ADD_WORLD_METHODS);
}
