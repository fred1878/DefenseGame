import type Phaser from "phaser";
import { setSfxVolumePercent, getSfxVolumePercent } from "../audio/sfxVolume";
import {
  getWorldPixelScale,
  WORLD_PIXEL_SCALE_REGISTRY_KEY,
} from "../config/worldScale";
import {
  DEBUG_WORLD_TEXTURE_FILTER_KEY,
  getDebugWorldTextureFilter,
} from "../core/render/pixelArtTextures";
import {
  applyPixelRenderDebugSettings,
  DEBUG_CAMERA_ROUND_PIXELS_KEY,
  DEBUG_RENDERER_ROUND_PIXELS_KEY,
  DEBUG_SCALE_AUTO_ROUND_KEY,
  getDebugCameraRoundPixels,
  getDebugRendererRoundPixels,
  getDebugScaleAutoRound,
} from "../core/render/pixelRenderDebug";
import { peekSave } from "../core/registryKeys";
import { readActiveSaveSlot } from "../core/save/activeSlot";
import {
  assignSaveDebug,
  createDefaultSaveDebug,
  normalizeSaveDebug,
} from "../core/save/saveDebug";
import { SAVE_VERSION, type SaveDebug } from "../core/save/saveTypes";
import { saveSlotStorageKey, saveStorageKey } from "../core/save/storageKeys";
import { readStored, writeStoredJson } from "../core/save/storageWrite";
import {
  DEBUG_INFINITE_GOLD_KEY,
  DEBUG_INFINITE_TALENT_POINTS_KEY,
  debugInfiniteGold,
  debugInfiniteTalentPoints,
} from "./debugEconomy";
import {
  getDebugFlags,
  setShowCombatRanges,
  setShowEnemyPaths,
  setShowFpsCounter,
  setShowHitboxes,
  setShowTouchInput,
} from "./DebugState";

/** Live debug menu state (registry plus the SFX module). */
export function readLiveDebugSettings(
  registry: Phaser.Data.DataManager,
): SaveDebug {
  const flags = getDebugFlags(registry);
  return normalizeSaveDebug({
    ...flags,
    worldTextureFilter: getDebugWorldTextureFilter(registry),
    cameraRoundPixels: getDebugCameraRoundPixels(registry),
    rendererRoundPixels: getDebugRendererRoundPixels(registry),
    scaleAutoRound: getDebugScaleAutoRound(registry),
    worldPixelScale: getWorldPixelScale(registry),
    sfxVolumePercent: getSfxVolumePercent(),
    infiniteGold: debugInfiniteGold(registry),
    infiniteTalentPoints: debugInfiniteTalentPoints(registry),
  });
}

/**
 * Push a save's debug block into the session. Call this whenever the live run
 * changes (boot, load slot, new game) so the previous run's toggles do not leak.
 */
export function applySaveDebugSettings(
  game: Phaser.Game,
  raw: unknown,
): SaveDebug {
  const debug = normalizeSaveDebug(raw);
  const registry = game.registry;
  setShowHitboxes(registry, debug.showHitboxes);
  setShowCombatRanges(registry, debug.showCombatRanges);
  setShowTouchInput(registry, debug.showTouchInput);
  setShowEnemyPaths(registry, debug.showEnemyPaths);
  setShowFpsCounter(registry, debug.showFpsCounter);
  registry.set(DEBUG_WORLD_TEXTURE_FILTER_KEY, debug.worldTextureFilter);
  registry.set(DEBUG_CAMERA_ROUND_PIXELS_KEY, debug.cameraRoundPixels);
  registry.set(DEBUG_RENDERER_ROUND_PIXELS_KEY, debug.rendererRoundPixels);
  registry.set(DEBUG_SCALE_AUTO_ROUND_KEY, debug.scaleAutoRound);
  registry.set(WORLD_PIXEL_SCALE_REGISTRY_KEY, debug.worldPixelScale);
  registry.set(DEBUG_INFINITE_GOLD_KEY, debug.infiniteGold);
  registry.set(DEBUG_INFINITE_TALENT_POINTS_KEY, debug.infiniteTalentPoints);
  setSfxVolumePercent(debug.sfxVolumePercent);
  applyPixelRenderDebugSettings(game);
  return debug;
}

/**
 * Write `debug` into a stored envelope without touching the rest of the save.
 * A full `saveProgress` during a night would persist the registry copy, which
 * lags the defense run.
 */
function patchStoredEnvelope(key: string, debug: SaveDebug): boolean {
  const raw = readStored(key);
  if (!raw) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object") return false;
  const blob = parsed as { version?: unknown; save?: unknown };
  if (typeof blob.version === "number" && blob.version > SAVE_VERSION) {
    return false;
  }
  if (!blob.save || typeof blob.save !== "object") return false;
  (blob.save as { debug?: SaveDebug }).debug = debug;
  return writeStoredJson(key, blob);
}

function patchStoredSaveDebug(debug: SaveDebug): boolean {
  const autosave = patchStoredEnvelope(saveStorageKey(), debug);
  const slot = readActiveSaveSlot();
  const slotPatched =
    slot === null
      ? false
      : patchStoredEnvelope(saveSlotStorageKey(slot), debug);
  return autosave || slotPatched;
}

/**
 * Remember the live debug menu on the current save and in storage.
 * Mutates `save.debug` in place so a defense run that shallow-copied the save
 * keeps the same object. Does not rewrite gold, night, or other fields.
 */
export function commitLiveDebugSettings(
  registry: Phaser.Data.DataManager,
): SaveDebug {
  const debug = readLiveDebugSettings(registry);
  const save = peekSave(registry);
  if (save) {
    if (!save.debug) save.debug = createDefaultSaveDebug();
    assignSaveDebug(save.debug, debug);
  }
  patchStoredSaveDebug(debug);
  return debug;
}
