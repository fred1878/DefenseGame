import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import {
  TOWN_ISO_ATLAS_FILES,
  TOWN_ISO_IMAGE_ASSETS,
  TOWN_ISO_ROOT,
  TOWN_ISO_TEXTURE,
} from "./src/content/townIsoAssets.ts";

type Multiatlas = { textures?: ReadonlyArray<{ image?: string }> };

/**
 * Paths (relative to `publicDir`) of the images the Town's first frame waits on,
 * read from the definitions the loader itself queues: an atlas names its
 * image inside its JSON, and the fog layers are `TOWN_ISO_TEXTURE.fog` entries of
 * `TOWN_ISO_IMAGE_ASSETS`. Nothing is restated here, so a renamed or re-encoded
 * atlas cannot leave a stale preload behind.
 */
function bootImagePaths(publicDir: string): string[] {
  const atlasImages = TOWN_ISO_ATLAS_FILES.flatMap(({ json }) => {
    const file = path.join(publicDir, TOWN_ISO_ROOT, json);
    const atlas = JSON.parse(readFileSync(file, "utf8")) as Multiatlas;
    const images = (atlas.textures ?? [])
      .map((texture) => texture.image)
      .filter((image): image is string => !!image)
      .map((image) => `${TOWN_ISO_ROOT}/${image}`);
    if (images.length === 0) {
      throw new Error(`town-atlas-preload: ${json} names no texture image`);
    }
    return images;
  });
  const fogKeys: readonly string[] = TOWN_ISO_TEXTURE.fog;
  const fogImages = TOWN_ISO_IMAGE_ASSETS.filter(({ key }) =>
    fogKeys.includes(key),
  ).map(({ path: assetPath }) => assetPath);
  return [...new Set([...atlasImages, ...fogImages])];
}

/**
 * Inject `<link rel="preload" as="image">` for the town boot atlases. They are
 * the biggest files the Town's first frame waits on, and Phaser only requests
 * them after `atlas` has parsed its JSON — behind every other file the boot
 * queued, which puts them at the end of the boot on a shaped link
 * (`docs/MENU_PERF.md`, "Where the assets arrive"). A preload starts them with
 * the app chunks instead; the loader's own request then hits the HTTP cache.
 */
export function townAtlasPreloadPlugin(): Plugin {
  let hrefs: string[] = [];
  return {
    name: "town-atlas-preload",
    apply: "build",
    configResolved(config) {
      const prefix = config.base.endsWith("/")
        ? config.base
        : `${config.base}/`;
      const buildId = config.env.VITE_BUILD_ID;
      const query = buildId ? `?v=${encodeURIComponent(String(buildId))}` : "";
      hrefs = bootImagePaths(config.publicDir).map(
        (assetPath) => `${prefix}${assetPath}${query}`,
      );
    },
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const tags = hrefs
          .filter((href) => !html.includes(`href="${href}"`))
          .map((href) => `<link rel="preload" as="image" href="${href}">`);
        if (tags.length === 0) return html;
        return html.replace("</head>", `${tags.join("\n    ")}\n  </head>`);
      },
    },
  };
}
