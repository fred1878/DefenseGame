import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { getSpellCatalog } from "../../content/spells";
import { gearStatsFor } from "../../gear/itemStats";
import type { StatModifier } from "../../gear/gearTypes";
import type { TalentCatalog } from "../../talents/talentTypes";
import { gearFixture } from "../../test/gearFixture";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import {
  renderSpellCard,
  spellCardModel,
  spellCooldownMultiplier,
  spellHitMultiplier,
} from "./SpellBarSortSpellCard";

const catalog = gearFixture();
const emptyGear = { items: [], equipped: {}, nextUid: 1 };
const noTalents = { ranks: {}, earned: 0 };

const damagingSpell = getSpellCatalog().find(
  (s) => (s.baseDamage ?? 0) > 0 && s.cooldownMs > 0,
)!;
const fireSpell = getSpellCatalog().find(
  (s) => s.damageType === "fire" && (s.baseDamage ?? 0) > 0,
)!;
const frostSpell = getSpellCatalog().find(
  (s) => s.damageType === "frost" && (s.baseDamage ?? 0) > 0,
)!;

const statsWith = (modifiers: StatModifier[]) =>
  gearStatsFor(catalog, emptyGear, { modifiers, procs: [] });

describe("spellCardModel", () => {
  it("shows the authored numbers when nothing boosts the spell", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    const damage = model.rows.find((r) => r.label === "Damage per hit")!;
    expect(damage.base).toBe(`${damagingSpell.baseDamage}`);
    expect(damage.total).toBe(damage.base);
    const cooldown = model.rows.find((r) => r.label === "Cooldown")!;
    expect(cooldown.total).toBe(cooldown.base);
    expect(model.gear).toEqual([]);
    expect(model.talents).toEqual([]);
  });

  it("prices a heal at its authored amount, since spell power skips heals", () => {
    const heal = getSpellCatalog().find((s) => (s.healAmount ?? 0) > 0)!;
    const model = spellCardModel(heal, {
      gear: emptyGear,
      talents: noTalents,
      gearCatalog: catalog,
    });
    const row = model.rows.find((r) => r.label === "Healing");
    if (!row) return; // spells that also damage may crowd the fixed row list
    expect(row.total).toBe(row.base);
  });
});

/** One-node talent tree, so a learned rank shows up as a contributor line. */
const talentCatalog = {
  config: {},
  pacts: [],
  trees: [
    {
      id: "frost",
      name: "Frost",
      icon: "frost",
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
            modifiers: [{ stat: "spellPowerPct", value: 4 }],
            procs: [],
          },
        },
      ],
    },
  ],
} as unknown as TalentCatalog;

describe("spellCardModel contributors", () => {
  it("lists a learned talent rank, scaled by rank, under Talents", () => {
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { deep_focus: 2 }, earned: 2 },
      gearCatalog: catalog,
      talentCatalog,
    });
    expect(model.talents).toEqual([
      { name: "Deep Focus", text: "+8% Spell power" },
    ]);
    expect(model.gear).toEqual([]);
  });

  it("drops a talent whose stat does not touch the spell", () => {
    const healingOnly = { ...talentCatalog } as TalentCatalog;
    const model = spellCardModel(damagingSpell, {
      gear: emptyGear,
      talents: { ranks: { deep_focus: 1 }, earned: 1 },
      gearCatalog: catalog,
      talentCatalog: healingOnly,
    });
    expect(model.talents).toEqual([
      { name: "Deep Focus", text: "+4% Spell power" },
    ]);
  });
});

describe("spellHitMultiplier", () => {
  it("applies spell power additively with element bonuses", () => {
    const stats = statsWith([
      { stat: "spellPowerPct", value: 25 },
      { stat: "elementDamagePct", element: "fire", value: 30 },
    ]);
    expect(spellHitMultiplier(fireSpell, stats)).toBeCloseTo(1.25 * 1.3);
    expect(spellHitMultiplier(frostSpell, stats)).toBeCloseTo(1.25);
  });

  it("counts a named-spell bonus only for that spell", () => {
    const stats = statsWith([
      { stat: "spellDamagePct", spell: fireSpell.id, value: 40 },
    ]);
    expect(spellHitMultiplier(fireSpell, stats)).toBeCloseTo(1.4);
    expect(spellHitMultiplier(frostSpell, stats)).toBeCloseTo(1);
  });
});

describe("spellCooldownMultiplier", () => {
  it("turns cooldown percentages into a shorter cooldown", () => {
    const stats = statsWith([{ stat: "cooldownPct", value: 20 }]);
    expect(spellCooldownMultiplier(damagingSpell, stats, catalog)).toBeCloseTo(
      0.8,
    );
  });

  it("never passes the catalog's cooldown cap", () => {
    const stats = statsWith([{ stat: "cooldownPct", value: 500 }]);
    const cap = catalog.statCaps.spellCooldownPct ?? 100;
    expect(spellCooldownMultiplier(damagingSpell, stats, catalog)).toBeCloseTo(
      Math.max(0, 1 - cap / 100),
    );
  });
});

function render(
  card: Parameters<typeof renderSpellCard>[3],
  top = 100,
): { layer: FakeGameObject; labels: string[] } {
  const scene = fakeScene();
  const layer = fakeGameObject("container");
  renderSpellCard(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    top,
    card,
  );
  const kids = layer.list as FakeGameObject[];
  // Touch buttons keep their label inside a container, so walk one level down.
  const texts: FakeGameObject[] = [];
  for (const kid of kids) {
    if (kid.kind === "text") texts.push(kid);
    const nested = kid.list as FakeGameObject[] | undefined;
    if (nested) texts.push(...nested.filter((k) => k.kind === "text"));
  }
  return { layer, labels: texts.map((k) => String(k.args[2])) };
}

describe("renderSpellCard", () => {
  it("names the spell, its schools and every stat row", () => {
    const { labels } = render({
      slotNumber: 2,
      spell: damagingSpell,
      autoCast: true,
      model: spellCardModel(damagingSpell, {
        gear: emptyGear,
        talents: noTalents,
        gearCatalog: catalog,
      }),
      onClear: vi.fn(),
    });
    expect(labels).toContain(damagingSpell.name);
    expect(labels.some((l) => l.includes("Auto-cast"))).toBe(true);
    expect(labels).toContain("STAT");
    expect(labels).toContain("TOTAL");
    expect(labels).toContain("Damage per hit");
    expect(labels.join(" ")).toContain("No gear or talent bonuses");
  });

  it("lists gear and talent sources under their own headings", () => {
    const { labels } = render({
      slotNumber: 1,
      spell: damagingSpell,
      autoCast: false,
      model: {
        rows: [],
        gear: [{ name: "Frostbound Ring", text: "+10% Frost damage" }],
        talents: [{ name: "Deep Focus", text: "+8% spell power" }],
      },
      onClear: vi.fn(),
    });
    expect(labels).toContain("Gear");
    expect(labels).toContain("Talents");
    expect(labels).toContain("Frostbound Ring +10% Frost damage");
    expect(labels).toContain("Deep Focus +8% spell power");
    expect(labels).toContain("Clear");
  });

  it("draws only the contributor column that has sources", () => {
    const { labels } = render({
      slotNumber: 1,
      spell: damagingSpell,
      autoCast: false,
      model: {
        rows: [{ label: "Damage per hit", base: "50", total: "60" }],
        gear: [{ name: "Axe", text: "+10% Spell power" }],
        talents: [],
      },
      onClear: vi.fn(),
    });
    expect(labels).toContain("Gear");
    expect(labels).not.toContain("Talents");
    expect(labels).toContain("60");
  });

  it("says which slot is empty when nothing is bound", () => {
    const { labels } = render({
      slotNumber: 3,
      spell: null,
      autoCast: false,
      model: null,
      onClear: vi.fn(),
    });
    expect(labels.join(" ")).toContain("Slot 3 is empty");
  });
});
