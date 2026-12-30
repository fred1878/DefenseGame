import Phaser from "phaser";
import { installPhaserLoaderHttpRetry } from "../../core/loading/phaserLoaderHttpRetry";

/** Opt-in for scene tests that assert loader HTTP retry (not every scene file). */
installPhaserLoaderHttpRetry(Phaser);
