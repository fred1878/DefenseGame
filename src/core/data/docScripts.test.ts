import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A script nobody can find is a script nobody runs. Every npm script must be
 * named in docs/AGENTS.md or docs/TESTING.md. Only npm lifecycle hooks and
 * install plumbing may be skipped, and each needs a reason here.
 */

const read = (rel: string): string =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

const IGNORED: Record<string, string> = {
  preinstall: "npm lifecycle hook",
  postinstall: "npm lifecycle hook",
  "setup:tsc-biome": "covered by `npm run setup -- --with-tsc-biome`",
  "setup:lean-lock": "install plumbing, called by setup",
  "perf:install": "install plumbing, alias of setup:lean-lock",
  "config-studio:snapshot": "first step inside `npm run config-studio`",
};

const scripts = Object.keys(
  (JSON.parse(read("package.json")) as { scripts: Record<string, string> })
    .scripts,
);
const docs = `${read("docs/AGENTS.md")}\n${read("docs/TESTING.md")}`;

/** A whole-word match, so "test" is not named by "test:sim". */
function named(name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w:-])${escaped}(?![\\w:-])`).test(docs);
}

describe("package.json scripts", () => {
  it("names every script in AGENTS or TESTING, or ignores it with a reason", () => {
    expect(scripts.length).toBeGreaterThan(40);
    const missing = scripts.filter(
      (name) => !(name in IGNORED) && !named(name),
    );
    expect(
      missing,
      "Add these to docs/AGENTS.md or docs/TESTING.md, or to IGNORED with a reason",
    ).toEqual([]);
  });

  it("keeps the ignore list honest", () => {
    for (const name of Object.keys(IGNORED)) expect(scripts).toContain(name);
  });
});
