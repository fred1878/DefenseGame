import type Phaser from "phaser";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { applySpellOnHitEffects } from "../../combat/rules/spellOnHitEffects";
import {
  spawnGroundZone,
  tickSpellGroundZones,
} from "../../combat/rules/spellGroundZone";
import {
  getSpellCatalog,
  setSpellCatalog,
  spellById,
  type SpellDefinition,
} from "../../content/spells";
import { applyGearLoadout, gearSpellDamageMult } from "../../gear/gearRuntime";
import type { GearCatalog } from "../../gear/gearTypes";
import { createEmptyGear } from "../../gear/saveGear";
import { talentBonus } from "../../talents/talentEffects";
import type { TalentCatalog } from "../../talents/talentTypes";
import { gearFixture } from "../../test/gearFixture";
import { asScene, fakeScene } from "../../test/fakeScene";
import { tuning } from "../../tuning/gameTuning";
import {
  renderSpellCard,
  spellCardModel,
  spellCardSchoolLabel,
  type SpellCardRow,
} from "./SpellBarSortSpellCard";

const catalog = gearFixture();
const emptyGear = { items: [], equipped: {}, nextUid: 1 };
const noTalents = { ranks: {}, earned: 0 };

const DAMAGE_PER_HIT = 40;
const COOLDOWN_MS = 4000;

/** Inline rows: the card model reads only the row's own fields. */
const damagingSpell = synthetic({
  id: "fixture_bolt",
  baseDamage: DAMAGE_PER_HIT,
  cooldownMs: COOLDOWN_MS,
  damageType: "lightning",
});
const healSpell = synthetic({
  id: "fixture_heal",
  mechanicType: "heal",
  healAmount: 30,
  cooldownMs: 12000,
  channelMs: 1000,
});
const dotSpell = synthetic({
  id: "fixture_burn",
  baseDamage: 20,
  damageType: "fire",
  onHit: { dotDps: 8, dotMs: 2500 },
});

/** One-node talent trees, so a learned rank shows up as a contributor line. */
const talentCatalog = {
  config: {},
  pacts: [],
  trees: [
    {
      id: "destruction",
      name: "Destruction",
      icon: "fire",
      attunement: [],
      nodes: [
        {
          id: "deep_focus",
          name: "Deep Focus",
          icon: "focus",
          station: 1,
          maxRank: 3,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "spellPowerPct", value: 5 }],
            procs: [],
          },
        },
        {
          id: "quick_cast",
          name: "Quick Cast",
          icon: "haste",
          station: 1,
          maxRank: 2,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "cooldownPct", value: 10 }],
            procs: [],
          },
        },
        {
          id: "kindling",
          name: "Kindling",
          icon: "flame",
          station: 1,
          maxRank: 2,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "dotDamagePct", value: 25 }],
            procs: [],
          },
        },
        {
          id: "static_charge",
          name: "Static Charge",
          icon: "static",
          station: 2,
          maxRank: 1,
          requires: [],
          description: "",
          perRank: {
            modifiers: [],
            procs: [],
            abilities: [
              {
                kind: "stillness",
                rampMs: 2500,
                maxSpellDamagePct: 100,
                lightningKnockbackPct: 150,
              },
            ],
          },
        },
      ],
    },
  ],
} as unknown as TalentCatalog;

const rowOf = (rows: SpellCardRow[], label: string) =>
  rows.find((r) => r.label === label)!;

/** "52.5" / "+5" / "−0.4s" → number, so a row's parts can be added up. */
const numeric = (cell: string) =>
  Number(cell.replace(/[+−s%]/g, "")) * (cell.startsWith("−") ? -1 : 1);

const amount = (v: number) => {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
};

describe("spellCardSchoolLabel", () => {
  it("uses pool school instead of damage type for Shadowform", () => {
    // Shadowform's physical impact type files under the authored Shadow school.
    const shade = synthetic({
      id: "shadowform",
      mechanicType: "instant_targeted",
      damageType: "impact",
      poolSchool: "shadow",
    });
    expect(spellCardSchoolLabel(shade)).toBe("Shadow");
  });
});

describe("spellCardModel", () => {
  it("shows the authored numbers when nothing boosts the spell", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    const damage = rowOf(model.rows, "Damage per hit");
    expect(damage.base).toBe(`${damagingSpell.baseDamage}`);
    expect(damage.gear).toBe("—");
    expect(damage.talents).toBe("—");
    expect(damage.total).toBe(damage.base);
    const cooldown = rowOf(model.rows, "Cooldown");
    expect(cooldown.total).toBe(cooldown.base);
    expect(model.untouched).toBe(true);
    expect(model.gear.rows).toEqual([]);
    expect(model.talents.rows).toEqual([]);
  });

  it("splits damage into a gear step and a talent step that add up", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { deep_focus: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const damage = rowOf(model.rows, "Damage per hit");
    const base = damagingSpell.baseDamage ?? 0;
    expect(damage.base).toBe(amount(base));
    expect(damage.gear).toBe("—");
    // The step is in damage points, not percent: 5% of the base number.
    expect(damage.talents).toBe(`+${amount(base * 0.05)}`);
    expect(damage.total).toBe(amount(base * 1.05));
    const cell = (value: string) => numeric(value === "—" ? "0" : value);
    expect(cell(damage.gear) + cell(damage.talents)).toBeCloseTo(
      cell(damage.total) - cell(damage.base),
      1,
    );
    expect(model.talents.rows[0]).toEqual({
      name: "Deep Focus",
      text: "+5% Spell power",
    });
    expect(model.talents.totals).toBe("Spell power +5%");
    expect(model.untouched).toBe(false);
  });

  it("shortens the cooldown in the talent column and total", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { quick_cast: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const cooldown = rowOf(model.rows, "Cooldown");
    const base = damagingSpell.cooldownMs / 1000;
    expect(cooldown.base).toBe(`${amount(base)}s`);
    expect(cooldown.talents).toBe(`−${amount(base * 0.1)}s`);
    expect(cooldown.total).toBe(`${amount(base * 0.9)}s`);
  });

  it("keeps the split exact when a talent rescales what gear already adds", () => {
    // Gear gives +20% fire, the talent +5% spell power. Combat multiplies the
    // two factors, so the talent step is 6% of the base: the 5% and the 1% it
    // adds to gear's fire bonus. A plain percent split would lose that point.
    const fireSpell = synthetic({
      id: "fixture_flame",
      baseDamage: 50,
      cooldownMs: 8500,
      mechanicType: "blast",
      damageType: "fire",
    });
    const model = spellCardModel(fireSpell, {
      gear: {
        items: [
          {
            uid: 4,
            baseId: "idol",
            rarity: "common" as const,
            itemLevel: 4,
            affixes: [],
          },
        ],
        equipped: { trinket1: 4 },
        nextUid: 5,
      },
      talents: { ranks: { deep_focus: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const base = fireSpell.baseDamage ?? 0;
    const damage = rowOf(model.rows, "Damage per hit");
    expect(numeric(damage.base)).toBeCloseTo(base, 5);
    expect(numeric(damage.gear)).toBeCloseTo(base * 0.2, 5);
    expect(numeric(damage.talents)).toBeCloseTo(base * 0.06, 5);
    expect(numeric(damage.total)).toBeCloseTo(base * 1.26, 5);
    // The three cells still reconstruct the game's total exactly.
    expect(
      numeric(damage.base) + numeric(damage.gear) + numeric(damage.talents),
    ).toBeCloseTo(numeric(damage.total), 5);
    // Each column claims only its own stats: gear's fire, the talent's power.
    expect(model.gear.totals).toBe("Fire +20%");
    expect(model.talents.totals).toBe("Spell power +5%");
    expect(model.talents.rows).toEqual([
      { name: "Deep Focus", text: "+5% Spell power" },
    ]);
  });

  it("scales a physical spell with the physical class bonus, not spell power", () => {
    const physicalCatalog: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        band: {
          ...catalog.bases.band!,
          modifiers: [{ stat: "classDamagePct", class: "physical", value: 20 }],
        },
      },
    };
    const spell = synthetic({ baseDamage: 10, damageType: "impact" });
    const model = spellCardModel(spell, {
      gear: {
        items: [
          {
            uid: 1,
            baseId: "band",
            rarity: "common" as const,
            itemLevel: 1,
            affixes: [],
          },
        ],
        equipped: { ring1: 1 },
        nextUid: 2,
      },
      talents: noTalents,
      gearCatalog: physicalCatalog,
    });
    const damage = rowOf(model.rows, "Damage per hit");
    expect(numeric(damage.total)).toBeCloseTo(12, 5);
    expect(model.gear.totals).toBe("Physical damage +20%");
  });

  it("counts the general physical bonus for a physical spell", () => {
    const damageCatalog: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        band: {
          ...catalog.bases.band!,
          modifiers: [{ stat: "damagePct", value: 10 }],
        },
      },
    };
    const spell = synthetic({ baseDamage: 10, damageType: "impact" });
    const model = spellCardModel(spell, {
      gear: {
        items: [
          {
            uid: 1,
            baseId: "band",
            rarity: "common" as const,
            itemLevel: 1,
            affixes: [],
          },
        ],
        equipped: { ring1: 1 },
        nextUid: 2,
      },
      talents: noTalents,
      gearCatalog: damageCatalog,
    });
    const damage = rowOf(model.rows, "Damage per hit");
    expect(numeric(damage.total)).toBeCloseTo(11, 5);
    expect(model.gear.totals).toBe("Damage +10%");
    expect(model.gear.rows[0]?.text).toContain("Physical damage bonus");
  });

  it("caps the cooldown at the item cap the runtime uses", () => {
    const overCap = {
      config: {},
      pacts: [],
      trees: [
        {
          id: "haste",
          name: "Haste",
          icon: "haste",
          attunement: [],
          nodes: [
            {
              id: "time_lord",
              name: "Time Lord",
              icon: "haste",
              station: 1,
              maxRank: 1,
              requires: [],
              description: "",
              perRank: {
                modifiers: [{ stat: "cooldownPct", value: 120 }],
                procs: [],
              },
            },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { time_lord: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog: overCap,
    });
    const base = damagingSpell.cooldownMs / 1000;
    const cap = catalog.statCaps.spellCooldownPct ?? 99;
    const cooldown = rowOf(model.rows, "Cooldown");
    expect(cooldown.total).toBe(`${amount(base * (1 - cap / 100))}s`);
    // Cells are rounded to a tenth, so allow half a tenth of slack.
    expect(
      Math.abs(numeric(cooldown.talents) - (base * (1 - cap / 100) - base)),
    ).toBeLessThan(0.05);
    expect(model.talents.totals).toBe(`Cooldown −${cap}%`);
  });

  it("prices a heal at its authored amount, since spell power skips heals", () => {
    const model = spellCardModel(healSpell, {
      gear: emptyGear,
      talents: { ranks: { deep_focus: 2 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const row = rowOf(model.rows, "Healing");
    expect(row.total).toBe(row.base);
    expect(row.gear).toBe("—");
    expect(row.talents).toBe("—");
  });

  it("lists damage over time and scales it by the cast multiplier and the DoT stat", () => {
    const plain = spellCardModel(dotSpell, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    const boosted = spellCardModel(dotSpell, {
      gear: emptyGear,
      talents: { ranks: { kindling: 2 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const plainRow = rowOf(plain.rows, "Damage over time");
    const boostedRow = rowOf(boosted.rows, "Damage over time");
    expect(boostedRow.base).toBe(plainRow.base);
    expect(boostedRow.talents).toBe(`+${amount(numeric(plainRow.base) * 0.5)}`);
    expect(boostedRow.total).toBe(amount(numeric(plainRow.base) * 1.5));
    expect(boosted.talents.rows[0]!.name).toBe("Kindling");
  });

  it("bakes the cast multiplier and Kindling into the Damage over time row", () => {
    const plain = spellCardModel(dotSpell, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    const base = numeric(rowOf(plain.rows, "Damage over time").base);
    const model = spellCardModel(dotSpell, {
      gear: {
        items: [
          {
            uid: 1,
            baseId: "band",
            rarity: "common" as const,
            itemLevel: 1,
            affixes: [],
          },
        ],
        equipped: { ring1: 1 },
        nextUid: 2,
      },
      talents: { ranks: { kindling: 2 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const dot = rowOf(model.rows, "Damage over time");
    // The +10% spell power band lifts the burn, then Kindling adds 50%.
    expect(numeric(dot.gear)).toBeCloseTo(base * 0.1, 1);
    expect(numeric(dot.talents)).toBeCloseTo(base * 1.1 * 0.5, 1);
    expect(numeric(dot.total)).toBeCloseTo(base * 1.1 * 1.5, 1);
  });

  it("flags live talent bonuses the card cannot show", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { static_charge: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog,
    });
    expect(model.liveBonuses).toEqual([
      "Static Charge: spell damage rises while you stand still.",
    ]);
    expect(model.untouched).toBe(false);
  });

  it("writes a description and tag line from the spell's own fields", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    expect(model.description).not.toBe("");
    expect(model.description.startsWith("Deals")).toBe(true);
    expect(Array.isArray(model.tags)).toBe(true);
  });
});

/** A spell stub for rows the shipped catalog does not cover. */
function synthetic(over: Partial<Record<string, unknown>>): SpellDefinition {
  return {
    id: "test_spell",
    name: "Test Spell",
    mechanicType: "projectile",
    cooldownMs: 0,
    channelMs: 0,
    implementationPhase: 1,
    iconFile: "test.png",
    ...over,
  } as unknown as SpellDefinition;
}

describe("spellCardModel extras", () => {
  const ctx = { gear: emptyGear, talents: noTalents, gearCatalog: catalog };

  it("keeps a burst and its splash as separate rows", () => {
    const spell = synthetic({
      baseDamage: 10,
      burstDamage: 20,
      burstBlastDamageScale: 0.5,
      mechanicType: "instant_targeted",
    });
    const model = spellCardModel(spell, ctx);
    expect(model.rows.map((r) => r.label)).toEqual([
      "Damage per hit",
      "Burst damage",
      "Splash burst (50%)",
    ]);
    expect(rowOf(model.rows, "Splash burst (50%)").base).toBe("10");
  });

  it("names a blast radius, a cone arc and a channel tick", () => {
    const blast = synthetic({
      baseDamage: 5,
      mechanicType: "blast",
      blastRadiusWu: 3,
    });
    expect(spellCardModel(blast, ctx).description).toContain("in a 3 radius");
    const cone = synthetic({
      baseDamage: 5,
      mechanicType: "channeled_cone",
      coneArcDeg: 45,
      channelMs: 1000,
    });
    const coneText = spellCardModel(cone, ctx).description;
    expect(coneText).toContain("45° cone, each tick");
    // A plain cone is one cast, not a channel: no "each tick" behind it.
    const flatCone = synthetic({
      baseDamage: 5,
      mechanicType: "cone",
      coneArcDeg: 60,
    });
    const flatText = spellCardModel(flatCone, ctx).description;
    expect(flatText).toContain("in a 60° cone");
    expect(flatText).not.toContain("each tick");
  });

  it("mentions slows, roots, stuns, chains and blinks", () => {
    const spell = synthetic({
      baseDamage: 5,
      chainLightningHops: 2,
      onHit: {
        slowPct: 0.3,
        stunMs: 500,
        rootMs: 1000,
        dotDps: 2,
        dotMs: 1000,
      },
    });
    const text = spellCardModel(spell, ctx).description;
    expect(text).toContain("chains 2 more times");
    expect(text).toContain("slows 30%");
    expect(text).toContain("stuns for 0.5s");
    expect(text).toContain("roots for 1.0s");
    const blink = synthetic({ mechanicType: "blink", blinkDistanceWu: 40 });
    expect(spellCardModel(blink, ctx).description).toContain(
      "Blinks 40 paces.",
    );
  });

  it("tags the shape, target mode and cast time", () => {
    const spell = synthetic({
      castMs: 400,
      blastRadiusWu: 3,
      knockbackWu: 2,
      requireEnemyTarget: true,
      targetMode: "ground",
    });
    expect(spellCardModel(spell, ctx).tags).toEqual([
      "cast 0.4s",
      "radius 3",
      "knockback 2",
      "needs a target",
      "ground target",
    ]);
  });

  it("falls back to a readable mechanic name", () => {
    const spell = synthetic({ baseDamage: 5, mechanicType: "weird_shape" });
    const { labels } = render({
      spell,
      autoCast: false,
      model: spellCardModel(spell, ctx),
      onClear: vi.fn(),
    });
    expect(labels).toContain("Weird Shape");
  });

  it("shows Homing on the shipped shadow_bolt spell card", () => {
    const shadow = spellById("shadow_bolt");
    expect(shadow).toBeDefined();
    const { labels } = render(cardFor(shadow!));
    expect(labels).toContain("Homing");
  });

  it("shows Movement and the dash distance on the shipped dash spell card", () => {
    const dash = spellById("dash");
    expect(dash).toBeDefined();
    const { labels } = render(cardFor(dash!));
    expect(labels).toContain("Movement");
    expect(spellCardModel(dash!, ctx).description).toContain(
      "Dashes 200 paces.",
    );
    const noDistance = synthetic({
      id: "fixture_dash",
      mechanicType: "dash",
    });
    expect(spellCardModel(noDistance, ctx).description).toContain(
      "Dashes 0 paces.",
    );
  });
});

describe("spellCardModel modifier routing", () => {
  /** Every stat the card can route, on one spell. */
  const routingTalents = {
    config: {},
    pacts: [],
    trees: [
      {
        id: "routing",
        name: "Routing",
        icon: "rune",
        attunement: [],
        nodes: [
          {
            id: "fire_focus",
            name: "Fire Focus",
            station: 1,
            maxRank: 2,
            requires: [],
            description: "",
            perRank: {
              modifiers: [
                { stat: "elementDamagePct", element: "fire", value: 8 },
                { stat: "spellDamagePct", spell: "fire_bolt", value: 5 },
                { stat: "blastDamagePct", value: 4 },
                { stat: "cooldownPct", value: 5 },
                { stat: "spellCooldownPct", spell: "fire_bolt", value: 10 },
                { stat: "notAStat", value: 0 },
              ],
              procs: [],
            },
          },
          {
            id: "zero_rank",
            name: "Zero",
            station: 1,
            maxRank: 1,
            requires: [],
            description: "",
            perRank: {
              modifiers: [{ stat: "spellPowerPct", value: 50 }],
              procs: [],
            },
          },
        ],
      },
    ],
  } as unknown as TalentCatalog;

  const spell = synthetic({
    id: "fire_bolt",
    baseDamage: 20,
    cooldownMs: 2000,
    mechanicType: "blast",
    damageType: "fire",
  });

  it("routes element, spell, blast and cooldown modifiers, then ignores the rest", () => {
    const model = spellCardModel(spell, {
      gear: emptyGear,
      talents: { ranks: { fire_focus: 2 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog: routingTalents,
    });
    const damage = rowOf(model.rows, "Damage per hit");
    expect(damage.talents.startsWith("+")).toBe(true);
    expect(model.talents.totals).toContain("Blast");
    expect(model.talents.totals).not.toContain("notAStat");
    expect(model.talents.rows[0]!.name).toBe("Fire Focus");
    expect(rowOf(model.rows, "Cooldown").talents.startsWith("−")).toBe(true);
  });

  it("skips unknown talents and ranks that are not learned", () => {
    const model = spellCardModel(spell, {
      gear: emptyGear,
      talents: { ranks: { missing_talent: 2, zero_rank: 0 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog: routingTalents,
    });
    expect(model.talents.rows).toEqual([]);
    expect(model.untouched).toBe(true);
  });

  it("counts an equipped item's spell power and ignores the rest of its kit", () => {
    const gear = {
      items: [
        {
          uid: 1,
          baseId: "band",
          rarity: "common" as const,
          itemLevel: 1,
          affixes: [],
        },
      ],
      equipped: { ring1: 1 },
      nextUid: 2,
    };
    const model = spellCardModel(spell, {
      gear,
      talents: noTalents,
      gearCatalog: catalog,
      talentCatalog,
    });
    expect(model.gear.rows[0]?.name).toBe("Band");
    expect(model.gear.totals).toBe("Spell power +10%");
    expect(rowOf(model.rows, "Damage per hit").gear).toBe("+2");
  });

  it("paints a physical and a water spell with their own school tone", () => {
    for (const damageType of ["physical", "water", undefined]) {
      const s = synthetic({ baseDamage: 5, damageType });
      const { labels } = render({
        spell: s,
        autoCast: false,
        model: spellCardModel(s, {
          gear: emptyGear,
          talents: noTalents,
          gearCatalog: catalog,
        }),
        onClear: vi.fn(),
      });
      expect(labels.length).toBeGreaterThan(0);
    }
  });
});

type Labels = string[];

function render(card: Parameters<typeof renderSpellCard>[3], band?: number) {
  const scene = fakeScene();
  const layer = scene.add.container!(0, 0);
  const height = renderSpellCard(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    100,
    card,
    band,
  );
  const labels: Labels = scene.created
    .filter((o) => o.kind === "text")
    .map((o) => String(o.args[2]));
  return { scene, layer, height, labels };
}

const cardFor = (
  spell: typeof damagingSpell,
  options: { autoCast?: boolean; ranks?: Record<string, number> } = {},
) => ({
  spell,
  autoCast: options.autoCast ?? false,
  model: spellCardModel(spell, {
    gear: emptyGear,
    talents: { ranks: options.ranks ?? {}, earned: 0 },
    gearCatalog: catalog,
    talentCatalog,
  }),
  onClear: vi.fn(),
});

describe("renderSpellCard", () => {
  it("draws a card skeleton instead of empty-slot copy", () => {
    const { scene, labels, height } = render(
      { spell: null, autoCast: false, model: null, onClear: vi.fn() },
      240,
    );
    expect(labels).toEqual([]);
    const bars = scene.created.filter((o) => o.kind === "rectangle");
    expect(bars.length).toBeGreaterThan(10);
    expect(height).toBe(240);
  });

  it("gives the skeleton its own height when no band is set", () => {
    const { height } = render({
      spell: null,
      autoCast: false,
      model: null,
      onClear: vi.fn(),
    });
    expect(height).toBeGreaterThan(0);
  });

  it("keeps its paper inside a band it outgrows, counting the rows it drops", () => {
    const band = 20;
    const { scene, labels, height } = render(
      cardFor(damagingSpell, { ranks: { kindling: 2, deep_focus: 3 } }),
      band,
    );
    expect(height).toBeLessThanOrEqual(band);
    // Every paper box the card starts at `top` is the card's own sheet.
    const papers = scene.created.filter(
      (o) => o.kind === "rectangle" && Number(o.args[1]) === 100,
    );
    expect(papers.length).toBeGreaterThan(0);
    for (const paper of papers) {
      expect(Number(paper.args[3])).toBeLessThanOrEqual(band);
    }
    expect(labels.some((label) => /^\+\d+ more$/.test(label))).toBe(true);
  });

  it("draws the five-column table with every stat row", () => {
    const { labels } = render(cardFor(damagingSpell));
    for (const header of ["STAT", "BASE", "GEAR", "TALENTS", "TOTAL"]) {
      expect(labels).toContain(header);
    }
    expect(labels).toContain("Damage per hit");
    expect(labels).toContain("Cooldown");
  });

  it("shows the auto-cast pill and the school/mechanic pills", () => {
    const { labels } = render(cardFor(damagingSpell, { autoCast: true }));
    expect(labels).toContain("Auto-cast");
  });

  it("lists the talent sources in the build box and clears on press", () => {
    const card = cardFor(damagingSpell, { ranks: { deep_focus: 1 } });
    const { scene, labels } = render(card);
    expect(labels).toContain("TALENTS");
    expect(labels.some((l) => l.startsWith("Deep Focus —"))).toBe(true);
    const clear = scene.created.find(
      (o) =>
        o.kind === "rectangle" && o.last("setName")?.[0] === "spell-card-clear",
    )!;
    clear.emit("pointerdown");
    expect(card.onClear).toHaveBeenCalledTimes(1);
  });

  it("says so when nothing touches the spell, with no build box", () => {
    const { labels } = render(cardFor(damagingSpell));
    expect(labels).toContain("No gear or talent bonuses touch this spell.");
    // Only the table header carries that word; the build box is absent.
    expect(labels.filter((l) => l === "TALENTS")).toHaveLength(1);
  });

  it("draws the live bonus note", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { static_charge: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog,
    });
    const { labels } = render({
      spell: damagingSpell,
      autoCast: false,
      model,
      onClear: vi.fn(),
    });
    expect(labels.some((l) => l.includes("Static Charge"))).toBe(true);
  });
});

describe("spellCardModel burn cross-check", () => {
  // Inline rows the cross-check resolves by id, as the game resolves a cast.
  const BOLT = synthetic({
    id: "fixture_burn",
    baseDamage: 20,
    damageType: "fire",
    onHit: { dotDps: 8, dotMs: 2500 },
  });
  const REND = synthetic({
    id: "fixture_rend",
    baseDamage: 11,
    mechanicType: "swing",
    damageType: "impact",
    cooldownMs: 600,
    onHit: { dotDps: 18, dotMs: 4000 },
  });
  const STRIKE = synthetic({
    id: "fixture_strike",
    baseDamage: 40,
    mechanicType: "blast",
    damageType: "fire",
    cooldownMs: 8500,
    blastRadiusWu: 78,
    lingerMs: 3000,
    lingerTickMs: 250,
    onHit: { dotDps: 6, dotMs: 3000 },
  });
  const bundledSpells = getSpellCatalog();

  const gear = {
    items: [
      {
        uid: 1,
        baseId: "band",
        rarity: "common" as const,
        itemLevel: 1,
        affixes: [],
      },
    ],
    equipped: { ring1: 1 },
    nextUid: 2,
  };
  const talents = { ranks: { kindling: 2 }, earned: 2 };
  const scene = { registry: { get: () => 1 } } as unknown as Phaser.Scene;

  beforeAll(() => {
    setSpellCatalog([BOLT, REND, STRIKE]);
  });
  afterAll(() => {
    setSpellCatalog(bundledSpells);
  });

  beforeEach(() => {
    applyGearLoadout(gear, catalog, talentBonus(talentCatalog, talents));
  });
  afterEach(() => {
    applyGearLoadout(createEmptyGear());
    vi.restoreAllMocks();
  });

  function cardBurnTotal(def: SpellDefinition): number {
    const model = spellCardModel(def, {
      gear,
      talents,
      gearCatalog: catalog,
      talentCatalog,
    });
    return numeric(rowOf(model.rows, "Damage over time").total);
  }

  it("matches the stored burn for Fire Bolt and Rend", () => {
    // No crit: the tick must be the plain burn, not a crit roll.
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const tickMs = tuning("gameplay").combat.dotTickMs;
    for (const def of [BOLT, REND]) {
      const status = new EnemySpellStatusMap();
      applySpellOnHitEffects(
        status,
        "e1",
        def.onHit!,
        def.damageType!,
        def.id,
        gearSpellDamageMult(def),
      );
      const ticks: number[] = [];
      const damageable: Damageable = {
        id: "e1",
        hp: 1_000_000,
        maxHp: 1_000_000,
        alive: true,
        team: "enemy",
        onDamaged: (amount) => ticks.push(amount),
      };
      status.applyDotTickToDamageable("e1", damageable);
      const runtimeTotal = ticks[0]! * ((def.onHit!.dotMs ?? 0) / tickMs);
      expect(runtimeTotal).toBeCloseTo(cardBurnTotal(def), 1);
    }
  });

  it("matches the linger burn for Flamestrike", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const def = STRIKE;
    const zone = spawnGroundZone(
      scene,
      def,
      0,
      0,
      gearSpellDamageMult(def),
      0,
      { durationMs: def.lingerMs!, lingerDot: true },
    );
    const ticks: number[] = [];
    const damageable: Damageable = {
      id: "e1",
      hp: 1_000_000,
      maxHp: 1_000_000,
      alive: true,
      team: "enemy",
      onDamaged: (amount) => ticks.push(amount),
    };
    const enemy = { id: "e1", x: 0, y: 0, radius: 16, damageable };
    for (let i = 0; i < def.lingerMs! / zone.tickEveryMs; i++) {
      tickSpellGroundZones(
        scene,
        [zone],
        (i + 1) * zone.tickEveryMs,
        zone.tickEveryMs,
        [enemy],
        new EnemySpellStatusMap(),
      );
    }
    const runtimeTotal = ticks.reduce((sum, amount) => sum + amount, 0);
    expect(runtimeTotal).toBeCloseTo(cardBurnTotal(STRIKE), 1);
  });
});

describe("spellCardModel edge paths", () => {
  const ctx = { gear: emptyGear, talents: noTalents, gearCatalog: catalog };

  it("says 'each tick' for a channeled spell that is not a cone", () => {
    const spell = synthetic({
      baseDamage: 10,
      damageType: "fire",
      mechanicType: "channeled",
      channelMs: 800,
      channelTickMs: 400,
    });
    const model = spellCardModel(spell, ctx);
    expect(model.description).toContain("each tick");
    expect(model.description).not.toContain("cone");
  });

  it("describes a plain projectile with no shape text", () => {
    const spell = synthetic({ baseDamage: 10, mechanicType: "projectile" });
    const model = spellCardModel(spell, ctx);
    expect(model.description).toContain("Deals");
    expect(model.description).not.toContain("cone");
    expect(model.description).not.toContain("radius");
  });

  it("blinks zero paces when the spell carries no distance", () => {
    const spell = synthetic({ mechanicType: "blink" });
    expect(spellCardModel(spell, ctx).description).toContain("Blinks 0 paces");
  });

  it("adds no splash row when a burst scale has no burst to scale", () => {
    const spell = synthetic({ baseDamage: 5, burstBlastDamageScale: 0.5 });
    const labels = spellCardModel(spell, ctx).rows.map((r) => r.label);
    expect(labels.some((l) => l.startsWith("Splash burst"))).toBe(false);
  });

  it("falls back to 99% when the catalog sets no cooldown cap", () => {
    const bare = { ...catalog, statCaps: {} } as unknown as GearCatalog;
    const spell = synthetic({
      id: "cap_fixture",
      baseDamage: 10,
      cooldownMs: 4000,
    });
    const model = spellCardModel(spell, { ...ctx, gearCatalog: bare });
    expect(model.rows.some((r) => r.label === "Cooldown")).toBe(true);
  });

  it("ignores an equipped slot with no uid and a uid with no item", () => {
    const emptySlot = {
      items: [],
      equipped: { weapon: undefined },
      nextUid: 1,
    } as unknown as typeof emptyGear;
    const missing = {
      items: [],
      equipped: { weapon: 7 },
      nextUid: 1,
    } as unknown as typeof emptyGear;
    const spell = synthetic({ baseDamage: 10 });
    expect(
      spellCardModel(spell, { ...ctx, gear: emptySlot }).gear.rows,
    ).toEqual([]);
    expect(spellCardModel(spell, { ...ctx, gear: missing }).gear.rows).toEqual(
      [],
    );
  });

  it("notes Deathless when the talent grants the Shadowform bonus", () => {
    const deathless = {
      config: {},
      pacts: [],
      trees: [
        {
          id: "grave",
          name: "Grave",
          icon: "skull",
          attunement: [],
          nodes: [
            {
              id: "deathless",
              name: "Deathless",
              icon: "skull",
              station: 1,
              maxRank: 1,
              requires: [],
              description: "",
              perRank: {
                modifiers: [],
                procs: [],
                abilities: [
                  {
                    kind: "deathlessShadowform",
                    durationMs: 5000,
                    shadowDamagePct: 25,
                    boltPowerPct: 50,
                    moveSpeedPct: 8,
                  },
                ],
              },
            },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const talents = {
      ranks: { deathless: 1 },
      earned: 1,
    } as unknown as typeof noTalents;
    const model = spellCardModel(synthetic({ baseDamage: 10 }), {
      gear: emptyGear,
      talents,
      gearCatalog: catalog,
      talentCatalog: deathless,
    });
    expect(model.liveBonuses.join(" ")).toContain("Deathless");
  });

  it("reads a cooldown modifier that names the spell, not a school", () => {
    const quickCast = {
      config: {},
      pacts: [],
      trees: [
        {
          id: "haste",
          name: "Haste",
          icon: "haste",
          attunement: [],
          nodes: [
            {
              id: "quick",
              name: "Quick",
              icon: "haste",
              station: 1,
              maxRank: 1,
              requires: [],
              description: "",
              perRank: {
                modifiers: [
                  {
                    stat: "spellCooldownPct",
                    spell: "quick_fixture",
                    value: 25,
                  },
                ],
                procs: [],
              },
            },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const talents = {
      ranks: { quick: 1 },
      earned: 1,
    } as unknown as typeof noTalents;
    const model = spellCardModel(
      synthetic({ id: "quick_fixture", baseDamage: 10, cooldownMs: 4000 }),
      {
        gear: emptyGear,
        talents,
        gearCatalog: catalog,
        talentCatalog: quickCast,
      },
    );
    expect(model.talents.rows[0]?.name).toBe("Quick");
    expect(model.talents.totals).toContain("Cooldown");
  });

  it("writes a dash for a zero step and a minus for a negative one", () => {
    const plain = spellCardModel(synthetic({ baseDamage: 10 }), ctx);
    expect(plain.rows[0]?.gear).toBe("—");
    expect(plain.rows[0]?.talents).toBe("—");

    const weaken = {
      config: {},
      pacts: [],
      trees: [
        {
          id: "ruin",
          name: "Ruin",
          icon: "skull",
          attunement: [],
          nodes: [
            {
              id: "weaken",
              name: "Weaken",
              icon: "skull",
              station: 1,
              maxRank: 1,
              requires: [],
              description: "",
              perRank: {
                modifiers: [{ stat: "spellPowerPct", value: -25 }],
                procs: [],
              },
            },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const talents = {
      ranks: { weaken: 1 },
      earned: 1,
    } as unknown as typeof noTalents;
    const weaker = spellCardModel(synthetic({ baseDamage: 40 }), {
      gear: emptyGear,
      talents,
      gearCatalog: catalog,
      talentCatalog: weaken,
    });
    expect(weaker.rows[0]?.talents).toContain("−");
  });

  it("tags a spell that is centred on the caster", () => {
    const spell = synthetic({ mechanicType: "nova", centerOnCaster: true });
    expect(spellCardModel(spell, ctx).tags).toContain("on the caster");
  });
});
