import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the Defense world-layer add hook.
 *
 * The hook only adopts objects made by the factories it lists. A display
 * factory missing from that list leaves its objects on the scene display list,
 * where the full-canvas UI camera draws them a second time at their world
 * coordinates (how damage-number BitmapText got a ghost copy up and left of
 * the hit). This fails when game code uses a factory the hook does not cover.
 */

const SRC = path.resolve(import.meta.dirname, "..");
const HOOK = path.join(SRC, "world/defenseWorldAddHook.ts");

/**
 * Factories that do not put a drawable object on a display list themselves:
 * containers are registered with the world layer by their owners, layers and
 * groups are not drawn, colliders are physics only, and tweens are not
 * objects.
 */
const NOT_ADOPTED = new Set([
  "container",
  "layer",
  "group",
  "staticGroup",
  "collider",
  "overlap",
  "tween",
  "tweenchain",
  "timeline",
  "path",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith(".ts") && !entry.name.includes(".test.")
      ? [full]
      : [];
  });
}

function listedMethods(hookSource: string, constName: string): Set<string> {
  const block = hookSource.match(
    new RegExp(`const ${constName}[^=]*=\\s*\\[([^\\]]*)\\]`),
  );
  if (!block) throw new Error(`${constName} not found`);
  return new Set([...block[1]!.matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]!));
}

/** add.<name>( calls, including ones split across lines by the formatter. */
function addFactoryCalls(): Map<string, Set<string>> {
  const calls = new Map<string, Set<string>>();
  const note = (name: string, file: string) => {
    if (!calls.has(name)) calls.set(name, new Set());
    calls.get(name)!.add(path.relative(SRC, file));
  };
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\badd\s*\.\s*([a-zA-Z]+)\s*\(/g)) {
      note(m[1]!, file);
    }
    // BitmapText is reached through a typed alias of scene.add.
    if (/\.bitmapText\s*\(/.test(text)) note("bitmapText", file);
  }
  return calls;
}

describe("Defense world-layer hook covers every factory the game uses", () => {
  const hook = readFileSync(HOOK, "utf8");
  const adopted = new Set([
    ...listedMethods(hook, "ADD_WORLD_FACTORY_METHODS"),
    ...listedMethods(hook, "PHYSICS_ADD_WORLD_METHODS"),
  ]);
  const calls = addFactoryCalls();

  it("finds the factory calls and the hook lists", () => {
    expect(calls.has("bitmapText")).toBe(true);
    expect(calls.has("sprite")).toBe(true);
    expect(adopted.has("bitmapText")).toBe(true);
  });

  it("adopts every display-object factory used in src", () => {
    const missing = [...calls.entries()]
      .filter(([name]) => !adopted.has(name) && !NOT_ADOPTED.has(name))
      .map(([name, files]) => `${name} (${[...files].join(", ")})`);
    expect(missing).toEqual([]);
  });
});

describe("Defense world-layer hook only lists factories in the trimmed Phaser build", () => {
  it("has no entries for factories the custom build removed", () => {
    const hook = readFileSync(HOOK, "utf8");
    const vendor = readFileSync(
      path.resolve(SRC, "../vendor/phaser-defense.js"),
      "utf8",
    );
    const display = new Set(
      [...vendor.matchAll(/GameObjectFactory\.register\('([A-Za-z]+)'/g)].map(
        (m) => m[1]!,
      ),
    );
    const documented = new Set(
      [...vendor.matchAll(/@method Phaser\.(\S+#\w+)/g)].map((m) => m[1]!),
    );
    const missing = [
      ...[...listedMethods(hook, "ADD_WORLD_FACTORY_METHODS")]
        .filter(
          (name) =>
            !display.has(name) &&
            !documented.has(`GameObjects.GameObjectFactory#${name}`),
        )
        .map((name) => `scene.add: ${name}`),
      ...[...listedMethods(hook, "PHYSICS_ADD_WORLD_METHODS")]
        .filter((name) => !documented.has(`Physics.Arcade.Factory#${name}`))
        .map((name) => `scene.physics.add: ${name}`),
    ];
    expect(missing).toEqual([]);
  });
});
