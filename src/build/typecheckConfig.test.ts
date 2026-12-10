import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `npm run typecheck` (scripts/typecheck.mjs) runs `tsconfig.json` on a full
 * install and `tsconfig.lean.json` on the lean one, so the check agents run is
 * the check CI runs, not a weaker one. That only holds while the two configs
 * cover the same source: this test fails if the lean config drops a directory,
 * or if a full install would silently pick the lean config.
 */
const root = process.cwd();

function readConfig(file: string): {
  include: string[];
  compilerOptions?: Record<string, unknown>;
} {
  return JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
}

/** Import Playwright, which the lean install does not have. */
const PLAYWRIGHT_ONLY = new Set(["e2e", "playwright.config.ts"]);

const full = readConfig("tsconfig.json");
const lean = readConfig("tsconfig.lean.json");
const leanStub = readConfig("tsconfig.lean-stub.json");

/** The config the script would pick for this checkout. */
function selectedConfig(): string {
  return execFileSync(
    process.execPath,
    ["scripts/typecheck.mjs", "--print-config"],
    { cwd: root, encoding: "utf8" },
  ).trim();
}

describe("typecheck config", () => {
  it("checks every file the CI config checks, minus the Playwright specs", () => {
    for (const entry of full.include) {
      if (PLAYWRIGHT_ONLY.has(entry)) continue;
      expect(lean.include, `lean typecheck is missing ${entry}`).toContain(
        entry,
      );
    }
  });

  it("keeps the lean-only Phaser shim out of the CI config", () => {
    expect(full.include.filter((entry) => entry.startsWith("types/"))).toEqual(
      [],
    );
    expect(lean.include).toContain("types/lean");
  });

  it("does not override a strictness option CI relies on", () => {
    const overrides = Object.keys(lean.compilerOptions ?? {});
    expect(overrides).not.toContain("strict");
    expect(overrides).not.toContain("noImplicitAny");
  });

  it("resolves `phaser` to the lean stub in the stub-only check", () => {
    // `npm run typecheck:lean` runs in CI's full install, where the real Phaser
    // typings would otherwise win and hide a name missing from the stub.
    const paths = leanStub.compilerOptions?.paths as
      | Record<string, string[]>
      | undefined;
    const entry = paths?.phaser?.[0];
    expect(entry, "the stub config must map `phaser`").toBeTruthy();
    expect(path.join(root, entry as string)).toSatisfy(fs.existsSync);
    expect(leanStub.include ?? lean.include).toEqual(lean.include);
  });

  it("picks the CI config whenever Playwright is installed", () => {
    const playwright = fs.existsSync(
      path.join(root, "node_modules/@playwright/test/package.json"),
    );
    expect(selectedConfig()).toBe(
      playwright ? "tsconfig.json" : "tsconfig.lean.json",
    );
  });
});
