/**
 * URL flag for the on-screen error panel. Kept apart from the panel module so
 * `bootstrap.ts` can check it without downloading the panel code.
 */

export const ERROR_PANEL_PARAM = "errpanel";

/** True when the query string turns the error panel on (`?errpanel=1` or bare `?errpanel`). */
export function errorPanelEnabledFromSearch(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has(ERROR_PANEL_PARAM)) return false;
  const value = (params.get(ERROR_PANEL_PARAM) ?? "").toLowerCase();
  return value === "" || value === "1" || value === "true" || value === "on";
}
