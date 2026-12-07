/**
 * The editor and boot have to agree on three vocabularies or a save that passes
 * `check:data` still fails to load: the ability kinds and fields in
 * `normalizeAbility`, the flat stat ids in `FLAT_STAT_IDS`, and the damage
 * types, classes and spell schools those stats point at.
 *
 * `public/validate.js` is a browser script with no imports, so it carries a copy
 * of each list; this test re-derives them from `src/**` and fails when one side
 * moves without the other. That is the failure mode the copy risks: a new kind
 * or stat ships, the panel keeps offering the old set, and every save that uses
 * the new one is refused by boot.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DAMAGE_CLASSES, DAMAGE_TYPES } from "../../src/combat/rules/damageTypes";
import { SPELL_POOL_SCHOOL_ORDER } from "../../src/content/spellPoolSchools";
import { FLAT_STAT_IDS } from "../../src/gear/gearTypes";

type Spec = { ints?: string[]; nums?: string[]; bools?: string[]; arrays?: string[] };
type Validator = {
  ABILITY_SPECS: Record<string, Spec>;
  TALENT_STATS: string[];
  DAMAGE_TYPES: string[];
  DAMAGE_CLASSES: string[];
  SPELL_SCHOOLS: string[];
};

const VALIDATOR_PATH = path.join(
  process.cwd(),
  "tools/config-editor/public/validate.js",
);

const validator = (() => {
  new Function(fs.readFileSync(VALIDATOR_PATH, "utf8"))();
  return (window as unknown as { CONFIG_VALIDATE: Validator }).CONFIG_VALIDATE;
})();

/**
 * Every `case "kind":` of `normalizeAbility` with the keys that case reads.
 * Consecutive cases share one body (`case "a": case "b": return …`), so a block
 * with no `return` of its own inherits the next one's reads.
 */
function abilitySpecsFromBoot(): Record<string, Spec> {
  const source = fs.readFileSync(
    path.join(process.cwd(), "src/core/data/normalizeTalents.ts"),
    "utf8",
  );
  const body = source.slice(
    source.indexOf("function normalizeAbility"),
    source.indexOf("function normalizeEffect"),
  );
  const blocks: { kind: string; lines: string[] }[] = [];
  let current: { kind: string; lines: string[] } | null = null;
  for (const line of body.split("\n")) {
    const label = /^\s*case "(\w+)":/.exec(line);
    if (label?.[1]) {
      current = { kind: label[1], lines: [] };
      blocks.push(current);
      continue;
    }
    if (/^\s*default:/.test(line)) {
      current = null;
      continue;
    }
    current?.lines.push(line);
  }

  const read = (lines: string[]) => {
    const text = lines.join("\n");
    return {
      complete: /return\s*\{/.test(text),
      spec: {
        ints: [...text.matchAll(/whole\("(\w+)"\)/g)].map((m) => m[1]!),
        nums: [...text.matchAll(/\bn\("(\w+)"\)/g)].map((m) => m[1]!),
        arrays: [...text.matchAll(/requireArray\(row\.(\w+)/g)].map((m) => m[1]!),
        bools: [...text.matchAll(/row\.(\w+) === true/g)].map((m) => m[1]!),
      } satisfies Spec,
    };
  };

  const resolved = new Array<Spec>(blocks.length);
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i]!;
    const own = read(block.lines);
    resolved[i] = own.complete || !resolved[i + 1] ? own.spec : resolved[i + 1]!;
  }

  const specs: Record<string, Spec> = {};
  blocks.forEach((block, i) => {
    specs[block.kind] = resolved[i]!;
  });
  return specs;
}

const sorted = (values: string[] | undefined) => [...(values ?? [])].sort();

describe("Config Studio talent vocabulary matches boot", () => {
  it("knows exactly the ability kinds and fields normalizeAbility reads", () => {
    const boot = abilitySpecsFromBoot();
    expect(Object.keys(boot).sort()).toEqual(
      Object.keys(validator.ABILITY_SPECS).sort(),
    );
    for (const [kind, spec] of Object.entries(boot)) {
      const mirror = validator.ABILITY_SPECS[kind]!;
      expect({ kind, ints: sorted(mirror.ints) }).toEqual({
        kind,
        ints: sorted(spec.ints),
      });
      expect({ kind, nums: sorted(mirror.nums) }).toEqual({
        kind,
        nums: sorted(spec.nums),
      });
      expect({ kind, arrays: sorted(mirror.arrays) }).toEqual({
        kind,
        arrays: sorted(spec.arrays),
      });
      expect({ kind, bools: sorted(mirror.bools) }).toEqual({
        kind,
        bools: sorted(spec.bools),
      });
    }
  });

  it("keeps the flat stat ids, damage types, classes and schools in step", () => {
    expect(sorted(validator.TALENT_STATS)).toEqual(sorted([...FLAT_STAT_IDS]));
    expect(validator.DAMAGE_TYPES).toEqual([...DAMAGE_TYPES]);
    expect(validator.DAMAGE_CLASSES).toEqual([...DAMAGE_CLASSES]);
    expect(validator.SPELL_SCHOOLS).toEqual([...SPELL_POOL_SCHOOL_ORDER]);
  });
});
