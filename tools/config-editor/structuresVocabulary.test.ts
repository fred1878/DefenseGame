/**
 * Config Studio mirrors structure vocabulary in `public/validate.js`. These tests
 * fail when boot's `normalizeStructures.ts` keys drift from the editor bundle.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  STRUCTURES_BREACH_BOOT_KEYS,
  STRUCTURES_LEVEL_OPTIONAL_KEYS,
  STRUCTURES_ROOT_BOOT_KEYS,
  STRUCTURES_TYPE_BOOT_KEYS,
} from "../../src/core/data/normalizeStructures";

type Validator = {
  STRUCTURES_ROOT: string[];
  STRUCTURES_BREACH_BOOT_KEYS: string[];
  STRUCTURES_LEVEL_OPTIONAL_KEYS: string[];
  STRUCTURES_TYPE_BOOT_KEYS: string[];
};

const VALIDATOR_PATH = path.join(
  process.cwd(),
  "tools/config-editor/public/validate.js",
);

const validator = (() => {
  new Function(fs.readFileSync(VALIDATOR_PATH, "utf8"))();
  return (window as unknown as { CONFIG_VALIDATE: Validator }).CONFIG_VALIDATE;
})();

const sorted = (values: string[]) => [...values].sort();

describe("Config Studio structures vocabulary matches boot", () => {
  it("lists root, breach, type and level optional keys", () => {
    expect(sorted(validator.STRUCTURES_ROOT)).toEqual(
      sorted([...STRUCTURES_ROOT_BOOT_KEYS]),
    );
    expect(sorted(validator.STRUCTURES_BREACH_BOOT_KEYS)).toEqual(
      sorted([...STRUCTURES_BREACH_BOOT_KEYS]),
    );
    expect(sorted(validator.STRUCTURES_TYPE_BOOT_KEYS)).toEqual(
      sorted([...STRUCTURES_TYPE_BOOT_KEYS]),
    );
    expect(sorted(validator.STRUCTURES_LEVEL_OPTIONAL_KEYS)).toEqual(
      sorted([...STRUCTURES_LEVEL_OPTIONAL_KEYS]),
    );
  });
});
describe("Config Studio structures wearMaterial", () => {
  it("accepts an omitted or known wear material and rejects other values", () => {
    const validator = (() => {
      const loaded = fs.readFileSync(
        path.join(process.cwd(), "tools/config-editor/public/validate.js"),
        "utf8",
      );
      new Function(loaded)();
      return (
        window as unknown as {
          CONFIG_VALIDATE: {
            validate: (
              file: string,
              doc: unknown,
            ) => Array<{ path: string; message: string }>;
          };
        }
      ).CONFIG_VALIDATE;
    })();
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/structures.json"),
        "utf8",
      ),
    );
    const issues = () =>
      validator
        .validate("structures.json", shipped)
        .filter((i) => i.path === "types.powder_keg.wearMaterial")
        .map((i) => i.message);
    expect(shipped.types.powder_keg.wearMaterial).toBe("barrel");
    expect(issues()).toEqual([]);
    for (const good of ["stone", "wood", "metal", "barrel"]) {
      shipped.types.powder_keg.wearMaterial = good;
      expect(issues()).toEqual([]);
    }
    delete shipped.types.powder_keg.wearMaterial;
    expect(issues()).toEqual([]);
    for (const bad of ["tint", "none", false, 0, null]) {
      shipped.types.powder_keg.wearMaterial = bad;
      expect(issues()).toContain("must be stone, wood, metal or barrel");
    }
  });
});
