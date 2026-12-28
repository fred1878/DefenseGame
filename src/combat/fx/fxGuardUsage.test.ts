import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("FX guard usage", () => {
  it("uses the shared fxTextureGuard helper in combat FX modules", () => {
    const dir = path.join(process.cwd(), "src", "combat", "fx");
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(path.join(dir, file), "utf8");
      if (/!\s*[\w.]*\.textures\.exists/.test(source)) {
        offenders.push(file);
      }
    }
    // Whole-pack/positive checks are allowed only through the helper; direct
    // `textures.exists` calls in production FX are not.
    expect(offenders).toEqual([]);
  });
});
