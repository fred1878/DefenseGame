#!/usr/bin/env node
/**
 * Optional native packages in this tree declare os/cpu but not libc, so npm
 * installs both the gnu and musl Linux builds (measured: ~158 MB doubled).
 * Keep the build that matches this machine; delete the other.
 *
 * Safe on macOS/Windows (no-op). CI (ubuntu, glibc) benefits too.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = path.join(repoRoot, "node_modules");

export function detectLibc() {
  if (process.platform !== "linux") return null;
  try {
    const report = process.report?.getReport?.();
    const header =
      typeof report === "string" ? JSON.parse(report).header : report?.header;
    if (header?.glibcVersionRuntime) return "glibc";
  } catch {
    /* fall through */
  }
  try {
    const out = execSync("ldd --version", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const text = `${out}`;
    if (/musl/i.test(text)) return "musl";
    if (/gnu|glibc|GLIBC/i.test(text)) return "glibc";
  } catch (err) {
    const text = `${err.stdout ?? ""}${err.stderr ?? ""}${err.message ?? ""}`;
    if (/musl/i.test(text)) return "musl";
    if (/gnu|glibc|GLIBC/i.test(text)) return "glibc";
  }
  for (const p of [
    "/lib/ld-musl-x86_64.so.1",
    "/lib/libc.musl-x86_64.so.1",
    "/lib/ld-musl-aarch64.so.1",
  ]) {
    if (fs.existsSync(p)) return "musl";
  }
  return "glibc";
}

function rm(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

/** True if the directory name is a musl (vs gnu/glibc) linux binding. */
export function isMuslName(name) {
  return /(?:^|-)musl(?:-|$)/i.test(name);
}

export function isGnuName(name) {
  return (
    /(?:^|-)gnu(?:-|$)/i.test(name) || /cli-linux-(?:arm64|x64)$/i.test(name)
  );
}

function walkScoped(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) visit(full, ent.name);
  }
}

function pruneRoot(libc) {
  if (!fs.existsSync(nm) || !libc) return { removed: [] };
  const dropMusl = libc === "glibc";
  const removed = [];

  const consider = (full, name) => {
    const musl = isMuslName(name);
    const gnu = isGnuName(name);
    if (!musl && !gnu) return;
    if (dropMusl && musl) {
      rm(full);
      removed.push(path.relative(nm, full));
    } else if (!dropMusl && gnu && !musl) {
      rm(full);
      removed.push(path.relative(nm, full));
    }
  };

  for (const ent of fs.readdirSync(nm, { withFileTypes: true })) {
    const full = path.join(nm, ent.name);
    if (!ent.isDirectory()) continue;
    if (ent.name.startsWith("@")) {
      walkScoped(full, consider);
    } else {
      consider(full, ent.name);
    }
  }
  return { removed };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const libc = detectLibc();
  if (!libc) {
    console.log("prune-native-optional: not Linux, nothing to prune");
    process.exit(0);
  }
  const { removed } = pruneRoot(libc);
  console.log(
    `prune-native-optional: libc=${libc}, removed ${removed.length} unused binding(s)${
      removed.length ? `\n  ${removed.join("\n  ")}` : ""
    }`,
  );
}
