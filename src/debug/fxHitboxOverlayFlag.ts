/**
 * URL flag for the dev-only FX hitbox overlay (`?hitboxes=1`): draws the
 * gameplay hit shape of each spell, zone, blast and shot over its effect so
 * the visual size can be compared with the hit area. Off unless requested.
 */

export const FX_HITBOX_OVERLAY_PARAM = "hitboxes";

export function fxHitboxOverlayEnabledFromSearch(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has(FX_HITBOX_OVERLAY_PARAM)) return false;
  const value = (params.get(FX_HITBOX_OVERLAY_PARAM) ?? "").toLowerCase();
  return value === "" || value === "1" || value === "true" || value === "on";
}

/** Reads the current page URL; false outside a browser. */
export function fxHitboxOverlayEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return fxHitboxOverlayEnabledFromSearch(window.location.search);
}
