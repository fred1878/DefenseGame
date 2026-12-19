/**
 * Config Studio copies enemy combat vocabulary into `public/validate.js` because
 * the browser bundle cannot import `src/**`. These tests fail when boot adds a
 * kit, an `onHitPlayer` carrier, an attack-movement field, or a shop category
 * without updating the editor mirror.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GEAR_SHOP_CATEGORIES } from "../../src/gear/itemCategories";
import {
  ENEMY_ATTACK_MOVEMENT_KEYS,
  ENEMY_COMBAT_KIT_KEY_LISTS,
} from "../../src/core/data/normalizeEnemyCombat";

type Validator = {
  ENEMY_COMBAT_KIT_KEYS: Record<string, string[]>;
  ENEMY_COMBAT_ON_HIT_KITS: string[];
  ENEMY_ATTACK_MOVEMENT_KEYS: string[];
  ON_HIT_PLAYER_DEBUFF_KINDS: string[];
  GEAR_SHOP_CATEGORIES: string[];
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

/** Kits that call `parseOnHitPlayerDebuffs` in `normalizeEnemyCombat.ts`. */
const bootOnHitKits = () => sorted(["melee", "stationaryRanged", "caster", "artillery"]);

describe("Config Studio enemy combat vocabulary matches boot", () => {
  it("lists every combat kit and its boot-required scalar keys", () => {
    const bootKeys = Object.keys(ENEMY_COMBAT_KIT_KEY_LISTS).sort();
    expect(Object.keys(validator.ENEMY_COMBAT_KIT_KEYS).sort()).toEqual(bootKeys);
    for (const kit of bootKeys) {
      const fromBoot = [...ENEMY_COMBAT_KIT_KEY_LISTS[kit as keyof typeof ENEMY_COMBAT_KIT_KEY_LISTS]];
      expect(sorted(validator.ENEMY_COMBAT_KIT_KEYS[kit]!)).toEqual(sorted(fromBoot));
    }
  });

  it("knows which kits may carry onHitPlayer debuffs", () => {
    expect(sorted(validator.ENEMY_COMBAT_ON_HIT_KITS)).toEqual(bootOnHitKits());
  });

  it("keeps attack-movement multipliers and trader categories in step", () => {
    expect([...validator.ENEMY_ATTACK_MOVEMENT_KEYS].sort()).toEqual(
      sorted([...ENEMY_ATTACK_MOVEMENT_KEYS]),
    );
    expect([...validator.GEAR_SHOP_CATEGORIES]).toEqual([...GEAR_SHOP_CATEGORIES]);
    expect(validator.ON_HIT_PLAYER_DEBUFF_KINDS).toEqual([
      "grievous",
      "chilled",
      "dazed",
      "weakened",
      "silence",
    ]);
  });
});