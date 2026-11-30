#!/usr/bin/env node
/**
 * Copies the committed custom Phaser UMD into node_modules so Vite resolves it like
 * the official phaser dist builds (vendor-only paths break CJS default interop).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const src = path.join(repoRoot, "vendor/phaser-defense.js");
const dest = path.join(
  repoRoot,
  "node_modules/phaser/dist/phaser-defensegame.js",
);

if (!fs.existsSync(src)) {
  console.error(
    `Missing ${src} — run npm run build:phaser and commit vendor/phaser-defense.js`,
  );
  process.exit(1);
}

// The bundle is committed (6.5 MB); its checksum in the manifest catches a
// stale, truncated or hand-edited copy before it reaches a build.
const manifest = JSON.parse(
  fs.readFileSync(
    path.join(repoRoot, "vendor/phaser-defense.manifest.json"),
    "utf8",
  ),
);
const actual = createHash("sha256").update(fs.readFileSync(src)).digest("hex");
if (manifest.sha256 && manifest.sha256 !== actual) {
  console.error(
    `vendor/phaser-defense.js sha256 ${actual} does not match the manifest (${manifest.sha256}). Rebuild it with npm run build:phaser.`,
  );
  process.exit(1);
}

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);
console.log(`Installed ${path.relative(repoRoot, dest)}`);

// Lean installs (`npm run setup`) do not fetch the ~125 MB phaser npm package;
// node_modules/phaser holds only the vendored UMD. Without a package.json
// there, any later `npm install` (even `npm install --no-save typescript`)
// sees phaser as missing and downloads the full package. Write a stub with
// the locked name + version so npm treats it as installed. A real phaser
// install (npm ci --include=dev) already has a package.json and is left alone.
const phaserPkgPath = path.join(repoRoot, "node_modules/phaser/package.json");
if (!fs.existsSync(phaserPkgPath)) {
  const lock = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "package-lock.json"), "utf8"),
  );
  const version = lock.packages?.["node_modules/phaser"]?.version;
  if (!version) {
    console.error("No locked phaser version in package-lock.json");
    process.exit(1);
  }
  fs.writeFileSync(
    phaserPkgPath,
    `${JSON.stringify(
      {
        name: "phaser",
        version,
        description:
          "DefenseGame lean stub: vendored dist/phaser-defensegame.js only (no src, no types). Run a full install for the real package.",
        main: "dist/phaser-defensegame.js",
        license: "MIT",
        defensegameLeanStub: true,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`Wrote lean phaser@${version} stub package.json`);
}
