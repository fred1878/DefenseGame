import { describe, expect, it } from "vitest";
import type { GearCatalog } from "../../gear/gearTypes";
import { sellValue, resolveItem } from "../../gear/itemStats";
import {
  inventoryPanelCtx as ctx,
  owned,
  panelCatalog,
  panelLoot,
  panelSave,
} from "../../test/gearPanelFixture";
import { DG_THEME } from "../theme/dgTheme";
import { createGearPanelState, type GearPanelState } from "./gearPanelLogic";
import { inventoryView } from "./inventoryPanelView";

const st = (o: Partial<GearPanelState> = {}): GearPanelState => ({
  ...createGearPanelState("bag"),
  ...o,
});

const legendary = panelCatalog.uniques.emberbrand;

describe("inventoryView", () => {
  it("lays out an empty inventory", () => {
    const v = inventoryView(ctx, panelSave(3, 77), st());
    expect(v).toMatchObject({
      title: "Inventory",
      subtitle: `Night 3 · 0/${panelLoot.inventoryCapacity} items in bag`,
      gold: "77g",
      gearCount: "0",
      consumableCount: "0",
      heroCaption: "Hero · Night 3",
      bagLabel: `Bag · 0/${panelLoot.inventoryCapacity}`,
      sortLabel: "Slot",
      page: 0,
      pages: 1,
      detail: null,
    });
    expect(v.slots).toHaveLength(12);
    expect(v.slots.every((s) => s.tile === null && !s.selected)).toBe(true);
    expect(v.slots.every((s) => s.info === null)).toBe(true);
    expect(v.tiles).toHaveLength(21);
    expect(v.tiles.every((t) => t.key === null)).toBe(true);
    expect(v.tiles.every((t) => t.info === null)).toBe(true);
    expect(v.actions.map((a) => [a.id, a.enabled, a.label])).toEqual([
      ["equip", false, "Equip"],
      ["sell", false, "Sell"],
    ]);
    // The sell-back rate is not repeated here; the Sell button labels carry
    // the real sale value.
    expect(v.footnote.text).toBe("");
    expect(v.chips.map((chip) => chip.id)).toEqual([
      "all",
      "weapons",
      "armour",
      "jewellery",
    ]);
    expect(v.chips.find((chip) => chip.active)?.id).toBe("all");
    const filtered = inventoryView(
      ctx,
      panelSave(3, 77),
      st({ filter: "weapons" }),
    );
    expect(filtered.chips.find((chip) => chip.active)?.id).toBe("weapons");
  });

  it("selects bag items with equip + real sell value", () => {
    const sword = owned(5, "iron_sword", { rarity: "magic", itemLevel: 3 });
    const s = panelSave(2, 0, [sword, owned(6, "leather_cap")]);
    const v = inventoryView(ctx, s, st({ selectedUid: 5, sort: "value" }));
    expect(v.sortLabel).toBe("Value");
    expect(v.tiles.filter((t) => t.key !== null)).toHaveLength(2);
    expect(v.tiles.find((t) => t.key === 5)?.selected).toBe(true);
    expect(v.tiles.find((t) => t.key === 5)?.info?.title).toBe(
      resolveItem(panelCatalog, sword)!.name,
    );
    const price = resolveItem(panelCatalog, sword)!.price;
    expect(v.actions[1]!.label).toBe(
      `Sell · ${sellValue(price, panelLoot.sellBackPct)}g`,
    );
    expect(v.actions[0]).toMatchObject({ id: "equip", enabled: true });
    expect(v.detail?.compareTitle).toBe("Compared with equipped");
    expect(v.detail?.info).toEqual([]);
  });

  it("lets a selected ring compare against either ring slot", () => {
    const ring1 = owned(1, "copper_ring", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const ring2 = owned(2, "copper_ring");
    const bagRing = owned(3, "copper_ring");
    const s = panelSave(2, 0, [ring1, ring2, bagRing], {
      ring1: 1,
      ring2: 2,
    });
    const name2 = resolveItem(panelCatalog, ring2)!.name;
    const view = inventoryView(
      ctx,
      s,
      st({ selectedUid: 3, compareSlot: "ring2" }),
    );
    expect(view.detail?.against).toBe(`${name2} (Common)`);
    expect(view.detail?.compareSlots).toEqual([
      { slot: "ring1", label: "Ring 1", selected: false },
      { slot: "ring2", label: "Ring 2", selected: true },
    ]);
  });

  it("compares a trinket against the unlocked relic slot", () => {
    const catalog: GearCatalog = {
      ...panelCatalog,
      bases: {
        ...panelCatalog.bases,
        charm: {
          id: "charm",
          name: "Charm",
          type: "trinket",
          minItemLevel: 1,
          price: 10,
          modifiers: [],
        },
      },
    };
    const save = panelSave(2, 0, [owned(1, "charm"), owned(2, "charm")], {
      trinket1: 1,
    });
    save.permanents = ["relic_slot"];
    const view = inventoryView(
      { catalog, loot: panelLoot },
      save,
      st({ selectedUid: 2, compareSlot: "relic" }),
    );
    expect(view.detail?.compareSlots).toEqual([
      { slot: "trinket1", label: "Trinket 1", selected: false },
      { slot: "trinket2", label: "Trinket 2", selected: false },
      { slot: "relic", label: "Relic", selected: true },
    ]);
  });

  it("shows equipped items in slots with unequip", () => {
    const s = panelSave(
      9,
      0,
      [
        owned(2, "steel_sword", {
          itemLevel: legendary!.itemLevel,
          uniqueId: "emberbrand",
        }),
      ],
      { meleeWeapon: 2 },
    );
    const v = inventoryView(ctx, s, st({ selectedUid: 2 }));
    const slot = v.slots.find((x) => x.slot === "meleeWeapon")!;
    expect(slot.selected).toBe(true);
    expect(slot.tile?.color).toBe(
      panelCatalog.rarities[legendary!.rarity].color,
    );
    expect(slot.info?.title).toBe(legendary!.name);
    expect(slot.info?.sections[0]?.fields[2]?.value).toBe(
      "Melee weapon (meleeWeapon)",
    );
    expect(v.actions[0]).toMatchObject({ id: "unequip", enabled: true });
    // A worn item cannot be sold until it comes off.
    expect(v.actions[1]).toMatchObject({ id: "sell", enabled: false });
    expect(v.detail?.compareTitle).toBe("If unequipped");
    expect(v.gearCount).toBe("0");
    expect(v.detail?.info).toEqual([`“${legendary!.note}”`]);
  });

  it("disables unequip for cursed gear", () => {
    const catalog = {
      ...panelCatalog,
      traits: {
        ...panelCatalog.traits,
        cursed: {
          id: "cursed",
          label: "Cursed",
          weight: 1,
          minRarity: "common" as const,
          stackable: true,
          learnable: false,
          pricePoints: 0,
          effects: { cannotUnequip: true as const },
        },
      },
    };
    const cursedCtx = { ...ctx, catalog };
    const s = panelSave(
      1,
      0,
      [owned(1, "leather_cap", { traits: ["cursed"] })],
      {
        helm: 1,
      },
    );
    const v = inventoryView(cursedCtx, s, st({ selectedUid: 1 }));
    expect(v.actions[0]).toMatchObject({ id: "unequip", enabled: false });
  });

  it("locks a held item against selling", () => {
    const s = panelSave(1, 0, [owned(2, "leather_cap")]);
    s.gear.lockedUids = [2];
    const v = inventoryView(ctx, s, st({ selectedUid: 2 }));
    // The lock greys Sell and shows on the tile and in the detail box.
    expect(v.actions[1]).toMatchObject({ id: "sell", enabled: false });
    expect(v.tiles[0]!.tile?.lock).toBe(true);
    expect(v.detail?.info).toContain("Locked — hold the item to unlock it");
    // Unlocked, the same piece sells again.
    const open = inventoryView(
      ctx,
      panelSave(1, 0, [owned(2, "leather_cap")]),
      st({ selectedUid: 2 }),
    );
    expect(open.actions[1]).toMatchObject({ id: "sell", enabled: true });
    expect(open.tiles[0]!.tile?.lock).toBeUndefined();
  });

  it("pages a big bag", () => {
    const items = Array.from({ length: 30 }, (_, i) =>
      owned(i + 1, "leather_cap"),
    );
    const s = panelSave(1, 0, items);
    const v = inventoryView(ctx, s, st({ page: 5 }));
    expect(v.pages).toBe(2);
    expect(v.page).toBe(1);
    expect(v.tiles.filter((t) => t.key !== null)).toHaveLength(9);
  });

  it("lists consumables without actions", () => {
    const s = panelSave(1);
    s.consumables = { minor_healing_potion: 3 };
    const none = inventoryView(ctx, s, st({ view: "consumables" }));
    expect(none.consumableCount).toBe("3");
    expect(none.bagLabel).toBe("Potions & bombs");
    expect(none.actions).toEqual([]);
    expect(none.detail).toBeNull();
    expect(none.footnote.text).toBe("");
    expect(none.chips).toEqual([]);
    const v = inventoryView(
      ctx,
      s,
      st({ view: "consumables", selectedConsumable: "minor_healing_potion" }),
    );
    expect(v.tiles[0]).toMatchObject({ selected: true, info: null });
    expect(v.tiles[0]!.tile?.badge).toBe("×3");
    expect(v.detail?.name).toMatch(/Potion/);
    expect(v.detail?.rows).toEqual([]);
    expect(inventoryView(ctx, s, st({ status: "Sold" })).footnote).toEqual({
      text: "Sold",
      color: DG_THEME.accentGoldBright,
    });
  });

  it("hides post-sale gold recap in the footnote", () => {
    const s = panelSave(1);
    s.consumables = { minor_healing_potion: 1 };
    expect(
      inventoryView(
        ctx,
        s,
        st({ view: "consumables", status: "Sold Cap for 3g" }),
      ).footnote.text,
    ).toBe("");
    expect(
      inventoryView(ctx, s, st({ status: "Sell 2 items for 12g? Press again" }))
        .footnote.text,
    ).toBe("Sell 2 items for 12g? Press again");
  });
});
