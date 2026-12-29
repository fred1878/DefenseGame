import type Phaser from "phaser";

let defenseScenePromise: Promise<void> | null = null;
let adventureScenePromise: Promise<void> | null = null;
let debugMenuScenePromise: Promise<void> | null = null;
let endlessSetupScenePromise: Promise<void> | null = null;
let wavePlannerSetupScenePromise: Promise<void> | null = null;
let fortifyScenePromise: Promise<void> | null = null;
let townShopInteriorScenePromise: Promise<void> | null = null;

/**
 * How long a scene chunk may stay unsettled before the attempt is abandoned.
 * A request that never answers (a WebView that loses the network mid-fetch, a
 * proxy that drops it) leaves `import()` pending with no error, and the memo
 * below would hand every later tap that same dead promise: the button stays
 * dead for the session and nothing is ever reported.
 */
export const LAZY_SCENE_STALL_MS = 20_000;
const LAZY_SCENE_STALL_MESSAGE = "Timed out loading the scene";

/**
 * A chunk that failed to load (offline blip, cache miss after a deploy, WebView
 * dropping the request) or stalled must stay retryable: dropping the memo makes
 * the next call queue the module again instead of awaiting a promise that can
 * only reject or may never settle. Without this, one bad fetch kills its button
 * for the session.
 *
 * Forgetting an attempt does not cancel its import. If it lands after a retry
 * already registered the scene, the loaders' register step sees that scene and
 * skips it, so no duplicate is added under the same key.
 */
function settleOrForget(
  load: Promise<void>,
  forget: () => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (failure?: { reason: unknown }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!failure) {
        resolve();
        return;
      }
      // Forget the attempt before rejecting: it runs while this attempt still
      // owns the slot, so the retry starts a module fetch, not the corpse.
      forget();
      reject(failure.reason);
    };
    timer = setTimeout(
      () => finish({ reason: new Error(LAZY_SCENE_STALL_MESSAGE) }),
      LAZY_SCENE_STALL_MS,
    );
    load.then(
      () => finish(),
      (reason: unknown) => finish({ reason }),
    );
  });
}

export async function ensureDefenseScene(game: Phaser.Game): Promise<void> {
  const key = "Defense";
  if (game.scene.getScene(key)) return;
  if (!defenseScenePromise) {
    defenseScenePromise = settleOrForget(
      import("../DefenseScene").then(({ DefenseScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, DefenseScene, false);
      }),
      () => {
        defenseScenePromise = null;
      },
    );
  }
  await defenseScenePromise;
}

export async function ensureAdventureScene(game: Phaser.Game): Promise<void> {
  const key = "Adventure";
  if (game.scene.getScene(key)) return;
  if (!adventureScenePromise) {
    adventureScenePromise = settleOrForget(
      import("../AdventureScene").then(({ AdventureScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, AdventureScene, false);
      }),
      () => {
        adventureScenePromise = null;
      },
    );
  }
  await adventureScenePromise;
}

export async function ensureDebugMenuScene(game: Phaser.Game): Promise<void> {
  const key = "DebugMenu";
  if (game.scene.getScene(key)) return;
  if (!debugMenuScenePromise) {
    debugMenuScenePromise = settleOrForget(
      import("../DebugMenuScene").then(({ DebugMenuScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, DebugMenuScene, false);
      }),
      () => {
        debugMenuScenePromise = null;
      },
    );
  }
  await debugMenuScenePromise;
}

export async function ensureEndlessModeSetupScene(
  game: Phaser.Game,
): Promise<void> {
  const key = "TownEndlessSetup";
  if (game.scene.getScene(key)) return;
  if (!endlessSetupScenePromise) {
    endlessSetupScenePromise = settleOrForget(
      import("../EndlessModeSetupScene").then(({ EndlessModeSetupScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, EndlessModeSetupScene, false);
      }),
      () => {
        endlessSetupScenePromise = null;
      },
    );
  }
  await endlessSetupScenePromise;
}

export async function ensureWavePlannerSetupScene(
  game: Phaser.Game,
): Promise<void> {
  const key = "TownWavePlannerSetup";
  if (game.scene.getScene(key)) return;
  if (!wavePlannerSetupScenePromise) {
    wavePlannerSetupScenePromise = settleOrForget(
      import("../WavePlannerSetupScene").then(({ WavePlannerSetupScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, WavePlannerSetupScene, false);
      }),
      () => {
        wavePlannerSetupScenePromise = null;
      },
    );
  }
  await wavePlannerSetupScenePromise;
}

export async function ensureTownShopInteriorScene(
  game: Phaser.Game,
): Promise<void> {
  const key = "TownShopInterior";
  if (game.scene.getScene(key)) return;
  if (!townShopInteriorScenePromise) {
    townShopInteriorScenePromise = settleOrForget(
      import("../TownShopInteriorScene").then(({ TownShopInteriorScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, TownShopInteriorScene, false);
      }),
      () => {
        townShopInteriorScenePromise = null;
      },
    );
  }
  await townShopInteriorScenePromise;
}

export async function ensureFortifyScene(game: Phaser.Game): Promise<void> {
  const key = "TownFortify";
  if (game.scene.getScene(key)) return;
  if (!fortifyScenePromise) {
    fortifyScenePromise = settleOrForget(
      import("../FortifyScene").then(({ FortifyScene }) => {
        if (game.scene.getScene(key)) return;
        game.scene.add(key, FortifyScene, false);
      }),
      () => {
        fortifyScenePromise = null;
      },
    );
  }
  await fortifyScenePromise;
}

export function resetLazyScenesForTests(): void {
  defenseScenePromise = null;
  adventureScenePromise = null;
  debugMenuScenePromise = null;
  endlessSetupScenePromise = null;
  wavePlannerSetupScenePromise = null;
  fortifyScenePromise = null;
  townShopInteriorScenePromise = null;
}
