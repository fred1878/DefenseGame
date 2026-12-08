/* Generate public/sample-data.js from public/data.
 *
 * The read-only snapshot is what the editor shows when no token is connected
 * (or when GitHub is unreachable). It is derived from the real configs, so it
 * is generated rather than committed: a config change can never leave it
 * describing the old files, and no pull request has to carry it.
 *
 *   node tools/config-editor/scripts/make-snapshot.mjs     (or: npm run config-studio:snapshot)
 *
 * The file is gitignored. It is written by `npm run config-studio` (local
 * preview), by the config-editor test setup, and must be run before the hosted
 * editor is deployed (the deploy uploads `public/` as it finds it).
 *
 * `--check` reports whether the file on disk matches `public/data` without
 * writing it (exit 1 when missing or stale); handy before a deploy.
 */
import { readFile } from "node:fs/promises";
import { buildSnapshot, snapshotFile, writeSnapshot } from "./snapshot.mjs";

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

if (process.argv.includes("--check")) {
  const { body, files } = await buildSnapshot();
  const current = await readFile(snapshotFile, "utf8").catch(() => null);
  // A Windows checkout may hand back CRLF; compare by content, not line ending.
  if (current?.replace(/\r\n/g, "\n") === body) {
    console.log(`snapshot up to date — ${files.length} files, ${kb(body.length)}`);
  } else {
    console.error(
      `snapshot is ${current === null ? "missing" : "stale"}: ${snapshotFile}\n` +
        "Run `npm run config-studio:snapshot` before serving or deploying the editor.",
    );
    process.exitCode = 1;
  }
} else {
  const result = await writeSnapshot();
  console.log(
    `${result.changed ? "wrote" : "already up to date:"} ${result.outFile} — ${result.files.length} files, ${kb(result.bytes)}`,
  );
}
