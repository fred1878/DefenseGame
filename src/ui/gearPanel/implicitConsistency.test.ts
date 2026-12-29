import { describe, expect, it } from "vitest";
import {
  panelCatalog,
  panelLoot,
  panelSave,
  panelShopCtx,
  owned,
} from "../../test/gearPanelFixture";
import { resolveItem } from "../../gear/itemStats";
import { itemInfoView } from "../../gear/itemInfo";
import type { GearCatalog, ItemInstance } from "../../gear/gearTypes";
import type { GearPanelContext } from "./gearPanelLogic";
import { createGearPanelState, type GearPanelState } from "./gearPanelLogic";
import { itemDetailLines, itemStatText } from "./gearPanelView";
import { traitEffectSummary } from "../../gear/gearText";
import { inventoryView } from "./inventoryPanelView";
import { shopCards, shopDetail } from "./shopPanelView";

/** Panel catalog with a plate subtype that carries a 2-armour implicit. */
const keenTrait = {
  id: "keen",
  label: "Keen",
  weight: 5,
  minRarity: "magic" as const,
  stackable: true,
  learnable: true,
  pricePoints: 12,
  effects: { modifiers: [{ stat: "critChancePct" as const, value: 4 }] },
};

const hollowTrait = {
  id: "hollow",
  label: "Hollow",
  weight: 5,
  minRarity: "rare" as const,
  stackable: true,
  learnable: false,
  pricePoints: 0,
  effects: {
    affixCountBonus: 1,
    banStats: ["moveSpeedPct" as const],
  },
};

const wardedTrait = {
  id: "warded",
  label: "Warded",
  weight: 5,
  minRarity: "magic" as const,
  stackable: true,
  learnable: false,
  pricePoints: 0,
  effects: {
    modifiers: [
      { stat: "critDamagePct" as const, value: 10 },
      { stat: "moveSpeedPct" as const, value: 5 },
    ],
    banStats: ["moveSpeedPct" as const],
  },
};

const catalog: GearCatalog = {
  ...panelCatalog,
  traits: { keen: keenTrait, hollow: hollowTrait },
  bases: {
    ...panelCatalog.bases,
    iron_sword: { ...panelCatalog.bases.iron_sword!, subtype: "plate" },
  },
  subtypes: {
    ...panelCatalog.subtypes,
    plate: {
      id: "plate",
      label: "Plate",
      slot: "armour",
      family: "heavy",
      tags: [],
      implicit: { stat: "armour", min: 2, max: 2 },
    },
  },
};

const withImplicit = (extra: Partial<ItemInstance> = {}): ItemInstance => ({
  ...owned(1, "iron_sword", { rarity: "magic", itemLevel: 5 }),
  implicit: 2,
  ...extra,
});

const buy = (state: Partial<GearPanelState> = {}): GearPanelState => ({
  ...createGearPanelState("shop"),
  ...state,
});

describe("the implicit reads the same in every panel", () => {
  const r = resolveItem(catalog, withImplicit())!;

  it("joins the built-in stats as one iconless, dimmed top row", () => {
    const [inherent] = itemDetailLines(catalog, r);
    expect(inherent!.icon).toBeUndefined();
    expect(inherent!.tag).toBe("");
    expect(inherent!.text.startsWith("+2 Armour")).toBe(true);
    expect(inherent!.color).toBeDefined();
  });

  it("leads the shop buy lines", () => {
    const save = panelSave(1, 5000);
    save.shops.blacksmith = [
      {
        kind: "item",
        item: {
          baseId: "iron_sword",
          rarity: "magic",
          itemLevel: 5,
          implicit: 2,
          affixes: [],
        },
        qty: null,
      },
    ];
    const ctx: GearPanelContext = {
      catalog,
      loot: panelLoot,
      shop: { id: "blacksmith", ctx: { ...panelShopCtx, catalog } },
    };
    const key = shopCards(ctx, save, buy())[0]!.key;
    const d = shopDetail(ctx, save, buy({ selectedOffer: key }));
    expect(d.lines[0]!.text.startsWith("+2 Armour")).toBe(true);
    expect(d.lines[0]!.icon).toBeUndefined();
  });

  it("has its own heading in the expanded info card", () => {
    const view = itemInfoView(catalog, r);
    const section = view.sections.find((s) => s.title === "Implicit");
    expect(section?.fields).toEqual([
      { label: "stat", value: "armour" },
      { label: "rolled", value: "2" },
      { label: "range", value: "2–2" },
      { label: "text", value: "+2 Armour" },
      { label: "counts as affix", value: "no" },
    ]);
  });

  it("sums the implicit with a base row of the same stat", () => {
    const plateHelm: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        iron_helm: { ...catalog.bases.iron_helm!, subtype: "plate" },
      },
    };
    const helm = resolveItem(plateHelm, {
      ...owned(1, "iron_helm", { itemLevel: 4 }),
      implicit: 2,
    })!;
    expect(itemDetailLines(plateHelm, helm)[0]!.text).toBe(
      "+10 Armour · +5 Max HP",
    );
  });

  it("tags a trait's own stats with its name, once", () => {
    const rolled = resolveItem(catalog, withImplicit({ traits: ["keen"] }))!;
    const lines = itemDetailLines(catalog, rolled);
    expect(lines.filter((l) => l.tag === "Keen")).toEqual([
      expect.objectContaining({ text: "+4% Crit chance" }),
    ]);
    expect(lines.some((l) => l.text.startsWith("Trait:"))).toBe(false);
  });

  it("keeps a trait's kept rows under its own name after a ban", () => {
    const warded: GearCatalog = {
      ...catalog,
      traits: { ...catalog.traits, warded: wardedTrait },
    };
    const rolled = resolveItem(warded, withImplicit({ traits: ["warded"] }))!;
    const lines = itemDetailLines(warded, rolled);
    const rows = lines.filter((l) => l.tag === "Warded");
    // The banned move-speed row is gone; the crit row still reads as Warded.
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text).toContain("10");
    expect(lines.some((l) => l.text.includes("Move speed"))).toBe(false);
  });

  it("words a trait's effects once, for both the detail line and the card", () => {
    const item = resolveItem(catalog, withImplicit({ traits: ["hollow"] }))!;
    const line = itemDetailLines(catalog, item).find(
      (l) => l.tag === "Hollow",
    )!;
    expect(line.text).toBe(traitEffectSummary(catalog.traits.hollow!));
    expect(line.text).toBe("+1 affix · no move speed");
    const effects = itemInfoView(catalog, item)
      .sections.find((s) => s.title === "Trait · Hollow")!
      .fields.find((f) => f.label === "effects")!;
    expect(effects.value).toBe(line.text);
  });

  it("keeps the bag detail line in the same place", () => {
    const save = panelSave(1, 100, [withImplicit()]);
    const view = inventoryView({ catalog, loot: panelLoot }, save, {
      ...createGearPanelState("bag"),
      selectedUid: 1,
    });
    const inherent = view.detail?.lines[0];
    expect(inherent?.text.startsWith("+2 Armour")).toBe(true);
    expect(inherent?.icon).toBeUndefined();
  });

  it("keeps the detail inherent row on the small card after weapon facts", () => {
    const inherent = itemDetailLines(catalog, r)[0]!.text;
    expect(inherent).toBe("+2 Armour");
    expect(itemStatText(catalog, r)).toMatch(
      new RegExp(`reach · ${inherent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    );
  });

  it("adds trait stats on the card after built-ins, not inside the inherent row", () => {
    const keen = resolveItem(catalog, withImplicit({ traits: ["keen"] }))!;
    const inherent = itemDetailLines(catalog, keen)[0]!.text;
    expect(inherent).toBe("+2 Armour");
    const card = itemStatText(catalog, keen);
    expect(card).toContain(inherent);
    expect(card).toContain("+4% Crit chance");
    expect(card.indexOf(inherent)).toBeLessThan(
      card.indexOf("+4% Crit chance"),
    );
  });

  it("drops banned trait stats from the card line but keeps the rest", () => {
    const warded: GearCatalog = {
      ...catalog,
      traits: { ...catalog.traits, warded: wardedTrait },
    };
    const rolled = resolveItem(warded, withImplicit({ traits: ["warded"] }))!;
    const card = itemStatText(warded, rolled);
    expect(card).toContain("+10% Crit damage");
    expect(card).not.toMatch(/move speed/i);
    expect(
      itemDetailLines(warded, rolled).some((l) => l.tag === "Warded"),
    ).toBe(true);
  });
});
