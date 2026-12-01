import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import {
  shippedEnemyCombat,
  shippedEnemyCombatForBehavior,
} from "../../test/shippedEnemyCombat";
import {
  assertEnemyResolvedCombat,
  normalizeEnemyRow,
  type EnemyDefInput,
} from "./normalizeEnemy";

const meleeCombat = shippedEnemyCombat("grunt");

function baseRow(over: Partial<EnemyDefInput> = {}): EnemyDefInput {
  return {
    hp: 10,
    speedWu: 40,
    damage: 5,
    damageType: "impact",
    bodyRadiusWu: 12,
    weight: 1,
    challengeRating: 1,
    behavior: "meleeChaser",
    textureKey: "enemy_grunt",
    combat: meleeCombat,
    ...over,
  };
}

describe("normalizeEnemyRow", () => {
  it("fills a title-cased display name when one is omitted or blank", () => {
    const named = normalizeEnemyRow("arrow_rain_archer", baseRow());
    expect(named.displayName).toBe("Arrow Rain Archer");
    const blank = normalizeEnemyRow("foo_bar", baseRow({ displayName: "   " }));
    expect(blank.displayName).toBe("Foo Bar");
    expect(
      normalizeEnemyRow("grunt", baseRow({ displayName: "Grunt" })).displayName,
    ).toBe("Grunt");
  });

  it("reads the optional breach fields and rejects bad values", () => {
    const plain = normalizeEnemyRow("grunt", baseRow());
    expect(plain.breachDetourCells).toBeUndefined();
    expect(plain.structureDamageMul).toBeUndefined();
    const tuned = normalizeEnemyRow(
      "fast_sapper",
      baseRow({ breachDetourCells: 4, structureDamageMul: 6 }),
    );
    expect(tuned.breachDetourCells).toBe(4);
    expect(tuned.structureDamageMul).toBe(6);
    expect(
      normalizeEnemyRow("g", baseRow({ breachDetourCells: 0 }))
        .breachDetourCells,
    ).toBe(0);
    for (const bad of [-1, Number.NaN]) {
      expect(() =>
        normalizeEnemyRow("g", baseRow({ breachDetourCells: bad })),
      ).toThrow(ConfigLoadError);
    }
    expect(() =>
      normalizeEnemyRow("g", baseRow({ structureDamageMul: 0 })),
    ).toThrow(/structureDamageMul/);
  });

  it("rejects an unknown behavior instead of falling back to meleeChaser", () => {
    expect(() =>
      normalizeEnemyRow("x", baseRow({ behavior: "melee" })),
    ).toThrow(ConfigLoadError);
    expect(() =>
      normalizeEnemyRow("x", baseRow({ behavior: "melee" })),
    ).toThrow(/Unknown behavior "melee" at enemies\.x\.behavior/);
  });

  it("rejects missing or invalid required fields", () => {
    const required = [
      "hp",
      "speedWu",
      "damage",
      "bodyRadiusWu",
      "weight",
      "challengeRating",
    ] as const;
    for (const key of required) {
      const raw = baseRow();
      delete raw[key];
      expect(() => normalizeEnemyRow("x", raw)).toThrow(ConfigLoadError);
    }
    const noCombat = baseRow();
    delete (noCombat as { combat?: unknown }).combat;
    expect(() => normalizeEnemyRow("x", noCombat)).toThrow(/combat/);
    expect(() =>
      normalizeEnemyRow("x", baseRow({ challengeRating: -1 })),
    ).toThrow(/challengeRating/);
  });
});

describe("assertEnemyResolvedCombat", () => {
  it("accepts a valid melee chaser and rejects a missing standoff", () => {
    const row = normalizeEnemyRow("grunt", baseRow());
    expect(() => assertEnemyResolvedCombat("grunt", row)).not.toThrow();
    const noGap = normalizeEnemyRow(
      "grunt",
      baseRow({
        combat: {
          ...meleeCombat,
          melee: {
            ...meleeCombat.melee!,
          },
        },
      }),
    );
    // The field may still be present as undefined after spread.
    if (noGap.combat?.melee) {
      delete (noGap.combat.melee as { meleeChaseStandoffWu?: number })
        .meleeChaseStandoffWu;
    }
    expect(() => assertEnemyResolvedCombat("grunt", noGap)).toThrow(
      /meleeChaseStandoffWu/,
    );
    const badGap = normalizeEnemyRow(
      "grunt",
      baseRow({
        combat: {
          ...meleeCombat,
          melee: { ...meleeCombat.melee!, meleeChaseStandoffWu: -4 },
        },
      }),
    );
    expect(() => assertEnemyResolvedCombat("grunt", badGap)).toThrow(
      /meleeChaseStandoffWu/,
    );
  });

  it("requires a crit chance and crit damage on a melee kit", () => {
    for (const key of ["critChancePct", "critDamagePct"] as const) {
      const combat = structuredClone(meleeCombat) as NonNullable<
        EnemyDefInput["combat"]
      >;
      delete (combat.melee as Record<string, unknown>)[key];
      const row = normalizeEnemyRow("grunt", baseRow({ combat }));
      expect(() => assertEnemyResolvedCombat("grunt", row)).toThrow(
        new RegExp(`combat\\.melee\\.${key}`),
      );
    }
  });

  it("requires the crit fields on projectile kits too", () => {
    const combat = structuredClone(
      shippedEnemyCombatForBehavior("arrowRainArcher"),
    );
    delete (combat.arrowRain as Record<string, unknown>).critChancePct;
    const row = normalizeEnemyRow(
      "arrow_rain_archer",
      baseRow({ behavior: "arrowRainArcher", combat }),
    );
    expect(() => assertEnemyResolvedCombat("arrow_rain_archer", row)).toThrow(
      /combat\.arrowRain\.critChancePct/,
    );
  });

  it("bounds a kit's crit chance to 0–100 and rejects negative crit damage", () => {
    for (const [key, value] of [
      ["critChancePct", 101],
      ["critChancePct", -1],
      ["critDamagePct", -5],
    ] as const) {
      const combat = structuredClone(meleeCombat) as NonNullable<
        EnemyDefInput["combat"]
      >;
      (combat.melee as Record<string, unknown>)[key] = value;
      const row = normalizeEnemyRow("grunt", baseRow({ combat }));
      expect(() => assertEnemyResolvedCombat("grunt", row)).toThrow(
        new RegExp(`combat\\.melee\\.${key}`),
      );
    }
  });

  it("rejects non-positive row damage", () => {
    const row = normalizeEnemyRow("grunt", baseRow({ damage: 0 }));
    expect(() => assertEnemyResolvedCombat("grunt", row)).toThrow(
      /invalid number/,
    );
  });
});
