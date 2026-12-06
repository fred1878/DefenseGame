#!/usr/bin/env node
/**
 * Fail when a committed fight baseline's `Content:` stamp no longer matches
 * the served data. The baselines are hand-dispatched and never gated, so
 * nothing else notices that a win rate was measured before the last waves /
 * enemies / items pass; this reads the stamp each report records and names
 * the files that have changed since.
 *
 *   npm run check:sim-stamp
 *
 * Reports written before the stamp existed carry no `Content:` line and are
 * listed as unstamped rather than treated as stale (their numbers may well be
 * current; the file just cannot say).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dataStamp, parseStamp } from "./sim-stamp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "docs", "sim-baselines");
const current = new Map(
  dataStamp(root).map((token) => {
    const at = token.indexOf("@");
    return [token.slice(0, at), token.slice(at + 1)];
  }),
);

const stale = [];
const unstamped = [];
for (const name of fs
  .readdirSync(dir)
  .filter((file) => file.endsWith(".md"))
  .sort()) {
  const text = fs.readFileSync(path.join(dir, name), "utf8");
  const line = text.split("\n").find((l) => l.startsWith("Content: "));
  const stamp = line ? parseStamp(line) : null;
  if (!stamp) {
    unstamped.push(name);
    continue;
  }
  const moved = [...current].filter(([key, hash]) => stamp.get(key) !== hash);
  if (moved.length)
    stale.push(
      `${name}: ${moved.map(([key]) => key).join(", ")} changed since the run`,
    );
}

if (stale.length) {
  console.error("Fight baselines measured on data that has moved:");
  for (const line of stale) console.error(`  ${line}`);
  console.error(
    "Re-dispatch the run that writes each file, or drop its numbers.",
  );
  process.exit(1);
}
console.log(
  unstamped.length
    ? `Sim baselines: ${unstamped.length} report(s) carry no Content stamp (${unstamped.join(", ")}); new reports record one.`
    : "Sim baselines: every stamped report matches the current data.",
);
