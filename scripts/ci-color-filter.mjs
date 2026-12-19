#!/usr/bin/env node
/**
 * Rewrite Vitest's dim ANSI style for CI logs.
 *
 * Vitest's reporters dim counts, timings and stderr prefixes with SGR 2
 * (`ESC[2m`). GitHub renders that, but the GitHub Actions log viewer in the
 * app prints the sequence as literal `[2m` text. Swap the dim opener for gray
 * (SGR 90) and reset the foreground after the shared intensity reset (SGR 22),
 * so colors still work and no dim code reaches the viewer.
 */
import { stdin, stdout } from "node:process";

const DIM = "\x1b[2m";
const DIM_RESET = "\x1b[22m";
const GRAY = "\x1b[90m";
const FG_RESET = "\x1b[39m";

function convert(text) {
  return text
    .replaceAll(DIM, GRAY)
    .replaceAll(DIM_RESET, `${DIM_RESET}${FG_RESET}`);
}

/** True when the tail is an unfinished SGR escape (`ESC` or `ESC[` + params). */
function isPartialEscape(tail) {
  if (tail === "\x1b") return true;
  return tail.startsWith("\x1b[") && /^[0-9;]*$/.test(tail.slice(2));
}

/** Keep a trailing partial escape sequence for the next chunk. */
function splitPending(text) {
  const esc = text.lastIndexOf("\x1b");
  if (esc === -1) return [text, ""];
  const tail = text.slice(esc);
  return isPartialEscape(tail) ? [text.slice(0, esc), tail] : [text, ""];
}

let pending = "";
stdin.setEncoding("utf8");
stdin.on("data", (chunk) => {
  const [ready, rest] = splitPending(pending + chunk);
  pending = rest;
  if (ready) stdout.write(convert(ready));
});
stdin.on("end", () => {
  if (pending) stdout.write(convert(pending));
});
