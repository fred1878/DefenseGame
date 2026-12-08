/**
 * The offline snapshot is generated from `public/data`, never committed, so
 * these tests pin the generator itself: they build a snapshot from an inline
 * fixture directory (not the shipped configs) and check what the editor reads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSnapshot, writeSnapshot } from "./scripts/snapshot.mjs";

let dir = "";

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-"));
  const data = path.join(dir, "data");
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, "waves.json"), JSON.stringify({ nights: [1, 2] }));
  fs.writeFileSync(path.join(data, "enemies.json"), JSON.stringify({ grunt: { hp: 3 } }));
  fs.writeFileSync(path.join(data, "notes.txt"), "not config");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const dataDir = () => path.join(dir, "data");
const run = (body: string): { files: string[]; data: Record<string, unknown> } => {
  const win: { CONFIG_MOCK?: { files: string[]; data: Record<string, unknown> } } = {};
  new Function("window", body)(win);
  if (!win.CONFIG_MOCK) throw new Error("snapshot did not define window.CONFIG_MOCK");
  return win.CONFIG_MOCK;
};

describe("config studio snapshot generator", () => {
  it("wraps every json file, sorted, as window.CONFIG_MOCK keyed by file stem", async () => {
    const { body, files } = await buildSnapshot(dataDir());
    expect(files).toEqual(["enemies.json", "waves.json"]);
    expect(run(body)).toEqual({
      files: ["enemies.json", "waves.json"],
      data: { enemies: { grunt: { hp: 3 } }, waves: { nights: [1, 2] } },
    });
  });

  it("follows the data: a changed config changes the snapshot", async () => {
    const before = (await buildSnapshot(dataDir())).body;
    fs.writeFileSync(path.join(dataDir(), "enemies.json"), JSON.stringify({ grunt: { hp: 4 } }));
    const after = await buildSnapshot(dataDir());
    expect(after.body).not.toBe(before);
    expect(after.data).toMatchObject({ enemies: { grunt: { hp: 4 } } });
  });

  it("writes the file, then leaves an up-to-date one alone", async () => {
    const out = path.join(dir, "sample-data.js");
    expect((await writeSnapshot(dataDir(), out)).changed).toBe(true);
    const first = fs.statSync(out).mtimeMs;
    expect(run(fs.readFileSync(out, "utf8")).files).toHaveLength(2);

    expect((await writeSnapshot(dataDir(), out)).changed).toBe(false);
    expect(fs.statSync(out).mtimeMs).toBe(first);

    fs.writeFileSync(path.join(dataDir(), "waves.json"), JSON.stringify({ nights: [] }));
    expect((await writeSnapshot(dataDir(), out)).changed).toBe(true);
    expect(run(fs.readFileSync(out, "utf8")).data).toMatchObject({ waves: { nights: [] } });
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });
});
