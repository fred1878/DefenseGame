/**
 * Shared scan for `v8 ignore` coverage pragmas in game source.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const DIRECTIVE = /v8 ignore (next(?:\s+\d+)?|start|stop|file)/;

const COMMENT_PATTERNS = [/\/\/[^\n]*/g, /\/\*[\s\S]*?\*\//g];

export const SCAN_EXCLUDED_PREFIXES = ["src/test/"];
export const SCAN_EXCLUDED_FILES = new Set([
  "src/bootstrap.ts",
  "src/gameMain.ts",
]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (full.endsWith(".ts") && !full.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/** Text after `--` in a pragma comment, trimmed and flattened. */
function reasonFromComment(comment) {
  const dash = comment.indexOf("--");
  if (dash < 0) return "";
  return comment
    .slice(dash + 2)
    .replace(/\s+/g, " ")
    .replace(/\*\/$/, "")
    .trim();
}

/** Directive kind: `next`, `next 3`, `start`, `stop`, `file`. */
function directiveKind(comment) {
  const match = comment.match(DIRECTIVE);
  return match ? match[1].replace(/\s+/g, " ") : "";
}

/**
 * @param {string} root Repository root (contains `src/`).
 * @returns {{ key: string, file: string, line: number, directive: string, commentReason: string }[]}
 */
export function findCoverageIgnores(root) {
  const srcRoot = path.join(root, "src");
  const hits = [];
  for (const abs of walk(srcRoot)) {
    const file = path.relative(root, abs).split(path.sep).join("/");
    if (SCAN_EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix))) {
      continue;
    }
    if (SCAN_EXCLUDED_FILES.has(file)) continue;
    const text = readFileSync(abs, "utf8");
    for (const pattern of COMMENT_PATTERNS) {
      pattern.lastIndex = 0;
      for (;;) {
        const match = pattern.exec(text);
        if (match === null) break;
        const comment = match[0];
        if (!DIRECTIVE.test(comment)) continue;
        const line = lineAt(text, match.index);
        const key = `${file}:${line}`;
        hits.push({
          key,
          file,
          line,
          directive: directiveKind(comment),
          commentReason: reasonFromComment(comment),
        });
      }
    }
  }
  hits.sort((a, b) => a.key.localeCompare(b.key));
  return hits;
}
