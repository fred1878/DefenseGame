let cachedHref: string | null = null;
let cachedParams: URLSearchParams | null = null;

/**
 * Query params of the current page, re-parsed only when `location.href`
 * changes. Hot paths (per-frame E2E checks) must not allocate a `URL` each call.
 */
function pageQueryParam(name: string): string | null {
  if (typeof window === "undefined") return null;
  const href = window.location.href;
  if (href !== cachedHref || !cachedParams) {
    cachedHref = href;
    cachedParams = new URL(href).searchParams;
  }
  return cachedParams.get(name);
}

/** Test / CI gate — never treat as prod gameplay. */
export function isE2EEnabled(): boolean {
  if (import.meta.env.VITE_E2E === "true") return true;
  return pageQueryParam("e2e") === "1";
}

/** When set, e2e keeps Defense scene after night end until Return to town (Playwright UX spec). */
export function e2eManualReturnFromQuery(): boolean {
  return pageQueryParam("manualReturn") === "1";
}

/**
 * When set, e2e runs the campaign night's real wave (random spawns) instead of
 * an empty field — used by the win-model validation bot.
 */
export function e2eCampaignWavesFromQuery(): boolean {
  return pageQueryParam("campaignWaves") === "1";
}

/** When set, `?e2e=1&heroAnim=1` turns on the hero animation debug overlay. */
export function e2eHeroAnimationOverlayFromQuery(): boolean {
  return pageQueryParam("heroAnim") === "1";
}
