/**
 * Edges of the panel's pure view models: a shop whose numbers sit on the
 * non-default side of a line, a codex whose catalog lost an entry it still
 * lists, and the Traitwright's refusal wording.
 */
import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import type { GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { createUniqueItem } from "../../gear/itemGen";
import type { ShopContext, ShopsConfig } from "../../gear/shops";
import { gearFixture } from "../../test/gearFixture";
import {
  panelBuildings,
  panelCatalog,
  panelShopCtx,
  panelShops,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { codexPageView } from "./codexView";
import { shopPerksLine, shopUpgradeView } from "./shopPanelLogic";
import {
  createTraitwrightState,
  imprintRefusalText,
  traitwrightView,
} from "./traitwrightPanelView";

const catalog = gearFixture();

/** A save with the given codex record and nothing else. */
function saveWith(recorded: Record<string, number> = {}): SaveGame {
  return { ...createNewSave(), discoveredUniques: recorded };
}

describe("shopPerksLine edges", () => {
  /** The fixture shops with the trader's base row changed. */
  function traderBase(patch: Partial<ShopsConfig["trader"]>): ShopContext {
    return {
      ...panelShopCtx,
      shops: { ...panelShops, trader: { ...panelShops.trader, ...patch } },
    };
  }

  it("leaves out a reroll line when the level does not charge for one", () => {
    const line = shopPerksLine(
      traderBase({ rerollCost: 0, priceMulPct: 100 }),
      "trader",
      0,
    );
    expect(line).toContain("list prices");
    expect(line).not.toContain("reroll");
  });

  it("skips a rarity weight the config leaves unset", () => {
    const ctx = traderBase({});
    const weights = {
      magic: 1,
      common: undefined as unknown as number,
    } as unknown as Record<string, number>;
    const shops: ShopsConfig = {
      ...ctx.shops,
      trader: { ...ctx.shops.trader, rarityWeights: weights },
    };
    const line = shopPerksLine({ ...ctx, shops }, "trader", 0);
    expect(line).toContain("odds magic 1");
    expect(line).not.toContain("common");
  });
});

describe("shopUpgradeView edges", () => {
  it("reads list price and no requests on a stall that offers neither", () => {
    const trader = panelShops.trader;
    const ctx: ShopContext = {
      ...panelShopCtx,
      shops: {
        ...panelShops,
        trader: {
          ...trader,
          priceMulPct: 100,
          requestCount: 0,
          // The next level starts taking requests, so the row stays.
          levels: [
            { ...trader.levels[0]!, requestCount: 3 },
            ...trader.levels.slice(1),
          ],
        },
      },
    };
    const base = shopPanelCtx("trader", true);
    const patched = shopUpgradeView(
      { ...base, shop: { ...base.shop!, ctx } },
      createNewSave(),
    );
    expect(patched).not.toBeNull();
    // Level 1 keeps the same markup as level 0, so the row drops out.
    expect(
      patched!.rows.find((r) => r.label === "Price markup"),
    ).toBeUndefined();
    const requests = patched!.rows.find((r) => r.label === "Buy requests");
    expect(requests?.now).toBe("none");
    expect(requests?.next).toBe("3 requests a night");
  });

  it("quotes no next cost when the building has no price at that level", () => {
    const ctx = shopPanelCtx("trader", true);
    const buildings = {
      ...panelBuildings,
      trader: { ...panelBuildings.trader, maxLevel: 4, costByLevel: [] },
    };
    const view = shopUpgradeView(
      { ...ctx, shop: { ...ctx.shop!, buildings } },
      createNewSave(),
    );
    expect(view?.cost).toBeNull();
    expect(view?.maxed).toBe(false);
    expect(view?.affordable).toBe(false);
  });

  it("reports a paid level that has no recorded price as zero gold", () => {
    const ctx = shopPanelCtx("trader", true);
    const buildings = {
      ...panelBuildings,
      trader: { ...panelBuildings.trader, costByLevel: [55] },
    };
    const view = shopUpgradeView(
      { ...ctx, shop: { ...ctx.shop!, buildings } },
      createNewSave(),
      { bought: 2 },
    );
    expect(view?.bought?.level).toBe(2);
    expect(view?.bought?.gold).toBe(0);
  });

  it("prints a dash for a masterwork table with no rarity weight", () => {
    const ctx: ShopContext = {
      ...panelShopCtx,
      shops: {
        ...panelShops,
        blacksmith: { ...panelShops.blacksmith, stockRarityWeights: {} },
      },
    };
    const shopCtx = shopPanelCtx("blacksmith", true);
    const view = shopUpgradeView(
      { ...shopCtx, shop: { ...shopCtx.shop!, ctx } },
      createNewSave(),
    );
    const row = view!.rows.find((r) => r.label === "Rarest masterwork");
    expect(row?.now).toBe("—");
  });
});

describe("codexPageView missing catalog entries", () => {
  /** The fixture catalog with one base removed, as a stale data edit leaves it. */
  function withoutBase(id: string): GearCatalog {
    const bases = { ...catalog.bases } as Record<string, unknown>;
    delete bases[id];
    return { ...catalog, bases: bases as GearCatalog["bases"] };
  }

  it("falls back to Unique and the sparkles icon for an item with no base", () => {
    const page = codexPageView(
      withoutBase("band"),
      saveWith({ spark_band: 2 }),
      0,
    );
    const card = page.cards.find((row) => row.id === "spark_band")!;
    expect(card.meta).toBe("MAGIC · Unique");
    expect(card.tile.icon).toBe("sparkles");
    expect(card.info).toBeNull();
  });

  it("dates a found row with no record as plain Found", () => {
    const save = saveWith();
    save.gear.items.push(createUniqueItem(catalog, "spark_band") as never);
    const card = codexPageView(catalog, save, 0).cards.find(
      (row) => row.id === "spark_band",
    )!;
    expect(card.found).toBe(true);
    expect(card.night).toBe("Found");
  });

  it("names a set piece Unique when its base is gone", () => {
    const bases = { ...panelCatalog.bases } as Record<string, unknown>;
    delete bases.steel_sword;
    const stale = { ...panelCatalog, bases: bases as GearCatalog["bases"] };
    const page = codexPageView(stale, saveWith(), 0, "sets");
    const piece = page
      .sets!.flatMap((set) => set.pieces)
      .find((row) => row.id === "emberbrand")!;
    expect(piece.label).toBe("??? · Legendary Unique");
  });

  it("still labels and colours a piece whose rarity left the data", () => {
    const rarities = { ...panelCatalog.rarities } as Record<string, unknown>;
    delete rarities.legendary;
    const stale: GearCatalog = {
      ...panelCatalog,
      rarities: rarities as GearCatalog["rarities"],
    };
    const page = codexPageView(stale, saveWith({ emberbrand: 2 }), 0, "sets");
    const piece = page
      .sets!.flatMap((set) => set.pieces)
      .find((row) => row.id === "emberbrand")!;
    expect(piece.found).toBe(true);
    expect(piece.color).toBe("");
  });
});

describe("imprintRefusalText", () => {
  it("words every refusal the Traitwright can give", () => {
    const reasons = [
      "not-learned",
      "roll-time",
      "no-slots",
      "rarity",
      "subtype",
      "incompatible",
      "carried",
      "conflict",
      "gold",
      "equipped",
      "unknown-trait",
    ] as const;
    const texts = reasons.map((reason) => imprintRefusalText(catalog, reason));
    expect(new Set(texts).size).toBe(reasons.length);
    expect(imprintRefusalText(catalog, "no-slots")).toBe(
      "No free trait slot on this item.",
    );
    expect(imprintRefusalText(catalog, "gold")).toBe("Not enough gold.");
  });
});

describe("traitwrightView edges", () => {
  const item = (uid: number, baseId: string): ItemInstance => ({
    uid,
    baseId,
    rarity: "magic",
    itemLevel: 1,
    affixes: [],
  });

  it("skips a bag item the catalog no longer resolves", () => {
    const save: SaveGame = {
      ...createNewSave(),
      gear: {
        ...createNewSave().gear,
        items: [item(1, "ghost_base")],
      },
    };
    const view = traitwrightView(catalog, save, createTraitwrightState());
    expect(view.tiles).toEqual([]);
    expect(view.pages).toBe(1);
  });

  it("treats a trait id the catalog lost as no trait selected", () => {
    const save: SaveGame = {
      ...createNewSave(),
      gear: {
        ...createNewSave().gear,
        items: [item(1, "band")],
      },
    };
    const view = traitwrightView(catalog, save, {
      ...createTraitwrightState(),
      selectedUid: 1,
      selectedTrait: "ghost_trait",
    });
    expect(view.chips.every((chip) => !chip.selected)).toBe(true);
    expect(view.actions.find((a) => a.id === "imprint")?.label).toBe("Imprint");
  });
});
