import { describe, expect, it } from "vitest";
import type { GearCatalog } from "../../gear/gearTypes";
import { resolveItem } from "../../gear/itemStats";
import {
  owned,
  panelCatalog,
  panelLoot,
  panelSave,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { ownedItemCompare } from "./gearItemViews";
import type { CompareView } from "./gearPanelView";
import {
  itemBand,
  itemFlags,
  requestAsks,
  sellVerdict,
} from "./shopCardVerdict";

const smith = shopPanelCtx("blacksmith");
const trader = shopPanelCtx("trader");
const noRows: CompareView = {
  title: "",
  against: "Steel Sword (Rare)",
  againstColor: "#ffffff",
  rows: [],
};

function entryFor(baseId: string, uid = 1) {
  return {
    kind: "item" as const,
    key: uid,
    item: resolveItem(panelCatalog, owned(uid, baseId))!,
    price: 10,
    qty: 1,
  };
}

describe("itemBand", () => {
  it("says a sold-out slip is sold out", () => {
    expect(
      itemBand(entryFor("rusty_sword"), panelSave(), false, smith, true),
    ).toEqual({
      lead: "Sold out",
      changes: [],
    });
  });

  it("leads with a lost unique effect", () => {
    // The fixture unique carries no mechanic, so give it one: the worn copy
    // grants it and the plain draft does not.
    const catalog: GearCatalog = {
      ...panelCatalog,
      uniques: {
        ...panelCatalog.uniques,
        emberbrand: {
          ...panelCatalog.uniques.emberbrand!,
          mechanics: [{ kind: "thorns", flat: 4 }],
        },
      },
    };
    const save = panelSave(
      1,
      0,
      [
        owned(1, "steel_sword", { uniqueId: "emberbrand" }),
        owned(2, "steel_sword"),
      ],
      { meleeWeapon: 1 },
    );
    const entry = {
      kind: "item" as const,
      key: 2,
      item: resolveItem(catalog, save.gear.items[1]!)!,
      price: 10,
      qty: 1,
    };
    const band = itemBand(
      entry,
      save,
      false,
      { catalog, loot: panelLoot },
      false,
    );
    expect(band.changes[0]?.text).toMatch(/^Loses /);
    expect(band.changes[0]?.better).toBe(false);
  });
});

describe("requestAsks", () => {
  it("asks nothing when the save carries no requests", () => {
    const save = panelSave(1, 0, [owned(1, "rusty_sword")]);
    (save.shops as { requests?: unknown }).requests = undefined;
    expect(requestAsks(trader, save)).toEqual([]);
  });

  it("skips a request nothing in the bag matches", () => {
    const save = panelSave(1, 0, []);
    save.shops.requests = [{ kind: "base", baseId: "steel_sword" }];
    expect(requestAsks(trader, save)).toEqual([]);
  });
});

describe("sellVerdict, unique copies", () => {
  const twoCopies = () =>
    panelSave(1, 0, [
      owned(1, "steel_sword", { uniqueId: "emberbrand" }),
      owned(2, "steel_sword", { uniqueId: "emberbrand" }),
    ]);

  it("sells a spare when no copy is worn", () => {
    const save = twoCopies();
    const r = resolveItem(panelCatalog, save.gear.items[1]!)!;
    expect(sellVerdict(smith, save, r, 2, noRows)).toEqual({ action: "sell" });
  });

  it("sells a spare the trader asks for", () => {
    // One copy worn, one in the bag: the bag copy is the only match.
    const save = panelSave(
      1,
      0,
      [
        owned(1, "steel_sword", { uniqueId: "emberbrand" }),
        owned(2, "steel_sword", { uniqueId: "emberbrand" }),
      ],
      { meleeWeapon: 1 },
    );
    save.shops.requests = [{ kind: "unique", uniqueId: "emberbrand" }];
    const r = resolveItem(panelCatalog, save.gear.items[1]!)!;
    expect(sellVerdict(trader, save, r, 2, noRows)).toEqual({ action: "sell" });
  });
});

describe("sellVerdict, trader asks", () => {
  it("sells a better piece when the trader asks for it", () => {
    const save = panelSave(
      2,
      0,
      [owned(1, "steel_sword"), owned(2, "rusty_sword")],
      { meleeWeapon: 2 },
    );
    save.shops.requests = [{ kind: "base", baseId: "steel_sword" }];
    const r = resolveItem(panelCatalog, save.gear.items[0]!)!;
    expect(sellVerdict(trader, save, r, 1, noRows)).toEqual({ action: "sell" });
  });
});

describe("sellVerdict, sets", () => {
  function family(bonuses: { pieces: number }[]): GearCatalog {
    return {
      ...panelCatalog,
      affixes: {
        ...panelCatalog.affixes,
        vital: { ...panelCatalog.affixes.vital!, family: "light" },
      },
      families: { light: { id: "light", label: "Light", bonuses } },
    };
  }

  it("keeps a piece that finishes a set the worn gear was short of", () => {
    const catalog = family([{ pieces: 1 }]);
    const save = panelSave(1, 0, [
      owned(2, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
    ]);
    const r = resolveItem(catalog, save.gear.items[0]!)!;
    expect(
      sellVerdict({ catalog, loot: panelLoot }, save, r, 2, noRows),
    ).toEqual({ action: "keep" });
  });

  it("does not call a set complete when the worn gear already finished it", () => {
    const catalog = family([{ pieces: 2 }]);
    const save = panelSave(
      1,
      0,
      [
        owned(1, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
        owned(2, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
        owned(3, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
      ],
      { helm: 1, chest: 2 },
    );
    const r = resolveItem(catalog, save.gear.items[2]!)!;
    // Same roll as the worn cap: the two are level, so nothing beats it.
    expect(
      sellVerdict({ catalog, loot: panelLoot }, save, r, 3, noRows),
    ).toEqual({ action: "sell" });
  });

  it("ignores a set with no bonuses", () => {
    const catalog = family([]);
    const save = panelSave(
      1,
      0,
      [
        owned(1, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
        owned(2, "leather_cap", { affixes: [{ id: "vital", value: 4 }] }),
      ],
      { helm: 1 },
    );
    const r = resolveItem(catalog, save.gear.items[1]!)!;
    expect(
      sellVerdict({ catalog, loot: panelLoot }, save, r, 2, noRows),
    ).toEqual({ action: "sell" });
  });
});

describe("itemFlags", () => {
  it("tags a set count and a trait", () => {
    const catalog: GearCatalog = {
      ...panelCatalog,
      affixes: {
        ...panelCatalog.affixes,
        vital: { ...panelCatalog.affixes.vital!, family: "light" },
      },
      families: {
        light: { id: "light", label: "Light", bonuses: [{ pieces: 2 }] },
      },
    };
    const save = panelSave(
      1,
      0,
      [owned(1, "leather_cap", { affixes: [{ id: "vital", value: 4 }] })],
      { helm: 1 },
    );
    const r = resolveItem(catalog, save.gear.items[0]!)!;
    const flags = itemFlags(catalog, save, r);
    expect(flags.some((f) => /^Set \d+\/\d+$/.test(f.text))).toBe(true);
  });

  it("tags a trait on an item that has one", () => {
    const save = panelSave(1, 0, [owned(1, "steel_sword")]);
    const r = resolveItem(panelCatalog, save.gear.items[0]!)!;
    const withTrait = {
      ...r,
      traits: [{ id: "keen", label: "Keen" }],
    } as unknown as typeof r;
    expect(itemFlags(panelCatalog, save, withTrait)).toContainEqual({
      text: "Keen",
      tone: "gold",
    });
  });
});

describe("ownedItemCompare", () => {
  it("compares a bag piece with the worn one", () => {
    const save = panelSave(
      1,
      0,
      [owned(1, "steel_sword"), owned(2, "rusty_sword")],
      { meleeWeapon: 1 },
    );
    expect(ownedItemCompare(panelCatalog, save.gear, 2).against).toMatch(
      /^Steel Sword/,
    );
  });
});
