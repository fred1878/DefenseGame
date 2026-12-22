import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  queueDefenseBootAssets,
  queueDefenseFxAssets,
  queueMinimalTownBootAssets,
  queueSfxAssets,
  queueTownIconAssets,
} from "../scenes/loading/GameAssetLoader";
import {
  TOWN_ISO_ATLAS_FILES,
  TOWN_ISO_ROOT,
  TOWN_PANEL_IMAGE_ASSETS,
} from "./townIsoAssets";

type QueuedAsset = { key: string; path: string; atlas: boolean };

/** Fake loader that records every file the real queue functions request. */
function recordingLoader() {
  const entries: QueuedAsset[] = [];
  const record = (key: unknown, file: unknown, atlas = false): void => {
    entries.push({ key: String(key), path: String(file), atlas });
  };
  const loader = {
    setBaseURL: () => undefined,
    image: (key: unknown, file: unknown) => record(key, file),
    audio: (key: unknown, file: unknown) => record(key, file),
    spritesheet: (key: unknown, file: unknown) => record(key, file),
    atlas: (key: unknown, texture: unknown, json: unknown) => {
      record(key, texture);
      record(`${String(key)}:json`, json, true);
    },
    font: (config: { key?: unknown; url?: unknown }) =>
      record(config.key ?? "font", config.url),
  };
  return { entries, loader: loader as never };
}

function publicFile(relative: string): string {
  return path.join(process.cwd(), "public", relative.split("?")[0]!);
}

function collectQueuedAssets(): QueuedAsset[] {
  const entries: QueuedAsset[] = [];
  const runs: Array<(loader: never) => void> = [
    (loader) => queueMinimalTownBootAssets(loader, "/"),
    (loader) => queueTownIconAssets(loader, "/"),
    (loader) => queueSfxAssets(loader, "/"),
    (loader) => queueDefenseBootAssets(loader, "/"),
    (loader) => queueDefenseFxAssets(loader, "/"),
  ];
  for (const run of runs) {
    const { entries: recorded, loader } = recordingLoader();
    run(loader);
    entries.push(...recorded);
  }
  return entries;
}

function missingAtlasImages(entry: QueuedAsset): string[] {
  const file = publicFile(entry.path);
  const json = JSON.parse(readFileSync(file, "utf8")) as {
    textures?: Array<{ image?: string }>;
  };
  const dir = path.posix.dirname(entry.path.split("?")[0]!);
  const missing: string[] = [];
  for (const texture of json.textures ?? []) {
    if (!texture.image) continue;
    const image = path.posix.join(dir, texture.image);
    if (!existsSync(publicFile(image))) {
      missing.push(`${entry.key} atlas image: public/${image}`);
    }
  }
  return missing;
}

function missingAssetPaths(entries: QueuedAsset[]): string[] {
  const missing: string[] = [];
  for (const entry of entries) {
    if (!existsSync(publicFile(entry.path))) {
      missing.push(`${entry.key}: public/${entry.path.split("?")[0]}`);
    } else if (entry.atlas) {
      missing.push(...missingAtlasImages(entry));
    }
  }
  return missing;
}

function missingPanelImages(): string[] {
  const missing: string[] = [];
  for (const asset of TOWN_PANEL_IMAGE_ASSETS) {
    if (!existsSync(publicFile(asset.path))) {
      missing.push(`${asset.key}: public/${asset.path}`);
    }
  }
  return missing;
}

describe("asset manifest", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("queues only files that exist under public/assets", () => {
    const entries = collectQueuedAssets();
    expect(entries.length).toBeGreaterThan(0);
    expect([...missingAssetPaths(entries), ...missingPanelImages()]).toEqual(
      [],
    );
  });

  it("adds the build id to every queued asset URL", () => {
    vi.stubEnv("VITE_BUILD_ID", "build123");
    const entries = collectQueuedAssets();
    expect(entries.length).toBeGreaterThan(0);
    const withoutBuildId = entries
      .filter((entry) => !entry.path.endsWith("?v=build123"))
      .map((entry) => `${entry.key}: ${entry.path}`);
    expect(withoutBuildId).toEqual([]);
  });

  it("loads one image per town atlas and queues it beside the JSON", () => {
    const entries = collectQueuedAssets();
    for (const { key, json, image } of TOWN_ISO_ATLAS_FILES) {
      const file = path.join(process.cwd(), "public", TOWN_ISO_ROOT, json);
      const atlas = JSON.parse(readFileSync(file, "utf8")) as {
        textures?: Array<{ image?: string }>;
      };
      // `load.atlas` cuts frames from the first texture only.
      expect(atlas.textures?.map((texture) => texture.image)).toEqual([image]);
      const atlasEntries = entries.filter(
        (entry) => entry.key === key || entry.key === `${key}:json`,
      );
      expect(atlasEntries.map((entry) => entry.path)).toEqual([
        `${TOWN_ISO_ROOT}/${image}`,
        `${TOWN_ISO_ROOT}/${json}`,
      ]);
    }
  });
});
