import type Phaser from "phaser";
import { GAME } from "./config";
import { markBoot, measureBoot } from "./core/bootPerf";
import { dismissBootScreen } from "./core/loading/bootScreen";
import { installRuntimeErrorWatch } from "./core/loading/runtimeErrorWatch";
import { e2eManualReturnFromQuery, isE2EEnabled } from "./e2e/e2eMode";
import { publishE2E, seedE2EWindowStub } from "./e2e/e2eGlobal";
import { setE2EStorageIsolation } from "./core/save/storageKeys";
import { clampRenderResolution } from "./core/render/displayScale";
import { installHiDpiCanvas } from "./core/render/hiDpiCanvas";
import { installDefaultUiFont } from "./ui/layout/uiTextStyle";
import { installPhaser3VertexRounding } from "./core/render/phaser3PixelParity";
import { installRoundedTextureUnitSelect } from "./core/render/multiTextureSelect";
import { prewarmBatchShaders } from "./core/render/shaderPrewarm";
import {
  installGraphicsReplayCache,
  quadBatchRenderNodes,
  useQuadSubmitterForShapes,
} from "./core/render/graphicsQuadBatch";
import {
  DEFAULT_WORLD_PIXEL_SCALE,
  WORLD_PIXEL_SCALE_REGISTRY_KEY,
} from "./config/worldScale";
import { bindViewportToScale } from "./ui/layout/screenLayout";
import { installPhaserLoaderHttpRetry } from "./core/loading/phaserLoaderHttpRetry";
import { BootScene } from "./scenes/BootScene";
import { TownScene } from "./scenes/TownScene";
import { reportFatal } from "./ui/panels/FatalErrorPanel";

const parent = "game";
const e2eBuild = import.meta.env.VITE_E2E === "true";

setE2EStorageIsolation(isE2EEnabled);
seedE2EWindowStub();

function hideLoadingSplash(): void {
  dismissBootScreen();
}

/** Show the blocking Reload panel on the active scene after a runtime error. */
function reportRuntimeError(game: Phaser.Game, error: unknown): boolean {
  const scene = game.scene.getScenes(true)[0];
  if (!scene) return false;
  reportFatal(scene, {
    title: "Unexpected error",
    message: "Reload to continue. Your saved progress is kept.",
    error,
    onRetry: () => window.location.reload(),
  });
  return true;
}

async function start(): Promise<void> {
  markBoot("defensegame:phaser-import-start");
  // E2E installer is its own chunk; production never downloads it. Load it
  // beside Phaser and before the game exists so hooks attach synchronously.
  const e2eInstaller = isE2EEnabled() ? import("./e2e/installE2E") : null;
  const { default: PhaserRuntime } = await import("phaser");
  const e2e = e2eInstaller ? await e2eInstaller : null;
  markBoot("defensegame:phaser-import-end");
  installPhaserLoaderHttpRetry(PhaserRuntime);
  installPhaser3VertexRounding(PhaserRuntime);
  installRoundedTextureUnitSelect(PhaserRuntime);
  installGraphicsReplayCache(PhaserRuntime);
  // WebGL: shapes join the image/text quad batch (fewer batch breaks).
  useQuadSubmitterForShapes(PhaserRuntime);
  measureBoot(
    "defensegame:phaser-import",
    "defensegame:phaser-import-start",
    "defensegame:phaser-import-end",
  );

  const config: Phaser.Types.Core.GameConfig = {
    type: PhaserRuntime.AUTO,
    parent,
    width: GAME.width,
    height: GAME.height,
    backgroundColor: "#0f1014",
    physics: {
      default: "arcade",
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scale: {
      mode: PhaserRuntime.Scale.FIT,
      autoCenter: PhaserRuntime.Scale.CENTER_BOTH,
      autoRound: true,
      expandParent: true,
      width: GAME.width,
      height: GAME.height,
    },
    render: {
      roundPixels: true,
      // Keep NEAREST everywhere (pixel art; also much cheaper on software GL).
      // Text stays sharp because hiDpiCanvas renders it 1:1 with the backing
      // store and image quads snap to whole backing pixels.
      antialias: false,
      // `antialias` alone does not turn off MSAA on the canvas: Phaser's context
      // attribute (`antialiasGL`) defaults to true, so the framebuffer was still
      // multisampled. Pixel art gains nothing from it, and resolving it every
      // frame is the single most expensive thing about presenting the canvas
      // (measured: ~2x the frame time on a GPU that is otherwise idle).
      antialiasGL: false,
      preserveDrawingBuffer: e2eBuild,
      renderNodes: quadBatchRenderNodes() as never,
    },
    input: {
      activePointers: 2,
    },
    scene: [BootScene, TownScene],
  };

  installDefaultUiFont(PhaserRuntime.GameObjects.GameObjectFactory.prototype);
  markBoot("defensegame:phaser-game-start");
  const game = new PhaserRuntime.Game(config);
  markBoot("defensegame:phaser-game-end");
  // Link batch shader variants while the loading screen is up (WebGL only).
  game.events.once("ready", () => prewarmBatchShaders(game));
  measureBoot(
    "defensegame:phaser-game-init",
    "defensegame:phaser-game-start",
    "defensegame:phaser-game-end",
  );
  hideLoadingSplash();
  installRuntimeErrorWatch((error) => reportRuntimeError(game, error));

  game.registry.set("renderResolution", clampRenderResolution());
  installHiDpiCanvas(game);
  game.registry.set(WORLD_PIXEL_SCALE_REGISTRY_KEY, DEFAULT_WORLD_PIXEL_SCALE);
  bindViewportToScale(game);
  if (e2e) {
    const e2eTimeScale = (): void => {
      for (const scene of game.scene.scenes) {
        scene.time.timeScale = 2;
      }
    };
    game.events.on(PhaserRuntime.Scenes.Events.CREATE, e2eTimeScale);
    e2eTimeScale();
    if (e2eManualReturnFromQuery()) {
      game.registry.set("e2eManualReturn", true);
    }
    e2e.attachE2EGame(game);
    publishE2E({ scene: "Boot", ready: false });
  }
}

void start();
