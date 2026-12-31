import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { ConfigLoadError } from "./configValidation";
import {
  normalizeSpellCatalog,
  shadowformMechanicsFromCatalog,
} from "./normalizeSpells";

function spellRow(
  partial: Partial<SpellDefinition> &
    Pick<SpellDefinition, "id" | "mechanicType">,
): SpellDefinition {
  return {
    name: partial.id,
    shortLabel: partial.id,
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: `${partial.id}.png`,
    ...requiredAmounts(partial),
    ...partial,
  };
}

/** Boot-required amounts for the row's mechanic, so tests focus on other fields. */
function requiredAmounts(
  partial: Pick<SpellDefinition, "mechanicType"> & Partial<SpellDefinition>,
): Partial<SpellDefinition> {
  const m = partial.mechanicType;
  const out: Partial<SpellDefinition> = {};
  if (m === "heal") out.healAmount = 10;
  else if (
    !["ice_wall", "buff", "blink", "dash", "channeled_area"].includes(m)
  ) {
    out.baseDamage = 10;
    out.damageType = "fire";
  }
  if (m === "swing" || m === "tracking_swing") out.swingFxSizePx = 160;
  if (m === "instant_targeted" && partial.blastRadiusWu !== undefined) {
    out.burstBlastDamageScale = 0.65;
  }
  if (
    ["projectile", "projectile_aoe", "tracking_projectile", "totem"].includes(m)
  ) {
    out.projectileSpeedWu = 300;
    out.projectileMaxTravelWu = 340;
  }
  if (m === "totem") {
    out.totemDurationMs = 6000;
    out.totemFireIntervalMs = 650;
    out.totemRangeWu = 240;
    out.knockbackWu = 60;
  }
  if (partial.targetMode === "ground" || m === "instant_targeted") {
    out.groundTargetMaxRangeWu = 240;
  }
  return out;
}

const KNOCKBACK_FIXTURE_CATALOG = {
  spells: [
    spellRow({
      id: "shadowform",
      mechanicType: "buff",
      shadowformDurationMs: 8000,
      shadowformMoveSpeedMult: 1.25,
      shadowformDamageTakenMult: 0.6,
      shadowformAggroRadiusMult: 0.4,
    }),
    spellRow({
      id: "test_blast",
      mechanicType: "blast",
      blastKnockbackWu: 120,
      blastRadiusWu: 64,
    }),
    spellRow({
      id: "test_bolt",
      mechanicType: "projectile",
      knockbackWu: 80,
    }),
    spellRow({
      id: "chain_lightning",
      mechanicType: "tracking_projectile",
      knockbackWu: 40,
      chainKnockbackWu: 30,
      chainHopKnockbackWu: 20,
      chainLightningHops: 3,
      chainLightningHopRangeWu: 96,
    }),
    spellRow({
      id: "test_blink",
      mechanicType: "blink",
      blinkDistanceWu: 120,
      blinkResolveBinarySearchIterations: 24,
      blinkPartialMoveEpsilonWu: 0.5,
    }),
    spellRow({
      id: "test_dash",
      mechanicType: "dash",
      dashDistanceWu: 200,
      dashDurationMs: 200,
      dashResolveBinarySearchIterations: 24,
      dashPartialMoveEpsilonWu: 0.5,
      dashEdgeInsetWu: 24,
    }),
    spellRow({
      id: "shadow_bolt",
      mechanicType: "tracking_projectile",
      knockbackWu: 50,
      castWhileMoving: true,
      castMoveSpeedPct: 55,
    }),
    spellRow({
      id: "test_swing",
      mechanicType: "swing",
      swingRangeWu: 48,
      swingArcDeg: 90,
      knockbackWu: 50,
    }),
  ],
} satisfies { spells: SpellDefinition[] };

describe("normalizeSpellCatalog", () => {
  it("rejects empty catalog", () => {
    expect(() => normalizeSpellCatalog({ spells: [] })).toThrow(
      ConfigLoadError,
    );
  });

  it("requires knockback on projectile spells", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "x",
            mechanicType: "projectile",
          }),
        ],
      }),
    ).toThrow(/knockback/);
  });

  it("accepts mechanic knockback and shadowform fields when wired", () => {
    const rows = normalizeSpellCatalog(KNOCKBACK_FIXTURE_CATALOG);
    expect(rows).toHaveLength(KNOCKBACK_FIXTURE_CATALOG.spells.length);

    const blast = rows.find((s) => s.id === "test_blast");
    expect(blast?.blastKnockbackWu).toBe(120);
    expect(blast?.blastRadiusWu).toBe(64);

    const bolt = rows.find((s) => s.id === "test_bolt");
    expect(bolt?.knockbackWu).toBe(80);

    const chain = rows.find((s) => s.id === "chain_lightning");
    expect(chain?.chainKnockbackWu).toBe(30);
    expect(chain?.chainHopKnockbackWu).toBe(20);
    expect(chain?.chainLightningHops).toBe(3);
    expect(chain?.chainLightningHopRangeWu).toBe(96);

    const blink = rows.find((s) => s.id === "test_blink");
    expect(blink?.blinkDistanceWu).toBe(120);
    expect(blink?.blinkResolveBinarySearchIterations).toBe(24);
    expect(blink?.blinkPartialMoveEpsilonWu).toBe(0.5);

    const dash = rows.find((s) => s.id === "test_dash");
    expect(dash?.dashDistanceWu).toBe(200);
    expect(dash?.dashDurationMs).toBe(200);
    expect(dash?.dashEdgeInsetWu).toBe(24);

    const moving = rows.find((s) => s.id === "shadow_bolt");
    expect(moving?.castWhileMoving).toBe(true);
    expect(moving?.castMoveSpeedPct).toBe(55);

    const swing = rows.find((s) => s.id === "test_swing");
    expect(swing?.swingRangeWu).toBe(48);
    expect(swing?.swingArcDeg).toBe(90);
    expect(swing?.knockbackWu).toBe(50);

    const shade = rows.find((s) => s.id === "shadowform");
    expect(shade?.shadowformMoveSpeedMult).toBe(1.25);
    expect(shade?.shadowformDamageTakenMult).toBe(0.6);
    expect(shade?.shadowformAggroRadiusMult).toBe(0.4);

    const mechanics = shadowformMechanicsFromCatalog(rows);
    expect(mechanics).toEqual({
      moveSpeedMult: 1.25,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.4,
    });
  });

  it("rejects invalid shadowform damage taken mult", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "shadowform",
            mechanicType: "buff",
            shadowformDurationMs: 1000,
            shadowformMoveSpeedMult: 1,
            shadowformDamageTakenMult: 1.5,
            shadowformAggroRadiusMult: 0.5,
          }),
        ],
      }),
    ).toThrow(ConfigLoadError);
  });

  it("rejects a missing file, blank ids, and unknown types", () => {
    expect(() => normalizeSpellCatalog(null)).toThrow(/non-empty spells/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "", mechanicType: "heal" })],
      }),
    ).toThrow(/Missing string/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "x",
            mechanicType: "" as never,
          }),
        ],
      }),
    ).toThrow(/mechanicType/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "x",
            mechanicType: "heal",
            damageType: "not-a-type" as never,
          }),
        ],
      }),
    ).toThrow(/damageType/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "x",
            mechanicType: "heal",
            poolSchool: "void" as never,
          }),
        ],
      }),
    ).toThrow(/poolSchool/);
  });

  it("requires damageType on every damaging spell", () => {
    const row = spellRow({ id: "c", mechanicType: "cone" });
    delete (row as { damageType?: string }).damageType;
    expect(() => normalizeSpellCatalog({ spells: [row] })).toThrow(
      /damageType/,
    );
    // A row whose mechanic cannot deal damage may still omit it.
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "heal", mechanicType: "heal" })],
      }),
    ).not.toThrow();
  });

  it("requires per-mechanic fields and rejects unknown types", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "c", mechanicType: "cone" })],
      }),
    ).toThrow(/coneRangeWu/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "iw", mechanicType: "ice_wall" })],
      }),
    ).toThrow(/iceWallDistanceWu/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "area", mechanicType: "channeled_area" })],
      }),
    ).toThrow(/blastRadiusWu/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "boom",
            mechanicType: "projectile_aoe",
            knockbackWu: 10,
          }),
        ],
      }),
    ).toThrow(/blastKnockbackWu/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "mystery",
            mechanicType: "not_real" as never,
          }),
        ],
      }),
    ).toThrow(/unsupported spell mechanicType/);
  });

  it("requires a totem's range and fire rhythm", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [spellRow({ id: "totem", mechanicType: "totem" })],
      }),
    ).not.toThrow();
    const noRange = spellRow({ id: "totem", mechanicType: "totem" });
    delete noRange.totemRangeWu;
    expect(() => normalizeSpellCatalog({ spells: [noRange] })).toThrow(
      /totemRangeWu/,
    );
    const noInterval = spellRow({ id: "totem", mechanicType: "totem" });
    delete noInterval.totemFireIntervalMs;
    expect(() => normalizeSpellCatalog({ spells: [noInterval] })).toThrow(
      /totemFireIntervalMs/,
    );
  });

  it("requires a dash distance, duration and landing fields", () => {
    const valid = () =>
      spellRow({
        id: "dash",
        mechanicType: "dash",
        dashDistanceWu: 200,
        dashDurationMs: 200,
        dashResolveBinarySearchIterations: 24,
        dashPartialMoveEpsilonWu: 0.5,
        dashEdgeInsetWu: 24,
      });
    expect(() => normalizeSpellCatalog({ spells: [valid()] })).not.toThrow();
    for (const field of [
      "dashDistanceWu",
      "dashDurationMs",
      "dashResolveBinarySearchIterations",
      "dashPartialMoveEpsilonWu",
    ] as const) {
      const row = valid();
      delete row[field];
      expect(() => normalizeSpellCatalog({ spells: [row] })).toThrow(
        new RegExp(`dash\\.${field}`),
      );
    }
    const noInset = valid();
    delete noInset.dashEdgeInsetWu;
    expect(() => normalizeSpellCatalog({ spells: [noInset] })).not.toThrow();
    expect(() =>
      normalizeSpellCatalog({ spells: [{ ...valid(), dashDistanceWu: 0 }] }),
    ).toThrow(/dashDistanceWu must be > 0/);
    expect(() =>
      normalizeSpellCatalog({ spells: [{ ...valid(), dashDurationMs: 0 }] }),
    ).toThrow(/dashDurationMs must be > 0/);
  });

  it("requires a walk speed percent when a windup is cast while moving", () => {
    const valid = () =>
      spellRow({
        id: "shadow_bolt",
        mechanicType: "tracking_projectile",
        knockbackWu: 50,
        castWhileMoving: true,
        castMoveSpeedPct: 55,
      });
    expect(() => normalizeSpellCatalog({ spells: [valid()] })).not.toThrow();

    const noPct = valid();
    delete noPct.castMoveSpeedPct;
    expect(() => normalizeSpellCatalog({ spells: [noPct] })).toThrow(
      /castMoveSpeedPct/,
    );
    expect(() =>
      normalizeSpellCatalog({ spells: [{ ...valid(), castMoveSpeedPct: 0 }] }),
    ).toThrow(/castMoveSpeedPct must be in/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [{ ...valid(), castMoveSpeedPct: 101 }],
      }),
    ).toThrow(/castMoveSpeedPct must be in/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [{ ...valid(), castMoveSpeedPct: 100 }],
      }),
    ).not.toThrow();
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          {
            ...valid(),
            castWhileMoving: "yes" as unknown as boolean,
          },
        ],
      }),
    ).toThrow(/castWhileMoving must be a boolean/);
  });

  it("validates shadowform bounds and catalog helpers", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "shadowform",
            mechanicType: "buff",
            shadowformDurationMs: 1000,
            shadowformMoveSpeedMult: 0,
            shadowformDamageTakenMult: 0.5,
            shadowformAggroRadiusMult: 0.5,
          }),
        ],
      }),
    ).toThrow(/shadowformMoveSpeedMult/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "shadowform",
            mechanicType: "buff",
            shadowformDurationMs: 1000,
            shadowformMoveSpeedMult: 1,
            shadowformDamageTakenMult: 0.5,
            shadowformAggroRadiusMult: 1.2,
          }),
        ],
      }),
    ).toThrow(/shadowformAggroRadiusMult/);
    expect(() => shadowformMechanicsFromCatalog([])).toThrow(
      /shadowform spell/,
    );
    expect(() =>
      shadowformMechanicsFromCatalog([
        spellRow({ id: "shadowform", mechanicType: "buff" }),
      ]),
    ).toThrow(/missing shadowformMoveSpeedMult/);
  });

  it("accepts tracking, cone, and instant-targeted knockback variants", () => {
    const rows = normalizeSpellCatalog({
      spells: [
        spellRow({
          id: "bolt",
          mechanicType: "tracking_projectile",
          knockbackWu: 12,
        }),
        spellRow({
          id: "cone",
          mechanicType: "cone",
          coneRangeWu: 40,
          coneArcDeg: 50,
          knockbackWu: 8,
        }),
        spellRow({
          id: "mark",
          mechanicType: "instant_targeted",
          knockbackWu: 9,
        }),
        spellRow({
          id: "burst",
          mechanicType: "instant_targeted",
          knockbackWu: 9,
          blastRadiusWu: 30,
          blastKnockbackWu: 15,
          burstDamage: 4,
        }),
        spellRow({
          id: "pool",
          mechanicType: "channeled_area",
          blastRadiusWu: 40,
        }),
      ],
    });
    expect(rows).toHaveLength(5);
  });

  it("accepts a non-shadowform buff, a channeled area, and burst splash", () => {
    const catalog = {
      spells: [
        ...KNOCKBACK_FIXTURE_CATALOG.spells,
        spellRow({
          id: "inner_focus",
          mechanicType: "buff",
          shadowformDurationMs: 1000,
        }),
        spellRow({
          id: "blizzard_test",
          mechanicType: "channeled_area",
          blastRadiusWu: 80,
          channelMs: 2000,
        }),
        spellRow({
          id: "flash_burst",
          mechanicType: "instant_targeted",
          knockbackWu: 10,
          burstDamage: 25,
          blastKnockbackWu: 20,
        }),
      ],
    };
    const spells = normalizeSpellCatalog(catalog);
    expect(spells.some((s) => s.id === "inner_focus")).toBe(true);
    expect(spells.some((s) => s.id === "blizzard_test")).toBe(true);
    expect(spells.some((s) => s.id === "flash_burst")).toBe(true);
  });

  it("rejects a requiresBurningTarget that is not a boolean", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [
          spellRow({
            id: "flag",
            mechanicType: "instant_targeted",
            knockbackWu: 1,
            blastRadiusWu: 10,
            blastKnockbackWu: 1,
            requiresBurningTarget: "yes" as never,
          }),
        ],
      }),
    ).toThrow(/requiresBurningTarget must be a boolean/);
  });

  it("reports a missing spell id in the error path", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [{ mechanicType: "blast", blastRadiusWu: 10 } as never],
      }),
    ).toThrow(/\[.0\]|\?/);
  });
});

describe("normalizeSpellCatalog required amounts", () => {
  it("rejects rows missing their amounts, projectile travel, or cast range", () => {
    const missing = (
      row: SpellDefinition,
      field: keyof SpellDefinition,
    ): SpellDefinition => {
      const copy = { ...row };
      delete copy[field];
      return copy;
    };
    const cases: Array<[SpellDefinition, keyof SpellDefinition]> = [
      [
        spellRow({ id: "p", mechanicType: "projectile", knockbackWu: 1 }),
        "baseDamage",
      ],
      [spellRow({ id: "h", mechanicType: "heal" }), "healAmount"],
      [
        spellRow({
          id: "s",
          mechanicType: "swing",
          swingRangeWu: 1,
          swingArcDeg: 90,
          knockbackWu: 1,
        }),
        "swingFxSizePx",
      ],
      [
        spellRow({
          id: "i",
          mechanicType: "instant_targeted",
          blastRadiusWu: 10,
          knockbackWu: 1,
          blastKnockbackWu: 1,
        }),
        "burstBlastDamageScale",
      ],
      [
        spellRow({ id: "pt", mechanicType: "projectile", knockbackWu: 1 }),
        "projectileMaxTravelWu",
      ],
      [
        spellRow({ id: "pv", mechanicType: "projectile", knockbackWu: 1 }),
        "projectileSpeedWu",
      ],
      [
        spellRow({
          id: "g",
          mechanicType: "blast",
          targetMode: "ground",
          blastRadiusWu: 10,
          blastKnockbackWu: 1,
        }),
        "groundTargetMaxRangeWu",
      ],
      [
        spellRow({
          id: "it",
          mechanicType: "instant_targeted",
          knockbackWu: 1,
        }),
        "groundTargetMaxRangeWu",
      ],
    ];
    for (const [row, field] of cases) {
      expect(() =>
        normalizeSpellCatalog({ spells: [missing(row, field)] }),
      ).toThrow(new RegExp(`${row.id}\\.${String(field)}`));
    }
  });
});
