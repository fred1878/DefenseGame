import { isE2EEnabled } from "./e2e/e2eMode";

/**
 * The PWA was removed, so this build ships no `sw.js`. A 404 on its update
 * check does not unregister a worker: it stays active and keeps serving its
 * own precached copy of the game, which is how one tab can run a build whose
 * cache has drifted from the deploy. Unregister ours once, then reload so the
 * tab runs the deployed build.
 */
const CLEANED_FLAG = "defensegame:legacy-pwa-cleaned";

/**
 * True only for a registration scoped to exactly this app's base path. The
 * site shares its origin with other Pages projects, so `baseUrl` must be a
 * subpath: at `/` a registration could belong to any project on the origin.
 */
export function isAppScope(scope: string, baseUrl: string): boolean {
  if (baseUrl === "/") return false;
  try {
    return new URL(scope).pathname.replace(/\/?$/, "/") === baseUrl;
  } catch {
    return false;
  }
}

/** False when this tab was already cleaned, or when storage can't record it. */
function claimFirstCleanup(): boolean {
  try {
    if (sessionStorage.getItem(CLEANED_FLAG) === "1") return false;
    sessionStorage.setItem(CLEANED_FLAG, "1");
    return true;
  } catch {
    // Storage blocked (private mode): never reload on an unrecorded flag.
    return false;
  }
}

/** Unregister any worker left over from the removed PWA, once per tab. */
export async function cleanupLegacyPwa(): Promise<void> {
  if (!import.meta.env.PROD || isE2EEnabled()) return;
  const container = navigator.serviceWorker;
  if (!container) return;
  const baseUrl = import.meta.env.BASE_URL;
  try {
    const ours = (await container.getRegistrations()).filter((reg) =>
      isAppScope(reg.scope, baseUrl),
    );
    if (ours.length === 0) return;
    await Promise.all(ours.map((reg) => reg.unregister()));
  } catch {
    // Best effort: cleanup must never keep the game from starting.
    return;
  }
  if (!claimFirstCleanup()) return;
  // A live worker keeps control of this tab until it navigates; the reload
  // lands on the deployed build because the registration is gone.
  window.location.reload();
}
