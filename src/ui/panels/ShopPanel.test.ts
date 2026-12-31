import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  inventoryPanelCtx,
  owned,
  panelBuildings,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { openPanel } from "../../test/panelHarness";
import { ShopPanel } from "./ShopPanel";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";

function open(
  id: "blacksmith" | "trader",
  save = panelSave(1, 5000),
  textures?: string[],
) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx(id, true)),
    textures,
  );
}

describe("ShopPanel", () => {
  // A reopened panel keeps the tab's chip and order, so each case starts on
  // the defaults rather than on the last case's chip.
  beforeEach(resetGearPanelMemory);
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
  });

  it("needs a shop context", () => {
    expect(() =>
      openPanel(
        panelSave(),
        (scene, get, change, dismiss) =>
          new ShopPanel(scene, get, change, dismiss, inventoryPanelCtx),
      ),
    ).toThrow(/shop context/);
  });

  it("opens the blacksmith on the Buy tab with cards, chips and locked stock", () => {
    const h = open("blacksmith");
    const ids = h.ids();
    expect(ids).toEqual(
      expect.arrayContaining([
        "shop-close",
        "shop-tab-buy",
        "shop-tab-sell",
        "shop-sort",
        "shop-chip-all",
        "shop-chip-weapons",
        "shop-card-0",
        "shop-level-upgrade",
      ]),
    );
    expect(ids).not.toContain("shop-buy");
    const t = h.texts().join("\n");
    expect(t).not.toMatch(/FORGE STOCK/);
    expect(t).toContain("Slot");
    expect(t).toMatch(/Unlocks night \d+/);
    expect(t).not.toMatch(/More stock at night/);
    expect(t).toContain(
      `UPGRADE · ${panelBuildings.blacksmith.costByLevel[0]}g`,
    );
  });

  it("keeps every chip in its own slot when the filter changes", () => {
    const h = open("trader");
    const row = () =>
      ["all", "weapons", "armour", "jewellery", "consumables"].map(
        (id) => h.panel.e2eTapTargets()[`shop-chip-${id}`]?.x,
      );
    // All five are drawn, so the row has the same slots on every open.
    expect(row().every((x) => x !== undefined)).toBe(true);
    const before = row();
    h.tap("shop-chip-armour");
    // The lit chip goes bold; its width was measured that way, so nothing moves.
    expect(row()).toEqual(before);
  });

  const emberbrand = {
    kind: "item" as const,
    qty: 1,
    item: {
      baseId: "steel_sword",
      rarity: "legendary" as const,
      itemLevel: 8,
      uniqueId: "emberbrand",
      affixes: [],
    },
  };
  const cardIds = (h: ReturnType<typeof open>) =>
    h.ids().filter((id) => id.startsWith("shop-card-"));

  it("lists one copy of a unique the stock rolled twice", () => {
    // Each stock slot rolls on its own, so a day's stock can hold one unique
    // twice. The slip is the piece, not the roll: the day shows it once.
    const s = panelSave(1, 5000);
    s.shops.trader = [emberbrand, { ...emberbrand }];
    const h = open("trader", s);
    expect(cardIds(h)).toEqual(["shop-card-0"]);
    expect(h.texts().filter((t) => t === "Unique")).toHaveLength(1);
    h.panel.destroy();
  });

  it("hides a unique the player already has", () => {
    // A unique is one of a kind: its copy in the bag, or the one worn, is the
    // reason the shop has none of it to sell.
    const inBag = panelSave(1, 5000, [
      owned(1, "steel_sword", {
        rarity: "legendary",
        itemLevel: 8,
        uniqueId: "emberbrand",
      }),
    ]);
    inBag.shops.trader = [emberbrand];
    const bag = open("trader", inBag);
    expect(cardIds(bag)).toEqual([]);
    expect(bag.texts()).not.toContain("Unique");
    bag.panel.destroy();

    const worn = panelSave(1, 5000, inBag.gear.items, { meleeWeapon: 1 });
    worn.shops.trader = [emberbrand];
    const h = open("trader", worn);
    expect(cardIds(h)).toEqual([]);
    expect(h.texts()).not.toContain("Unique");
    h.panel.destroy();
  });

  it("shows a codex toast when a purchase records a new unique", () => {
    const s = panelSave(1, 5000);
    s.shops.trader = [emberbrand];
    const h = open("trader", s);
    h.tap("shop-card-0");
    h.tap("shop-buy");
    expect(h.save().discoveredUniques.emberbrand).toBe(1);
    expect(h.texts()).toContain("New codex entry: Emberbrand");
    h.panel.destroy();
  });

  it("keeps the rest of the stock beside a hidden unique", () => {
    // Hiding a repeated unique leaves its neighbours on the grid.
    const s = panelSave(1, 5000);
    s.shops.trader = [
      emberbrand,
      {
        kind: "item",
        qty: 1,
        item: {
          baseId: "iron_sword",
          rarity: "common" as const,
          itemLevel: 4,
          affixes: [],
        },
      },
      { ...emberbrand },
    ];
    const h = open("trader", s);
    expect(cardIds(h)).toEqual(["shop-card-0", "shop-card-1"]);
    expect(h.texts()).toContain("Iron Sword");
    expect(h.texts().filter((t) => t === "Unique")).toHaveLength(1);
    h.panel.destroy();
  });

  it("keeps the row and says sold out in a category with no stock", () => {
    // Stock with nothing in the jewellery category: that chip lists nothing.
    const s = panelSave(2, 5000);
    s.buildings.trader = 1;
    s.shops.trader = [
      { kind: "consumable", id: "fire_bomb", qty: 2 },
      { kind: "consumable", id: "minor_healing_potion", qty: 1 },
    ];
    const h = open("trader", s);
    const row = () =>
      ["all", "weapons", "armour", "jewellery", "consumables"].map((id) => {
        const t = h.panel.e2eTapTargets()[`shop-chip-${id}`];
        return t ? { x: t.x, y: t.y } : null;
      });
    // Every category is a slot, stocked or not, from the first open.
    expect(row().every((t) => t !== null)).toBe(true);
    const before = row();
    h.tap("shop-chip-jewellery");
    expect(h.texts().join("\n")).toMatch(
      /Sold out — new stock after the next night/,
    );
    // The empty list keeps the row where it was: no chip moved or vanished.
    expect(row()).toEqual(before);
    expect(h.ids().filter((id) => id.startsWith("shop-card-"))).toEqual([]);
    // Picking a category that has stock lists it again in the same slots.
    h.tap("shop-chip-consumables");
    expect(row()).toEqual(before);
    expect(h.ids()).toContain("shop-card-0");
  });

  it("buys, buys & equips, filters, sorts and sells", () => {
    const h = open("blacksmith");
    h.tap("shop-card-0");
    expect(h.ids()).toEqual(
      expect.arrayContaining(["shop-buy", "shop-buyEquip"]),
    );
    h.tap("shop-buy");
    expect(h.save().gear.items).toHaveLength(1);
    h.tap("shop-buyEquip");
    const s = h.save();
    expect(s.gear.items).toHaveLength(2);
    expect(Object.values(s.gear.equipped)).toHaveLength(1);
    h.tap("shop-card-0"); // deselect
    expect(h.ids()).not.toContain("shop-buy");
    h.tap("shop-chip-armour");
    expect(h.texts().join("\n")).not.toMatch(/Sword/);
    h.tap("shop-chip-all");
    h.tap("shop-sort");
    expect(h.texts()).toContain("Rarity");
    h.tap("shop-tab-sell");
    expect(h.ids()).toContain("shop-card-0");
    expect(h.texts().join("\n")).not.toMatch(/YOUR BAG/);
    h.tap("shop-card-0");
    h.tap("shop-sell");
    expect(h.save().gear.items).toHaveLength(1);
    expect(h.texts().join("\n")).toMatch(/Bag is empty/);
    h.tap("shop-tab-buy");
    // The level belt in the header opens the upgrade sheet; the bar has no
    // upgrade left of its own.
    expect(h.ids()).not.toContain("shop-upgrade");
    h.tap("shop-level-upgrade");
    expect(h.save().buildings.blacksmith ?? 0).toBe(0);
    h.tap("shop-upgrade-confirm");
    expect(h.save().buildings.blacksmith).toBe(1);
    // The sheet owns the taps while it is up: close it before the panel's own.
    h.tap("shop-upgrade-done");
    h.tap("shop-close");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("compares and buys a ring into the other ring slot", () => {
    const save = panelSave(
      1,
      5000,
      [
        owned(1, "copper_ring", {
          affixes: [{ id: "vital", value: 4 }],
        }),
        owned(2, "copper_ring"),
      ],
      { ring1: 1, ring2: 2 },
    );
    save.shops.trader = [
      {
        kind: "item",
        item: {
          baseId: "copper_ring",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
        },
        qty: null,
      },
    ];
    const h = open("trader", save);
    h.tap("shop-card-0");
    const chips = h.scene
      .made("rectangle")
      .filter((r) => r.args[2] === 68 && r.args[3] === 20);
    expect(chips).toHaveLength(2);
    // The slip band follows the chosen slot too: before the swap it differs
    // from ring 1, after it the band and the detail card both say no change.
    const noChange = () =>
      h.texts().filter((t) => t === "No stat change").length;
    expect(noChange()).toBe(0);
    chips[1]!.emit("pointerup");
    expect(noChange()).toBe(2);
    h.tap("shop-buyEquip");
    expect(h.save().gear.equipped).toEqual({ ring1: 1, ring2: 500 });
  });

  it("opens the selected item's info card from the detail box", () => {
    const h = open("blacksmith");
    h.tap("shop-card-0");
    h.tap("shop-item-info");
    const cards = h.scene
      .made("container")
      .filter((c) => Number(c.last("setDepth")?.[0]) === 560);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.last("setVisible")).toEqual([true]);
    h.panel.destroy();
  });

  it("equips straight from the sell tab and pages a full bag", () => {
    const items = Array.from({ length: 14 }, (_, i) =>
      owned(i + 1, "leather_cap"),
    );
    const h = open("blacksmith", panelSave(1, 0, items));
    h.tap("shop-tab-sell");
    expect(h.ids()).toContain("shop-next");
    expect(h.texts().join("\n")).not.toMatch(/\b1\/2\b/);
    h.tap("shop-next");
    expect(h.ids()).not.toContain("shop-next");
    h.tap("shop-prev");
    h.tap("shop-card-0");
    h.tap("shop-equip");
    expect(h.save().gear.equipped.helm).toBeDefined();
    // "Sell all" empties the bag but keeps the worn cap.
    expect(h.ids()).toContain("shop-sellAll");
    // The first press marks the pieces and asks; the second sells them.
    h.tap("shop-sellAll");
    expect(h.save().gear.items).toHaveLength(14);
    expect(h.texts().join("\n")).toMatch(/Confirm · \d+g/);
    h.tap("shop-sellAll");
    expect(h.save().gear.items).toHaveLength(1);
    expect(h.texts().join("\n")).not.toMatch(/Sold 13 items for \d+g/);
  });

  it("sells only the filtered bag items from the sell tab", () => {
    const h = open(
      "blacksmith",
      panelSave(1, 0, [owned(1, "iron_sword"), owned(2, "leather_cap")]),
    );
    h.tap("shop-tab-sell");
    h.tap("shop-chip-armour");
    expect(h.ids()).toContain("shop-sellAll");
    h.tap("shop-sellAll");
    h.tap("shop-sellAll");
    // The sword stays: the "armour" chip was active.
    expect(h.save().gear.items.map((i) => i.baseId)).toEqual(["iron_sword"]);
    expect(h.texts().join("\n")).not.toMatch(/Sold 1 item for \d+g/);
  });

  it("locks a held bag slip on the Sell tab", () => {
    const h = open(
      "blacksmith",
      panelSave(1, 0, [owned(1, "leather_cap"), owned(2, "iron_sword")]),
    );
    h.tap("shop-tab-sell");
    // The first slip is the sword: a weapon sorts before a cap.
    h.hold("shop-card-0");
    expect(h.save().gear.lockedUids).toEqual([2]);
    // The hold does not select, so the bar has no Sell for it.
    expect(h.ids()).not.toContain("shop-sell");
    h.hold("shop-card-0");
    expect(h.save().gear.lockedUids).toEqual([]);
  });

  it("drops the Sell all confirm when the shop closes", () => {
    const h = open(
      "blacksmith",
      panelSave(1, 0, [owned(1, "iron_sword"), owned(2, "leather_cap")]),
    );
    h.tap("shop-tab-sell");
    h.tap("shop-sellAll");
    expect(h.texts().join("\n")).toMatch(/Confirm · \d+g/);
    // A confirm must not outlive the visit: reopening needs both presses.
    h.panel.close();
    h.panel.reopen();
    expect(h.texts().join("\n")).toMatch(/Sell all/);
    h.tap("shop-sellAll");
    expect(h.save().gear.items).toHaveLength(2);
    h.tap("shop-sellAll");
    expect(h.save().gear.items).toHaveLength(0);
  });

  it("starts each tab on the whole list, not the other tab's chip", () => {
    const h = open(
      "blacksmith",
      panelSave(1, 0, [owned(1, "iron_sword"), owned(2, "leather_cap")]),
    );
    // A Buy chip narrows the stock, not the bag: the Sell badge stays whole.
    h.tap("shop-chip-armour");
    expect(h.texts().join("\n")).not.toMatch(/Sword/);
    expect(h.texts().join("\n")).not.toMatch(/in bag/);
    expect(h.texts()).toContain("2");
    // Opening Sell starts on All, so both bag items are listed again.
    h.tap("shop-tab-sell");
    expect(h.texts().join("\n")).toMatch(/Iron Sword/);
    expect(h.texts().join("\n")).toMatch(/Leather Cap/);
    expect(h.texts().join("\n")).not.toMatch(/in bag/);
    expect(h.texts()).toContain("2");
    // A Sell chip then narrows the badge with the list, as before.
    h.tap("shop-chip-armour");
    expect(h.texts().join("\n")).not.toMatch(/Sword/);
    expect(h.texts().join("\n")).not.toMatch(/in bag/);
    expect(h.texts()).toContain("1");
  });

  it("runs the trader with reroll and sold-out stock, without icon textures", () => {
    const s = panelSave(2, 5000);
    s.buildings.trader = 1;
    s.shops.trader = [{ kind: "consumable", id: "fire_bomb", qty: 1 }];
    const h = open("trader", s, []);
    expect(h.texts().join("\n")).not.toMatch(/TODAY'S STOCK/);
    // The stall's reroll lives in the header's level belt now.
    expect(h.ids()).toContain("shop-level-reroll");
    h.tap("shop-card-0");
    h.tap("shop-buy");
    expect(h.save().consumables.fire_bomb).toBe(1);
    expect(h.texts().join("\n")).toMatch(/Sold out/);
    h.tap("shop-level-reroll");
    expect(h.onChange).toHaveBeenCalled();
    const empty = panelSave(2, 0);
    empty.shops.trader = [];
    expect(open("trader", empty).texts().join("\n")).toMatch(
      /Sold out — new stock after the next night/,
    );
  });

  it("sells to trader requests on the Wants tab", () => {
    const s = panelSave(2, 0, [owned(1, "rusty_sword")]);
    s.shops.trader = [];
    s.shops.requests = [
      { kind: "base", baseId: "rusty_sword" },
      { kind: "type", itemType: "ring", minRarity: "magic" },
    ];
    const h = open("trader", s);
    expect(h.ids()).toContain("shop-tab-wants");
    h.tap("shop-tab-wants");
    const t = h.texts().join("\n");
    expect(t).not.toMatch(/TRADER WANTS/i);
    expect(t).not.toMatch(/Requests pay \d+%/);
    expect(h.ids()).not.toContain("shop-chip-all");
    expect(h.ids()).not.toContain("shop-sort");
    expect(h.texts()).not.toContain("Slot");
    expect(h.ids()).not.toContain("shop-fill");
    h.tap("shop-card-1"); // no ring in the bag: Sell stays disabled
    expect(h.ids()).not.toContain("shop-fill");
    expect(h.texts().join("\n")).not.toMatch(/Nothing in your bag matches/);
    expect(h.texts().join("\n")).toMatch(/No match in your bag/);
    h.tap("shop-card-0");
    h.tap("shop-fill");
    expect(h.save().gold).toBeGreaterThan(0);
    expect(h.save().gear.items).toHaveLength(0);
    expect(h.save().shops.requests).toHaveLength(1);
    const none = panelSave(2, 0);
    none.shops.trader = [];
    none.shops.requests = [];
    const e = open("trader", none);
    e.tap("shop-tab-wants");
    expect(e.texts().join("\n")).toMatch(/No requests left/);
    expect(open("blacksmith").ids()).not.toContain("shop-tab-wants");
  });

  it("draws a request on the shop's own slip, band and all", () => {
    const s = panelSave(2, 0, [owned(1, "rusty_sword")]);
    s.shops.trader = [];
    s.shops.requests = [
      { kind: "base", baseId: "rusty_sword" },
      { kind: "type", itemType: "ring", minRarity: "rare" },
    ];
    const h = open("trader", s);
    h.tap("shop-tab-wants");
    const t = h.texts().join("\n");
    // The request's own tag and the match count sit in the tag row the stock
    // slips use, and the band names what the payout is measured against.
    expect(t).toContain("Any rarity");
    expect(t).toContain("1 in bag");
    expect(t).toContain("selling it");
    // A request with nothing to sell says so in the band, not with an empty
    // strip: the slip looks the same in both states.
    expect(t).toContain("No match");
    expect(t).not.toMatch(/Nothing in your bag matches/);
  });

  it("puts a verdict in each bag slip's band and prices the bag", () => {
    const h = open("blacksmith", panelSave(1, 0, [owned(2, "leather_cap")]));
    h.tap("shop-tab-sell");
    const t = h.texts().join("\n");
    // An empty helm slot takes the cap: a sale is the tab's one question, so
    // the slip answers it with the single word.
    expect(t).toContain("KEEP");
    expect(t).not.toContain("fills your empty helm");
    expect(t).not.toMatch(/worth \d+g/);
    h.tap("shop-tab-buy");
    expect(h.texts().join("\n")).not.toContain("KEEP");
  });

  it("tells a slip to sell when the worn piece is worth more overall", () => {
    const h = open(
      "blacksmith",
      panelSave(1, 0, [owned(1, "steel_sword"), owned(2, "rusty_sword")], {
        meleeWeapon: 1,
      }),
    );
    h.tap("shop-tab-sell");
    const t = h.texts().join("\n");
    // The worn steel sword is worth more overall, so the band lets the rusty
    // one go with no percent or explanation.
    expect(t).toContain("SELL");
    expect(t).not.toMatch(/overall/);
  });

  it("opens without building the detail card's slots", () => {
    const stocked = panelSave(2, 5000);
    stocked.shops.trader = [{ kind: "consumable", id: "fire_bomb", qty: 1 }];
    const h = open("trader", stocked);
    const texts = h.texts().join("\n");
    expect(texts).not.toContain("Tap a card to see its stats and compare.");
    expect(texts).not.toContain("Stock changes after every night.");
    const atOpen = h.scene.made("text").length;
    h.tap("shop-card-0");
    // Selecting builds the lines, pills, compare rows and info paragraph.
    expect(h.scene.made("text").length).toBeGreaterThan(atOpen + 30);
    expect(h.texts().join("\n")).not.toContain(
      "Tap a card to see its stats and compare.",
    );
  });

  it("keeps the built panel between opens and refreshes it on reopen", () => {
    const h = open("trader");
    const built = h.scene.created.length;
    h.tap("shop-close");
    expect(h.panel.isOpen).toBe(false);
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    expect(h.ids()).not.toContain("shop-close");

    // A restock / spend while the panel was closed is picked up by the refresh.
    h.onChange({ ...h.save(), gold: 4321 });
    h.panel.reopen();
    expect(h.panel.isOpen).toBe(true);
    expect(h.scene.created.length).toBe(built);
    expect(h.texts()).toContain("4321g");
    expect(h.ids()).toContain("shop-close");
  });

  it("reopens a cached panel without re-rendering unchanged labels", () => {
    /** Colour / weight / glow writes: each one re-renders a text canvas. */
    const styleWrites = (h: ReturnType<typeof open>) =>
      h.scene.created.reduce(
        (n, o) =>
          o.kind === "text"
            ? n +
              o.callsTo("setColor").length +
              o.callsTo("setFontStyle").length +
              o.callsTo("setShadow").length
            : n,
        0,
      );
    const stocked = panelSave(2, 5000);
    stocked.shops.trader = [
      { kind: "consumable", id: "fire_bomb", qty: 2 },
      { kind: "consumable", id: "health_potion", qty: 3 },
      { kind: "consumable", id: "smoke_bomb", qty: 1 },
    ];
    const h = open("trader", stocked);
    const atOpen = styleWrites(h);
    expect(atOpen).toBeGreaterThan(0);
    h.tap("shop-close");
    h.panel.reopen();
    // Same save and stock: every label already shows what the refresh wants.
    expect(styleWrites(h)).toBe(atOpen);

    // A real change still repaints (1 gold greys every price).
    h.onChange({ ...h.save(), gold: 1 });
    h.tap("shop-close");
    h.panel.reopen();
    expect(styleWrites(h)).toBeGreaterThan(atOpen);
  });

  it("shows the level belt, its price and a stall's reroll", () => {
    const h = open("blacksmith");
    const t = h.texts().join("\n");
    expect(t).toMatch(/LV 0 \/ \d+/);
    expect(t).toContain(
      `UPGRADE · ${panelBuildings.blacksmith.costByLevel[0]}g`,
    );
    expect(h.ids()).not.toContain("shop-level-reroll");

    const unstocked = panelSave(1, 5000);
    unstocked.flags = ["blacksmith_masterwork_reroll"];
    expect(open("blacksmith", unstocked).ids()).not.toContain(
      "shop-level-reroll",
    );

    const rushed = panelSave(1, 5000);
    rushed.flags = ["blacksmith_masterwork_reroll"];
    rushed.buildings.blacksmith = 1;
    const rushPanel = open("blacksmith", rushed);
    expect(rushPanel.ids()).toContain("shop-level-reroll");
    expect(rushPanel.texts().join("\n")).toContain("REROLL · free");
    rushPanel.tap("shop-level-reroll");
    expect(rushPanel.save().flags).not.toContain(
      "blacksmith_masterwork_reroll",
    );

    const capped = panelSave(1, 5000);
    capped.buildings.blacksmith = panelBuildings.blacksmith.maxLevel;
    expect(open("blacksmith", capped).texts().join("\n")).toMatch(/MAX LEVEL/);

    const stall = panelSave(1, 5000);
    stall.buildings.trader = 1;
    const trader = open("trader", stall);
    expect(trader.ids()).toContain("shop-level-reroll");
    expect(trader.texts().join("\n")).toMatch(/REROLL · \d+g/);

    // Without the gold the chip drops back to a plain plate, but stays tappable
    // so the refusal can still be shown.
    const broke = panelSave(1, 0);
    broke.buildings.trader = 1;
    const poor = open("trader", broke);
    expect(poor.ids()).toContain("shop-level-reroll");
    poor.tap("shop-level-reroll");
    expect(poor.save().gold).toBe(0);
  });

  it("quotes the next level and buys it from the upgrade sheet", () => {
    const h = open("blacksmith", panelSave(1, 5000));
    const gold = h.save().gold;
    h.tap("shop-level-upgrade");
    // Tapping the belt alone buys nothing now.
    expect(h.save().buildings.blacksmith ?? 0).toBe(0);
    const t = h.texts().join("\n");
    expect(t).toContain("Test Forge · Level 0 of 3");
    expect(t).toContain("Buy prices");
    expect(t).toContain("list price");
    expect(t).toContain("10% off");
    expect(t).toContain("Masterwork stock");
    expect(t).toContain("Rarest masterwork");
    expect(t).toContain(
      `UPGRADE · ${panelBuildings.blacksmith.costByLevel[0]}g`,
    );
    expect(h.ids()).toEqual(
      expect.arrayContaining(["shop-upgrade-confirm", "shop-upgrade-close"]),
    );
    h.tap("shop-upgrade-confirm");
    expect(h.save().buildings.blacksmith).toBe(1);
    expect(h.save().gold).toBe(
      gold - panelBuildings.blacksmith.costByLevel[0]!,
    );
    // The sheet keeps the level it bought on screen — what it changed, what it
    // cost and the smith's line about it — so it offers only the way back.
    const bought = h.texts().join("\n");
    expect(bought).toContain("Test Forge · Level 1 of 3");
    expect(bought).not.toContain("PAID");
    expect(bought).toContain("Try not to break the good one.");
    expect(h.ids()).not.toContain("shop-upgrade-confirm");
    expect(h.ids()).toContain("shop-upgrade-done");
    h.tap("shop-upgrade-done");
    // Back on the grid, the belt reads the new rank.
    expect(h.texts().join("\n")).toMatch(/LV 1 \/ 3/);
    h.tap("shop-close");
  });

  it("shows every benefit in force at the top level", () => {
    const capped = panelSave(1, 5000);
    capped.buildings.blacksmith = panelBuildings.blacksmith.maxLevel;
    const h = open("blacksmith", capped);
    h.tap("shop-level-upgrade");
    const t = h.texts().join("\n");
    expect(t).toContain("Test Forge · Level 3 of 3");
    expect(t).toContain("MAX LEVEL");
    expect(t).toContain("20% off");
    // Nothing left to buy, so the sheet offers only the way out.
    expect(h.ids()).not.toContain("shop-upgrade-confirm");
    h.tap("shop-upgrade-close");
    expect(h.ids()).not.toContain("shop-upgrade-close");
    expect(h.save().buildings.blacksmith).toBe(
      panelBuildings.blacksmith.maxLevel,
    );
  });

  it("roasts a short purse", () => {
    const h = open("blacksmith", panelSave(1, 0));
    h.tap("shop-level-upgrade");
    const t = h.texts().join("\n");
    expect(t).toContain(
      `Short ${panelBuildings.blacksmith.costByLevel[0]}g. The forge doesn't run a tab.`,
    );
    expect(t).not.toContain("PAID");
  });

  it("leaves the confirm disabled while the purse is short", () => {
    const h = open("blacksmith", panelSave(1, 0));
    h.tap("shop-level-upgrade");
    expect(h.texts().join("\n")).toContain(
      `UPGRADE · ${panelBuildings.blacksmith.costByLevel[0]}g`,
    );
    expect(h.ids()).not.toContain("shop-upgrade-confirm");
    expect(h.save().buildings.blacksmith ?? 0).toBe(0);
  });

  it("takes a second close and a second reopen as no-ops", () => {
    const h = open("trader");
    // Already open: reopening has nothing to resume.
    h.panel.reopen();
    h.tap("shop-level-upgrade");
    expect(h.ids()).toContain("shop-upgrade-confirm");
    // The sheet holds the panel's input, so leave through the sheet first.
    h.tap("shop-upgrade-close");
    h.tap("shop-close");
    // The overlay closed itself on the tap; closing again must not dismiss twice.
    h.panel.close();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    h.panel.reopen();
    expect(h.ids()).toContain("shop-chip-all");
    // A reopened panel starts with the sheet shut.
    expect(h.ids()).not.toContain("shop-upgrade-confirm");
  });

  it("re-fits once the title font loads, and not after a teardown", async () => {
    // The shop re-measures its titles when the web font arrives on a cold cache.
    const { settle } = stubFontLoading({ canvas: true });
    const refresh = vi.spyOn(
      ShopPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );

    const live = open("blacksmith");
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const atOpen = refresh.mock.calls.length;
    expect(await settle()).toBeGreaterThan(1);
    // The face arrived: the titles are measured again, not skipped by the key.
    expect(refresh.mock.calls.length).toBe(atOpen + 1);
    live.panel.destroy();

    // A panel gone before the font lands must not refresh itself again.
    const late = open("blacksmith");
    for (const t of late.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    late.panel.destroy();
    const beforeLate = refresh.mock.calls.length;
    await settle();
    expect(refresh.mock.calls.length).toBe(beforeLate);
  });

  it("keeps a forge filter's locked slips clear of the sold-out note", () => {
    const s = panelSave(1, 5000);
    s.shops.blacksmith = [];
    const h = open("blacksmith", s);
    h.tap("shop-chip-jewellery");
    const t = h.texts().join("\n");
    expect(t).toMatch(/Unlocks night 4/);
    expect(t).not.toMatch(/Sold out/);
    h.tap("shop-chip-all");
    h.tap("shop-chip-jewellery");
    expect(h.texts().join("\n")).not.toMatch(/Sold out/);
    h.panel.destroy();
  });

  it("names the next forge unlock when stock fills the page", () => {
    const s = panelSave(3, 5000);
    s.buildings.blacksmith = 1;
    const offer = {
      kind: "item" as const,
      qty: 1,
      item: {
        baseId: "rusty_sword",
        rarity: "common" as const,
        itemLevel: 1,
        affixes: [],
      },
    };
    s.shops.blacksmith = [offer, { ...offer, item: { ...offer.item } }];
    const h = open("blacksmith", s);
    expect(h.ids()).toContain("shop-card-7");
    expect(h.texts().join("\n")).not.toMatch(/Unlocks night/);
    expect(h.texts().join("\n")).toMatch(/More stock at night 4/);
    h.tap("shop-tab-sell");
    expect(h.texts().join("\n")).not.toMatch(/More stock at night/);
    h.panel.destroy();

    const done = panelSave(99, 5000);
    done.shops.blacksmith = [];
    const late = open("blacksmith", done);
    expect(late.texts().join("\n")).not.toMatch(/More stock at night/);
    late.panel.destroy();

    const squeezed = openPanel(
      s,
      (scene, get, change, dismiss) =>
        new ShopPanel(scene, get, change, dismiss, {
          ...shopPanelCtx("blacksmith", true),
          shopBandTop: 500,
        }),
      ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    );
    expect(squeezed.texts().join("\n")).toMatch(/More stock at night 4/);
    squeezed.panel.destroy();
  });

  it("keeps an interior shop buyable and hides the idle detail plate", () => {
    const h = openPanel(
      panelSave(3, 5000),
      (scene, get, change, dismiss) =>
        new ShopPanel(scene, get, change, dismiss, {
          ...shopPanelCtx("blacksmith", true),
          shopInterior: true,
        }),
      ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    );
    expect(h.ids()).toEqual(
      expect.arrayContaining(["shop-close", "shop-card-0", "shop-tab-sell"]),
    );
    expect(h.ids()).not.toContain("shop-buy");
    h.tap("shop-card-0");
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "shop-buy",
        "shop-buyEquip",
        "shop-card-1",
        "shop-card-4",
        "shop-close",
      ]),
    );
    h.tap("shop-buy");
    expect(h.save().gear.items).toHaveLength(1);
    h.panel.destroy();
  });

  it("refuses to reopen after destroy", () => {
    const h = open("trader");
    h.panel.destroy();
    expect(() => h.panel.reopen()).toThrow(/after destroy/);
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });
});
