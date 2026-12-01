/**
 * Top self-time functions of a V8 `.cpuprofile`, for the menu audit report.
 *
 * `samples[i]` is the node that was running during `timeDeltas[i]`
 * microseconds, so a node's self time is the sum of the deltas that hit it.
 * Grouping those by function + location flattens the call tree into "where the
 * open actually spent its time", which is what names a long task like the
 * constant ~343 ms one every menu open pays — the tree alone does not say
 * whether it is our code, Phaser, or the browser.
 */

/** `…/src/ui/panels/ShopPanel.ts` rather than a 120-character URL. */
function shortUrl(url) {
  if (!url) return "";
  if (url.startsWith("node:")) return url;
  const clean = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  return clean.split("/").filter(Boolean).slice(-2).join("/");
}

/**
 * @param {{nodes?: Array<{id: number, callFrame?: {functionName?: string, url?: string, lineNumber?: number}}>, samples?: number[], timeDeltas?: number[]}} profile
 * @param {number} limit how many functions to keep
 */
export function topSelfTime(profile, limit = 8) {
  const nodes = new Map((profile?.nodes ?? []).map((n) => [n.id, n]));
  const samples = profile?.samples ?? [];
  const deltas = profile?.timeDeltas ?? [];
  const selfUs = new Map();
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i];
    selfUs.set(id, (selfUs.get(id) ?? 0) + (deltas[i] ?? 0));
  }
  const rows = new Map();
  let totalUs = 0;
  for (const [id, us] of selfUs) {
    const frame = nodes.get(id)?.callFrame;
    totalUs += us;
    const fn =
      frame?.functionName || (frame?.url ? "(anonymous)" : "(program)");
    const url = frame?.url ?? "";
    const line = (frame?.lineNumber ?? -1) + 1;
    const key = `${fn}\u0000${url}:${line}`;
    const row = rows.get(key) ?? { fn, url, line, us: 0 };
    row.us += us;
    rows.set(key, row);
  }
  const top = [...rows.values()]
    .sort((a, b) => b.us - a.us)
    .slice(0, limit)
    .map((r) => ({
      fn: r.fn,
      where: shortUrl(r.url),
      line: r.line,
      ms: r.us / 1000,
    }));
  return { totalMs: totalUs / 1000, top };
}
