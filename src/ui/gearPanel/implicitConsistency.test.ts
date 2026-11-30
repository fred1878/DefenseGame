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
import {
  implicitDetailLine,
  itemDetailLines,
  itemStatPills,
} from "./gearPanelView";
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

  it("is never a shop stat pill", () => {
    const pills = itemStatPills(r);
    expect(pills.every((p) => !p.text.includes("Armour"))).toBe(true);
  });

  it("is one gold-tagged line built by the shared helper", () => {
    const line = implicitDetailLine(r)!;
    expect(line).toMatchObject({ tag: "Implicit", text: "+2 Armour" });
    expect(itemDetailLines(catalog, r)[0]).toMatchObject({
      tag: "Implicit",
      text: "+2 Armour",
    });
  });

  it("leads the shop buy lines after the base-stat pills", () => {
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
    expect(d.lines[0]).toMatchObject({ tag: "Implicit", text: "+2 Armour" });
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

  it("tags a trait's own stats with its name, once", () => {
    const rolled = resolveItem(catalog, withImplicit({ traits: ["keen"] }))!;
    const lines = itemDetailLines(catalog, rolled);
    expect(lines.filter((l) => l.tag === "Keen")).toEqual([
      expect.objectContaining({ text: "+4% Crit chance" }),
    ]);
    expect(lines.some((l) => l.text.startsWith("Trait:"))).toBe(false);
    expect(itemStatPills(rolled).some((p) => p.text.includes("Crit"))).toBe(
      false,
    );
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
    expect(view.detail?.lines[0]).toMatchObject({
      tag: "Implicit",
      text: "+2 Armour",
    });
  });
});
