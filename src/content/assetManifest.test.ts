import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  queueDefenseBootAssets,
  queueDefenseFxAssets,
  queueMinimalTownBootAssets,
  queueSfxAssets,
  queueTownIconAssets,
} from "../scenes/loading/GameAssetLoader";
import { TOWN_PANEL_IMAGE_ASSETS } from "./townIsoAssets";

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
    multiatlas: (key: unknown, json: unknown) => record(key, json, true),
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
  it("queues only files that exist under public/assets", () => {
    const entries = collectQueuedAssets();
    expect(entries.length).toBeGreaterThan(0);
    expect([...missingAssetPaths(entries), ...missingPanelImages()]).toEqual(
      [],
    );
  });
});
