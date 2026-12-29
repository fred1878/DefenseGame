import { describe, expect, it } from "vitest";
import { normalizeQuests } from "../../core/data/normalizeQuests";
import { createNewSave } from "../../core/save/GameState";
import { getQuestsConfig, setQuestsConfig } from "../../content/questsConfig";
import type { SaveGame } from "../../core/save/saveTypes";
import type { BuyRequest } from "../../gear/buyRequests";
import type { ItemInstance } from "../../gear/gearTypes";
import {
  inventoryPanelCtx as plain,
  panelCatalog as catalog,
  panelShopCtx,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import {
  createGearPanelState,
  listEntries,
  reduceGearPanel,
  type GearPanelState,
} from "./gearPanelLogic";
import { itemTypeShort } from "./gearPanelView";
import {
  requestActions,
  requestCards,
  requestDetail,
  requestPayoutFor,
} from "./requestPanelLogic";

const trader = shopPanelCtx("trader");
const smith = shopPanelCtx("blacksmith");
const payoutPct = panelShopCtx.shops.trader.requests.payoutPct;

const sword = (uid: number, rarity: ItemInstance["rarity"] = "common") => ({
  uid,
  baseId: "rusty_sword",
  rarity,
  itemLevel: 1,
  affixes: [],
});

/** The fixture's one unique, named so the test can read its rarity. */
const UNIQUE_ID = Object.keys(catalog.uniques)[0]!;

const REQUESTS: BuyRequest[] = [
  { kind: "base", baseId: "rusty_sword" },
  { kind: "type", itemType: "ring", minRarity: "rare" },
  { kind: "unique", uniqueId: UNIQUE_ID },
];

function save(items: ItemInstance[] = [sword(1), sword(2, "magic")]): SaveGame {
  const s = createNewSave();
  s.gold = 100;
  s.gear = { items, equipped: {}, nextUid: items.length + 1 };
  s.shops = { trader: [], blacksmith: [], requests: [...REQUESTS] };
  return s;
}

const wants = (selectedOffer: number | null = null): GearPanelState => ({
  ...createGearPanelState("requests"),
  selectedOffer,
});

describe("requestPanelLogic", () => {
  it("lists trader requests with the best bag match or a no-match hint", () => {
    const cards = requestCards(trader, save(), wants(0));
    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatchObject({
      key: 0,
      name: catalog.bases.rusty_sword!.name,
      meta: `Any rarity · pays ${payoutPct}%`,
      selected: true,
    });
    expect(cards[0]!.stat).toBe(`Your ${catalog.bases.rusty_sword!.name}`);
    expect(cards[0]!.price).toMatch(/^\d+g$/);
    expect(cards[1]).toMatchObject({
      meta: `Any match · pays ${payoutPct}%`,
      stat: "No match in your bag",
      price: "—",
      selected: false,
    });
    expect(cards[1]!.tile.icon).not.toBe("coins");
    expect(cards[2]!.meta).toBe(`Unique · pays ${payoutPct}%`);
    // Only the trader posts requests.
    expect(requestCards(smith, save(), wants())).toEqual([]);
    expect(requestCards(plain, save(), wants())).toEqual([]);
    const none = save();
    delete none.shops.requests;
    expect(requestCards(trader, none, wants())).toEqual([]);
    // A request for an unknown item still renders.
    const odd = save();
    odd.shops.requests = [
      { kind: "base", baseId: "ghost" },
      { kind: "unique", uniqueId: "ghost" },
    ];
    const oddCards = requestCards(trader, odd, wants());
    expect(oddCards.map((c) => c.tile.icon)).toEqual(["coins", "coins"]);
    expect(requestDetail(trader, odd, wants(0)).tile?.icon).toBe("coins");
  });

  it("draws a request on the same slip as a stock card", () => {
    const cards = requestCards(trader, save(), wants(0));
    const first = cards[0]!;
    // The meta line is the slip's rarity · slot; a base request takes any
    // rarity, so it only names the slot.
    expect(first.metaRarity).toBe("");
    expect(first.metaSlot).toBe(itemTypeShort(catalog.bases.rusty_sword!.type));
    expect(first.flags?.map((f) => f.text)).toEqual(["Any rarity", "2 in bag"]);
    expect(first.statParts?.map((p) => p.text)).toEqual([
      "Your ",
      catalog.bases.rusty_sword!.name,
    ]);
    // The band prices the request against the bag's own sale: the trader pays
    // the payout percent, so the change is what that is over the sale.
    expect(first.band?.lead).toBe("vs selling it");
    expect(first.band?.changes).toEqual([
      { text: expect.stringMatching(/^[▲▼]\d+g$/), better: true },
    ]);
    // A type request names its rarity floor; an unmatched one says so in the
    // tag row and the band, like a sold-out slip.
    expect(cards[1]!.metaRarity).toBe("RARE");
    expect(cards[1]!.metaSlot).toBe(itemTypeShort("ring"));
    expect(cards[1]!.flags?.map((f) => f.text)).toEqual([
      "Any match",
      "No match",
    ]);
    expect(cards[1]!.band).toEqual({
      lead: "Nothing in your bag",
      changes: [],
    });
    expect(cards[2]!.metaRarity).toBe(
      catalog.rarities[catalog.uniques[UNIQUE_ID]!.rarity].label.toUpperCase(),
    );
    // Only the cards on the page walk the bag: an off-page card keeps its slot,
    // its rarity line and the request's own tag, without a match or a band.
    const off = requestCards(trader, save(), wants(0), {
      visible: new Set([1]),
    });
    expect(off[0]!.band).toBeUndefined();
    expect(off[0]!.flags?.map((f) => f.text)).toEqual(["Any rarity"]);
    expect(off[0]!.stat).toBe("No match in your bag");
    expect(off[1]!.band).toBeDefined();
  });

  it("says a locked copy is why a request has no match", () => {
    const s = save([sword(1)]);
    s.gear.lockedUids = [1];
    const cards = requestCards(trader, s, wants(0));
    expect(cards[0]!.flags?.map((f) => f.text)).toEqual([
      "Any rarity",
      "Locked",
    ]);
    expect(cards[0]!.flags?.[1]).toEqual({ text: "Locked", tone: "rose" });
    expect(cards[0]!.band).toEqual({
      lead: "Your locked copy — hold it to unlock",
      changes: [],
    });
    expect(cards[0]!.stat).toBe("Your copy is locked");
    expect(cards[0]!.price).toBe("—");
    // The action stays off, and the detail box names the lock.
    expect(requestActions(trader, s, wants(0))[0]).toMatchObject({
      label: "Sell to trader",
      enabled: false,
    });
    expect(requestDetail(trader, s, wants(0)).info).toEqual([]);
    // With the lock off the same request lists the piece again.
    expect(requestDetail(trader, save(), wants(0)).info[0]).toMatch(
      /^In your bag: /,
    );
  });

  it("details a request with matches, or explains requests when none is picked", () => {
    const idle = requestDetail(trader, save(), wants());
    expect(idle.name).toBe("Trader wants");
    expect(idle.subline).toBe("");
    expect(idle.info).toEqual([]);
    const d = requestDetail(trader, save(), wants(0));
    expect(d.name).toBe(catalog.bases.rusty_sword!.name);
    expect(d.subline).toBe(
      `Any rarity · pays ${payoutPct}% of the item's value`,
    );
    expect(d.info[0]).toMatch(/^In your bag: .+\(\d+g\), .+\(\d+g\)$/);
    const miss = requestDetail(trader, save(), wants(2));
    expect(miss.info).toEqual([]);
    expect(requestDetail(trader, save(), wants(9)).name).toBe("Trader wants");
    expect(requestDetail(plain, save(), wants(0)).name).toBe("");
  });

  it("enables the sell action only with a bag match", () => {
    const payout = requestPayoutFor(trader, save(), 0)!;
    expect(payout).toBeGreaterThan(0);
    expect(requestActions(trader, save(), wants(0))).toEqual([
      expect.objectContaining({
        id: "fill",
        label: `Sell to trader · ${payout}g`,
        enabled: true,
      }),
    ]);
    expect(requestActions(trader, save(), wants(1))[0]).toMatchObject({
      label: "Sell to trader",
      enabled: false,
    });
    expect(requestPayoutFor(trader, save(), null)).toBeNull();
    expect(requestPayoutFor(trader, save(), 9)).toBeNull();
    expect(requestPayoutFor(plain, save(), 0)).toBeNull();
  });

  it("fills the selected request through the panel reducer", () => {
    const s = save();
    const state = wants();
    expect(listEntries(trader, s, state)).toEqual([]);
    // Nothing selected / not the trader: no-op.
    expect(
      reduceGearPanel(trader, s, state, { type: "fillRequest" }).save,
    ).toBe(s);
    const picked = wants(0);
    expect(
      reduceGearPanel(smith, s, picked, { type: "fillRequest" }).save,
    ).toBe(s);
    const sold = reduceGearPanel(trader, s, picked, { type: "fillRequest" });
    expect(sold.save.gold).toBeGreaterThan(100);
    expect(sold.save.shops.requests).toHaveLength(2);
    expect(sold.state.selectedOffer).toBeNull();
    expect(sold.state.status).toMatch(/^Trader paid \d+g for /);
    const miss = reduceGearPanel(trader, sold.save, picked, {
      type: "fillRequest",
    });
    expect(miss.save).toBe(sold.save);
    expect(miss.state.selectedOffer).toBe(0);
    expect(miss.state.status).toBe("No matching item in your bag");
  });

  it("advances an active trader-want quest when a request is filled", () => {
    const saved = getQuestsConfig();
    setQuestsConfig(
      normalizeQuests({
        quests: [
          {
            id: "q_want",
            label: "Want",
            giver: "town_market_stall",
            nightMin: 1,
            expiresAtNight: 10,
            prerequisiteQuestIds: [],
            requiresFlags: [],
            activate: "side",
            steps: [{ id: "want", kind: "traderWant", rewards: [] }],
          },
        ],
      }),
    );
    try {
      const s = save();
      s.quests = {
        progress: {
          q_want: { status: "active", stepIndex: 0, startedNight: 1 },
        },
      };
      const sold = reduceGearPanel(trader, s, wants(0), {
        type: "fillRequest",
      });
      expect(sold.save.quests?.progress.q_want?.status).toBe("completed");
    } finally {
      setQuestsConfig(saved);
    }
  });
});
