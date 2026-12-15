import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { PLAYER_TEXTURE, SPELL_FX_ASSETS } from "../../content/assets";
import {
  configurePixelArtTexture,
  configurePixelArtTextures,
  DEBUG_WORLD_TEXTURE_FILTER_KEY,
  getDebugWorldTextureFilter,
  HYBRID_LINEAR_TEXTURE_KEYS,
  isHybridLinearTextureKey,
  textureFilterForKey,
} from "./pixelArtTextures";

function fakeRegistry(store: Record<string, unknown> = {}) {
  return {
    get: (key: string) => store[key],
    set: (key: string, value: unknown) => {
      store[key] = value;
    },
  } as Phaser.Data.DataManager;
}

/**
 * A scene whose texture cache holds only `keys`. Each key gets one shared
 * `setFilter` mock, so a call count says how often that texture was filtered.
 */
function sceneWithTextures(
  keys: readonly string[],
  store: Record<string, unknown> = {},
) {
  const registry = fakeRegistry(store);
  const loaded = new Set(keys);
  const filters = new Map<string, ReturnType<typeof vi.fn>>();
  const filterOf = (key: string): ReturnType<typeof vi.fn> => {
    let mock = filters.get(key);
    if (!mock) {
      mock = vi.fn();
      filters.set(key, mock);
    }
    return mock;
  };
  const scene = {
    game: { registry },
    textures: {
      exists: (key: string) => loaded.has(key),
      get: (key: string) => ({ setFilter: filterOf(key) }),
    },
  } as unknown as Phaser.Scene;
  return { scene, registry, filterOf, loaded };
}

describe("pixelArtTextures filter debug", () => {
  it("defaults texture filter mode to nearest", () => {
    expect(getDebugWorldTextureFilter(fakeRegistry())).toBe("nearest");
  });

  it("classifies hybrid linear keys from spell/pvfx/holy/ice lists", () => {
    const spellKey = SPELL_FX_ASSETS[0]?.key;
    expect(spellKey).toBeDefined();
    expect(HYBRID_LINEAR_TEXTURE_KEYS).toContain(spellKey);
    expect(isHybridLinearTextureKey(spellKey!)).toBe(true);
    const playerKey = Object.values(PLAYER_TEXTURE)[0];
    expect(isHybridLinearTextureKey(playerKey!)).toBe(false);
  });

  it("maps filter modes per key", () => {
    const playerKey = Object.values(PLAYER_TEXTURE)[0]!;
    const fxKey = SPELL_FX_ASSETS[0]!.key;
    expect(textureFilterForKey(playerKey, "nearest")).toBe(
      Phaser.Textures.FilterMode.NEAREST,
    );
    expect(textureFilterForKey(playerKey, "linear")).toBe(
      Phaser.Textures.FilterMode.LINEAR,
    );
    expect(textureFilterForKey(fxKey, "hybrid")).toBe(
      Phaser.Textures.FilterMode.LINEAR,
    );
    expect(textureFilterForKey(playerKey, "hybrid")).toBe(
      Phaser.Textures.FilterMode.NEAREST,
    );
  });
});

describe("configurePixelArtTexture (per-file path)", () => {
  const playerKey = Object.values(PLAYER_TEXTURE)[0]!;
  const spellKey = SPELL_FX_ASSETS[0]!.key;

  it("filters a pixel-art key once, as its file lands", () => {
    const { scene, filterOf } = sceneWithTextures([playerKey]);

    configurePixelArtTexture(scene, playerKey);

    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
    expect(filterOf(playerKey)).toHaveBeenCalledWith(
      Phaser.Textures.FilterMode.NEAREST,
    );
  });

  it("skips a texture it already filtered", () => {
    const { scene, filterOf } = sceneWithTextures([playerKey]);

    configurePixelArtTexture(scene, playerKey);
    configurePixelArtTexture(scene, playerKey);

    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
  });

  it("ignores keys outside the pixel-art catalog and textures not loaded yet", () => {
    const { scene, filterOf } = sceneWithTextures([]);

    configurePixelArtTexture(scene, playerKey);
    configurePixelArtTexture(scene, "__not_in_the_catalog");
    expect(filterOf(playerKey)).not.toHaveBeenCalled();
    expect(filterOf("__not_in_the_catalog")).not.toHaveBeenCalled();
  });

  it("re-filters the texture when the debug filter mode changes", () => {
    const store: Record<string, unknown> = {};
    const { scene, registry, filterOf } = sceneWithTextures([spellKey], store);

    configurePixelArtTexture(scene, spellKey);
    expect(filterOf(spellKey)).toHaveBeenLastCalledWith(
      Phaser.Textures.FilterMode.NEAREST,
    );

    registry.set(DEBUG_WORLD_TEXTURE_FILTER_KEY, "hybrid");
    configurePixelArtTexture(scene, spellKey);

    expect(filterOf(spellKey)).toHaveBeenCalledTimes(2);
    expect(filterOf(spellKey)).toHaveBeenLastCalledWith(
      Phaser.Textures.FilterMode.LINEAR,
    );
  });
});

describe("configurePixelArtTextures (batch-closing sweep)", () => {
  const playerKey = Object.values(PLAYER_TEXTURE)[0]!;
  const spellKey = SPELL_FX_ASSETS[0]!.key;

  it("filters what is loaded and skips it on the next sweep", () => {
    const { scene, filterOf } = sceneWithTextures([playerKey, spellKey]);

    configurePixelArtTextures(scene);
    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
    expect(filterOf(spellKey)).toHaveBeenCalledOnce();
    expect(filterOf(playerKey)).toHaveBeenLastCalledWith(
      Phaser.Textures.FilterMode.NEAREST,
    );

    configurePixelArtTextures(scene);
    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
    expect(filterOf(spellKey)).toHaveBeenCalledOnce();
  });

  it("picks up a texture that landed after the last sweep", () => {
    const { scene, filterOf, loaded } = sceneWithTextures([playerKey]);

    configurePixelArtTextures(scene);
    expect(filterOf(spellKey)).not.toHaveBeenCalled();

    // The file arrives mid-session (deferred batch, debug toggle load).
    loaded.add(spellKey);
    configurePixelArtTextures(scene);

    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
    expect(filterOf(spellKey)).toHaveBeenCalledOnce();
  });

  it("re-filters every texture when the debug filter mode changes", () => {
    const store: Record<string, unknown> = {};
    const { scene, registry, filterOf } = sceneWithTextures(
      [playerKey, spellKey],
      store,
    );

    configurePixelArtTextures(scene);
    configurePixelArtTextures(scene);
    expect(filterOf(playerKey)).toHaveBeenCalledOnce();
    expect(filterOf(spellKey)).toHaveBeenCalledOnce();

    registry.set(DEBUG_WORLD_TEXTURE_FILTER_KEY, "hybrid");
    configurePixelArtTextures(scene);

    expect(filterOf(playerKey)).toHaveBeenCalledTimes(2);
    expect(filterOf(spellKey)).toHaveBeenCalledTimes(2);
    expect(filterOf(playerKey)).toHaveBeenLastCalledWith(
      Phaser.Textures.FilterMode.NEAREST,
    );
    expect(filterOf(spellKey)).toHaveBeenLastCalledWith(
      Phaser.Textures.FilterMode.LINEAR,
    );
  });
});
