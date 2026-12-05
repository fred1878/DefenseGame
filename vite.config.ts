import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { phaserModulePreloadPlugin } from "./vite-plugin-phaser-preload.ts";
import { townAtlasPreloadPlugin } from "./vite-plugin-town-atlas-preload.ts";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const packageVersion = (
  JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  }
).version;

export default defineConfig(({ mode }) => {
  if (!process.env.VITE_APP_VERSION) {
    process.env.VITE_APP_VERSION = packageVersion;
  }

  return {
    plugins: [phaserModulePreloadPlugin(), townAtlasPreloadPlugin()],
    /**
     * Dev: `/`. Production: GitHub Pages project path.
     * Override with VITE_BASE (used by e2e).
     */
    base:
      process.env.VITE_BASE ?? (mode === "production" ? "/DefenseGame/" : "/"),
    resolve: {
      alias: {
        phaser: path.join(
          repoRoot,
          "node_modules/phaser/dist/phaser-defensegame.js",
        ),
      },
    },
    build: {
      outDir: "dist",
      sourcemap: mode !== "production",
      commonjsOptions: {
        defaultIsModuleExports: true,
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes("node_modules/phaser") ||
              id.includes("phaser-defensegame.js")
            ) {
              return "phaser";
            }
          },
        },
      },
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
    },
  };
});
