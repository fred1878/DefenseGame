#!/usr/bin/env node
/**
 * The stamp every fight report carries: hashes of the served data files it
 * was measured on, plus the model file it scored. A baseline that quotes a
 * win rate without a stamp cannot be told apart from one measured before the
 * last content pass; `npm run check:sim-stamp` reads the stamp back and names
 * the files that have moved since.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Served data files the fight harness reads (`public/data/<name>.json`). */
export const STAMP_FILES = ["waves", "enemies", "player", "spells", "items"];

const short = (buffer) =>
  createHash("sha256").update(buffer).digest("hex").slice(0, 8);

/** One `name@hash` token per served data file. */
export function dataStamp(root) {
  return STAMP_FILES.map((name) => {
    const file = path.join(root, "public", "data", `${name}.json`);
    return `${name}@${short(fs.readFileSync(file))}`;
  });
}

/**
 * `Content: waves@… enemies@… player@… spells@… items@… model@…`, where the
 * model token is the scored file's hash or `shipped` for the default model.
 */
export function contentStamp(root, modelFile = "") {
  const model = modelFile
    ? `model@${short(fs.readFileSync(path.resolve(root, modelFile)))}`
    : "model@shipped";
  return { text: `Content: ${[...dataStamp(root), model].join(" ")}` };
}

/** The tokens of a stamp line, by name, or null when it is not one. */
export function parseStamp(line) {
  const text = line.trim();
  if (!text.startsWith("Content: ")) return null;
  const tokens = new Map();
  for (const token of text.slice("Content: ".length).split(/\s+/)) {
    const at = token.indexOf("@");
    if (at > 0) tokens.set(token.slice(0, at), token.slice(at + 1));
  }
  return tokens.size ? tokens : null;
}
