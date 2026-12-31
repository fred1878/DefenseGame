import { UI_PART_ASSETS } from "../../content/uiParts";
import {
  PARCHMENT_ASSETS,
  PARCHMENT_GRAIN_ASSETS,
} from "../../content/parchment";
import Phaser from "phaser";
import {
  COMBAT_FX_ASSETS,
  SPELL_FX_ASSETS,
  SPELL_ICON_ASSETS,
  DEFENSE_OBSTACLE_ASSETS,
  GROUND_DECOR_ASSETS,
  GROUND_TILE_ASSETS,
  GROUND_TILE_TEXTURE,
  ALLY_SPRITE_ASSETS,
  ENEMY_SPRITE_ASSETS,
  PLAYER_TEXTURE,
  UI_ASSETS,
  WALL_BAND_ASSETS,
  WALL_GATE_ASSETS,
} from "../../content/assets";
import {
  TOWN_ISO_ATLAS,
  TOWN_ISO_LINEAR_TEXTURE_KEYS,
} from "../../content/townIsoAssets";
import { HOLY_FX_ASSETS } from "../../content/holyFxAssets";
import { ICE_FX_ASSETS } from "../../content/iceFxAssets";
import { BURN_STATUS_FX_ASSETS } from "../../content/burnStatusFxAssets";
import { PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { KAIROS_TRAIL_FX_ASSETS } from "../../content/kairosTrailFxAssets";
import { MELEE_FX_ASSETS } from "../../content/meleeFxAssets";
import { SMOKE_FX_ASSETS } from "../../content/smokeFxAssets";
import {
  STRUCTURE_IMAGE_ASSETS,
  STRUCTURE_SHEET_ASSETS,
} from "../../content/structureAssets";
import { ENEMY_SPRITE_SHEET_ASSETS } from "../../content/enemySpriteSheets";
import { PLAYER_SPRITE_SHEET_ASSETS } from "../../content/playerSpriteSheets";
import { CONTRACT_ALLY_SPRITE_SHEET_ASSETS } from "../../content/contractAllySprites";
export type WorldTextureFilterMode = "nearest" | "linear" | "hybrid";

export const DEBUG_WORLD_TEXTURE_FILTER_KEY = "debugWorldTextureFilter";

export function getDebugWorldTextureFilter(
  registry: Phaser.Data.DataManager,
): WorldTextureFilterMode {
  const v = registry.get(DEBUG_WORLD_TEXTURE_FILTER_KEY) as
    | WorldTextureFilterMode
    | undefined;
  if (v === "linear" || v === "hybrid") return v;
  return "nearest";
}

const GAME_SPRITE_KEYS = [
  ...Object.values(PLAYER_TEXTURE),
  ...ENEMY_SPRITE_ASSETS.map((a) => a.key),
  ...ALLY_SPRITE_ASSETS.map((a) => a.key),
  ...ENEMY_SPRITE_SHEET_ASSETS.map((a) => a.key),
  ...PLAYER_SPRITE_SHEET_ASSETS.map((a) => a.key),
  ...CONTRACT_ALLY_SPRITE_SHEET_ASSETS.map((a) => a.key),
  ...COMBAT_FX_ASSETS.map((a) => a.key),
  ...SPELL_FX_ASSETS.map((a) => a.key),
  ...SPELL_ICON_ASSETS.map((a) => a.key),
];

/**
 * Hybrid mode: LINEAR sampling on these combat VFX atlases only (smooth particles / glow).
 * Everything else in {@link allPixelArtTextureKeys} stays NEAREST.
 */
export const HYBRID_LINEAR_TEXTURE_KEYS = [
  ...PVFX_FX_ASSETS.map((a) => a.key),
  ...KAIROS_TRAIL_FX_ASSETS.map((a) => a.key),
  ...HOLY_FX_ASSETS.map((a) => a.key),
  ...ICE_FX_ASSETS.map((a) => a.key),
  ...BURN_STATUS_FX_ASSETS.map((a) => a.key),
  ...SPELL_FX_ASSETS.map((a) => a.key),
] as const;

const HYBRID_LINEAR_SET = new Set<string>(HYBRID_LINEAR_TEXTURE_KEYS);

/** The isometric town is drawn at 0.6x: always LINEAR so downscaled pixels do not shimmer. */
const TOWN_LINEAR_SET = new Set<string>(TOWN_ISO_LINEAR_TEXTURE_KEYS);

/** Every loaded texture key that {@link configurePixelArtTextures} can filter. */
export function allPixelArtTextureKeys(): readonly string[] {
  return [
    ...GAME_SPRITE_KEYS,
    GROUND_TILE_TEXTURE,
    ...GROUND_TILE_ASSETS.map((a) => a.key),
    ...GROUND_DECOR_ASSETS.map((a) => a.key),
    ...DEFENSE_OBSTACLE_ASSETS.map((a) => a.key),
    ...WALL_BAND_ASSETS.map((a) => a.key),
    ...WALL_GATE_ASSETS.map((a) => a.key),
    ...UI_ASSETS.map((a) => a.key),
    ...UI_PART_ASSETS.map((a) => a.key),
    ...PARCHMENT_ASSETS.map((a) => a.key),
    // Grain tiles: NEAREST keeps their chunky blocks crisp instead of blurring.
    ...PARCHMENT_GRAIN_ASSETS.map((a) => a.key),
    TOWN_ISO_ATLAS.ground,
    ...TOWN_ISO_LINEAR_TEXTURE_KEYS,
    ...HOLY_FX_ASSETS.map((a) => a.key),
    ...ICE_FX_ASSETS.map((a) => a.key),
    ...PVFX_FX_ASSETS.map((a) => a.key),
    ...KAIROS_TRAIL_FX_ASSETS.map((a) => a.key),
    ...MELEE_FX_ASSETS.map((a) => a.key),
    ...SMOKE_FX_ASSETS.map((a) => a.key),
    ...STRUCTURE_IMAGE_ASSETS.map((a) => a.key),
    ...STRUCTURE_SHEET_ASSETS.map((a) => a.key),
  ];
}

export function textureFilterForKey(
  key: string,
  mode: WorldTextureFilterMode,
): Phaser.Textures.FilterMode {
  if (TOWN_LINEAR_SET.has(key)) return Phaser.Textures.FilterMode.LINEAR;
  if (mode === "linear") return Phaser.Textures.FilterMode.LINEAR;
  if (mode === "hybrid" && HYBRID_LINEAR_SET.has(key)) {
    return Phaser.Textures.FilterMode.LINEAR;
  }
  return Phaser.Textures.FilterMode.NEAREST;
}

export function isHybridLinearTextureKey(key: string): boolean {
  return HYBRID_LINEAR_SET.has(key);
}

/** Membership test for {@link configurePixelArtTexture}, built once. */
const PIXEL_ART_KEYS = new Set<string>(allPixelArtTextureKeys());

/** Keys each scene already filtered; a mode change starts a fresh set. */
type SceneFilterState = { mode: WorldTextureFilterMode; keys: Set<string> };
const filterStateByScene = new WeakMap<Phaser.Scene, SceneFilterState>();

function filterState(
  scene: Phaser.Scene,
  mode: WorldTextureFilterMode,
): SceneFilterState {
  let state = filterStateByScene.get(scene);
  if (!state || state.mode !== mode) {
    state = { mode, keys: new Set() };
    filterStateByScene.set(scene, state);
  }
  return state;
}

/**
 * Filter one texture as its file lands. `setFilter` is a GPU texture bind each,
 * so ~500 at the end of the field-art batch block the game loop for about a
 * second on a slow device; here the cost rides each file's own decode.
 */
export function configurePixelArtTexture(
  scene: Phaser.Scene,
  key: string,
): void {
  if (!PIXEL_ART_KEYS.has(key) || !scene.textures.exists(key)) return;
  const mode = getDebugWorldTextureFilter(scene.game.registry);
  const state = filterState(scene, mode);
  if (state.keys.has(key)) return;
  scene.textures.get(key).setFilter(textureFilterForKey(key, mode));
  state.keys.add(key);
}

/**
 * Nearest-neighbor sampling for world sprites/tiles; UI stays vector (Graphics/Text).
 * Skips what this scene already filtered, so the sweep that closes a batch is
 * near empty once every file has landed.
 */
export function configurePixelArtTextures(scene: Phaser.Scene): void {
  const mode = getDebugWorldTextureFilter(scene.game.registry);
  const state = filterState(scene, mode);
  for (const key of allPixelArtTextureKeys()) {
    if (state.keys.has(key)) continue;
    if (!scene.textures.exists(key)) continue;
    scene.textures.get(key).setFilter(textureFilterForKey(key, mode));
    state.keys.add(key);
  }
}
