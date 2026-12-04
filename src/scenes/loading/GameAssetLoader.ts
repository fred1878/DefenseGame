import Phaser from "phaser";
import { SFX_ASSETS, SFX_ASSET_ROOT } from "../../content/audioAssets";
import { UI_PART_ASSETS, UI_PART_ROOT } from "../../content/uiParts";
import {
  PARCHMENT_ASSETS,
  PARCHMENT_ASSET_ROOT,
  PARCHMENT_GRAIN_ASSETS,
} from "../../content/parchment";
import {
  COMBAT_FX_ASSETS,
  ALLY_SPRITE_ASSETS,
  ENEMY_SPRITE_ASSETS,
  SPELL_FX_ASSETS,
  DEFENSE_OBSTACLE_ASSETS,
  GROUND_DECOR_ASSETS,
  GROUND_TILE_ASSETS,
  WALL_BAND_ASSETS,
  SPELL_ICON_ASSETS,
  SPELL_ICON_ROOT,
  UI_ASSET_ROOT,
  UI_ASSETS,
} from "../../content/assets";
import {
  TOWN_ISO_ATLAS_FILES,
  TOWN_ISO_IMAGE_ASSETS,
  TOWN_PANEL_IMAGE_ASSETS,
  TOWN_ISO_ROOT,
} from "../../content/townIsoAssets";
import {
  HOLY_FX_ASSETS,
  HOLY_FX_ROOT,
  registerHolyFxAnimations,
} from "../../content/holyFxAssets";
import {
  ICE_FX_ASSETS,
  ICE_FX_ROOT,
  registerIceFxAnimations,
} from "../../content/iceFxAssets";
import {
  PVFX_FX_ASSETS,
  PVFX_FX_ROOT,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import {
  ENEMY_SPRITE_SHEET_ASSETS,
  registerEnemySpriteSheetAnimations,
} from "../../content/enemySpriteSheets";
import {
  MELEE_FX_ASSETS,
  MELEE_FX_ROOT,
  registerMeleeFxAnimations,
} from "../../content/meleeFxAssets";
import {
  SMOKE_FX_ASSETS,
  SMOKE_FX_ROOT,
  registerSmokeFxAnimations,
} from "../../content/smokeFxAssets";
import {
  STRUCTURE_ASSET_ROOT,
  STRUCTURE_IMAGE_ASSETS,
  STRUCTURE_SHEET_ASSETS,
} from "../../content/structureAssets";
import { queueUiIcons } from "../../ui/icons/uiIcons";
import { queueTalentIcons } from "../../ui/talentPanel/talentIcons";
import { configurePixelArtTextures } from "../../core/render/pixelArtTextures";
import type { DataStore } from "../../core/data/DataStore";
import {
  ensureDebugMenuScene,
  ensureDefenseScene,
  ensureEndlessModeSetupScene,
  ensureWavePlannerSetupScene,
} from "./lazyScenes";
import {
  DAMAGE_NUMBER_FONT_PATH,
  queueDamageNumberFont,
  DIGIT_FONT_PATH,
  queueDigitFont,
} from "../../config/damageNumbers";

const ASSET_ROOT = "assets";
export const DEFENSE_ASSETS_READY_KEY = "defenseAssetsReady";
export const TOWN_FLUFF_READY_KEY = "townFluffReady";
export const TOWN_REACHABLE_READY_KEY = "townReachableReady";

let defenseLoadPromise: Promise<void> | null = null;
let townFluffPromise: Promise<void> | null = null;
let townReachablePromise: Promise<void> | null = null;

/** First paint Town: isometric town atlases, its overlays, the UI parts its HUD uses and the UI fonts. */
export function queueMinimalTownBootAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  for (const { key, json } of TOWN_ISO_ATLAS_FILES) {
    loader.multiatlas(key, `${TOWN_ISO_ROOT}/${json}`, TOWN_ISO_ROOT);
  }
  for (const { key, path } of TOWN_ISO_IMAGE_ASSETS) {
    loader.image(key, path);
  }
  for (const { key, path } of TOWN_PANEL_IMAGE_ASSETS) {
    loader.image(key, path);
  }
  for (const { key, file } of UI_PART_ASSETS) {
    loader.image(key, `${UI_PART_ROOT}/${file}`);
  }
  // Parchment sheets for the town spell bar: the overlay can open on the first
  // frame, so its art cannot wait for the post-boot icon batch.
  for (const { key, file } of PARCHMENT_ASSETS) {
    loader.image(key, `${PARCHMENT_ASSET_ROOT}/${file}`);
  }
  // Grain tiles for the paper surfaces: drawn at a whole-pixel scale, so they
  // have to be there with the sheets the overlay can open on.
  for (const { key, file } of PARCHMENT_GRAIN_ASSETS) {
    loader.image(key, `${PARCHMENT_ASSET_ROOT}/${file}`);
  }
  // Panel line icons: the town HUD draws the `coins` frame in its purse, status
  // cost and plate cost, so the strip has to exist before those bake.
  queueUiIcons(loader);
  // Pixelify Sans + Departure Mono digits before the Town HUD and name plates rasterise.
  for (const { key, file } of STRUCTURE_IMAGE_ASSETS) {
    loader.image(key, `${STRUCTURE_ASSET_ROOT}/${file}`);
  }
  for (const sheet of STRUCTURE_SHEET_ASSETS) {
    loader.spritesheet(sheet.key, `${STRUCTURE_ASSET_ROOT}/${sheet.file}`, {
      frameWidth: sheet.frameWidth,
      frameHeight: sheet.frameHeight,
    });
  }
  const assetRev = import.meta.env.VITE_BUILD_ID ?? "";
  const fontQ = assetRev ? `?v=${encodeURIComponent(String(assetRev))}` : "";
  queueDamageNumberFont(loader, `${DAMAGE_NUMBER_FONT_PATH}${fontQ}`);
  queueDigitFont(loader, `${DIGIT_FONT_PATH}${fontQ}`);
}

/** Post–Town-ready icons: HUD art, spell icons, talent icons. */
export function queueTownIconAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  const assetRev = import.meta.env.VITE_BUILD_ID ?? "";
  for (const { key, file } of SPELL_ICON_ASSETS) {
    const q = assetRev ? `?v=${encodeURIComponent(String(assetRev))}` : "";
    loader.image(key, `${SPELL_ICON_ROOT}/${file}${q}`);
  }
  for (const { key, file } of UI_ASSETS) {
    loader.image(key, `${UI_ASSET_ROOT}/${file}`);
  }
  // Talent tree: its own silhouettes, chosen per talent.
  queueTalentIcons(loader);
}

/**
 * SFX decode, the heaviest CPU of the prefetch. Town plays none of it: a roster
 * panel is opened from Town, and only starting a run needs the clips. Queued as
 * its own batch after the icons so the early-open frames are not sharing the
 * thread with audio decode (docs/MENU_PERF.md, "Early roster opens").
 */
export function queueSfxAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  for (const { key, file } of SFX_ASSETS) {
    loader.audio(key, `${SFX_ASSET_ROOT}/${file}`);
  }
}

/** Combat field textures (prefetch / night start). */
export function queueDefenseBootAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  loader.image("player_s", `${ASSET_ROOT}/sprites/player_s.png`);
  loader.image("player_e", `${ASSET_ROOT}/sprites/player_e.png`);
  loader.image("player_n", `${ASSET_ROOT}/sprites/player_n.png`);
  loader.image("player_w", `${ASSET_ROOT}/sprites/player_w.png`);
  for (const { key, file, enemyId } of ENEMY_SPRITE_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/sprites/enemies/${enemyId}/${file}`);
  }
  for (const { key, file, kind } of ALLY_SPRITE_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/sprites/allies/${kind}/${file}`);
  }
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of ENEMY_SPRITE_SHEET_ASSETS) {
    loader.spritesheet(key, `${ASSET_ROOT}/sprites/enemies/${file}`, {
      frameWidth,
      frameHeight,
    });
  }
  for (const { key, file } of DEFENSE_OBSTACLE_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/sprites/obstacles/${file}`);
  }
  for (const { key, file } of GROUND_TILE_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/tilesets/ground/${file}`);
  }
  for (const { key, file } of WALL_BAND_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/structures/${file}`);
  }
  for (const { key, file } of GROUND_DECOR_ASSETS) {
    loader.image(key, `${ASSET_ROOT}/tilesets/ground/decor/${file}`);
  }
  for (const entry of COMBAT_FX_ASSETS) {
    loader.image(entry.key, `${ASSET_ROOT}/combat/fx/${entry.file}`);
  }
  for (const entry of SPELL_FX_ASSETS) {
    const root = entry.root ?? "assets/spells/fx";
    loader.image(entry.key, `${root}/${entry.file}`);
  }
  for (const entry of HOLY_FX_ASSETS) {
    loader.spritesheet(entry.key, `${HOLY_FX_ROOT}/${entry.file}`, {
      frameWidth: entry.frameWidth,
      frameHeight: entry.frameHeight,
    });
  }
  for (const entry of ICE_FX_ASSETS) {
    loader.spritesheet(entry.key, `${ICE_FX_ROOT}/${entry.file}`, {
      frameWidth: entry.frameWidth,
      frameHeight: entry.frameHeight,
    });
  }
  for (const entry of PVFX_FX_ASSETS) {
    loader.spritesheet(entry.key, `${PVFX_FX_ROOT}/${entry.file}`, {
      frameWidth: entry.frameWidth,
      frameHeight: entry.frameHeight,
    });
  }
  for (const entry of MELEE_FX_ASSETS) {
    loader.spritesheet(entry.key, `${MELEE_FX_ROOT}/${entry.file}`, {
      frameWidth: entry.frameWidth,
      frameHeight: entry.frameHeight,
    });
  }
  for (const entry of SMOKE_FX_ASSETS) {
    loader.spritesheet(entry.key, `${SMOKE_FX_ROOT}/${entry.file}`, {
      frameWidth: entry.frameWidth,
      frameHeight: entry.frameHeight,
    });
  }
  const assetRev = import.meta.env.VITE_BUILD_ID ?? "";
  const fontQ = assetRev ? `?v=${encodeURIComponent(String(assetRev))}` : "";
  queueDamageNumberFont(loader, `${DAMAGE_NUMBER_FONT_PATH}${fontQ}`);
  queueDigitFont(loader, `${DIGIT_FONT_PATH}${fontQ}`);
}

function afterDefenseAssetsLoaded(scene: Phaser.Scene): void {
  registerEnemySpriteSheetAnimations(scene);
  registerHolyFxAnimations(scene);
  registerIceFxAnimations(scene);
  registerCombatPvfxAnimations(scene);
  registerMeleeFxAnimations(scene);
  registerSmokeFxAnimations(scene);
}

export function runQueuedLoader(
  scene: Phaser.Scene,
  queue: (loader: Phaser.Loader.LoaderPlugin) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const loader = scene.load;
    queue(loader);
    loader.once(Phaser.Loader.Events.COMPLETE, () => {
      configurePixelArtTextures(scene);
      resolve();
    });
    loader.once(
      Phaser.Loader.Events.FILE_LOAD_ERROR,
      (file: { key: string }) => {
        reject(new Error(`Failed to load asset: ${file.key}`));
      },
    );
    if (loader.list.size === 0) {
      configurePixelArtTextures(scene);
      resolve();
      return;
    }
    loader.start();
  });
}

export function ensureTownFluffLoaded(scene: Phaser.Scene): Promise<void> {
  if (scene.game.registry.get(TOWN_FLUFF_READY_KEY)) {
    return Promise.resolve();
  }
  if (townFluffPromise) return townFluffPromise;
  const base = import.meta.env.BASE_URL;
  // Two batches: icons (what the HUD pops first) then the SFX decode, so the
  // audio work lands after the first frames instead of inside them.
  townFluffPromise = runQueuedLoader(scene, (loader) =>
    queueTownIconAssets(loader, base),
  )
    .then(() =>
      runQueuedLoader(scene, (loader) => queueSfxAssets(loader, base)),
    )
    .then(() => {
      scene.game.registry.set(TOWN_FLUFF_READY_KEY, true);
    })
    .catch((err) => {
      // Drop the failed load so a Retry queues the files again.
      townFluffPromise = null;
      throw err;
    });
  return townFluffPromise;
}

export function ensureDefenseAssetsLoaded(scene: Phaser.Scene): Promise<void> {
  if (scene.game.registry.get(DEFENSE_ASSETS_READY_KEY)) {
    return Promise.resolve();
  }
  if (defenseLoadPromise) return defenseLoadPromise;
  const base = import.meta.env.BASE_URL;
  defenseLoadPromise = runQueuedLoader(scene, (loader) =>
    queueDefenseBootAssets(loader, base),
  )
    .then(() => {
      afterDefenseAssetsLoaded(scene);
      scene.game.registry.set(DEFENSE_ASSETS_READY_KEY, true);
    })
    .catch((err) => {
      // Drop the failed load so a Retry queues the files again.
      defenseLoadPromise = null;
      throw err;
    });
  return defenseLoadPromise;
}

/** Synchronous gate before starting Defense (subset of town-reachable prefetch). */
export function isNightReady(game: Phaser.Game, store: DataStore): boolean {
  return (
    !!game.registry.get(TOWN_FLUFF_READY_KEY) &&
    !!game.registry.get(DEFENSE_ASSETS_READY_KEY) &&
    store.defenseDataReady &&
    game.scene.getScene("Defense") !== null
  );
}

/**
 * The Endless / Wave Planner rosters draw Town boot art (UI parts, fonts) and
 * read the defense data catalogs; nothing else. Gating them on the whole
 * prefetch made a tap before it settled wait for every SFX, icon and combat
 * sprite (5 s / 3.3 s in the menu audit).
 */
export function isRosterDataReady(store: DataStore): boolean {
  return store.defenseDataReady;
}

export function ensureRosterDataReady(store: DataStore): Promise<void> {
  return store.ensureDefenseDataLoaded(import.meta.env.BASE_URL);
}

/** Everything launchable from Town: fluff, defense assets/data, Defense + DebugMenu chunks. */
export function isTownReachableReady(
  game: Phaser.Game,
  store: DataStore,
): boolean {
  return isNightReady(game, store) && game.scene.getScene("DebugMenu") !== null;
}

/** Background Town prefetch and on-demand gate (deduped with per-asset loaders). */
export function ensureTownReachableReady(
  scene: Phaser.Scene,
  store: DataStore,
): Promise<void> {
  if (isTownReachableReady(scene.game, store)) return Promise.resolve();
  if (townReachablePromise) return townReachablePromise;
  const base = import.meta.env.BASE_URL;
  townReachablePromise = Promise.all([
    ensureTownFluffLoaded(scene),
    ensureDefenseAssetsLoaded(scene),
    store.ensureDefenseDataLoaded(base),
    ensureDefenseScene(scene.game),
    ensureDebugMenuScene(scene.game),
    // Warm the roster chunks too, so a tap straight after Town boots does not
    // also wait on a scene-module fetch.
    ensureEndlessModeSetupScene(scene.game),
    ensureWavePlannerSetupScene(scene.game),
  ])
    .then(() => {
      scene.game.registry.set(TOWN_REACHABLE_READY_KEY, true);
    })
    .catch((err) => {
      townReachablePromise = null;
      throw err;
    });
  return townReachablePromise;
}

/** Night, endless, spell sort, or full combat E2E readiness. */
export function ensureNightReady(
  scene: Phaser.Scene,
  store: DataStore,
): Promise<void> {
  return ensureTownReachableReady(scene, store);
}
