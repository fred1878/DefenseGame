import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { gearFixture } from "../../test/gearFixture";
import { spellCardModel } from "./SpellBarSortSpellCard";

const catalog = gearFixture();
const emptyGear = { items: [], equipped: {}, nextUid: 1 };
const noTalents = { ranks: {}, earned: 0 };

/** The card reads only these fields; everything else stays authored. */
function spell(over: Partial<SpellDefinition>): SpellDefinition {
  return {
    name: "Fixture",
    shortLabel: "Fix",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    iconFile: "fixture.png",
    mechanicType: "cone",
    ...over,
  } as SpellDefinition;
}

const model = (definition: SpellDefinition) =>
  spellCardModel(definition, {
    gear: emptyGear,
    talents: noTalents,
    gearCatalog: catalog,
  });

describe("spellCardModel with the optional shape fields missing", () => {
  it("reads a cone with no authored arc as a 0° cone", () => {
    const card = model(
      spell({ id: "fixture_cone", baseDamage: 10, damageType: "fire" }),
    );
    expect(card.description).toContain("0° cone");
  });

  it("reads a channelled cone with no arc as a 0° cone each tick", () => {
    const card = model(
      spell({
        id: "fixture_channelled_cone",
        mechanicType: "channeled_cone",
        baseDamage: 10,
        damageType: "fire",
      }),
    );
    expect(card.description).toContain("0° cone, each tick");
  });

  it("leaves out the channel tag when the spell sets no channel time", () => {
    const card = model(
      spell({
        id: "fixture_instant",
        mechanicType: "instant_targeted",
        baseDamage: 10,
        damageType: "fire",
      }),
    );
    expect(card.tags.some((tag) => tag.startsWith("channel"))).toBe(false);
  });

  it("skips a worn item the catalog cannot resolve", () => {
    // The uid is equipped but its base is not in the catalog: the card must
    // drop the slot rather than price a missing item.
    const card = spellCardModel(
      spell({ id: "fixture_bolt", mechanicType: "projectile", baseDamage: 10 }),
      {
        gear: {
          items: [
            {
              uid: 1,
              baseId: "no_such_base",
              rarity: "common",
              itemLevel: 1,
              affixes: [],
            },
          ],
          equipped: { helm: 1 },
          nextUid: 2,
        },
        talents: noTalents,
        gearCatalog: catalog,
      },
    );
    expect(card.gear.rows).toEqual([]);
    expect(card.untouched).toBe(true);
  });

  it("prices a school cooldown affix against a spell of that school", () => {
    // `of_quick` shortens every fire spell: the card must read the affix's
    // school, not a single spell id.
    const card = spellCardModel(
      spell({
        id: "fixture_fire",
        baseDamage: 10,
        damageType: "fire",
        cooldownMs: 1000,
      }),
      {
        gear: {
          items: [
            {
              uid: 1,
              baseId: "band",
              rarity: "magic",
              itemLevel: 1,
              affixes: [{ id: "of_quick", value: 25, school: "fire" }],
            },
          ],
          equipped: { ring1: 1 },
          nextUid: 2,
        },
        talents: noTalents,
        gearCatalog: catalog,
      },
    );
    expect(card.gear.rows.length).toBeGreaterThan(0);
    expect(card.gear.totals).toContain("Cooldown");
  });
});
