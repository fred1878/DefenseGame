import { writeSnapshot } from "./scripts/snapshot.mjs";

/**
 * The editor tests boot `public/sample-data.js`, which is generated from
 * `public/data` and not committed (see README). Build it once before the
 * config-editor project's files start, so a fresh checkout needs no extra step.
 */
export default async function setup(): Promise<void> {
  await writeSnapshot();
}
