import Phaser from "phaser";
import { bustAssetUrl } from "../../buildId";
import { SFX_ASSETS, SFX_ASSET_ROOT } from "../../content/audioAssets";
import { UI_PART_ATLAS_KEY, UI_PART_ROOT } from "../../content/uiParts";
import { UI_PART_ATLAS_IMAGE } from "../../content/uiPartsAtlas";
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
  WALL_GATE_ASSETS,
  SPELL_ICON_ASSETS,
  SPELL_ICON_ROOT,
  UI_ASSET_ROOT,
  UI_ASSETS,
} from "../../content/assets";
import { BEACON_FLARE_SHEET_ASSETS } from "../../content/beaconFlareAssets";
import { PITCH_SPOUTS_SHEET_ASSETS } from "../../content/pitchSpoutsAssets";
import { RALLYING_CRY_SHEET_ASSETS } from "../../content/rallyingCryAssets";
import {
  SCORCHED_GROUND_EMBER_ASSET,
  SCORCHED_GROUND_TILE_ASSETS,
} from "../../content/scorchedGroundAssets";
import { WALL_SCORPION_SHEET_ASSETS } from "../../content/wallScorpionAssets";
import { WALL_SENTRY_SHEET_ASSETS } from "../../content/wallSentryAssets";
import { WARD_STONES_SHEET_ASSETS } from "../../content/wardStonesAssets";
import { WITCHFIRE_BRAZIERS_SHEET_ASSETS } from "../../content/witchfireBraziersAssets";
import {
  TOWN_ISO_ATLAS_FILES,
  TOWN_ISO_IMAGE_ASSETS,
  TOWN_PANEL_IMAGE_ASSETS,
  TOWN_ISO_ROOT,
} from "../../content/townIsoAssets";
import {
  TOWN_INTERIOR_IMAGE_ASSETS,
  TOWN_INTERIOR_TEXTURE,
} from "../../content/townInteriorAssets";
import type { ShopId } from "../../gear/shops";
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
  BURN_STATUS_FX_ASSETS,
  registerBurnStatusFxAnimations,
} from "../../content/burnStatusFxAssets";
import {
  KAIROS_TRAIL_FX_ASSETS,
  KAIROS_TRAIL_FX_ROOT,
  registerKairosTrailFxAnimations,
} from "../../content/kairosTrailFxAssets";
import { registerFrostNovaFxAnimations } from "../../content/frostNovaFxAssets";
import { registerFireBlastFxAnimations } from "../../content/fireBlastFxAssets";
import {
  ENEMY_SPRITE_SHEET_ASSETS,
  registerEnemySpriteSheetAnimations,
} from "../../content/enemySpriteSheets";
import {
  PLAYER_SPRITE_SHEET_ASSETS,
  registerPlayerSpriteSheetAnimations,
} from "../../content/playerSpriteSheets";
import {
  CONTRACT_ALLY_SPRITE_SHEET_ASSETS,
  registerContractAllySpriteSheetAnimations,
} from "../../content/contractAllySprites";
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
import {
  configurePixelArtTexture,
  configurePixelArtTextures,
} from "../../core/render/pixelArtTextures";
import { markE2EAssetsLoaded } from "../../e2e/e2eAssets";
import type { DataStore } from "../../core/data/DataStore";
import {
  ensureDebugMenuScene,
  ensureDefenseScene,
  ensureEndlessModeSetupScene,
  ensureFortifyScene,
  ensureWavePlannerSetupScene,
} from "./lazyScenes";
import {
  DAMAGE_NUMBER_FONT_PATH,
  queueDamageNumberFont,
  DIGIT_FONT_PATH,
  queueDigitFont,
} from "../../config/damageNumbers";
import {
  AssetLoadError,
  loadFailureDetails,
  sceneKeyOf,
} from "../../core/loading/loadFailure";
import {
  type AssetLoadToastKind,
  showAssetLoadToast,
} from "../../ui/panels/AssetLoadToast";
import {
  applyDegradableAssetPlaceholder,
  isDegradableAssetKey,
} from "../../core/loading/degradableAssets";

const ASSET_ROOT = "assets";
/** Field art a night start needs (sprites, sheets, terrain, fonts). */
export const DEFENSE_ASSETS_READY_KEY = "defenseAssetsReady";
/** Deferred spell/effect sheets: loaded behind the night start, not before it. */
export const DEFENSE_FX_READY_KEY = "defenseFxReady";
/** Town HUD icons: the night gate waits for these. */
export const TOWN_FLUFF_READY_KEY = "townFluffReady";
/** Deferred SFX decode: loaded behind the night start, not before it. */
export const TOWN_SFX_READY_KEY = "townSfxReady";

let defenseLoadPromise: Promise<void> | null = null;
let townFluffPromise: Promise<void> | null = null;
let townReachablePromise: Promise<void> | null = null;
/**
 * The deferred batches are owned by the scene whose loader queued them. Town
 * shuts its loader down the moment a night starts, which clears a queue that is
 * still in flight, so Defense re-queues what is missing instead of waiting on a
 * promise that can never settle.
 */
let defenseFxLoad: { scene: Phaser.Scene; promise: Promise<void> } | null =
  null;
let townSfxLoad: { scene: Phaser.Scene; promise: Promise<void> } | null = null;
let townPanelArtPromise: Promise<void> | null = null;
const townInteriorArtPromises = new Map<ShopId, Promise<void>>();
/**
 * Deferred files that failed in this session. The prefetch, the night gate and
 * Defense all queue the same optional tail; remembering a 404 stops them from
 * asking for it again until an explicit Retry clears the set.
 */
const failedDeferredKeys = new Set<string>();
/** The scene that owns the optional failures, so they can be retried on it. */
let failedOptionalScene: Phaser.Scene | null = null;
let optionalRetryTimer: ReturnType<typeof setTimeout> | undefined;
let optionalRetryAttempts = 0;
let optionalRetryListenersOn = false;

type QueuedLoaderOptions = { optionalKind?: AssetLoadToastKind };

function rememberOptionalFailure(
  scene: Phaser.Scene,
  kind: AssetLoadToastKind,
  key: string,
  error: AssetLoadError,
): void {
  failedDeferredKeys.add(key);
  console.warn(
    "Optional asset load failed",
    loadFailureDetails(error, sceneKeyOf(scene)),
  );
  showAssetLoadToast(scene, kind);
  failedOptionalScene = scene;
  scheduleOptionalRetry();
}

/** First paint Town: isometric town atlases, its overlays, the UI parts its HUD uses and the UI fonts. */
export function queueMinimalTownBootAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  // One image per atlas JSON: `load.atlas` loads both files with the build
  // revision. `load.multiatlas` would fetch the image with no query string.
  for (const { key, json, image } of TOWN_ISO_ATLAS_FILES) {
    loader.atlas(
      key,
      bustAssetUrl(`${TOWN_ISO_ROOT}/${image}`),
      bustAssetUrl(`${TOWN_ISO_ROOT}/${json}`),
    );
  }
  for (const { key, path } of TOWN_ISO_IMAGE_ASSETS) {
    loader.image(key, bustAssetUrl(path));
  }
  // One sheet for all 41 UI parts: `sliceUiPartAtlas` cuts them back out at
  // boot, so 40 of the requests before Town are gone (see
  // scripts/build/pack-ui-parts.py).
  loader.image(
    UI_PART_ATLAS_KEY,
    bustAssetUrl(`${UI_PART_ROOT}/${UI_PART_ATLAS_IMAGE}`),
  );
  // Parchment sheets for the town spell bar: the overlay can open on the first
  // frame, so its art cannot wait for the post-boot icon batch.
  for (const { key, file } of PARCHMENT_ASSETS) {
    loader.image(key, bustAssetUrl(`${PARCHMENT_ASSET_ROOT}/${file}`));
  }
  // Grain tiles for the paper surfaces: drawn at a whole-pixel scale, so they
  // have to be there with the sheets the overlay can open on.
  for (const { key, file } of PARCHMENT_GRAIN_ASSETS) {
    loader.image(key, bustAssetUrl(`${PARCHMENT_ASSET_ROOT}/${file}`));
  }
  // Panel line icons: the town HUD draws the `coins` frame in its purse, status
  // cost and plate cost, so the strip has to exist before those bake.
  queueUiIcons(loader);
  // Pixelify Sans + Departure Mono digits before the Town HUD and name plates rasterise.
  for (const { key, file } of STRUCTURE_IMAGE_ASSETS) {
    loader.image(key, bustAssetUrl(`${STRUCTURE_ASSET_ROOT}/${file}`));
  }
  for (const sheet of STRUCTURE_SHEET_ASSETS) {
    loader.spritesheet(
      sheet.key,
      bustAssetUrl(`${STRUCTURE_ASSET_ROOT}/${sheet.file}`),
      {
        frameWidth: sheet.frameWidth,
        frameHeight: sheet.frameHeight,
      },
    );
  }
  queueDamageNumberFont(loader, bustAssetUrl(DAMAGE_NUMBER_FONT_PATH));
  queueDigitFont(loader, bustAssetUrl(DIGIT_FONT_PATH));
}

/** Post–Town-ready icons: HUD art, spell icons, talent icons. */
export function queueTownIconAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  for (const { key, file } of SPELL_ICON_ASSETS) {
    loader.image(key, bustAssetUrl(`${SPELL_ICON_ROOT}/${file}`));
  }
  for (const { key, file } of UI_ASSETS) {
    loader.image(key, bustAssetUrl(`${UI_ASSET_ROOT}/${file}`));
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
  loaded: (key: string) => boolean = () => false,
): void {
  // SFX are optional: a failed clip must fail once, not three times.
  const previousMaxRetries = loader.maxRetries;
  loader.maxRetries = 0;
  try {
    loader.setBaseURL(baseUrl);
    for (const entry of SFX_ASSETS) {
      if (loaded(entry.key)) continue;
      const root = "root" in entry ? entry.root : SFX_ASSET_ROOT;
      loader.audio(entry.key, bustAssetUrl(`${root}/${entry.file}`));
    }
  } finally {
    loader.maxRetries = previousMaxRetries;
  }
}

/** Wall defense sprites: sentry, scorpion, pitch, ward, brazier, rally and scorched ground. */
function queueWallDefenseAssets(loader: Phaser.Loader.LoaderPlugin): void {
  // Wall Sentry: one strip per tier, direction and clip (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of WALL_SENTRY_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/wall_sentry/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Wall Scorpion: south and north idle/fire strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of WALL_SCORPION_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/wall_scorpion/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Pitch Spouts: south and north idle/spray strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of PITCH_SPOUTS_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/pitch_spouts/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Ward Stones: south and north idle/proc strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of WARD_STONES_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/ward_stones/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Witchfire Braziers: south and north idle/burst strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of WITCHFIRE_BRAZIERS_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/witchfire_braziers/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Rallying Cry: south and north idle/rally strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of RALLYING_CRY_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/rallying_cry/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Beacon Flare: south and north idle/flare strips (32x32 px cells).
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of BEACON_FLARE_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/beacon_flare/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  // Scorched Ground: four 64x64 tiles, four fringed edge tiles and a 4-frame 64x64 ember strip.
  for (const { key, file } of SCORCHED_GROUND_TILE_ASSETS) {
    loader.image(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/scorched_ground/${file}`),
    );
  }
  loader.spritesheet(
    SCORCHED_GROUND_EMBER_ASSET.key,
    bustAssetUrl(
      `${ASSET_ROOT}/sprites/scorched_ground/${SCORCHED_GROUND_EMBER_ASSET.file}`,
    ),
    {
      frameWidth: SCORCHED_GROUND_EMBER_ASSET.frameWidth,
      frameHeight: SCORCHED_GROUND_EMBER_ASSET.frameHeight,
    },
  );
}

/** Combat field textures (prefetch / night start). */
export function queueDefenseBootAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
): void {
  loader.setBaseURL(baseUrl);
  loader.image("player_s", bustAssetUrl(`${ASSET_ROOT}/sprites/player_s.png`));
  loader.image("player_e", bustAssetUrl(`${ASSET_ROOT}/sprites/player_e.png`));
  loader.image("player_n", bustAssetUrl(`${ASSET_ROOT}/sprites/player_n.png`));
  loader.image("player_w", bustAssetUrl(`${ASSET_ROOT}/sprites/player_w.png`));
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of PLAYER_SPRITE_SHEET_ASSETS) {
    loader.spritesheet(key, bustAssetUrl(`${ASSET_ROOT}/${file}`), {
      frameWidth,
      frameHeight,
    });
  }
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of CONTRACT_ALLY_SPRITE_SHEET_ASSETS) {
    loader.spritesheet(key, bustAssetUrl(`${ASSET_ROOT}/${file}`), {
      frameWidth,
      frameHeight,
    });
  }
  for (const { key, file, enemyId } of ENEMY_SPRITE_ASSETS) {
    loader.image(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/enemies/${enemyId}/${file}`),
    );
  }
  for (const { key, file, kind } of ALLY_SPRITE_ASSETS) {
    loader.image(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/allies/${kind}/${file}`),
    );
  }
  for (const {
    key,
    file,
    frameWidth,
    frameHeight,
  } of ENEMY_SPRITE_SHEET_ASSETS) {
    loader.spritesheet(
      key,
      bustAssetUrl(`${ASSET_ROOT}/sprites/enemies/${file}`),
      {
        frameWidth,
        frameHeight,
      },
    );
  }
  for (const { key, file } of DEFENSE_OBSTACLE_ASSETS) {
    loader.image(key, bustAssetUrl(`${ASSET_ROOT}/sprites/obstacles/${file}`));
  }
  for (const { key, file } of GROUND_TILE_ASSETS) {
    loader.image(key, bustAssetUrl(`${ASSET_ROOT}/tilesets/ground/${file}`));
  }
  for (const { key, file } of WALL_BAND_ASSETS) {
    loader.image(key, bustAssetUrl(`${ASSET_ROOT}/structures/${file}`));
  }
  for (const { key, file } of WALL_GATE_ASSETS) {
    loader.image(key, bustAssetUrl(`${ASSET_ROOT}/structures/${file}`));
  }
  queueWallDefenseAssets(loader);
  for (const { key, file } of GROUND_DECOR_ASSETS) {
    loader.image(
      key,
      bustAssetUrl(`${ASSET_ROOT}/tilesets/ground/decor/${file}`),
    );
  }
  // The flat projectile/melee/slash frames stay here: the player's first
  // strikes and the enemy that walks in use them within seconds of the start.
  // The spell and special-effect *sheets* are not needed by an opening, so
  // they are queued after this batch (queueDefenseFxAssets) and the night gate
  // does not wait for them.
  for (const entry of COMBAT_FX_ASSETS) {
    loader.image(
      entry.key,
      bustAssetUrl(`${ASSET_ROOT}/combat/fx/${entry.file}`),
    );
  }
  for (const entry of SPELL_FX_ASSETS) {
    const root = entry.root ?? "assets/spells/fx";
    loader.image(entry.key, bustAssetUrl(`${root}/${entry.file}`));
  }
  queueDamageNumberFont(loader, bustAssetUrl(DAMAGE_NUMBER_FONT_PATH));
  queueDigitFont(loader, bustAssetUrl(DIGIT_FONT_PATH));
}

/**
 * Deferred night art: the holy / ice / pvfx / kairos / melee / smoke effect
 * sheets, queued after the field art, never part of the night gate;
 * `loaded` skips sheets another loader already finished (Defense re-queues
 * after Town shuts down).
 */
export function queueDefenseFxAssets(
  loader: Phaser.Loader.LoaderPlugin,
  baseUrl: string,
  loaded: (key: string) => boolean = () => false,
): void {
  // Deferred effect sheets are optional: a failed file must fail once.
  const previousMaxRetries = loader.maxRetries;
  loader.maxRetries = 0;
  try {
    loader.setBaseURL(baseUrl);
    const sheet = (
      entry: {
        key: string;
        file: string;
        frameWidth: number;
        frameHeight: number;
      },
      root: string,
    ): void => {
      if (loaded(entry.key)) return;
      loader.spritesheet(entry.key, bustAssetUrl(`${root}/${entry.file}`), {
        frameWidth: entry.frameWidth,
        frameHeight: entry.frameHeight,
      });
    };
    for (const entry of HOLY_FX_ASSETS) sheet(entry, HOLY_FX_ROOT);
    for (const entry of ICE_FX_ASSETS) sheet(entry, ICE_FX_ROOT);
    for (const entry of PVFX_FX_ASSETS) sheet(entry, PVFX_FX_ROOT);
    for (const entry of KAIROS_TRAIL_FX_ASSETS)
      sheet(entry, KAIROS_TRAIL_FX_ROOT);
    for (const entry of MELEE_FX_ASSETS) sheet(entry, MELEE_FX_ROOT);
    for (const entry of SMOKE_FX_ASSETS) sheet(entry, SMOKE_FX_ROOT);
    for (const entry of BURN_STATUS_FX_ASSETS) {
      if (loaded(entry.key)) continue;
      const path = bustAssetUrl(`${entry.root}/${entry.file}`);
      if (entry.load === "spritesheet") {
        loader.spritesheet(entry.key, path, {
          frameWidth: entry.frameWidth,
          frameHeight: entry.frameHeight,
        });
      } else {
        loader.image(entry.key, path);
      }
    }
  } finally {
    loader.maxRetries = previousMaxRetries;
  }
}

export function verifyDefenseFxAssets(scene: Phaser.Scene): string[] {
  const keys = [
    ...HOLY_FX_ASSETS.map((a) => a.key),
    ...ICE_FX_ASSETS.map((a) => a.key),
    ...PVFX_FX_ASSETS.map((a) => a.key),
    ...KAIROS_TRAIL_FX_ASSETS.map((a) => a.key),
    ...MELEE_FX_ASSETS.map((a) => a.key),
    ...SMOKE_FX_ASSETS.map((a) => a.key),
    ...BURN_STATUS_FX_ASSETS.map((a) => a.key),
  ];
  const missing = keys.filter((k) => !scene.textures.exists(k));
  if (missing.length > 0 && import.meta.env?.DEV === true) {
    // eslint-disable-next-line no-console
    console.warn("[fx-manifest] missing deferred FX textures", missing);
  }
  return missing;
}

function afterDefenseFxLoaded(scene: Phaser.Scene): void {
  registerHolyFxAnimations(scene);
  registerIceFxAnimations(scene);
  registerCombatPvfxAnimations(scene);
  registerKairosTrailFxAnimations(scene);
  registerMeleeFxAnimations(scene);
  registerSmokeFxAnimations(scene);
  registerFrostNovaFxAnimations(scene);
  registerFireBlastFxAnimations(scene);
  registerBurnStatusFxAnimations(scene);
  // Boot-time manifest check: report (do not block) any FX texture that failed
  // to load, so missing packs are visible instead of silent no-ops.
  verifyDefenseFxAssets(scene);
}

const SCENE_STOPPED_MESSAGE = "Scene stopped before its assets loaded";
/**
 * A batch that has gone this long without a file landing is reported as failed
 * rather than leaving the gate and its Retry panel waiting forever on a stalled
 * connection. The clock restarts on every file, so a slow-but-moving load (a
 * throttled phone working through ~500 files while the main thread is busy
 * filtering and uploading them) is never failed for its total length; only a
 * batch that stops landing files is. The heaviest batch (the gate's own art,
 * ~3 MB) needs ~15 s on Fast 3G, so this leaves room for a link several times
 * slower than the profile.
 */
export const BATCH_TIMEOUT_MS = 45_000;
const BATCH_TIMEOUT_MESSAGE = "Timed out loading assets";
/**
 * A sleeping tab can have its connections dropped: the batch stops landing
 * files and nothing settles until the stall timer, which a frozen tab runs
 * late. Once the page is visible again, a batch with no progress for this long
 * is failed, so the gate shows its Retry panel instead of waiting.
 */
export const WAKE_STALL_GRACE_MS = 5_000;

/** A batch lost the scene that queued it (a night start stops Town). */
function isSceneStoppedError(err: unknown): boolean {
  return err instanceof Error && err.message === SCENE_STOPPED_MESSAGE;
}

/**
 * Phaser's two terminal scene states (its `scene/const.js`; this build does not
 * export them on the Phaser namespace). A shut-down scene has already cleared
 * its loader, so queueing onto it would settle an empty batch and mark art
 * ready that was never fetched. Only the terminal states count: Town starts its
 * prefetch while it is still creating, and keeps pumping it while a setup panel
 * pauses the scene.
 */
const SCENE_STATUS_CREATING = 4;
export const SCENE_STATUS_RUNNING = 5;
export const SCENE_STATUS_SHUTDOWN = 8;
export const SCENE_STATUS_DESTROYED = 9;

function hasStopped(scene: Phaser.Scene): boolean {
  const { status } = scene.sys.settings;
  return status === SCENE_STATUS_SHUTDOWN || status === SCENE_STATUS_DESTROYED;
}

/** A failed broken-wall clip becomes a blank sheet instead of failing the batch. */
function settleDegradableLoadError(
  scene: Phaser.Scene,
  fileKey: string,
  own: Map<string, number> | null,
  ownRemaining: number,
  settle: (outcome: BatchOutcome) => void,
): number {
  applyDegradableAssetPlaceholder(scene, fileKey);
  configurePixelArtTexture(scene, fileKey);
  if (!own) {
    settle({ ok: true });
    return ownRemaining;
  }
  const left = own.get(fileKey)!;
  if (left <= 1) own.delete(fileKey);
  else own.set(fileKey, left - 1);
  const remaining = ownRemaining - 1;
  if (remaining === 0) settle({ ok: true });
  return remaining;
}

/**
 * A batch the caller needs, queued on the calling scene when the attempt that
 * owned it lost its scene. A night shuts Town's loader down mid-batch, and
 * awaiting that promise from Defense would reject for good, leaving the effect
 * sheets without the field art they sit on.
 */
function ensureOnScene(
  scene: Phaser.Scene,
  ensure: (scene: Phaser.Scene) => Promise<void>,
): Promise<void> {
  return ensure(scene).catch((err: unknown) => {
    if (!isSceneStoppedError(err)) throw err;
    return ensure(scene);
  });
}

/** One loader batch's outcome. */
type BatchOutcome =
  | { ok: true }
  | { ok: false; error: Error; abandonLoader: boolean };

/** A batch still waiting on a scene loader. */
type PendingBatch = {
  /** Fail this batch because a sibling dropped the loader queue it shared. */
  fail: (error: Error) => void;
};

/**
 * Batches sharing one scene loader. A stalled request stays in Phaser's
 * inflight set forever (its XHR timeout is off), so `start()` ignores every
 * new batch and `COMPLETE` never fires again. Tracking the batches lets a
 * failed one drop the stuck queue and fail its siblings together, so Retry
 * starts from a clean loader instead of waiting out another timeout.
 */
const pendingBatchesByLoader = new WeakMap<object, Set<PendingBatch>>();

function trackBatch(
  loader: Phaser.Loader.LoaderPlugin,
  batch: PendingBatch,
): void {
  let batches = pendingBatchesByLoader.get(loader);
  if (!batches) {
    batches = new Set();
    pendingBatchesByLoader.set(loader, batches);
  }
  batches.add(batch);
}

/** Remove a settled batch from its loader and return its still-waiting siblings. */
function dropBatch(
  loader: Phaser.Loader.LoaderPlugin,
  batch: PendingBatch,
): PendingBatch[] {
  const batches = pendingBatchesByLoader.get(loader)!;
  batches.delete(batch);
  if (batches.size === 0) pendingBatchesByLoader.delete(loader);
  return [...batches];
}

/**
 * Clear the callbacks of requests the abandoned loader left in flight, so a
 * late answer or error cannot land in the retry that follows the reset.
 */
function detachInflightRequests(loader: Phaser.Loader.LoaderPlugin): void {
  const inflight = loader as unknown as {
    inflight: Set<{ resetXHR: () => void }>;
  };
  for (const file of inflight.inflight) file.resetXHR();
}

/**
 * Queue a batch onto the scene loader and return how many of each file key it
 * added, or null when the loader has no iterable file list (the unit-test
 * fakes, which keep the legacy loader-wide COMPLETE settlement).
 *
 * Phaser's COMPLETE fires only when the whole loader is empty. Several batches
 * share a scene loader (icons, field art, effect sheets, SFX), so waiting on
 * COMPLETE makes one batch wait for every file another batch queued beside it —
 * a night start sat behind the SFX decode this way. Counting the files this
 * batch queued lets it settle on its own files alone.
 */
function queueOwnFiles(
  loader: Phaser.Loader.LoaderPlugin,
  queue: (loader: Phaser.Loader.LoaderPlugin) => void,
): Map<string, number> | null {
  const list = loader.list as unknown;
  if (
    !list ||
    typeof (list as { [Symbol.iterator]?: unknown })[Symbol.iterator] !==
      "function"
  ) {
    queue(loader);
    return null;
  }
  const before = new Set<unknown>();
  for (const file of list as Iterable<unknown>) before.add(file);
  queue(loader);
  const own = new Map<string, number>();
  for (const file of loader.list as unknown as Iterable<{ key?: unknown }>) {
    if (before.has(file)) continue;
    if (typeof file?.key !== "string") continue;
    own.set(file.key, (own.get(file.key) ?? 0) + 1);
  }
  return own;
}

function queueOwnFilesWithRetryCut(
  loader: Phaser.Loader.LoaderPlugin,
  queue: (loader: Phaser.Loader.LoaderPlugin) => void,
  optional: boolean,
): Map<string, number> | null {
  const previousMaxRetries = loader.maxRetries;
  if (optional) loader.maxRetries = 0;
  try {
    return queueOwnFiles(loader, queue);
  } finally {
    if (optional) loader.maxRetries = previousMaxRetries;
  }
}

/** and settle when its own files finish
 * (or the whole loader completes), one of its own files fails, the scene stops
 * or it times out. A stop rejects instead of hanging on a queue Phaser clears
 * at shutdown: a night start shuts Town's loader down mid-batch, and a promise
 * stuck there would never let the prefetch retry or hand its batches over. A
 * stalled batch also resets the loader, so a retry can start.
 */
export function runQueuedLoader(
  scene: Phaser.Scene,
  queue: (loader: Phaser.Loader.LoaderPlugin) => void,
  options: QueuedLoaderOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (hasStopped(scene)) {
      reject(
        new AssetLoadError(
          SCENE_STOPPED_MESSAGE,
          null,
          sceneKeyOf(scene),
          "scene-stopped",
        ),
      );
      return;
    }
    const loader = scene.load;
    // Optional sound and effect files get no retries: a 404 must fail once
    // instead of being requested three times (Phaser's default maxRetries is 2).
    const own = queueOwnFilesWithRetryCut(
      loader,
      queue,
      options.optionalKind !== undefined,
    );
    let ownRemaining = 0;
    if (own) {
      for (const count of own.values()) ownRemaining += count;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    // The last file that landed; a tab that slept takes this clock with it.
    let lastProgressAt = Date.now();
    let onVisibility: (() => void) | null = null;
    const watchVisibility =
      typeof document !== "undefined" &&
      typeof document.addEventListener === "function";
    const settle = (outcome: BatchOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (onVisibility)
        document.removeEventListener("visibilitychange", onVisibility);
      loader.off(Phaser.Loader.Events.FILE_COMPLETE, onFileComplete);
      loader.off(Phaser.Loader.Events.COMPLETE, onComplete);
      loader.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onFileLoadError);
      const siblings = dropBatch(loader, batch);
      if (!outcome.ok && outcome.abandonLoader) {
        detachInflightRequests(loader);
        loader.reset();
        for (const sibling of siblings) sibling.fail(outcome.error);
      }
      if (outcome.ok) {
        // Every file was filtered as it landed; this sweep only closes over art
        // an earlier batch or another loader left unfiltered.
        configurePixelArtTextures(scene);
        resolve();
      } else {
        reject(outcome.error);
      }
    };
    const armStallTimer = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(
        () =>
          settle({
            ok: false,
            error: new AssetLoadError(
              BATCH_TIMEOUT_MESSAGE,
              null,
              sceneKeyOf(scene),
              "timeout",
            ),
            abandonLoader: true,
          }),
        BATCH_TIMEOUT_MS,
      );
    };
    // Filter each texture as its file lands: ~500 `setFilter` calls in one
    // block at the end of the field-art batch freeze the loop on a slow device.
    // Each landed file is also progress, so the stall clock starts over. A
    // batch settles as soon as its own files have landed, without waiting for
    // files a sibling batch queued on the same loader.
    const onFileComplete = (key: string): void => {
      lastProgressAt = Date.now();
      armStallTimer();
      configurePixelArtTexture(scene, key);
      if (!own) return;
      const left = own.get(key);
      if (left === undefined) return;
      if (left <= 1) own.delete(key);
      else own.set(key, left - 1);
      ownRemaining -= 1;
      if (ownRemaining === 0) settle({ ok: true });
    };
    const onComplete = (): void => {
      settle({ ok: true });
    };
    // Several batches share one loader, and every listener gets a sibling's
    // error. Only the batch that queued the failed file fails; a failed sound
    // or effect must not fail the field art loading beside it.
    const onFileLoadError = (file: { key: string }): void => {
      if (own && !own.has(file.key)) return;
      if (
        !options.optionalKind &&
        isDegradableAssetKey(file.key) &&
        !scene.textures.exists(file.key)
      ) {
        ownRemaining = settleDegradableLoadError(
          scene,
          file.key,
          own,
          ownRemaining,
          settle,
        );
        return;
      }
      const error = new AssetLoadError(
        `Failed to load asset: ${file.key}`,
        file.key,
        sceneKeyOf(scene),
        "load-error",
        options.optionalKind !== undefined,
      );
      if (options.optionalKind) {
        rememberOptionalFailure(scene, options.optionalKind, file.key, error);
      }
      settle({
        ok: false,
        error,
        abandonLoader: false,
      });
    };
    const onShutdown = (): void => {
      settle({
        ok: false,
        error: new AssetLoadError(
          SCENE_STOPPED_MESSAGE,
          null,
          sceneKeyOf(scene),
          "scene-stopped",
        ),
        abandonLoader: false,
      });
    };
    const batch: PendingBatch = {
      fail: (error) => settle({ ok: false, error, abandonLoader: false }),
    };
    trackBatch(loader, batch);
    armStallTimer();
    // A tab that wakes with its connections gone never lands another file, and
    // the 45 s timer only fires late (frozen tabs stop timers). Fail on wake, so
    // the night gate reports it and its Retry button queues the files again.
    if (watchVisibility) {
      onVisibility = (): void => {
        if (settled || document.hidden) return;
        const idleFor = Date.now() - lastProgressAt;
        if (idleFor >= WAKE_STALL_GRACE_MS) {
          settle({
            ok: false,
            error: new AssetLoadError(
              BATCH_TIMEOUT_MESSAGE,
              null,
              sceneKeyOf(scene),
              "timeout",
            ),
            abandonLoader: true,
          });
          return;
        }
        armStallTimer();
      };
      document.addEventListener("visibilitychange", onVisibility);
    }
    loader.on(Phaser.Loader.Events.FILE_COMPLETE, onFileComplete);
    loader.once(Phaser.Loader.Events.COMPLETE, onComplete);
    // Kept until this batch settles: `once` would stop listening after the
    // first sibling error it has to ignore.
    loader.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onFileLoadError);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
    if (own ? ownRemaining === 0 : loader.list.size === 0) {
      settle({ ok: true });
      return;
    }
    loader.start();
  });
}

/**
 * The two deferred batches a Town prefetch and the night launch gate finish
 * last. They are cosmetic: a night start shuts Town's loader down mid-batch
 * (Defense re-queues what is missing on create, ensureNightExtras), and a
 * failed sound or effect file leaves that asset out instead of failing the
 * caller or opening an error panel. Both failures clear their own memo, so a
 * later prefetch or night start can try the missing files again.
 */
function loadDeferredNightBatches(scene: Phaser.Scene): Promise<void> {
  return Promise.all([
    ensureDefenseFxLoaded(scene),
    ensureTownSfxLoaded(scene),
  ]).then(
    () => undefined,
    () => undefined,
  );
}

/**
 * Traitwright art, off the boot path: the workshop JPEG is 105 KB of the batch
 * that Town's first frame waits for, and only this panel draws it (docs/MENU_PERF.md,
 * "The atlases were the boot's tail"). Town warms it behind its own first
 * frame; the panel asks again if a player opens it before that lands.
 */
export function ensureTownPanelArt(scene: Phaser.Scene): Promise<void> {
  const missing = TOWN_PANEL_IMAGE_ASSETS.some(
    ({ key }) => !scene.textures.exists(key),
  );
  if (!missing) return Promise.resolve();
  if (townPanelArtPromise) return townPanelArtPromise;
  const base = import.meta.env.BASE_URL;
  townPanelArtPromise = runQueuedLoader(scene, (loader) => {
    loader.setBaseURL(base);
    for (const { key, path } of TOWN_PANEL_IMAGE_ASSETS) {
      if (!scene.textures.exists(key)) loader.image(key, bustAssetUrl(path));
    }
  })
    .then(() => undefined)
    .catch((err) => {
      townPanelArtPromise = null;
      throw err;
    });
  return townPanelArtPromise;
}

export function isTownInteriorArtReady(
  scene: Phaser.Scene,
  shop: ShopId,
): boolean {
  return scene.textures.exists(TOWN_INTERIOR_TEXTURE[shop]);
}

/** One interior still per shop; loaded when the player enters the building. */
export function ensureTownInteriorArt(
  scene: Phaser.Scene,
  shop: ShopId,
): Promise<void> {
  if (isTownInteriorArtReady(scene, shop)) return Promise.resolve();
  const existing = townInteriorArtPromises.get(shop);
  if (existing) return existing;
  const base = import.meta.env.BASE_URL;
  const asset = TOWN_INTERIOR_IMAGE_ASSETS.find(
    (a) => a.key === TOWN_INTERIOR_TEXTURE[shop],
  );
  if (!asset) return Promise.reject(new Error(`no interior art for ${shop}`));
  const p = runQueuedLoader(scene, (loader) => {
    loader.setBaseURL(base);
    if (!scene.textures.exists(asset.key)) {
      loader.image(asset.key, bustAssetUrl(asset.path));
    }
  })
    .then(() => undefined)
    .catch((err) => {
      townInteriorArtPromises.delete(shop);
      throw err;
    });
  townInteriorArtPromises.set(shop, p);
  return p;
}

/** Town HUD icons — the night gate waits for these, not for the SFX decode. */
export function ensureTownFluffLoaded(scene: Phaser.Scene): Promise<void> {
  if (scene.game.registry.get(TOWN_FLUFF_READY_KEY)) {
    return Promise.resolve();
  }
  if (townFluffPromise) return townFluffPromise;
  const base = import.meta.env.BASE_URL;
  townFluffPromise = runQueuedLoader(scene, (loader) =>
    queueTownIconAssets(loader, base),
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

/**
 * SFX decode, the heaviest CPU of the prefetch and something a night start does
 * not wait for. Queued only after the icons so the audio work still lands after
 * the first Town frames instead of inside them (docs/MENU_PERF.md, "Early
 * roster opens").
 */
export function ensureTownSfxLoaded(scene: Phaser.Scene): Promise<void> {
  if (scene.game.registry.get(TOWN_SFX_READY_KEY)) return Promise.resolve();
  const inFlight = townSfxLoad;
  if (inFlight && inFlight.scene === scene) return inFlight.promise;
  const base = import.meta.env.BASE_URL;
  const promise = ensureOnScene(scene, ensureTownFluffLoaded)
    .then(() =>
      runQueuedLoader(
        scene,
        (loader) =>
          queueSfxAssets(
            loader,
            base,
            (key) =>
              scene.cache.audio.exists(key) || failedDeferredKeys.has(key),
          ),
        { optionalKind: "sound" },
      ),
    )
    .then(() => {
      scene.game.registry.set(TOWN_SFX_READY_KEY, true);
    })
    .catch((err) => {
      if (townSfxLoad?.scene === scene) townSfxLoad = null;
      throw err;
    });
  townSfxLoad = { scene, promise };
  return promise;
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
      registerEnemySpriteSheetAnimations(scene);
      registerPlayerSpriteSheetAnimations(scene);
      registerContractAllySpriteSheetAnimations(scene);
      scene.game.registry.set(DEFENSE_ASSETS_READY_KEY, true);
    })
    .catch((err) => {
      // Drop the failed load so a Retry queues the files again.
      defenseLoadPromise = null;
      throw err;
    });
  return defenseLoadPromise;
}

/** Deferred spell/effect sheets; queued after the field art, never gated. */
export function ensureDefenseFxLoaded(scene: Phaser.Scene): Promise<void> {
  if (scene.game.registry.get(DEFENSE_FX_READY_KEY)) return Promise.resolve();
  const inFlight = defenseFxLoad;
  if (inFlight && inFlight.scene === scene) return inFlight.promise;
  const base = import.meta.env.BASE_URL;
  const promise = ensureOnScene(scene, ensureDefenseAssetsLoaded)
    .then(() =>
      runQueuedLoader(
        scene,
        (loader) =>
          queueDefenseFxAssets(
            loader,
            base,
            (key) => scene.textures.exists(key) || failedDeferredKeys.has(key),
          ),
        { optionalKind: "effect" },
      ),
    )
    .then(() => {
      afterDefenseFxLoaded(scene);
      scene.game.registry.set(DEFENSE_FX_READY_KEY, true);
    })
    .catch((err) => {
      if (defenseFxLoad?.scene === scene) defenseFxLoad = null;
      throw err;
    });
  defenseFxLoad = { scene, promise };
  return promise;
}

/**
 * What a night start no longer waits for: the deferred effect sheets and the
 * SFX decode. Defense calls this on create because Town's loader stops with
 * Town, so a night started mid-prefetch would otherwise leave both half-loaded.
 * A failure here only leaves cosmetic art or a clip missing for the run; the
 * Town prefetch reports the same failure while it owns the load.
 *
 * The sheets land here when the night interrupted Town's prefetch, so the E2E
 * `assetsLoaded` flag is reported from their load: the flag is about the FX
 * textures, so it does not wait on the audio decode that queued beside them.
 */
export function ensureNightExtras(scene: Phaser.Scene): Promise<void> {
  // The clips are nobody's gate; they land when they land.
  void ensureTownSfxLoaded(scene).catch(() => undefined);
  return ensureDefenseFxLoaded(scene)
    .catch(() => undefined)
    .then(() => {
      markE2EAssetsLoaded(scene.game);
    });
}

/**
 * Synchronous gate before starting Defense: the field art, the Town HUD icons
 * and the data. The deferred effect sheets and the SFX decode are deliberately
 * absent — a night start queues them behind itself (ensureNightExtras).
 */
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

/**
 * What Fortify (the Yard) draws: the Town HUD icons, the night field art and
 * the defense data. The deferred effect sheets, the SFX decode, the Defense
 * chunk and the DebugMenu are none of its business — waiting for them kept the
 * Yard shut (and the paused Town's loader stopped) while sounds loaded.
 */
export function isFortifyReady(game: Phaser.Game, store: DataStore): boolean {
  return (
    !!game.registry.get(TOWN_FLUFF_READY_KEY) &&
    !!game.registry.get(DEFENSE_ASSETS_READY_KEY) &&
    store.defenseDataReady
  );
}

/** Fortify's gate: waits for the art and data it draws, not the SFX/FX tail. */
export function ensureFortifyReady(
  scene: Phaser.Scene,
  store: DataStore,
): Promise<void> {
  if (isFortifyReady(scene.game, store)) return Promise.resolve();
  const base = import.meta.env.BASE_URL;
  return Promise.all([
    ensureTownFluffLoaded(scene),
    ensureDefenseAssetsLoaded(scene),
    store.ensureDefenseDataLoaded(base),
  ]).then(() => undefined);
}

/**
 * Everything launchable from Town is loaded: the night gate plus the deferred
 * FX and SFX, the data, and the Defense + DebugMenu chunks.
 */
export function isTownReachableReady(
  game: Phaser.Game,
  store: DataStore,
): boolean {
  return (
    isNightReady(game, store) &&
    !!game.registry.get(TOWN_SFX_READY_KEY) &&
    !!game.registry.get(DEFENSE_FX_READY_KEY) &&
    game.scene.getScene("DebugMenu") !== null
  );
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
    loadDeferredNightBatches(scene),
    ensureDefenseAssetsLoaded(scene),
    store.ensureDefenseDataLoaded(base),
    ensureDefenseScene(scene.game),
    ensureDebugMenuScene(scene.game),
    // Warm the roster and Yard chunks too, so a tap straight after Town boots
    // does not also wait on a scene-module fetch. The Yard is the only town
    // button that opens a lazily imported scene on its first tap.
    ensureEndlessModeSetupScene(scene.game),
    ensureWavePlannerSetupScene(scene.game),
    // Best effort: a missed or stalled Yard chunk must not fail the whole
    // prefetch. The tap fetches it again (a failed or stalled load is not
    // memoised).
    ensureFortifyScene(scene.game).catch(() => undefined),
  ])
    .then(() => {
      if (!isTownReachableReady(scene.game, store)) {
        // A night took the deferred batches over mid-prefetch, so not
        // everything is loaded: keep the prefetch retryable for the next Town
        // visit instead of answering every later caller with a stale success.
        townReachablePromise = null;
      }
    })
    .catch((err) => {
      townReachablePromise = null;
      throw err;
    });
  return townReachablePromise;
}

/**
 * Wait before the automatic retry of failed optional assets. A network drop or
 * a short server fault gets a second chance without a new error panel; the
 * `online` event and a visible tab retry sooner. After three delayed attempts
 * only those events try again.
 */
export const OPTIONAL_ASSET_RETRY_MS = 60_000;
const OPTIONAL_ASSET_RETRY_LIMIT = 3;

/** Drop failed optional keys so an explicit Retry queues them again. */
export function clearDeferredAssetFailures(): void {
  forgetFailedOptionalAssets();
  failedOptionalScene = null;
  optionalRetryAttempts = 0;
}

/** Failed optional asset keys for this session, sorted for a bug report. */
export function failedDeferredAssetKeys(): string[] {
  return [...failedDeferredKeys].sort();
}

function forgetFailedOptionalAssets(): void {
  failedDeferredKeys.clear();
  cancelOptionalRetryTimer();
  removeOptionalRetryListeners();
}

function cancelOptionalRetryTimer(): void {
  if (optionalRetryTimer === undefined) return;
  clearTimeout(optionalRetryTimer);
  optionalRetryTimer = undefined;
}

function sceneCanLoad(scene: Phaser.Scene): boolean {
  const status = scene.sys.settings.status;
  return status === SCENE_STATUS_CREATING || status === SCENE_STATUS_RUNNING;
}

function onOptionalAssetsOnline(): void {
  retryFailedOptionalAssets();
}

function onOptionalAssetsVisible(): void {
  if (!document.hidden) retryFailedOptionalAssets();
}

function installOptionalRetryListeners(): void {
  if (optionalRetryListenersOn) return;
  optionalRetryListenersOn = true;
  if (typeof window !== "undefined") {
    window.addEventListener("online", onOptionalAssetsOnline);
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onOptionalAssetsVisible);
  }
}

function removeOptionalRetryListeners(): void {
  if (!optionalRetryListenersOn) return;
  optionalRetryListenersOn = false;
  if (typeof window !== "undefined") {
    window.removeEventListener("online", onOptionalAssetsOnline);
  }
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", onOptionalAssetsVisible);
  }
}

function scheduleOptionalRetry(): void {
  installOptionalRetryListeners();
  if (optionalRetryTimer !== undefined) return;
  if (optionalRetryAttempts >= OPTIONAL_ASSET_RETRY_LIMIT) return;
  optionalRetryTimer = setTimeout(() => {
    optionalRetryTimer = undefined;
    optionalRetryAttempts += 1;
    retryFailedOptionalAssets();
  }, OPTIONAL_ASSET_RETRY_MS);
}

/**
 * Queue the optional sound and effect batches again for the scene whose files
 * failed, unless that scene stopped or is not active now. Runs on `online`, on
 * tab wake and after the delayed retry. A successful retry resets the delay
 * count, so a later failure gets its full set of attempts again.
 */
export function retryFailedOptionalAssets(): void {
  const scene = failedOptionalScene;
  if (!scene || failedDeferredKeys.size === 0) return;
  if (hasStopped(scene) || !sceneCanLoad(scene)) return;
  forgetFailedOptionalAssets();
  void Promise.all([
    ensureDefenseFxLoaded(scene).catch(() => undefined),
    ensureTownSfxLoaded(scene).catch(() => undefined),
  ]).then(() => {
    if (failedDeferredKeys.size === 0) {
      failedOptionalScene = null;
      optionalRetryAttempts = 0;
    }
  });
}

/** Drop the memoised loads (tests boot several games in one process). */
export function resetGameAssetLoaderForTests(): void {
  defenseLoadPromise = null;
  townFluffPromise = null;
  townReachablePromise = null;
  defenseFxLoad = null;
  townSfxLoad = null;
  townPanelArtPromise = null;
  townInteriorArtPromises.clear();
  clearDeferredAssetFailures();
}

/**
 * Night start: the field art, HUD icons, data and the Defense chunk, nothing
 * else. The deferred effect sheets and the SFX decode keep loading behind the
 * start (Defense re-queues them if Town's loader stopped first).
 */
export function ensureNightReady(
  scene: Phaser.Scene,
  store: DataStore,
): Promise<void> {
  if (isNightReady(scene.game, store)) return Promise.resolve();
  const base = import.meta.env.BASE_URL;
  return Promise.all([
    ensureTownFluffLoaded(scene),
    ensureDefenseAssetsLoaded(scene),
    store.ensureDefenseDataLoaded(base),
    ensureDefenseScene(scene.game),
  ]).then(() => undefined);
}

/**
 * Everything a night start draws and plays: the night gate plus the deferred
 * effect sheets and SFX. Town's loading overlay waits for this, so a night
 * started while only the deferred tail is still loading keeps the overlay up
 * (it used to be created and torn down in the same tick, before it painted).
 */
export function isNightLaunchReady(
  game: Phaser.Game,
  store: DataStore,
): boolean {
  return (
    isNightReady(game, store) &&
    !!game.registry.get(TOWN_SFX_READY_KEY) &&
    !!game.registry.get(DEFENSE_FX_READY_KEY)
  );
}

/**
 * Night start gate: the night assets plus the deferred effect sheets and SFX.
 * The deferred tail is optional: a failed sound or effect file is left out and
 * the night still starts, so the loading overlay always finishes. Only the
 * night assets themselves (field art, HUD icons, data, Defense chunk) can fail
 * the start.
 */
export function ensureNightLaunchReady(
  scene: Phaser.Scene,
  store: DataStore,
): Promise<void> {
  if (isNightLaunchReady(scene.game, store)) return Promise.resolve();
  return Promise.all([
    ensureNightReady(scene, store),
    loadDeferredNightBatches(scene),
  ]).then(() => undefined);
}
