import type Phaser from "phaser";

/** Why an asset batch failed. */
export type AssetLoadReason = "load-error" | "timeout" | "scene-stopped";

/** Structured fields for load-failure logs (bug reports and telemetry). */
export type AssetLoadFailure = {
  assetKey: string | null;
  scene: string;
  reason: string;
  message: string;
  optional: boolean;
};

/**
 * Error raised by the asset loader. Carries the failed file, scene and reason
 * so the fatal panel and the console log can record more than a bare message.
 */
export class AssetLoadError extends Error {
  constructor(
    message: string,
    readonly assetKey: string | null,
    readonly sceneKey: string | null,
    readonly reason: AssetLoadReason,
    readonly optional = false,
  ) {
    super(message);
    this.name = "AssetLoadError";
  }
}

/** Scene key for logging, with a safe fallback for test doubles. */
export function sceneKeyOf(scene: Phaser.Scene): string {
  const fromScene = (scene as { scene?: { key?: unknown } }).scene?.key;
  if (typeof fromScene === "string") return fromScene;
  const fromSettings = (scene as { sys?: { settings?: { key?: unknown } } }).sys
    ?.settings?.key;
  return typeof fromSettings === "string" ? fromSettings : "unknown";
}

/** Turn any thrown value into the fields a load-failure log needs. */
export function loadFailureDetails(
  error: unknown,
  sceneKey: string,
): AssetLoadFailure {
  if (error instanceof AssetLoadError) {
    return {
      assetKey: error.assetKey,
      scene: error.sceneKey ?? sceneKey,
      reason: error.reason,
      message: error.message,
      optional: error.optional,
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    assetKey: null,
    scene: sceneKey,
    reason: message,
    message,
    optional: false,
  };
}
