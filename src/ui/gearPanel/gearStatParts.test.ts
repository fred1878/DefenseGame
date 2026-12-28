import { describe, expect, it } from "vitest";
import { resolveItem } from "../../gear/itemStats";
import type { GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { item } from "../../test/gearFixture";
import { owned, panelCatalog } from "../../test/gearPanelFixture";
import { itemKeyStatParts } from "./gearStatParts";

/**
 * The fixture catalog plus one mechanic affix whose label opens on a bare
 * number: four seconds off every cooldown on a kill. With no sign in front,
 * the card cannot split the number from the words around it.
 */
const affixCatalog = (tierMinItemLevel: number): GearCatalog => ({
  ...panelCatalog,
  affixes: {
    ...panelCatalog.affixes,
    swift: {
      id: "swift",
      label: "Swift",
      position: "suffix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: { mechanic: { kind: "killRefund" } },
      tiers: [{ minItemLevel: tierMinItemLevel, min: 4000, max: 4000 }],
    },
  },
});

const swiftHelm = owned(1, "iron_helm", {
  rarity: "magic",
  itemLevel: 5,
  affixes: [{ id: "swift", value: 4000 }],
});

const resolved = (catalog: GearCatalog, item: ItemInstance) =>
  resolveItem(catalog, item)!;

describe("itemKeyStatParts", () => {
  it("keeps a rolled affix label with no sign as one bold run in its roll colour", () => {
    const catalog = affixCatalog(1);
    const parts = itemKeyStatParts(catalog, resolved(catalog, swiftHelm));
    const run = parts.find((p) => p.text === "4s off cooldowns on kill");
    expect(run?.bold).toBe(true);
    expect(typeof run?.color).toBe("string");
  });

  it("keeps that label whole and bold when the item is below the affix's tier", () => {
    // No tier at this item level: the roll has no quality colour to take.
    const catalog = affixCatalog(9);
    const parts = itemKeyStatParts(catalog, resolved(catalog, swiftHelm));
    expect(parts).toContainEqual({
      text: "4s off cooldowns on kill",
      bold: true,
    });
  });

  it("keeps trait stat modifiers on separate card rows", () => {
    const withWarded: GearCatalog = {
      ...panelCatalog,
      traits: {
        warded: {
          id: "warded",
          label: "Warded",
          weight: 10,
          minRarity: "magic",
          stackable: true,
          learnable: false,
          pricePoints: 0,
          effects: {
            modifiers: [
              { stat: "critChancePct", value: 4 },
              { stat: "armour", value: 2 },
            ],
            banStats: ["armour"],
          },
        },
      },
    };
    const rolled = resolveItem(
      withWarded,
      item({ uid: 44, baseId: "cap", rarity: "magic", traits: ["warded"] }),
    )!;
    const text = itemKeyStatParts(withWarded, rolled)
      .map((p) => p.text)
      .join("");
    expect(text).toContain("+4% Crit chance");
  });
});
