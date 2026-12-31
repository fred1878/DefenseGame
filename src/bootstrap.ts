import { markBoot, measureBoot } from "./core/bootPerf";
import { installBootWatch } from "./core/loading/bootScreen";
import { cleanupLegacyPwa } from "./cleanupLegacyPwa";
import { ensureFreshBuild } from "./ensureFreshBuild";
import { networkDebugEnabledFromSearch } from "./debug/networkDebugFlag";
import { errorPanelEnabledFromSearch } from "./debug/errorPanelFlag";

/**
 * Thin entry: version check, then dynamically import the Phaser app chunk.
 * Keeps the initial module graph small until `gameMain` (and `phaser` vendor chunk) load.
 *
 * The stale-build check is a network round trip on a repeat visit (`index.html`
 * comes from cache), so it runs *beside* the app chunk instead of in front of
 * it. A stale build still reloads, and it does so while the loading splash is
 * up: nothing of the old build has rendered yet.
 */
function checkFreshBuild(): void {
  markBoot("defensegame:ensure-fresh-build-start");
  void ensureFreshBuild().finally(() => {
    markBoot("defensegame:ensure-fresh-build-end");
    measureBoot(
      "defensegame:ensure-fresh-build",
      "defensegame:ensure-fresh-build-start",
      "defensegame:ensure-fresh-build-end",
    );
  });
}

/**
 * The on-screen error panel is on by default: load it before anything else,
 * so errors from the first fetches and the boot path are captured too.
 * `?errpanel=0` (or `false` / `off`) turns it off and the panel chunk is never
 * requested.
 */
async function installErrorPanelIfRequested(): Promise<void> {
  if (!errorPanelEnabledFromSearch(window.location.search)) return;
  try {
    const { installErrorPanel } = await import("./debug/errorPanel");
    installErrorPanel(window);
  } catch {
    // Debug aid only: a failed load must not stop the game booting.
  }
}

/**
 * `?netdebug=1`: load the network overlay before anything fetches, so the
 * version check and the app chunks are listed too. Without the flag the
 * overlay chunk is never requested.
 */
async function installNetworkDebugIfRequested(): Promise<void> {
  if (!networkDebugEnabledFromSearch(window.location.search)) return;
  try {
    const { installNetworkDebug } = await import("./debug/networkDebug");
    installNetworkDebug();
  } catch {
    // Debug aid only: a failed load must not stop the game booting.
  }
}

async function boot(): Promise<void> {
  markBoot("defensegame:bootstrap-start");
  await installErrorPanelIfRequested();
  await installNetworkDebugIfRequested();
  // Before anything else: a player still running the deleted PWA's worker
  // reloads onto this build instead of its stale precache.
  await cleanupLegacyPwa();
  checkFreshBuild();
  // Warm the vendor chunk beside the app chunk. A failed preload is not fatal:
  // gameMain imports Phaser too, and its failure reaches the boot watch.
  void import("phaser").catch(() => undefined);

  markBoot("defensegame:gamemain-import-start");
  await import("./gameMain");
  markBoot("defensegame:gamemain-import-end");
  measureBoot(
    "defensegame:gamemain-import",
    "defensegame:gamemain-import-start",
    "defensegame:gamemain-import-end",
  );
}

// Catch a failed boot attempt, and the floating `start()` promise inside
// gameMain, while the HTML splash is still on screen.
const bootWatch = installBootWatch(() => window.location.reload());
void boot().catch((err: unknown) => {
  bootWatch.fail(err);
});
