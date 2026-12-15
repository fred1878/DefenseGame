/**
 * URL flag for the network debug overlay. Kept apart from the overlay module
 * so `bootstrap.ts` can check it without downloading the overlay code.
 */

export const NETWORK_DEBUG_PARAM = "netdebug";

/** True when the query string turns the network overlay on (`?netdebug=1` or bare `?netdebug`). */
export function networkDebugEnabledFromSearch(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has(NETWORK_DEBUG_PARAM)) return false;
  const value = (params.get(NETWORK_DEBUG_PARAM) ?? "").toLowerCase();
  return value === "" || value === "1" || value === "true" || value === "on";
}
