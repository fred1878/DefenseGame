import {
  clampWorldPixelScale,
  DEFAULT_WORLD_PIXEL_SCALE,
} from "../../config/worldScale";
import type { SaveDebug } from "./saveTypes";

export function createDefaultSaveDebug(): SaveDebug {
  return {
    worldTextureFilter: "nearest",
    cameraRoundPixels: true,
    rendererRoundPixels: true,
    scaleAutoRound: true,
    worldPixelScale: DEFAULT_WORLD_PIXEL_SCALE,
    sfxVolumePercent: 100,
    infiniteGold: false,
    infiniteTalentPoints: false,
    zeroSpellCooldown: false,
    disablePlayerAggro: false,
    infiniteWallHp: false,
    infiniteStructureHp: false,
  };
}

function readBool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === "boolean" ? raw : fallback;
}

/** Fill gaps and drop garbage so a partial or pre-debug save stays loadable. */
export function normalizeSaveDebug(raw: unknown): SaveDebug {
  const base = createDefaultSaveDebug();
  if (!raw || typeof raw !== "object") return base;
  const src = raw as Partial<SaveDebug>;
  const filter = src.worldTextureFilter;
  const volume = src.sfxVolumePercent;
  const scale = src.worldPixelScale;
  return {
    worldTextureFilter:
      filter === "linear" || filter === "hybrid" || filter === "nearest"
        ? filter
        : base.worldTextureFilter,
    cameraRoundPixels: readBool(src.cameraRoundPixels, base.cameraRoundPixels),
    rendererRoundPixels: readBool(
      src.rendererRoundPixels,
      base.rendererRoundPixels,
    ),
    scaleAutoRound: readBool(src.scaleAutoRound, base.scaleAutoRound),
    worldPixelScale:
      typeof scale === "number" && Number.isFinite(scale)
        ? clampWorldPixelScale(scale)
        : base.worldPixelScale,
    sfxVolumePercent:
      typeof volume === "number" && Number.isFinite(volume)
        ? Math.max(0, Math.min(100, Math.round(volume)))
        : base.sfxVolumePercent,
    infiniteGold: readBool(src.infiniteGold, base.infiniteGold),
    infiniteTalentPoints: readBool(
      src.infiniteTalentPoints,
      base.infiniteTalentPoints,
    ),
    zeroSpellCooldown: readBool(src.zeroSpellCooldown, base.zeroSpellCooldown),
    disablePlayerAggro: readBool(
      src.disablePlayerAggro,
      base.disablePlayerAggro,
    ),
    infiniteWallHp: readBool(src.infiniteWallHp, base.infiniteWallHp),
    infiniteStructureHp: readBool(
      src.infiniteStructureHp,
      base.infiniteStructureHp,
    ),
  };
}

/** Copy fields onto an existing object so other holders of that object see it. */
export function assignSaveDebug(target: SaveDebug, source: SaveDebug): void {
  target.worldTextureFilter = source.worldTextureFilter;
  target.cameraRoundPixels = source.cameraRoundPixels;
  target.rendererRoundPixels = source.rendererRoundPixels;
  target.scaleAutoRound = source.scaleAutoRound;
  target.worldPixelScale = source.worldPixelScale;
  target.sfxVolumePercent = source.sfxVolumePercent;
  target.infiniteGold = source.infiniteGold;
  target.infiniteTalentPoints = source.infiniteTalentPoints;
  target.zeroSpellCooldown = source.zeroSpellCooldown;
  target.disablePlayerAggro = source.disablePlayerAggro;
  target.infiniteWallHp = source.infiniteWallHp;
  target.infiniteStructureHp = source.infiniteStructureHp;
}
