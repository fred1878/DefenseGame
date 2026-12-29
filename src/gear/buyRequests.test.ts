import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { gearFixture } from "../test/gearFixture";
import {
  describeRequest,
  fillBuyRequest,
  normalizeSaveRequests,
  lockedMatchesInBag,
  requestMatches,
  requestMatchesInBag,
  requestPayout,
  rollBuyRequests,
  type BuyRequest,
  type BuyRequestsConfig,
} from "./buyRequests";
import type { GearCatalog, ItemInstance } from "./gearTypes";
import { resolveItem } from "./itemStats";
import { createRng } from "../core/rng";

const catalog = gearFixture();
const config: BuyRequestsConfig = {
  payoutPct: 150,
  kindWeights: { base: 1, type: 1, unique: 1 },
  minRarityWeights: { magic: 1, rare: 1 },
};

function item(
  uid: number,
  baseId: string,
  rarity: ItemInstance["rarity"] = "common",
  uniqueId?: string,
): ItemInstance {
  return {
    uid,
    baseId,
    rarity,
    itemLevel: 3,
    affixes: [],
    ...(uniqueId ? { uniqueId } : {}),
  };
}

function saveWith(items: ItemInstance[], requests: BuyRequest[]): SaveGame {
  const s = createNewSave();
  s.gold = 10;
  s.gear = { items, equipped: {}, nextUid: items.length + 1 };
  s.shops = { trader: null, blacksmith: null, requests };
  return s;
}

const resolved = (i: ItemInstance) => resolveItem(catalog, i)!;

describe("buyRequests", () => {
  it("rolls deterministic requests of every kind from the whole pool", () => {
    const a = rollBuyRequests(catalog, config, 40, createRng(3));
    expect(a).toEqual(rollBuyRequests(catalog, config, 40, createRng(3)));
    expect(new Set(a.map((r) => r.kind))).toEqual(
      new Set(["base", "type", "unique"]),
    );
    for (const r of a) {
      if (r.kind === "base") expect(catalog.bases[r.baseId]).toBeDefined();
      if (r.kind === "unique")
        expect(catalog.uniques[r.uniqueId]).toBeDefined();
      if (r.kind === "type") expect(["magic", "rare"]).toContain(r.minRarity);
    }
  });

  it("only requests uniques the save does not own and can still roll", () => {
    const uniqueId = Object.keys(catalog.uniques)[0]!; // spark_band, ilvl 1..5
    const unique = catalog.uniques[uniqueId]!;
    const uniquesOnly: BuyRequestsConfig = {
      ...config,
      kindWeights: { base: 0, type: 0, unique: 1 },
    };
    const open = rollBuyRequests(catalog, uniquesOnly, 4, createRng(4), {
      itemLevel: unique.itemLevel,
    });
    expect(open).toHaveLength(4);
    expect(
      open.every((r) => r.kind === "unique" && r.uniqueId === uniqueId),
    ).toBe(true);
    // Owned: nothing else fits this level, so the kind has no candidates and
    // the slot is not spent on an offer the bag could never fill.
    expect(
      rollBuyRequests(catalog, uniquesOnly, 4, createRng(4), {
        itemLevel: unique.itemLevel,
        claimedUniques: new Set([uniqueId]),
      }),
    ).toEqual([]);
    // Band closed: spark_band stops rolling at its maxItemLevel, so it is
    // never requested, while the uniques still in their bands are.
    const closed = rollBuyRequests(catalog, uniquesOnly, 4, createRng(4), {
      itemLevel: unique.maxItemLevel,
    });
    expect(closed.length).toBeGreaterThan(0);
    expect(
      closed.every((r) => r.kind === "unique" && r.uniqueId !== uniqueId),
    ).toBe(true);
  });

  it("avoids duplicates where the pool allows and skips empty kinds", () => {
    const tiny: GearCatalog = {
      ...catalog,
      bases: { blade: catalog.bases.blade! },
      uniques: {},
    };
    const only = rollBuyRequests(
      tiny,
      { ...config, kindWeights: { base: 1, type: 0, unique: 5 } },
      3,
      createRng(1),
    );
    // One base in the pool: duplicates are kept after the retries run out.
    expect(only).toEqual([
      { kind: "base", baseId: "blade" },
      { kind: "base", baseId: "blade" },
      { kind: "base", baseId: "blade" },
    ]);
    const typed = rollBuyRequests(
      tiny,
      {
        ...config,
        kindWeights: { base: 0, type: 1, unique: 0 },
        minRarityWeights: {},
      },
      1,
      createRng(1),
    );
    expect(typed).toEqual([
      {
        kind: "type",
        itemType: tiny.bases.blade!.type,
        minRarity: "magic",
      },
    ]);
    const empty: GearCatalog = { ...catalog, bases: {}, uniques: {} };
    expect(rollBuyRequests(empty, config, 2, createRng(1))).toEqual([]);
  });

  it("matches by base, unique and type + minimum rarity", () => {
    const uniqueId = Object.keys(catalog.uniques)[0]!;
    const unique = catalog.uniques[uniqueId]!;
    const u = resolved(item(1, unique.baseId, "legendary", uniqueId));
    expect(requestMatches({ kind: "unique", uniqueId }, u)).toBe(true);
    expect(requestMatches({ kind: "base", baseId: unique.baseId }, u)).toBe(
      true,
    );
    const ring = resolved(item(2, "band", "magic"));
    const type = catalog.bases.band!.type;
    expect(
      requestMatches(
        { kind: "type", itemType: type, minRarity: "magic" },
        ring,
      ),
    ).toBe(true);
    expect(
      requestMatches({ kind: "type", itemType: type, minRarity: "rare" }, ring),
    ).toBe(false);
    expect(requestMatches({ kind: "unique", uniqueId }, ring)).toBe(false);
  });

  it("pays a percent of item value, at least 1g", () => {
    const r = resolved(item(1, "blade"));
    expect(requestPayout(r, config)).toBe(Math.round(r.price * 1.5));
    expect(requestPayout(r, { ...config, payoutPct: 0 })).toBe(1);
    const rushed = {
      ...createNewSave(),
      flags: ["buy_request_deadline"],
    };
    expect(requestPayout(r, config, rushed)).toBe(Math.round(r.price * 1.65));
    const favoured = {
      ...createNewSave(),
      permanents: ["trader_favour"],
    };
    expect(requestPayout(r, config, favoured)).toBe(Math.round(r.price * 1.65));
  });

  it("names the locked copies a request cannot take", () => {
    const requests: BuyRequest[] = [{ kind: "base", baseId: "blade" }];
    const other = item(1, "band");
    const cheap = item(2, "blade");
    const pricey = item(3, "blade", "rare");
    const save = saveWith([other, cheap, pricey], requests);
    save.gear.lockedUids = [2, 3];
    // The free bag has no match: the locked copies are what it skipped.
    expect(requestMatchesInBag(save, catalog, requests[0]!)).toEqual([]);
    expect(
      lockedMatchesInBag(save, catalog, requests[0]!).map((r) => r.item.uid),
    ).toEqual([3, 2]);
    // Worn and free copies are not "locked matches" either.
    save.gear.equipped = { meleeWeapon: 3 };
    save.gear.lockedUids = [2];
    expect(
      lockedMatchesInBag(save, catalog, requests[0]!).map((r) => r.item.uid),
    ).toEqual([2]);
  });

  it("describes requests with rarity labels", () => {
    expect(
      describeRequest(catalog, { kind: "base", baseId: "blade" }).name,
    ).toBe(catalog.bases.blade!.name);
    expect(
      describeRequest(catalog, { kind: "base", baseId: "nope" }).name,
    ).toBe("Unknown item");
    const uniqueId = Object.keys(catalog.uniques)[0]!;
    expect(describeRequest(catalog, { kind: "unique", uniqueId })).toEqual({
      name: catalog.uniques[uniqueId]!.name,
      color: catalog.rarities[catalog.uniques[uniqueId]!.rarity].color,
    });
    expect(
      describeRequest(catalog, { kind: "unique", uniqueId: "nope" }).name,
    ).toBe("Unknown unique");
    expect(
      describeRequest(catalog, {
        kind: "type",
        itemType: "ring",
        minRarity: "rare",
      }).name,
    ).toBe(`${catalog.rarities.rare.label}+ Ring`);
    expect(
      describeRequest(catalog, {
        kind: "type",
        itemType: "ring",
        minRarity: "legendary",
      }).name,
    ).toBe(`${catalog.rarities.legendary.label} Ring`);
  });

  it("sells the best matching bag item and uses up the request", () => {
    const requests: BuyRequest[] = [
      { kind: "base", baseId: "blade" },
      { kind: "base", baseId: "band" },
    ];
    const cheap = item(1, "blade");
    const pricey = item(2, "blade", "rare");
    const equipped = item(3, "blade", "epic");
    const save = saveWith([cheap, pricey, equipped], requests);
    save.gear.equipped = { meleeWeapon: 3 };
    expect(
      requestMatchesInBag(save, catalog, requests[0]!).map((r) => r.item.uid),
    ).toEqual([2, 1]);
    const r = fillBuyRequest(save, catalog, config, 0);
    const gold = requestPayout(resolved(pricey), config);
    expect(r).toMatchObject({ ok: true, gold });
    expect(r.message).toBe(`Trader paid ${gold}g for ${resolved(pricey).name}`);
    expect(r.save.gold).toBe(10 + gold);
    expect(r.save.gear.items.map((i) => i.uid)).toEqual([1, 3]);
    expect(r.save.shops.requests).toEqual([requests[1]]);

    const none = fillBuyRequest(r.save, catalog, config, 0);
    expect(none).toMatchObject({
      ok: false,
      gold: 0,
      message: "No matching item in your bag",
    });
    expect(none.save).toBe(r.save);
    expect(fillBuyRequest(r.save, catalog, config, 5).message).toBe(
      "Request gone",
    );
    const noList = saveWith([], []);
    noList.shops = { trader: null, blacksmith: null };
    expect(fillBuyRequest(noList, catalog, config, 0).ok).toBe(false);
  });

  it("normalizes saved requests, dropping bad rows", () => {
    expect(normalizeSaveRequests(undefined)).toBeNull();
    expect(
      normalizeSaveRequests([
        { kind: "base", baseId: "blade" },
        { kind: "base" },
        { kind: "unique", uniqueId: "x" },
        { kind: "unique", uniqueId: 3 },
        { kind: "type", itemType: "ring", minRarity: "rare" },
        { kind: "type", itemType: "nope", minRarity: "rare" },
        { kind: "type", itemType: "ring", minRarity: "nope" },
        { kind: "other" },
        null,
        "x",
      ]),
    ).toEqual([
      { kind: "base", baseId: "blade" },
      { kind: "unique", uniqueId: "x" },
      { kind: "type", itemType: "ring", minRarity: "rare" },
    ]);
  });
});
