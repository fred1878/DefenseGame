/**
 * URL flag for the on-screen error panel. Kept apart from the panel module so
 * `bootstrap.ts` can check it without downloading the panel code.
 */

export const ERROR_PANEL_PARAM = "errpanel";

/** True by default; the query string turns the error panel off (`?errpanel=0`, `false` or `off`). */
export function errorPanelEnabledFromSearch(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has(ERROR_PANEL_PARAM)) return true;
  const value = (params.get(ERROR_PANEL_PARAM) ?? "").toLowerCase();
  return !(value === "0" || value === "false" || value === "off");
}
