import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TOWN_INTERIOR_IMAGE_ASSETS } from "./townInteriorAssets";

describe("townInteriorAssets", () => {
  it("shipped interior stills exist under public/", () => {
    for (const { path: rel } of TOWN_INTERIOR_IMAGE_ASSETS) {
      const file = path.join(process.cwd(), "public", rel.split("?")[0]!);
      expect(existsSync(file), file).toBe(true);
    }
  });
});
