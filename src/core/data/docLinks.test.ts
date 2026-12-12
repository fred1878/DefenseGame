import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every relative link and `#anchor` in README, ROADMAP and docs/ must land on
 * a real file or heading. A renamed doc or heading otherwise leaves a dead
 * link that only a reader finds, and GitHub shows no warning.
 */

const root = process.cwd();

function markdownFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) return markdownFiles(rel);
      return entry.name.endsWith(".md") ? [rel] : [];
    },
  );
}

const DOCS = ["README.md", "ROADMAP.md", ...markdownFiles("docs")].sort();

/** Remove fenced blocks: an example is not a link or a heading. */
function withoutFences(md: string): string {
  return md.replace(/^ {0,3}(```|~~~).*?^ {0,3}\1/gms, "");
}

/** Code spans go too, so a link quoted in inline code is not followed. */
function prose(md: string): string {
  return withoutFences(md).replace(/`[^`\n]*`/g, "");
}

/**
 * GitHub's heading id: the heading text, lowercased, punctuation dropped and
 * each space turned into a hyphen. Underscores are text, not punctuation, so
 * `save_types` keeps its own, and code-span text counts as text.
 */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** Anchors a reader can jump to, with GitHub's duplicate numbering. */
function anchors(md: string): Set<string> {
  const found = new Set<string>();
  // A heading may be all code (``## `x` ``), so keep inline code here.
  for (const line of withoutFences(md).split("\n")) {
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (!heading) continue;
    const base = slug(heading[1]!);
    let id = base;
    for (let n = 1; found.has(id); n += 1) id = `${base}-${n}`;
    found.add(id);
  }
  return found;
}

const LINK = /!?\[[^\]]*\]\(\s*([^)\s]+)\s*\)/g;

function relativeLinks(md: string): string[] {
  return (
    [...prose(md).matchAll(LINK)]
      .map((m) => m[1]!)
      // External schemes and protocol-relative URLs are not ours to check.
      .filter((target) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target))
  );
}

/** What is wrong with one link, or nothing when it resolves. */
function linkProblems(doc: string, target: string): string[] {
  const where = `${doc}: "${target}"`;
  const hashAt = target.indexOf("#");
  const relPath = hashAt < 0 ? target : target.slice(0, hashAt);
  const anchor = hashAt < 0 ? "" : target.slice(hashAt + 1);
  // A bare `#anchor` points at this doc, not at its folder.
  const file =
    relPath === ""
      ? doc
      : path.posix.normalize(path.posix.join(path.posix.dirname(doc), relPath));
  const full = path.join(root, file);
  const stat = statSync(full, { throwIfNoEntry: false });

  if (!stat) return [`${where} points at a missing ${file}`];
  if (anchor === "") return [];
  if (stat.isDirectory()) return [`${where} puts an anchor on a directory`];
  // GitHub renders no heading ids for files that are not markdown.
  if (!file.endsWith(".md")) return [`${where} puts an anchor on ${file}`];
  return anchors(readFileSync(full, "utf8")).has(anchor)
    ? []
    : [`${where} has no heading #${anchor} in ${file}`];
}

describe("markdown links", () => {
  it("finds the docs it is meant to check", () => {
    expect(DOCS).toContain("README.md");
    expect(DOCS).toContain("ROADMAP.md");
    expect(DOCS.some((file) => file.startsWith("docs/"))).toBe(true);
  });

  it("keeps underscores in heading anchors, as GitHub does", () => {
    // GitHub renders `## save_types` with the id `save_types`, so a link to
    // `#save_types` works. Dropping the underscore would invent a dead link.
    expect([...anchors("## save_types\n")]).toEqual(["save_types"]);
    expect([...anchors("### Load save_types from disk\n")]).toEqual([
      "load-save_types-from-disk",
    ]);
    // Code-span text is heading text, so its underscores stay too.
    expect([...anchors("## `__DEFENSEGAME_E2E__`\n")]).toEqual([
      "__defensegame_e2e__",
    ]);
  });

  it("resolves every relative link and heading anchor", () => {
    const problems = DOCS.flatMap((doc) =>
      relativeLinks(readFileSync(path.join(root, doc), "utf8")).flatMap(
        (target) => linkProblems(doc, target),
      ),
    );
    expect(problems).toEqual([]);
  });
});
