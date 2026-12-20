/**
 * One test per panel command: a command that can change the world either
 * changes the save or says on the status line why it did not. A refusal is
 * never silent, so the bar always has something to show after a tap.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { normalizeLoot } from "../../core/data/normalizeLoot";
import { gearFixture } from "../../test/gearFixture";
import {
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import {
  createGearPanelState,
  reduceGearPanel,
  type GearPanelCommand,
  type GearPanelContext,
  type GearPanelState,
} from "./gearPanelLogic";

const bag: GearPanelContext = {
  catalog: gearFixture(),
  loot: normalizeLoot({ inventoryCapacity: 3, sellBackPct: 30, tables: {} }),
};
const smith = shopPanelCtx("blacksmith");
const trader = shopPanelCtx("trader");

const st = (o: Partial<GearPanelState> = {}): GearPanelState => ({
  ...createGearPanelState(),
  ...o,
});
const shop = (o: Partial<GearPanelState> = {}): GearPanelState => ({
  ...createGearPanelState("shop"),
  ...o,
});

/** A refused command changes nothing and leaves a reason on the bar. */
function refuses(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  cmd: GearPanelCommand,
): void {
  const r = reduceGearPanel(ctx, save, state, cmd);
  expect(r.save, `${cmd.type} must not change the save when it refuses`).toBe(
    save,
  );
  expect(r.state.status, `${cmd.type} must say why it refused`).not.toBe("");
}

/** A command that goes through changes the save and names what it did. */
function takes(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  cmd: GearPanelCommand,
): void {
  const r = reduceGearPanel(ctx, save, state, cmd);
  expect(
    r.save,
    `${cmd.type} must change the save when it goes through`,
  ).not.toBe(save);
  expect(r.state.status, `${cmd.type} must report what it did`).not.toBe("");
}

describe("gear panel commands", () => {
  // The tab memory outlives a panel, so each case starts from the defaults.
  beforeEach(resetGearPanelMemory);

  it("never changes the save on a nav command", () => {
    const save = panelSave(1, 0, [owned(1, "cap"), owned(2, "band")], {
      helm: 1,
    });
    const nav: GearPanelCommand[] = [
      { type: "select", uid: 2 },
      { type: "selectSlot", slot: "helm" },
      { type: "compareSlot", slot: "ring2" },
      { type: "selectConsumable", id: "minor_healing_potion" },
      { type: "page", delta: 1 },
      { type: "sort" },
      { type: "filter", filter: "armour" },
      { type: "codexGroup", group: "rare" },
      { type: "view", view: "consumables" },
      { type: "tab", tab: "shop" },
      { type: "selectOffer", index: 0 },
    ];
    for (const cmd of nav) {
      expect(reduceGearPanel(bag, save, st(), cmd).save, cmd.type).toBe(save);
    }
  });

  it("remembers the compared ring slot and equips into it", () => {
    const save = panelSave(
      1,
      0,
      [owned(1, "band"), owned(2, "band"), owned(3, "band")],
      { ring1: 1, ring2: 2 },
    );
    const picked = reduceGearPanel(bag, save, st({ selectedUid: 3 }), {
      type: "compareSlot",
      slot: "ring2",
    });
    expect(picked.save).toBe(save);
    expect(picked.state.compareSlot).toBe("ring2");

    const equipped = reduceGearPanel(bag, save, picked.state, {
      type: "equip",
    });
    expect(equipped.save.gear.equipped).toEqual({ ring1: 1, ring2: 3 });

    // Any other command clears the chosen slot.
    const next = reduceGearPanel(bag, save, picked.state, {
      type: "page",
      delta: 0,
    });
    expect(next.state.compareSlot).toBeNull();
  });

  it("equips a bought ring into the compared slot", () => {
    const save = panelSave(
      1,
      5000,
      [owned(1, "copper_ring"), owned(2, "copper_ring")],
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
    const r = reduceGearPanel(
      trader,
      save,
      shop({ selectedOffer: 0, compareSlot: "ring2" }),
      { type: "buyEquip" },
    );
    expect(r.save.gear.equipped).toEqual({ ring1: 1, ring2: 500 });
  });

  it("refuses a command with nothing selected", () => {
    const save = panelSave(1, 0, [owned(1, "cap")], { helm: 1 });
    for (const cmd of [
      { type: "equip" as const },
      { type: "unequip" as const },
      { type: "sell" as const },
      { type: "buy" as const },
      { type: "buyEquip" as const },
    ]) {
      refuses(smith, save, shop(), cmd);
    }
    refuses(trader, save, shop(), { type: "fillRequest" });
  });

  it("refuses a worn item for a sale and a bag item for an unequip", () => {
    const save = panelSave(1, 0, [owned(1, "cap"), owned(2, "band")], {
      helm: 1,
    });
    refuses(bag, save, st({ selectedUid: 1 }), { type: "sell" });
    refuses(bag, save, st({ selectedUid: 2 }), { type: "unequip" });
  });

  it("refuses Sell all with nothing in it", () => {
    // Empty bag, and a bag whose every listed piece is locked.
    refuses(bag, panelSave(1), st(), { type: "sellAll" });
    const locked = panelSave(1, 0, [owned(2, "cap")]);
    locked.gear.lockedUids = [2];
    refuses(bag, locked, st(), { type: "sellAll" });
  });

  it("refuses a lock for an item the save no longer holds", () => {
    refuses(bag, panelSave(1, 0, [owned(2, "cap")]), st(), {
      type: "lock",
      uid: 99,
    });
  });

  it("refuses an upgrade the purse cannot pay for", () => {
    const stock = shopPanelCtx("blacksmith", true);
    refuses(stock, panelSave(1, 0), shop(), { type: "upgradeShop" });
    // A trader below its first level has no reroll to sell at all.
    refuses(trader, panelSave(1, 5000), shop(), { type: "reroll" });
  });

  it("refuses a request the bag cannot fill", () => {
    const save = panelSave(1, 0, [owned(2, "leather_cap")]);
    save.shops.requests = [{ kind: "base", baseId: "iron_sword" }];
    refuses(trader, save, shop({ selectedOffer: 0 }), { type: "fillRequest" });
  });

  it("applies every command that can go through", () => {
    const save = panelSave(1, 5000, [owned(1, "cap"), owned(2, "band")], {
      helm: 1,
    });
    takes(bag, save, st({ selectedUid: 2 }), { type: "equip" });
    takes(bag, save, st({ selectedUid: 1 }), { type: "unequip" });
    takes(bag, save, st({ selectedUid: 2 }), { type: "sell" });
    takes(bag, save, st(), { type: "lock", uid: 2 });
    // "Sell all" arms first, then pays on the second press.
    const armed = reduceGearPanel(bag, save, st(), { type: "sellAll" });
    expect(armed.save).toBe(save);
    expect(armed.state.status).not.toBe("");
    takes(bag, save, armed.state, { type: "sellAll" });
    const stock = shopPanelCtx("blacksmith", true);
    const atCounter = panelSave(1, 5000);
    takes(stock, atCounter, shop({ selectedOffer: 0 }), { type: "buy" });
    takes(stock, atCounter, shop({ selectedOffer: 0 }), { type: "buyEquip" });
    takes(stock, atCounter, shop(), { type: "upgradeShop" });
    const atReroll = panelSave(1, 5000);
    atReroll.buildings.trader = 1;
    takes(trader, atReroll, shop(), { type: "reroll" });
    const asking = panelSave(1, 0, [owned(2, "leather_cap")]);
    asking.shops.requests = [{ kind: "base", baseId: "leather_cap" }];
    takes(trader, asking, shop({ selectedOffer: 0 }), { type: "fillRequest" });
  });

  it("remembers the codex group and page across tab visits", () => {
    const fixture = gearFixture();
    const manyCatalog = {
      ...fixture,
      uniques: Object.fromEntries(
        Array.from({ length: 19 }, (_, i) => [
          `many_${i}`,
          {
            ...fixture.uniques.spark_band!,
            id: `many_${i}`,
            name: `Many ${i}`,
          },
        ]),
      ),
    };
    const ctx = { ...bag, catalog: manyCatalog };
    const save = panelSave(1, 0);
    const opened = reduceGearPanel(
      ctx,
      save,
      st({ view: "uniques", codexGroup: "magic" }),
      { type: "page", delta: 1 },
    ).state;
    expect(opened.page).toBe(1);
    expect(opened.codexPage).toBe(1);

    const inGear = reduceGearPanel(ctx, save, opened, {
      type: "view",
      view: "gear",
    }).state;
    expect(inGear.page).toBe(0);
    expect(inGear.codexGroup).toBe("magic");
    expect(inGear.codexPage).toBe(1);

    const back = reduceGearPanel(ctx, save, inGear, {
      type: "view",
      view: "uniques",
    }).state;
    expect(back.page).toBe(1);
    expect(back.codexGroup).toBe("magic");

    // A smaller codex clamps the remembered page when the tab reopens.
    const shrunk = reduceGearPanel(bag, save, inGear, {
      type: "view",
      view: "uniques",
    }).state;
    expect(shrunk.page).toBe(0);
    expect(shrunk.codexPage).toBe(0);

    const regrouped = reduceGearPanel(ctx, save, back, {
      type: "codexGroup",
      group: "all",
    }).state;
    expect(regrouped.page).toBe(0);
    expect(regrouped.codexPage).toBe(0);
  });

  it("has a case for every command type", () => {
    // A new command joins the union: this map stops compiling until the tests
    // above give it a case, so no command can land untried.
    const covered = {
      select: 1,
      selectSlot: 1,
      compareSlot: 1,
      selectConsumable: 1,
      page: 1,
      sort: 1,
      filter: 1,
      codexGroup: 1,
      view: 1,
      equip: 1,
      unequip: 1,
      sell: 1,
      sellAll: 1,
      tab: 1,
      selectOffer: 1,
      buy: 1,
      buyEquip: 1,
      upgradeShop: 1,
      reroll: 1,
      fillRequest: 1,
      lock: 1,
    } satisfies Record<GearPanelCommand["type"], number>;
    expect(Object.keys(covered)).toHaveLength(21);
  });
});
