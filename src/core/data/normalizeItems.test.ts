import { describe, expect, it } from "vitest";
import { gearFixtureRaw } from "../../test/gearFixture";
import { ConfigLoadError } from "./configValidation";
import { parseHexColor } from "./normalizeItemFields";
import { normalizeItems } from "./normalizeItems";
import {
  normalizeOnHitProc,
  normalizeStatModifier,
} from "./normalizeModifiers";

// biome-ignore lint/suspicious/noExplicitAny: tests patch arbitrary JSON paths
type LooseJson = Record<string, any>;

function withPatch(patch: (raw: LooseJson) => void): Record<string, unknown> {
  const raw = gearFixtureRaw() as LooseJson;
  patch(raw);
  return raw;
}

describe("normalizeItems guard rails", () => {
  const split = (effect: Record<string, unknown>) =>
    withPatch((raw) => {
      raw.affixes.brand = {
        label: "Brand",
        position: "suffix",
        types: ["meleeWeapon"],
        weight: 4,
        effect,
        tiers: [{ minItemLevel: 1, min: 20, max: 20 }],
      };
    });

  it("rejects a gain split whose splash or radius is out of range", () => {
    const gain = (extra: Record<string, unknown>) =>
      split({ split: "gain", from: "physical", to: "fire", ...extra });
    expect(() =>
      normalizeItems(gain({ splashPct: 120, radiusWu: 100 })),
    ).toThrow(/splashPct must be 0/);
    expect(() =>
      normalizeItems(gain({ splashPct: -1, radiusWu: 100 })),
    ).toThrow(/splashPct must be 0/);
    expect(() => normalizeItems(gain({ splashPct: 20, radiusWu: 0 }))).toThrow(
      /radiusWu must be > 0/,
    );
  });

  it("rejects an empty school list on a cooldown effect", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.affixes.of_quick.effect.schools = [];
        }),
      ),
    ).toThrow(/schools must not be empty/);
  });

  it("keeps an affix with an empty requires block free of requirements", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.affixes.tough.requires = {};
      }),
    );
    expect(c.affixes.tough!.requires).toBeUndefined();
  });

  it("accepts cannotUnequip and rejects other values", () => {
    const bound = (cannotUnequip: unknown) =>
      withPatch((raw) => {
        raw.traits = {
          probe: {
            label: "Probe",
            weight: 5,
            effects: { cannotUnequip },
          },
        };
      });
    expect(
      normalizeItems(bound(true)).traits.probe!.effects.cannotUnequip,
    ).toBe(true);
    expect(() => normalizeItems(bound(false))).toThrow(
      /cannotUnequip must be true/,
    );
  });

  it("accepts destroy onDeath and rejects explode", () => {
    const death = (onDeath: string) =>
      withPatch((raw) => {
        raw.traits = {
          probe: {
            label: "Probe",
            weight: 5,
            effects: { onDeath },
          },
        };
      });
    expect(normalizeItems(death("destroy")).traits.probe!.effects.onDeath).toBe(
      "destroy",
    );
    expect(() => normalizeItems(death("explode"))).toThrow(
      /onDeath.*expected one of destroy/,
    );
  });

  it("rejects a fractional trait affix bonus but keeps a roll-time multiplier", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.traits = {
            probe: {
              label: "Probe",
              weight: 5,
              effects: { affixCountBonus: 1.5 },
            },
          };
        }),
      ),
    ).toThrow(/affixCountBonus must be an integer/);
    const c = normalizeItems(
      withPatch((raw) => {
        raw.traits = {
          probe: {
            label: "Probe",
            weight: 5,
            effects: { affixValueMulPct: 20 },
          },
        };
      }),
    );
    expect(c.traits.probe!.effects.affixValueMulPct).toBe(20);
  });

  it("rejects an empty tag match on a subtype set", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.subtypes = {
            spear: { label: "Spear", family: "polearm", tags: ["reach"] },
          };
          raw.subtypeSets = {
            polearms: { label: "Polearm", match: { tags: [] }, bonuses: [] },
          };
        }),
      ),
    ).toThrow(/tags: needs at least one tag/);
  });

  it("rejects a negative unique chance and an out-of-range pool rule", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.uniqueChanceByRarity.magic = -1;
        }),
      ),
    ).toThrow(/must be between 0 and 100/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.generation.pools = {
            mechanic: { weightMulByRarity: { magic: -1 } },
          };
        }),
      ),
    ).toThrow(/must be >= 0/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.generation.pools = {
            mechanic: { maxPerItemByRarity: { rare: 0.5 } },
          };
        }),
      ),
    ).toThrow(/must be a whole number >= 0/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.generation.pools = {
            mechanic: { maxPerItemByRarity: { rare: -1 } },
          };
        }),
      ),
    ).toThrow(/must be a whole number >= 0/);
  });

  it("rejects a per-source unique chance below -100", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.uniqueChanceBySource = { trader: -101 };
        }),
      ),
    ).toThrow(/must be at least -100/);
  });

  it("rejects a fractional set bonus piece count", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.uniques.spark_band.setId = "sparks";
          raw.sets = {
            sparks: {
              name: "Sparks",
              members: ["spark_band"],
              bonuses: [{ pieces: 1.5 }],
            },
          };
        }),
      ),
    ).toThrow(/pieces must be a positive integer/);
  });
});

describe("normalizeItems", () => {
  it("keeps the subtype tags an authored trait requires", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.traits = {
          sharpened: {
            label: "Sharpened",
            weight: 1,
            effects: { requiresSubtypeTags: ["weapon", "blade"] },
          },
        };
      }),
    );
    expect(c.traits.sharpened!.effects.requiresSubtypeTags).toEqual([
      "weapon",
      "blade",
    ]);
  });

  it("rejects negative armour siege tuning fields", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.armour = { ...raw.armour, siegeFatiguePerNight: -1 };
        }),
      ),
    ).toThrow(/items\.armour\.siegeFatiguePerNight must be at least 0/);
  });

  it("parses rarities, bases, weapon profiles, affixes and uniques", () => {
    const c = normalizeItems(gearFixtureRaw());
    expect(c.armourHalfReductionAt).toBe(80);
    expect(c.armourMaxReductionPct).toBe(65);
    expect(c.statCaps.spellCooldownPct).toBe(99);
    expect(c.statCaps.critChancePct).toBe(100);
    expect(c.uniqueChanceByRarity.magic).toBe(0);
    expect(c.uniqueChanceByRarity.legendary).toBe(100);
    expect(c.uniques.flamebrand!.rarity).toBe("legendary");
    expect(c.bases.blade!.melee?.arcDeg).toBe(90);
    expect(c.bases.bow!.ranged?.projectile).toBe("fx_fire_bolt");
    expect(c.bases.bow!.ranged?.projectileTint).toBe(0x112233);
    expect(c.bases.blade!.modifiers).toEqual([]);
    expect(c.affixes.tough!.tiers.map((t) => t.minItemLevel)).toEqual([1, 4]);
    expect(c.affixes.of_mastery!.effect).toEqual({
      stat: "spellDamagePct",
      spells: ["fire_bolt"],
    });
    expect(c.affixes.of_chill!.effect).toEqual({
      proc: "slow",
      chancePct: 100,
      ms: 900,
    });
    expect(c.affixes.of_jolt!.effect).toEqual({ proc: "stun", chancePct: 100 });
    expect(c.uniques.flamebrand!.procs[0]!.kind).toBe("dot");
  });

  it("reads an affix window and its tier names", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.affixes.tough.maxItemLevel = 10;
        raw.affixes.tough.tierBands = [
          { from: 1, name: "Snug" },
          { from: 2, name: "Ironclad" },
        ];
      }),
    );
    expect(c.affixes.tough!.maxItemLevel).toBe(10);
    expect(c.affixes.tough!.tierBands).toEqual([
      { from: 1, name: "Snug" },
      { from: 2, name: "Ironclad" },
    ]);
    // Both are optional: an affix without them never retires and keeps its label.
    expect(normalizeItems(gearFixtureRaw()).affixes.hot!.maxItemLevel).toBe(
      undefined,
    );
  });

  it("rejects an affix window or band that cannot address the tiers", () => {
    // `tough`'s last tier starts at ilvl 4, so its window must open past it.
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.affixes.tough.maxItemLevel = 4;
        }),
      ),
    ).toThrow(/maxItemLevel must be greater than the last tier/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.affixes.tough.tierBands = [{ from: 2, name: "Late" }];
        }),
      ),
    ).toThrow(/from must be 1/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.affixes.tough.tierBands = [
            { from: 1, name: "A" },
            { from: 1, name: "B" },
          ];
        }),
      ),
    ).toThrow(/greater than the band before it/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          // Past the last tier: `tough` has two, so tier 3 names nothing.
          raw.affixes.tough.tierBands = [
            { from: 1, name: "A" },
            { from: 3, name: "Late" },
          ];
        }),
      ),
    ).toThrow(/past the last tier/);
  });

  it("requires every unique to author its drop band", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          delete raw.uniques.spark_band.maxItemLevel;
        }),
      ),
    ).toThrow(/maxItemLevel/);
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.uniques.spark_band.maxItemLevel = 1;
        }),
      ),
    ).toThrow(/maxItemLevel must be greater than itemLevel/);
  });

  it("gives each weapon its subtype's damage type", () => {
    const c = normalizeItems(
      withPatch((r) => {
        r.subtypes = {
          sword: {
            label: "Sword",
            family: "blade",
            tags: [],
            damageType: "slashing",
          },
          bow: { label: "Bow", family: "bow", damageType: "piercing" },
        };
      }),
    );
    expect(c.subtypes.sword!.damageType).toBe("slashing");
    expect(c.bases.blade!.melee?.damageType).toBe("slashing");
    expect(c.bases.bow!.ranged?.damageType).toBe("piercing");
    // An unauthored subtype falls back to `impact`.
    expect(
      normalizeItems(gearFixtureRaw()).bases.blade!.melee?.damageType,
    ).toBe("impact");
    expect(() =>
      normalizeItems(
        withPatch((r) => {
          r.subtypes = {
            sword: { label: "Sword", family: "blade", damageType: "holy" },
          };
        }),
      ),
    ).toThrow(ConfigLoadError);
  });

  it("resolves every base's subtype from its authored row", () => {
    const c = normalizeItems(gearFixtureRaw());
    expect(c.bases.blade!.subtype).toBe("sword");
    expect(c.bases.bow!.subtype).toBe("bow");
    expect(c.bases.cap!.subtype).toBe("leather");
    // Jewellery has no subtype.
    expect(c.bases.band!.subtype).toBeUndefined();
    expect(c.subtypes.spear!.label).toBe("Spear");
    expect(c.subtypes.spear!.family).toBe("spear");
  });

  it("rejects a missing, unknown or mismatched subtype", () => {
    const missing = () =>
      normalizeItems(
        withPatch((r) => {
          delete r.bases.cap.subtype;
        }),
      );
    const missingWeapon = () =>
      normalizeItems(
        withPatch((r) => {
          delete r.bases.blade.subtype;
        }),
      );
    const unknown = () =>
      normalizeItems(
        withPatch((r) => {
          r.bases.cap.subtype = "katana";
        }),
      );
    const mismatched = () =>
      normalizeItems(
        withPatch((r) => {
          r.bases.cap.subtype = "sword";
        }),
      );
    expect(missing).toThrow(ConfigLoadError);
    expect(missingWeapon).toThrow(ConfigLoadError);
    expect(unknown).toThrow(ConfigLoadError);
    expect(mismatched).toThrow(ConfigLoadError);
  });

  it("parses affix families and rejects a dangling one", () => {
    const withFamily = withPatch((r) => {
      r.families = {
        frost: {
          label: "Frostbound",
          bonuses: [{ pieces: 2, modifiers: [{ stat: "armour", value: 5 }] }],
        },
      };
      (r.affixes as Record<string, Record<string, unknown>>).tough!.family =
        "frost";
    });
    const c = normalizeItems(withFamily);
    expect(c.families.frost!.label).toBe("Frostbound");
    expect(c.families.frost!.bonuses[0]!.pieces).toBe(2);
    expect(c.affixes.tough!.family).toBe("frost");

    const dangling = withPatch((r) => {
      (r.affixes as Record<string, Record<string, unknown>>).tough!.family =
        "ghost";
    });
    expect(() => normalizeItems(dangling)).toThrow(ConfigLoadError);
  });

  it("validates authored set membership both ways", () => {
    const dangling = withPatch((r) => {
      r.sets = {
        north: { name: "Wall of the North", members: ["ghost"], bonuses: [] },
      };
    });
    expect(() => normalizeItems(dangling)).toThrow(ConfigLoadError);
  });

  it("parses subtype sets and rejects unknown or empty matches", () => {
    const c = normalizeItems(
      withPatch((r) => {
        r.subtypes = {
          spear: { label: "Spear", family: "polearm", tags: ["reach"] },
        };
        r.subtypeSets = {
          polearms: {
            label: "Polearm",
            match: { family: "polearm" },
            bonuses: [{ pieces: 2, modifiers: [{ stat: "armour", value: 4 }] }],
          },
        };
      }),
    );
    expect(c.subtypeSets.polearms!.label).toBe("Polearm");
    expect(c.subtypeSets.polearms!.match.family).toBe("polearm");
    expect(c.subtypeSets.polearms!.bonuses[0]!.pieces).toBe(2);

    const withMatch = (match: Record<string, unknown>) => () =>
      normalizeItems(
        withPatch((r) => {
          r.subtypes = {
            spear: { label: "Spear", family: "polearm", tags: ["reach"] },
          };
          r.subtypeSets = { x: { label: "X", match, bonuses: [] } };
        }),
      );
    expect(withMatch({ family: "nope" })).toThrow(ConfigLoadError);
    expect(withMatch({ subtypes: ["katana"] })).toThrow(ConfigLoadError);
    expect(withMatch({ tags: ["nope"] })).toThrow(ConfigLoadError);
    expect(withMatch({ subtypes: [] })).toThrow(ConfigLoadError);
    expect(withMatch({})).toThrow(ConfigLoadError);
    expect(withMatch({ family: "polearm" })).not.toThrow();
  });

  it("rejects a subtype set that reuses a family or set id", () => {
    expect(() =>
      normalizeItems(
        withPatch((r) => {
          r.families = { shared: { label: "Shared", bonuses: [] } };
          r.subtypeSets = {
            shared: {
              label: "Shared",
              match: { family: "sword" },
              bonuses: [],
            },
          };
        }),
      ),
    ).toThrow(ConfigLoadError);
    // A family and an authored set may not share an id either: their rows would
    // pool under the same `set:<id>` source.
    expect(() =>
      normalizeItems(
        withPatch((r) => {
          r.families = { shared: { label: "Shared", bonuses: [] } };
          r.sets = { shared: { name: "Shared", members: [], bonuses: [] } };
        }),
      ),
    ).toThrow(ConfigLoadError);
  });

  it("parses affix pools, triggers and mechanic effects", () => {
    const c = normalizeItems(
      withPatch((r) => {
        r.generation.pools = {
          mechanic: {
            weightMulByRarity: { magic: 0.5, epic: 1.3 },
            maxPerItemByRarity: { rare: 1 },
          },
        };
        r.affixes.thorny = {
          label: "Thorny",
          position: "prefix",
          types: ["helm"],
          weight: 4,
          pool: "mechanic",
          effect: { mechanic: "thorns" },
          tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
        };
        r.affixes.of_harvest = {
          label: "of Harvest",
          position: "suffix",
          types: ["helm"],
          weight: 4,
          pool: "mechanic",
          trigger: "kill",
          effect: { mechanic: "killHeal" },
          tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
        };
        r.affixes.executioner = {
          label: "Executioner",
          position: "prefix",
          types: ["helm"],
          weight: 4,
          effect: { mechanic: { kind: "execute", belowPct: 30 } },
          tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
        };
      }),
    );
    // Omitted pool / trigger keep their hit-path defaults.
    expect(c.affixes.tough!.pool).toBe("stat");
    expect(c.affixes.tough!.trigger).toBe("hit");
    expect(c.affixes.thorny!.effect).toEqual({ mechanic: { kind: "thorns" } });
    expect(c.affixes.of_harvest!.trigger).toBe("kill");
    expect(c.affixes.of_harvest!.effect).toEqual({
      mechanic: { kind: "killHeal" },
    });
    expect(c.affixes.executioner!.effect).toEqual({
      mechanic: { kind: "execute", belowPct: 30 },
    });
    expect(c.generation.pools.mechanic!.weightMulByRarity).toEqual({
      magic: 0.5,
      epic: 1.3,
    });
    expect(c.generation.pools.mechanic!.maxPerItemByRarity).toEqual({
      rare: 1,
    });
  });

  it("only lets a trait the Traitwright can imprint be learnable", () => {
    const traits = (effects: unknown, learnable = true) =>
      withPatch((r) => {
        r.traits = {
          probe: { label: "Probe", weight: 5, learnable, effects },
        };
      });
    // Roll-time-only effects change nothing once the item exists.
    expect(() =>
      normalizeItems(traits({ affixValueMulPct: 20, affixCountBonus: 1 })),
    ).toThrow(/learnable needs effects\.modifiers or effects\.mechanics/);
    // A runtime effect is imprintable, so it may be learnable.
    const ok = normalizeItems(
      traits({ modifiers: [{ stat: "moveSpeedPct", value: 4 }] }),
    );
    expect(ok.traits.probe!.learnable).toBe(true);
    // Neither flag nor effect is required otherwise: the guard is about the
    // combination, not about generation-only traits existing.
    const rollOnly = normalizeItems(traits({ affixValueMulPct: 20 }, false));
    expect(rollOnly.traits.probe!.learnable).toBe(false);
  });

  it("parses a condition on a mechanic row", () => {
    const c = normalizeItems(
      withPatch((r) => {
        r.affixes.desperate = {
          label: "Desperate",
          position: "prefix",
          types: ["helm"],
          weight: 3,
          pool: "mechanic",
          effect: {
            mechanic: {
              kind: "conditionDamage",
              condition: { kind: "belowHpPct", pct: 30 },
            },
          },
          tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
        };
        r.uniques.warden_idol.mechanics = [
          {
            kind: "conditionDamage",
            condition: { kind: "nearWall" },
            damagePct: 12,
          },
        ];
      }),
    );
    expect(c.affixes.desperate!.effect).toEqual({
      mechanic: {
        kind: "conditionDamage",
        condition: { kind: "belowHpPct", pct: 30 },
      },
    });
    expect(c.uniques.warden_idol!.mechanics).toEqual([
      {
        kind: "conditionDamage",
        condition: { kind: "nearWall" },
        damagePct: 12,
      },
    ]);
  });

  it("rejects an unknown condition kind", () => {
    expect(() =>
      normalizeItems(
        withPatch((r) => {
          r.affixes.desperate = {
            label: "Desperate",
            position: "prefix",
            types: ["helm"],
            weight: 3,
            effect: {
              mechanic: {
                kind: "conditionDamage",
                condition: { kind: "whileTired" },
              },
            },
            tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
          };
        }),
      ),
    ).toThrow(ConfigLoadError);
  });

  it("rejects a trigger that does not match its mechanic", () => {
    const killHealOnHit = () =>
      normalizeItems(
        withPatch((r) => {
          r.affixes.of_harvest = {
            label: "of Harvest",
            position: "suffix",
            types: ["helm"],
            weight: 1,
            effect: { mechanic: "killHeal" },
            tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
          };
        }),
      );
    const thornsOnKill = () =>
      normalizeItems(
        withPatch((r) => {
          r.affixes.thorny = {
            label: "Thorny",
            position: "suffix",
            types: ["helm"],
            weight: 1,
            trigger: "kill",
            effect: { mechanic: "thorns" },
            tiers: [{ minItemLevel: 1, min: 1, max: 2 }],
          };
        }),
      );
    expect(killHealOnHit).toThrow(ConfigLoadError);
    expect(thornsOnKill).toThrow(ConfigLoadError);
  });

  it("defaults a missing unique note to empty and omits an unset tint", () => {
    const c = normalizeItems(
      withPatch((r) => {
        delete r.uniques.flamebrand.note;
        delete r.bases.bow.ranged.projectileTint;
      }),
    );
    expect(c.uniques.flamebrand!.note).toBe("");
    expect(c.bases.bow!.ranged?.projectileTint).toBeUndefined();
  });

  it("parses authored aegis charges and leaves them unset by default", () => {
    const authored = normalizeItems(
      withPatch((r) => {
        r.uniques.flamebrand.mechanics = [
          { kind: "aegis", cooldownMs: 6000, charges: 2 },
        ];
      }),
    );
    expect(authored.uniques.flamebrand!.mechanics[0]).toEqual({
      kind: "aegis",
      cooldownMs: 6000,
      charges: 2,
    });

    const bare = normalizeItems(
      withPatch((r) => {
        r.uniques.flamebrand.mechanics = [{ kind: "aegis", cooldownMs: 6000 }];
      }),
    );
    expect(bare.uniques.flamebrand!.mechanics[0]).toEqual({
      kind: "aegis",
      cooldownMs: 6000,
      charges: undefined,
    });
  });

  it("rejects a non-positive aegis cooldown or charges", () => {
    for (const mechanics of [
      [{ kind: "aegis", cooldownMs: 0 }],
      [{ kind: "aegis", cooldownMs: 5000, charges: 0 }],
      [{ kind: "aegis", cooldownMs: 5000, charges: 1.5 }],
    ]) {
      expect(() =>
        normalizeItems(
          withPatch((r) => {
            r.uniques.flamebrand.mechanics = mechanics;
          }),
        ),
      ).toThrow(ConfigLoadError);
    }
  });

  it("parses optional per-source unique chance modifiers", () => {
    const c = normalizeItems(
      withPatch((r) => {
        r.uniqueChanceBySource = { trader: 30, blacksmith: -50 };
      }),
    );
    expect(c.uniqueChanceBySource).toEqual({ trader: 30, blacksmith: -50 });
    expect(normalizeItems(gearFixtureRaw()).uniqueChanceBySource).toEqual({});
  });

  it.each([
    ["missing root", () => null],
    ["bad cap stat", () => withPatch((r) => (r.statCaps.bogus = 1))],
    [
      "bad unique source",
      () => withPatch((r) => (r.uniqueChanceBySource = { market: 10 })),
    ],
    ["missing rarity", () => withPatch((r) => delete r.rarities.epic)],
    [
      "max < min affixes",
      () => withPatch((r) => (r.rarities.magic.maxAffixes = 0)),
    ],
    ["bad colour", () => withPatch((r) => (r.rarities.magic.color = "blue"))],
    ["bad type", () => withPatch((r) => (r.bases.cap.type = "hat"))],
    ["no melee profile", () => withPatch((r) => delete r.bases.blade.melee)],
    [
      "bad projectile",
      () => withPatch((r) => (r.bases.bow.ranged.projectile = "nope")),
    ],
    ["empty name", () => withPatch((r) => (r.bases.cap.name = ""))],
    [
      "modifiers not array",
      () => withPatch((r) => (r.bases.cap.modifiers = 3)),
    ],
    ["empty tiers", () => withPatch((r) => (r.affixes.tough.tiers = []))],
    [
      "empty spells",
      () => withPatch((r) => (r.affixes.of_mastery.effect.spells = [])),
    ],
    [
      "bad position",
      () => withPatch((r) => (r.affixes.tough.position = "middle")),
    ],
    [
      "unknown unique base",
      () => withPatch((r) => (r.uniques.flamebrand.baseId = "ghost")),
    ],
    [
      "common unique",
      () => withPatch((r) => (r.uniques.flamebrand.rarity = "common")),
    ],
    [
      "missing unique rarity",
      () => withPatch((r) => delete r.uniques.flamebrand.rarity),
    ],
    [
      "unique chance over 100",
      () => withPatch((r) => (r.uniqueChanceByRarity.magic = 140)),
    ],
    [
      "missing unique chance",
      () => withPatch((r) => delete r.uniqueChanceByRarity.rare),
    ],
  ])("throws ConfigLoadError for %s", (_label, make) => {
    expect(() => normalizeItems(make())).toThrow(ConfigLoadError);
  });
});

describe("normalizeStatModifier / normalizeOnHitProc", () => {
  it("parses keyed modifiers and rejects unknown stats", () => {
    expect(
      normalizeStatModifier(
        { stat: "spellCooldownPct", spell: "x", value: 5 },
        "m",
      ),
    ).toEqual({ stat: "spellCooldownPct", spell: "x", value: 5 });
    expect(
      normalizeStatModifier(
        { stat: "elementDamagePct", element: "frost", value: 2 },
        "m",
      ),
    ).toEqual({ stat: "elementDamagePct", element: "frost", value: 2 });
    expect(
      normalizeStatModifier(
        { stat: "classDamagePct", class: "physical", value: 12 },
        "m",
      ),
    ).toEqual({ stat: "classDamagePct", class: "physical", value: 12 });
    expect(() =>
      normalizeStatModifier({ stat: "luck", value: 1 }, "m"),
    ).toThrow(ConfigLoadError);
    expect(() =>
      normalizeStatModifier(
        { stat: "classDamagePct", class: "elemental", value: 1 },
        "m",
      ),
    ).toThrow(ConfigLoadError);
    expect(() =>
      normalizeStatModifier(
        { stat: "elementDamagePct", element: "poison", value: 1 },
        "m",
      ),
    ).toThrow(ConfigLoadError);
  });

  it("parses each proc kind and rejects unknown kinds", () => {
    expect(
      normalizeOnHitProc(
        { kind: "slow", chancePct: 5, slowPct: 20, ms: 100 },
        "p",
      ),
    ).toEqual({ kind: "slow", chancePct: 5, slowPct: 20, ms: 100 });
    expect(
      normalizeOnHitProc({ kind: "stun", chancePct: 5, ms: 100 }, "p"),
    ).toEqual({ kind: "stun", chancePct: 5, ms: 100 });
    expect(() =>
      normalizeOnHitProc({ kind: "zap", chancePct: 1 }, "p"),
    ).toThrow(ConfigLoadError);
  });

  it("parses hex colours", () => {
    expect(parseHexColor("#ff0000", "c")).toBe(0xff0000);
    expect(() => parseHexColor(12, "c")).toThrow(ConfigLoadError);
  });
});

describe("normalizeItems defaulting and cross-checks", () => {
  it("defaults a subtype's slot, tags and implicit when the author omits them", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.subtypes = { leather: { label: "Leather", family: "armour" } };
      }),
    );
    expect(typeof c.subtypes.leather.slot).toBe("string");
    expect(c.subtypes.leather.tags).toEqual([]);
    expect(c.subtypes.leather.implicit).toBeUndefined();
  });

  it("reads a subtype's explicit tags and implicit range", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.subtypes = {
          leather: {
            label: "Leather",
            family: "armour",
            tags: ["hide"],
            implicit: { stat: "armour", min: 1, max: 3 },
          },
        };
      }),
    );
    expect(c.subtypes.leather.tags).toEqual(["hide"]);
    expect(c.subtypes.leather.implicit).toEqual({
      stat: "armour",
      min: 1,
      max: 3,
    });
  });

  it.each([
    [
      "an inverted implicit range",
      (raw: LooseJson) => {
        raw.subtypes = {
          leather: {
            label: "Leather",
            family: "armour",
            implicit: { stat: "armour", min: 5, max: 1 },
          },
        };
      },
    ],
    [
      "a jewellery base that declares a subtype",
      (raw: LooseJson) => {
        raw.bases.band.subtype = "leather";
      },
    ],
    [
      "an affix whose requires.subtypes is empty",
      (raw: LooseJson) => {
        raw.affixes.tough.requires = { subtypes: [] };
      },
    ],
    [
      "a trait chance above 100%",
      (raw: LooseJson) => {
        raw.generation.traitChanceByRarity = { rare: 101 };
      },
    ],
    [
      "a unique naming an unknown set",
      (raw: LooseJson) => {
        raw.uniques.spark_band.setId = "nope";
      },
    ],
    [
      "a set listing a unique that does not exist",
      (raw: LooseJson) => {
        raw.sets = {
          sparks: { name: "Sparks", members: ["nobody"], bonuses: [] },
        };
      },
    ],
    [
      "a set member that does not carry its setId",
      (raw: LooseJson) => {
        raw.sets = {
          sparks: { name: "Sparks", members: ["spark_band"], bonuses: [] },
        };
      },
    ],
    [
      "a set bonus whose pieces is not a positive integer",
      (raw: LooseJson) => {
        raw.uniques.spark_band.setId = "sparks";
        raw.sets = {
          sparks: {
            name: "Sparks",
            members: ["spark_band"],
            bonuses: [{ pieces: 0 }],
          },
        };
      },
    ],
  ])("rejects %s", (_name, patch) => {
    expect(() => normalizeItems(withPatch(patch))).toThrow(ConfigLoadError);
  });

  it("reads killHeal and killRefund mechanics from a unique", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.uniques.spark_band.mechanics = [
          { kind: "killHeal", healPct: 2 },
          { kind: "killRefund", ms: 400 },
        ];
      }),
    );
    expect(c.uniques.spark_band?.mechanics).toEqual([
      { kind: "killHeal", healPct: 2 },
      { kind: "killRefund", ms: 400 },
    ]);
  });

  it("reads the reaction / trigger mechanics from a unique", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.uniques.spark_band.mechanics = [
          {
            kind: "thermalShock",
            damageType: "fire",
            bonusPct: 25,
            stunMs: 700,
            cooldownMs: 6000,
          },
          {
            kind: "stormchain",
            everyHits: 4,
            damage: 14,
            jumps: 3,
            rangeWu: 130,
            damageType: "lightning",
          },
          { kind: "riposte", charges: 2, bonusPct: 60, durationMs: 4000 },
          {
            kind: "soulflare",
            damagePctMaxHp: 25,
            radiusWu: 120,
            damageType: "fire",
            cooldownMs: 4000,
          },
          {
            kind: "arcAura",
            intervalMs: 900,
            damage: 12,
            radiusWu: 160,
            damageType: "lightning",
          },
        ];
      }),
    );
    expect(c.uniques.spark_band?.mechanics.map((m) => m.kind)).toEqual([
      "thermalShock",
      "stormchain",
      "riposte",
      "soulflare",
      "arcAura",
    ]);
  });

  it("reads an optional thermal-shock buff window", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.uniques.spark_band.mechanics = [
          {
            kind: "thermalShock",
            damageType: "fire",
            bonusPct: 30,
            stunMs: 700,
            cooldownMs: 5000,
            buffMs: 2000,
          },
        ];
      }),
    );
    expect(c.uniques.spark_band?.mechanics[0]).toEqual({
      kind: "thermalShock",
      damageType: "fire",
      bonusPct: 30,
      stunMs: 700,
      cooldownMs: 5000,
      buffMs: 2000,
    });
  });

  it("rejects a thermal shock element that has no opposite state", () => {
    expect(() =>
      normalizeItems(
        withPatch((raw) => {
          raw.uniques.spark_band.mechanics = [
            {
              kind: "thermalShock",
              damageType: "lightning",
              bonusPct: 25,
              stunMs: 700,
              cooldownMs: 6000,
            },
          ];
        }),
      ),
    ).toThrow(ConfigLoadError);
  });

  it("rejects non-positive stormchain and riposte counters", () => {
    for (const mechanics of [
      [
        {
          kind: "stormchain",
          everyHits: 0,
          damage: 10,
          jumps: 2,
          rangeWu: 100,
          damageType: "lightning",
        },
      ],
      [
        {
          kind: "stormchain",
          everyHits: 2,
          damage: 10,
          jumps: 1.5,
          rangeWu: 100,
          damageType: "lightning",
        },
      ],
      [{ kind: "riposte", charges: 0, bonusPct: 10, durationMs: 1000 }],
    ]) {
      expect(() =>
        normalizeItems(
          withPatch((raw) => {
            raw.uniques.spark_band.mechanics = mechanics;
          }),
        ),
      ).toThrow(ConfigLoadError);
    }
  });

  it("rejects a non-positive cooldown on a timed reaction", () => {
    for (const mechanics of [
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 25,
          stunMs: 700,
          cooldownMs: 0,
        },
      ],
      [
        {
          kind: "thermalShock",
          damageType: "frost",
          bonusPct: 25,
          stunMs: 700,
          cooldownMs: -1,
        },
      ],
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 25,
          stunMs: 700,
          cooldownMs: 5000,
          buffMs: 0,
        },
      ],
      [
        {
          kind: "soulflare",
          damagePctMaxHp: 25,
          radiusWu: 120,
          damageType: "fire",
          cooldownMs: 0,
        },
      ],
      [
        {
          kind: "arcAura",
          intervalMs: 0,
          damage: 5,
          radiusWu: 100,
          damageType: "lightning",
        },
      ],
    ]) {
      expect(() =>
        normalizeItems(
          withPatch((raw) => {
            raw.uniques.spark_band.mechanics = mechanics;
          }),
        ),
      ).toThrow(ConfigLoadError);
    }
  });

  it("reads band params and gain / convert split rows", () => {
    const c = normalizeItems(
      withPatch((raw) => {
        raw.affixes.of_burning.effect.chancePct = { min: 18, max: 22 };
        raw.affixes.of_burning.effect.ms = { min: 2000, max: 3000 };
        raw.affixes.brand = {
          label: "Brand",
          position: "suffix",
          types: ["meleeWeapon"],
          weight: 4,
          effect: {
            split: "gain",
            from: "physical",
            to: "fire",
            scope: "any",
            splashPct: 50,
            radiusWu: 150,
          },
          tiers: [{ minItemLevel: 1, min: 20, max: 20 }],
        };
        raw.affixes.ember = {
          ...raw.affixes.brand,
          label: "Ember",
          effect: { split: "convert", from: "physical", to: "fire" },
        };
      }),
    );
    expect(c.affixes.of_burning!.effect).toEqual({
      proc: "dot",
      damageType: "fire",
      chancePct: { min: 18, max: 22 },
      ms: { min: 2000, max: 3000 },
    });
    expect(c.affixes.brand!.effect).toEqual({
      split: "gain",
      from: "physical",
      to: "fire",
      scope: "any",
      splashPct: 50,
      radiusWu: 150,
    });
    expect(c.affixes.ember!.effect).toEqual({
      split: "convert",
      from: "physical",
      to: "fire",
    });
  });

  it("rejects malformed band params and split rows", () => {
    const withSplit = (effect: unknown): Record<string, unknown> =>
      withPatch((raw) => {
        raw.affixes.brand = {
          label: "Brand",
          position: "suffix",
          types: ["meleeWeapon"],
          weight: 4,
          effect,
          tiers: [{ minItemLevel: 1, min: 20, max: 20 }],
        };
      });
    const cases: Array<[string, Record<string, unknown>]> = [
      [
        "band min above max",
        withPatch((raw) => {
          raw.affixes.of_burning.effect.chancePct = { min: 30, max: 20 };
        }),
      ],
      [
        "fractional ms band end",
        withPatch((raw) => {
          raw.affixes.of_burning.effect.ms = { min: 1000.5, max: 2000 };
        }),
      ],
      [
        "percent band over 100",
        withPatch((raw) => {
          raw.affixes.of_burning.effect.chancePct = { min: 90, max: 120 };
        }),
      ],
      [
        "physical destination",
        withSplit({ split: "gain", from: "physical", to: "impact" }),
      ],
      [
        "convert with scope",
        withSplit({
          split: "convert",
          from: "physical",
          to: "fire",
          scope: "any",
        }),
      ],
      [
        "splash without radius",
        withSplit({
          split: "gain",
          from: "physical",
          to: "fire",
          splashPct: 50,
        }),
      ],
      [
        "unknown split kind",
        withSplit({ split: "move", from: "physical", to: "fire" }),
      ],
    ];
    for (const [label, raw] of cases) {
      expect(() => normalizeItems(raw), label).toThrow(ConfigLoadError);
    }
  });
});
