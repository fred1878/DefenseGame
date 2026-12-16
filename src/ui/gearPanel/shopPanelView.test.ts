import { describe, expect, it } from "vitest";
import {
  inventoryPanelCtx,
  owned,
  panelBuildings,
  panelCatalog,
  panelConsumables,
  panelLoot,
  panelSave,
  panelShops,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { DG_THEME } from "../theme/dgTheme";
import {
  createGearPanelState,
  type GearPanelContext,
  type GearPanelState,
} from "./gearPanelLogic";
import {
  filterChips,
  lockedCards,
  sellVerdict,
  shopActions,
  shopCards,
  shopDetail,
  shopFootnote,
  shopHeader,
  shopSections,
} from "./shopPanelView";
import { createUniqueItem } from "../../gear/itemGen";
import { resolveItem } from "../../gear/itemStats";
import { gearFixture } from "../../test/gearFixture";
import type { GearCatalog } from "../../gear/gearTypes";

const smith = shopPanelCtx("blacksmith", true);
const trader = shopPanelCtx("trader", true);
const smithMax = panelBuildings.blacksmith.maxLevel;
const traderMax = panelBuildings.trader.maxLevel;

function withInfiniteGold(ctx: GearPanelContext): GearPanelContext {
  const store: Record<string, unknown> = { debugInfiniteGold: true };
  return {
    ...ctx,
    registry: {
      get: (key: string) => store[key],
      set: (key: string, value: unknown) => {
        store[key] = value;
      },
    } as Phaser.Data.DataManager,
  };
}
const buy = (o: Partial<GearPanelState> = {}): GearPanelState => ({
  ...createGearPanelState("shop"),
  ...o,
});
const sell = (o: Partial<GearPanelState> = {}) => buy({ tab: "bag", ...o });

describe("shopPanelView", () => {
  it("builds the header and tab counts from the save", () => {
    const s = panelSave(4, 321, [owned(1, "iron_sword")]);
    expect(shopHeader(smith, s, buy())).toMatchObject({
      title: panelShops.blacksmith.title,
      gold: "321g",
      sellCount: "1 in bag",
    });
    // On the Sell tab the Sell badge counts the filtered list, like the cards
    // and the "Sell all" total beside it.
    const bag = panelSave(4, 321, [
      owned(1, "iron_sword"),
      owned(2, "leather_cap"),
    ]);
    expect(shopHeader(smith, bag, sell()).sellCount).toBe("2 in bag");
    expect(shopHeader(smith, bag, sell({ filter: "armour" })).sellCount).toBe(
      "1 in bag",
    );
    expect(
      shopHeader(smith, bag, sell({ filter: "jewellery" })).sellCount,
    ).toBe("0 in bag");
    // A Buy chip filters the stock, not the bag: switching to Sell opens on
    // All, so the Sell badge still counts the whole bag.
    expect(shopHeader(smith, bag, buy({ filter: "armour" })).sellCount).toBe(
      "2 in bag",
    );
    // Each badge counts its own tab while it is open, and the whole list of
    // the other tab, which reopens unfiltered.
    const stock = panelSave(4, 321);
    const armourStock = shopHeader(smith, stock, buy({ filter: "armour" }));
    expect(armourStock.buyCount).toBe(
      String(shopCards(smith, stock, buy({ filter: "armour" })).length),
    );
    expect(Number(armourStock.buyCount)).toBeLessThan(
      Number(shopHeader(smith, stock, buy()).buyCount),
    );
    expect(shopHeader(smith, stock, sell({ filter: "armour" })).buyCount).toBe(
      shopHeader(smith, stock, buy()).buyCount,
    );
  });

  it("shows every category chip, whatever the list holds", () => {
    const all = ["all", "weapons", "armour", "jewellery", "consumables"];
    const gear = ["all", "weapons", "armour", "jewellery"];
    // The row is the mockup's fixed one: empty categories stay as slots, so the
    // row does not reshuffle from one open to the next. The Sell tab lists
    // gear only, so it has no consumables chip.
    expect(filterChips(buy()).map((c) => c.id)).toEqual(all);
    expect(filterChips(sell()).map((c) => c.id)).toEqual(gear);
    // The chosen filter is the lit one, even when its list is empty.
    expect(
      filterChips(sell({ filter: "weapons" })).find((c) => c.active)?.id,
    ).toBe("weapons");
  });

  it("prices cards red when unaffordable and marks the selection", () => {
    const s = panelSave(1, 20);
    s.consumables = { minor_healing_potion: 1 };
    const cards = shopCards(smith, s, buy({ selectedOffer: 0 }));
    expect(cards[0]!.selected).toBe(true);
    const dear = cards.find((c) => Number.parseInt(c.price, 10) > 20)!;
    expect(dear.priceColor).toBe(DG_THEME.stateNegative);
    const pot = cards.find(
      (c) => c.name === panelConsumables.items.minor_healing_potion!.name,
    )!;
    // The meta line names the type; the owned count is the tile's badge.
    expect(pot.meta).toBe("Potion");
    expect(pot.tile.badge).toBe("×1");
    expect(pot.priceColor).toBe(DG_THEME.accentGoldBright);
    // Sold-out / unknown rows grey out.
    s.shops.trader = [
      { kind: "consumable", id: "fire_bomb", qty: 2 },
      { kind: "consumable", id: "frost_bomb", qty: 0 },
      {
        kind: "item",
        item: {
          baseId: "iron_helm",
          rarity: "magic",
          itemLevel: 3,
          affixes: [],
        },
        qty: 1,
      },
    ];
    const tc = shopCards(trader, s, buy());
    // Type and stock left stay on the card; the item level is its tile badge.
    expect(tc.map((c) => c.meta)).toEqual([
      "Helm · 1 left",
      "Bomb · 2 left",
      "Bomb",
    ]);
    expect(tc.map((c) => c.tile.badge)).toEqual(["3", "", ""]);
    expect(tc[2]!.price).toBe("Sold out");
    expect(tc[2]!.priceColor).toBe(DG_THEME.textMuted);
    // Sell tab lists the bag at sell value.
    const b = panelSave(1, 0, [owned(7, "iron_sword")]);
    const sc = shopCards(smith, b, sell({ selectedUid: 7 }));
    expect(sc[0]).toMatchObject({ key: 7, selected: true });
    expect(sc[0]!.priceColor).toBe(DG_THEME.accentGoldBright);
  });

  it("puts each band change's total beside its delta", () => {
    const s = panelSave(1, 5000);
    const listed = shopCards(smith, s, buy()).filter((c) => !c.locked);
    const cards = shopCards(smith, s, buy(), {
      visible: new Set(listed.map((c) => c.key)),
    });
    const band = cards.find((c) => (c.band?.changes.length ?? 0) > 0)!.band!;
    // "48 armour ▲8": where the stat lands, then the change that gets it
    // there — a bare delta never says what the piece is worth.
    for (const change of band.changes) {
      expect(change.text).toMatch(/^[\d.]+%? [a-z ]+ [▲▼][\d.]+%?$/);
    }
    expect(band.lead).toMatch(/^vs /);
  });

  it("shows the next blacksmith unlocks as locked cards", () => {
    const s = panelSave(1);
    const locked = lockedCards(smith, s, buy(), 50);
    expect(locked.length).toBeGreaterThan(2);
    expect(
      locked.every((c) => c.locked && /^Unlocks night \d+$/.test(c.meta)),
    ).toBe(true);
    const nights = locked.map((c) => Number(c.meta.split(" ").pop()));
    expect([...nights].sort((a, b) => a - b)).toEqual(nights);
    expect(lockedCards(smith, s, buy())).toHaveLength(2);
    expect(
      locked.some((c) => c.name === panelConsumables.items.fire_bomb!.name),
    ).toBe(true);
    expect(
      lockedCards(smith, s, buy({ filter: "consumables" }), 50).map(
        (c) => c.name,
      ),
    ).toEqual([panelConsumables.items.fire_bomb!.name]);
    // Upgrades unlock stock early, so shown nights move forward.
    const up = panelSave(1);
    up.buildings.blacksmith = panelBuildings.blacksmith.maxLevel;
    const early = lockedCards(smith, up, buy(), 50);
    expect(early.length).toBeLessThan(locked.length);
    expect(lockedCards(smith, s, sell())).toEqual([]);
    expect(lockedCards(trader, s, buy())).toEqual([]);
    expect(lockedCards(smith, panelSave(99), buy())).toEqual([]);
  });

  it("labels sections", () => {
    const s = panelSave(1);
    expect(shopSections(smith, s, buy(), 1).stock).toEqual({
      left: "Forge stock",
      right: "1 item",
    });
    expect(shopSections(smith, s, buy(), 3).soon.right).toMatch(
      /^More stock at night \d+$/,
    );
    expect(shopSections(smith, panelSave(99), buy(), 3).soon.right).toBe("");
    expect(shopSections(trader, s, buy(), 2).stock.left).toBe("Today's stock");
    // A unique in the list is named: it is what a reroll is worth chasing.
    expect(shopSections(trader, s, buy(), 2, 1).stock.right).toBe(
      "2 items · 1 unique",
    );
    expect(shopSections(trader, s, buy(), 2, 2).stock.right).toBe(
      "2 items · 2 uniques",
    );
    expect(shopSections(trader, s, sell(), 2).stock).toEqual({
      left: "Your bag",
      right: `2 items · sell for ${panelLoot.sellBackPct}%`,
    });
  });

  it("details items, consumables and idle shop info", () => {
    const s = panelSave(1, 100, [owned(1, "rusty_sword")], { meleeWeapon: 1 });
    const idle = shopDetail(smith, s, buy());
    expect(idle.name).toBe(
      `${panelShops.blacksmith.title} · Level 0/${smithMax}`,
    );
    expect(idle.info).toEqual([]);
    const maxed = panelSave(99);
    maxed.buildings.blacksmith = panelBuildings.blacksmith.maxLevel;
    expect(shopDetail(smith, maxed, buy()).info).toEqual([]);
    expect(shopDetail(trader, s, sell()).info.at(-1)).not.toBe(
      "Stock changes after every night.",
    );
    expect(shopDetail(shopPanelCtx("trader"), s, buy()).info.at(-1)).not.toBe(
      "Stock changes after every night.",
    );

    const cards = shopCards(smith, s, buy());
    const armourCard = cards.find(
      (c) => !c.locked && (c.stat.includes("Armour") || c.stat.includes("HP")),
    );
    expect(armourCard).toBeDefined();
    const armDetail = shopDetail(
      smith,
      s,
      buy({ selectedOffer: armourCard!.key }),
    );
    // Its base stats read as lines, the same as the bag and the inventory.
    expect(armDetail.lines.some((l) => /Armour|Max HP/.test(l.text))).toBe(
      true,
    );

    const sword = cards.find((c) => !c.locked && c.stat.includes("dmg"))!;
    expect(sword).toBeDefined();
    const d = shopDetail(smith, s, buy({ selectedOffer: sword.key }));
    expect(d.compareTitle).toBe("Compared with equipped");
    expect(d.against).toBe(
      `${panelCatalog.bases.rusty_sword!.name} (${panelCatalog.rarities.common.label})`,
    );
    // Buying shows no gold row; the card's price already covers it.
    expect(d.rows.some((row) => row.label.includes("Gold"))).toBe(false);
    const potKey = cards.find(
      (c) => c.name === panelConsumables.items.minor_healing_potion!.name,
    )!.key;
    const pd = shopDetail(smith, s, buy({ selectedOffer: potKey }));
    // A consumable has nothing to compare, so it gets no table at all.
    expect(pd.compareTitle).toBeFalsy();
    expect(pd.rows).toHaveLength(0);
    const sd = shopDetail(smith, s, sell({ selectedUid: 1 }));
    // Equipped items aren't in the bag list, so selling them isn't offered.
    expect(sd.name).toBe(
      `${panelShops.blacksmith.title} · Level 0/${smithMax}`,
    );
    const bag = panelSave(1, 0, [owned(2, "iron_sword")]);
    const bd = shopDetail(smith, bag, sell({ selectedUid: 2 }));
    expect(bd.rows.at(-1)).toMatchObject({
      label: "Gold after sale",
      better: true,
    });
  });

  it("compares a two-slot ring against the chosen slot", () => {
    const ring1 = owned(1, "copper_ring", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const ring2 = owned(2, "copper_ring");
    const stock = panelSave(2, 5000, [ring1, ring2], {
      ring1: 1,
      ring2: 2,
    });
    stock.shops.trader = [
      {
        kind: "item",
        item: {
          baseId: "copper_ring",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
        },
        qty: 1,
      },
    ];
    const name2 = resolveItem(panelCatalog, ring2)!.name;
    const bought = shopDetail(
      trader,
      stock,
      buy({ selectedOffer: 0, compareSlot: "ring2" }),
    );
    expect(bought.against).toBe(`${name2} (Common)`);
    expect(bought.compareSlots?.[1]).toMatchObject({
      slot: "ring2",
      selected: true,
    });

    const bag = panelSave(2, 0, [ring1, ring2, owned(3, "copper_ring")], {
      ring1: 1,
      ring2: 2,
    });
    const sold = shopDetail(
      trader,
      bag,
      sell({ selectedUid: 3, compareSlot: "ring2" }),
    );
    expect(sold.against).toBe(`${name2} (Common)`);
    expect(sold.compareSlots?.[1]?.selected).toBe(true);
    expect(sold.rows.at(-1)).toMatchObject({ label: "Gold after sale" });
  });

  it("makes the selected shop slip band follow the chosen compare slot", () => {
    const base = gearFixture();
    const ringBase = base.bases.band!;
    const catalog: GearCatalog = {
      ...base,
      bases: {
        ...base.bases,
        moon_band: { ...ringBase, name: "Moon Band" },
      },
    };
    const ctx: GearPanelContext = { ...trader, catalog };
    const ring1 = owned(1, "band", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const ring2 = owned(2, "moon_band", {
      affixes: [{ id: "of_haste", value: 10 }],
    });
    const stock = panelSave(2, 5000, [ring1, ring2], {
      ring1: 1,
      ring2: 2,
    });
    const offer = {
      kind: "item" as const,
      item: {
        baseId: "band",
        rarity: "common" as const,
        itemLevel: 1,
        affixes: [],
      },
      qty: 1,
    };
    stock.shops.trader = [offer, offer];
    const visible = { visible: new Set([0, 1]) };
    const name1 = resolveItem(catalog, ring1)!.name;
    const name2 = resolveItem(catalog, ring2)!.name;
    const chosen = buy({ selectedOffer: 1, compareSlot: "ring2" });
    const detail = shopDetail(ctx, stock, chosen);
    const cards = shopCards(ctx, stock, chosen, visible);
    // The selected slip names the same slot as its detail card; the other
    // slip keeps its own default target.
    expect(detail.against).toBe(`${name2} (Common)`);
    expect(cards[1]!.band?.lead).toBe(`vs ${name2}`);
    expect(cards[0]!.band?.lead).toBe(`vs ${name1}`);
    // Without the choice the selected slip compares against the first slot.
    const defaults = shopCards(ctx, stock, buy({ selectedOffer: 1 }), visible);
    expect(defaults[1]!.band?.lead).toBe(`vs ${name1}`);
    expect(cards[1]!.band?.changes).not.toEqual(defaults[1]!.band?.changes);
  });

  it("makes the sell slip verdict follow the chosen compare slot", () => {
    const catalog = gearFixture();
    const ctx: GearPanelContext = { ...smith, catalog };
    const ring1 = owned(1, "band", {
      affixes: [
        { id: "vital", value: 4 },
        { id: "of_haste", value: 10 },
      ],
    });
    const ring2 = owned(2, "band");
    const bagRing = owned(3, "band", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const save = panelSave(1, 0, [ring1, ring2, bagRing], {
      ring1: 1,
      ring2: 2,
    });
    const visible = { visible: new Set([3]) };
    // The default target is ring 1, which holds a stronger ring.
    const plain = shopCards(ctx, save, sell({ selectedUid: 3 }), visible);
    expect(plain[0]!.band?.verdict).toEqual({ action: "sell" });
    // Chosen ring 2 holds a weaker one, so the same piece is worth keeping.
    const chosen = shopCards(
      ctx,
      save,
      sell({ selectedUid: 3, compareSlot: "ring2" }),
      visible,
    );
    expect(chosen[0]!.band?.verdict).toEqual({ action: "keep" });
  });

  it("leaves the level belt to the header and the bar to the item", () => {
    const s = panelSave(1, 10);
    // The belt buys the next level and rerolls the stall, so an idle buy tab
    // has nothing for the action bar.
    expect(shopActions(smith, s, buy())).toEqual([]);
    expect(shopHeader(smith, s, buy()).level).toMatchObject({
      level: 0,
      maxLevel: smithMax,
      cost: panelBuildings.blacksmith.costByLevel[0],
      reroll: 0,
      canReroll: false,
    });
    const t = panelSave(1, 10);
    t.buildings.trader = 1;
    expect(shopActions(trader, t, buy())).toEqual([]);
    // Ten gold does not reach a stall's reroll, so its belt chip stays a plate.
    const tLevel = shopHeader(trader, t, buy()).level;
    expect(tLevel).toMatchObject({
      level: 1,
      cost: expect.any(Number),
      reroll: expect.any(Number),
      canReroll: false,
    });
    t.gold = 5000;
    expect(shopHeader(trader, t, buy()).level.canReroll).toBe(true);
    t.buildings.trader = traderMax;
    expect(shopHeader(trader, t, buy()).level).toMatchObject({
      maxLevel: traderMax,
      cost: null,
    });
    expect(shopActions(inventoryPanelCtx, t, buy())).toEqual([]);

    const cards = shopCards(smith, s, buy());
    const cheap = panelSave(1, 5000);
    const a = shopActions(smith, cheap, buy({ selectedOffer: cards[0]!.key }));
    expect(a.map((x) => [x.id, x.enabled])).toEqual([
      ["buy", true],
      ["buyEquip", true],
    ]);
    expect(a[0]!.label).toMatch(/^Buy · \d+g$/);
    expect(
      shopActions(smith, s, buy({ selectedOffer: cards[0]!.key }))[0]!.enabled,
    ).toBe(false);
    const potKey = cards.find(
      (c) => c.name === panelConsumables.items.minor_healing_potion!.name,
    )!.key;
    expect(
      shopActions(smith, cheap, buy({ selectedOffer: potKey }))[1]!.enabled,
    ).toBe(false);

    expect(shopActions(smith, s, sell()).map((x) => x.enabled)).toEqual([
      false,
      false,
      false,
    ]);
    expect(shopActions(smith, s, sell())[2]).toMatchObject({
      id: "sellAll",
      label: "Sell all",
      enabled: false,
    });
    const bag = panelSave(1, 0, [owned(2, "iron_sword")]);
    expect(shopActions(smith, bag, sell({ selectedUid: 2 }))[0]!.label).toMatch(
      /^Sell · \d+g$/,
    );
    // The whole bag's value, whether or not one item is selected.
    expect(shopActions(smith, bag, sell())[2]).toMatchObject({
      id: "sellAll",
      label: expect.stringMatching(/^Sell all · \d+g$/),
      enabled: true,
    });
    // "Sell all" counts only the bag items the active filter shows.
    const mixed = panelSave(1, 0, [
      owned(2, "iron_sword"),
      owned(3, "leather_cap"),
    ]);
    const total = (a: { label: string }) =>
      Number(/(\d+)g/.exec(a.label)?.[1] ?? 0);
    const everything = shopActions(smith, mixed, sell())[2]!;
    const weapons = shopActions(smith, mixed, sell({ filter: "weapons" }))[2]!;
    expect(total(weapons)).toBeGreaterThan(0);
    expect(total(weapons)).toBeLessThan(total(everything));
    expect(
      shopActions(smith, mixed, sell({ filter: "jewellery" }))[2],
    ).toMatchObject({ id: "sellAll", label: "Sell all", enabled: false });
  });

  it("marks the pieces an armed Sell all would take", () => {
    const bag = panelSave(1, 0, [
      owned(2, "iron_sword"),
      owned(3, "leather_cap"),
    ]);
    bag.gear.lockedUids = [3];
    const idle = shopActions(smith, bag, sell({ selectedUid: 2 }));
    expect(idle[2]).toMatchObject({ id: "sellAll", label: /^Sell all · / });
    // A locked piece never sells: Sell greys, the total leaves it out.
    expect(idle[0]!.enabled).toBe(true);
    expect(shopActions(smith, bag, sell({ selectedUid: 3 }))[0]!.enabled).toBe(
      false,
    );
    const armed = shopActions(smith, bag, sell({ sellAllArmed: true }))[2]!;
    expect(armed.label).toMatch(/^Confirm · \d+g$/);
    const cards = shopCards(smith, bag, sell({ sellAllArmed: true }), {
      visible: new Set([2, 3]),
    });
    expect(cards.map((c) => [c.key, c.selected])).toEqual([
      [2, true],
      [3, false],
    ]);
    expect(cards[1]!.flags?.map((f) => f.text)).toContain("Locked");
    expect(cards[1]!.tile.lock).toBe(true);
    // A bag that is all locked has nothing to arm.
    const allLocked = panelSave(1, 0, [owned(2, "iron_sword")]);
    allLocked.gear.lockedUids = [2];
    expect(shopActions(smith, allLocked, sell())[2]).toMatchObject({
      id: "sellAll",
      label: "Sell all",
      enabled: false,
    });
  });

  it("greys Buy when the bag has no room, and says why", () => {
    // The fixture bag holds 12, so 12 free items fill it.
    const items = Array.from({ length: panelLoot.inventoryCapacity }, (_, i) =>
      owned(i + 1, "leather_cap"),
    );
    const full = panelSave(1, 5000, items);
    const cards = shopCards(smith, full, buy());
    const item = cards.find((c) => c.price !== "—" && c.name);
    expect(item).toBeDefined();
    const actions = shopActions(smith, full, buy({ selectedOffer: item!.key }));
    expect(actions[0]).toMatchObject({ id: "buy", enabled: false });
    // The line is about the chosen item, so it waits for one to be picked.
    expect(shopFootnote(smith, full, buy()).text).toBe("");
    expect(
      shopFootnote(smith, full, buy({ selectedOffer: item!.key })).text,
    ).toBe("Bag is full — sell something first");
    // Locked pieces hold a cell they cannot be sold out of: the line counts them.
    const held = { ...full, gear: { ...full.gear, lockedUids: [1, 2] } };
    expect(
      shopFootnote(smith, held, buy({ selectedOffer: item!.key })).text,
    ).toBe("Bag is full — sell something first (2 locked)");
    // A potion still stacks in the satchel, so Buy stays live for it.
    const pot = cards.find((c) => c.band?.lead?.includes("in your bag"));
    if (pot) {
      expect(
        shopActions(smith, full, buy({ selectedOffer: pot.key }))[0]?.enabled,
      ).toBe(true);
    }
    // With room again, the same card is payable.
    const roomy = panelSave(1, 5000, [owned(1, "leather_cap")]);
    expect(
      shopActions(smith, roomy, buy({ selectedOffer: item!.key }))[0]!.enabled,
    ).toBe(true);
    expect(shopFootnote(smith, roomy, buy()).text).toBe("");
  });

  it("treats shop offers as affordable when debug infinite gold is on", () => {
    const broke = panelSave(1, 1);
    const ctx = withInfiniteGold(smith);
    const cards = shopCards(ctx, broke, buy());
    const dear = cards.find((c) => Number.parseInt(c.price, 10) > 1);
    expect(dear).toBeDefined();
    expect(dear!.priceColor).toBe(DG_THEME.accentGoldBright);
    const actions = shopActions(ctx, broke, buy({ selectedOffer: dear!.key }));
    expect(actions[0]!.enabled).toBe(true);
  });

  it("shows the status or a hint under the bar", () => {
    // The mockup ends on the action bar: the buy tab has no helper sentence.
    expect(shopFootnote(smith, panelSave(1), buy()).text).toBe("");
    // The Sell tab spends the line on the money side of the whole bag: what it
    // holds and what it is worth at the shop's sell-back rate.
    const bag = panelSave(1, 0, [owned(2, "iron_sword")]);
    expect(shopFootnote(smith, bag, sell()).text).toMatch(
      /^1 item · worth \d+g$/,
    );
    expect(shopFootnote(smith, panelSave(1, 0), sell()).text).toBe(
      "0 items · worth 0g",
    );
    expect(shopFootnote(smith, bag, buy({ status: "Bought X" }))).toEqual({
      text: "Bought X",
      color: DG_THEME.accentGoldBright,
    });
  });

  it("names what a stall asks for out of the bag in the purse line", () => {
    const s = panelSave(
      2,
      0,
      [owned(1, "steel_sword"), owned(2, "rusty_sword")],
      { meleeWeapon: 1 },
    );
    s.shops.requests = [{ kind: "base", baseId: "rusty_sword" }];
    // The worn sword is not in the bag; the rusty one is worth 10g here, and
    // the request pays 140% of its 25g value for it.
    expect(shopFootnote(trader, s, sell()).text).toBe(
      "1 item · worth 10g · 1 request · 35g",
    );
    // A smith posts no requests, so its line never names one.
    expect(shopFootnote(smith, s, sell()).text).not.toMatch(/request/);
  });

  it("tells each bag slip to keep or sell", () => {
    // The iron sword hits harder than the worn rusty one: keep it.
    const worn = panelSave(1, 0, [owned(2, "iron_sword")], {
      meleeWeapon: 1,
    });
    worn.gear.items.unshift(owned(1, "rusty_sword"));
    const visible = { visible: new Set([2]) };
    const cards = shopCards(smith, worn, sell({ selectedUid: 2 }), visible);
    const keep = cards[0]!.band!.verdict!;
    expect(keep).toEqual({ action: "keep" });
    // The stock cards keep their compare band: only a sale gets a verdict.
    const stock = shopCards(smith, worn, buy());
    const shown = shopCards(smith, worn, buy(), {
      visible: new Set(stock.map((c) => c.key)),
    });
    expect(shown.some((c) => c.band?.verdict)).toBe(false);

    // The rusty sword is worse than the worn steel one: sell it.
    const worse = panelSave(1, 0, [owned(2, "rusty_sword")], {
      meleeWeapon: 1,
    });
    worse.gear.items.unshift(owned(1, "steel_sword"));
    expect(shopCards(smith, worse, sell(), visible)[0]!.band!.verdict).toEqual({
      action: "sell",
    });

    // An empty slot takes the piece.
    const empty = panelSave(1, 0, [owned(2, "leather_cap")]);
    expect(shopCards(smith, empty, sell(), visible)[0]!.band!.verdict).toEqual({
      action: "keep",
    });

    // A unique is kept whatever its roll says.
    const unique = panelSave(
      1,
      0,
      [
        owned(1, "steel_sword"),
        owned(2, "steel_sword", { uniqueId: "emberbrand" }),
      ],
      { meleeWeapon: 1 },
    );
    expect(
      shopCards(smith, unique, sell(), { visible: new Set([2]) })[0]!.band!
        .verdict,
    ).toEqual({ action: "keep" });

    // The piece that would finish a family keeps a slot the worn piece has.
    const family = {
      ...panelCatalog,
      affixes: {
        ...panelCatalog.affixes,
        vital: { ...panelCatalog.affixes.vital!, family: "light" },
      },
      families: {
        light: { id: "light", label: "Light", bonuses: [{ pieces: 2 }] },
      },
    };
    const wornCap = owned(1, "leather_cap", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const bagCap = owned(2, "leather_cap", {
      affixes: [{ id: "vital", value: 4 }],
    });
    const cap = resolveItem(family, bagCap)!;
    const light = panelSave(1, 0, [wornCap, bagCap], { helm: 1 });
    expect(
      sellVerdict({ catalog: family, loot: panelLoot }, light, cap, 2, {
        title: "",
        against: "Leather Cap (Common)",
        againstColor: panelCatalog.rarities.common.color,
        rows: [],
      }),
    ).toEqual({ action: "keep" });

    // The trader's request beats the worn piece, so the slip says to sell it.
    const asked = panelSave(2, 0, [owned(2, "rusty_sword")], {
      meleeWeapon: 1,
    });
    asked.gear.items.unshift(owned(1, "steel_sword"));
    asked.shops.requests = [{ kind: "base", baseId: "rusty_sword" }];
    expect(shopCards(trader, asked, sell(), visible)[0]!.band!.verdict).toEqual(
      { action: "sell" },
    );
  });

  it("sells a spare copy of a unique", () => {
    // Two copies of the same unique, one worn: the spare is safe to sell.
    const spare = panelSave(
      1,
      0,
      [
        owned(1, "steel_sword", { uniqueId: "emberbrand" }),
        owned(2, "steel_sword", { uniqueId: "emberbrand" }),
      ],
      { meleeWeapon: 1 },
    );
    expect(
      shopCards(smith, spare, sell(), { visible: new Set([2]) })[0]!.band!
        .verdict,
    ).toEqual({ action: "sell" });
  });

  it("puts a gained unique effect on the shop band before any stat", () => {
    const auraCatalog: GearCatalog = {
      ...panelCatalog,
      uniques: {
        ...panelCatalog.uniques,
        emberbrand: {
          ...panelCatalog.uniques.emberbrand!,
          mechanics: [{ kind: "thorns", flat: 4 }],
        },
      },
    };
    const auraCtx: GearPanelContext = {
      ...shopPanelCtx("trader", true),
      catalog: auraCatalog,
    };
    // A worn plain blade gives the swap something to compare against: an empty
    // slot gains every effect anyway, and the card's own line already says so.
    const s = panelSave(1, 5000, [owned(7, "steel_sword")], {
      meleeWeapon: 7,
    });
    s.shops.trader = [
      {
        kind: "item",
        item: createUniqueItem(auraCatalog, "emberbrand"),
        qty: 1,
      },
    ];
    const band = shopCards(auraCtx, s, buy(), { visible: new Set([0]) })[0]!
      .band!;
    expect(band.lead).toBe("vs Steel Sword");
    expect(band.changes[0]).toEqual({
      text: "Gains Unique · 4 dmg back",
      better: true,
    });
  });
});
