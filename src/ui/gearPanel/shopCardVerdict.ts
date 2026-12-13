/**
 * A shop slip's verdict and compare band: what would change against the gear
 * you wear, and whether a bag piece is worth keeping.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { requestMatchesInBag, requestPayout } from "../../gear/buyRequests";
import { isItemLocked } from "../../gear/inventory";
import type { CompareRow } from "../../gear/gearCompare";
import { setTotals } from "../../gear/setBonuses";
import { equippedItems, type ResolvedItem } from "../../gear/itemStats";
import type { GearCatalog } from "../../gear/gearTypes";
import { setProgressDetails } from "../../gear/setBonuses";
import type { GearPanelContext, PanelEntry } from "./gearPanelLogic";
import {
  draftItemCompare,
  itemTypeShort,
  ownedItemCompare,
  type CompareView,
} from "./gearPanelView";

/** A flat tag on a card: what the item is beyond its numbers. */

export type CardFlagTone = "gold" | "violet" | "blue" | "rose" | "orange";

export type CardFlag = { text: string; tone: CardFlagTone };

/** One change on a card's compare band ("▲8 armour"). */

export type CardBandChange = { text: string; better: boolean };

/**
 * A bag slip's verdict: let the piece go, or keep it, and the one fact that
 * decides it, so the Sell tab answers the question it asks.
 */
export type CardVerdict = {
  action: "sell" | "keep";
  reason: string;
};

/**
 * The band along the foot of a card: what it is measured against and the
 * changes that decide the purchase, so the answer is on the slip instead of
 * behind a tap. A bag slip carries a verdict in the same row instead of the
 * compare changes: the stock slips decide a purchase, the bag slips a sale.
 */
export type CardBand = {
  lead: string;
  changes: CardBandChange[];
  verdict?: CardVerdict;
};

function deltaSize(delta: string): number {
  const n = Number.parseFloat(delta.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * The band a card carries for an item: what it replaces and the two biggest
 * changes, so the reason to buy (or not) is on the slip. The against name
 * drops its rarity — the card's own rarity line is the one that matters.
 *
 * Each change carries its total as well as its delta — "48 armour ▲8", not a
 * bare "▲8 armour": a delta says how much a piece moves a stat, the total says
 * what the stat becomes, and a purchase is decided on where the number lands.
 */
function compareBand(cmp: CompareView): CardBand {
  const against = cmp.against.replace(/\s*\([^)]*\)$/, "");
  // A gained or lost unique effect leads the band: no stat delta can outrank
  // gaining an aura, and "No stat change" must not hide one.
  const effects = cmp.rows.filter((r) => r.effect);
  const stats = cmp.rows.filter((r) => !r.effect);
  const changes = [
    ...effects,
    ...stats.sort((a, b) => deltaSize(b.delta) - deltaSize(a.delta)),
  ]
    .slice(0, 2)
    .map((r) => ({
      // The card's meta line already says Melee or Ranged, so the band keeps
      // only the fact ("48 armour ▲8") and leaves room for the lead.
      text: r.effect
        ? `${r.better ? "Gains" : "Loses"} ${r.label}`
        : `${r.to} ${r.label.replace(/^(melee|ranged)\s+/i, "").toLowerCase()} ${r.delta}`,
      better: r.better,
    }));
  return {
    lead: changes.length > 0 ? `vs ${against}` : "No stat change",
    changes,
  };
}

/**
 * The flat tags an item earns: an authored unique, its set progress, then its
 * first trait — the three things that make a piece special rather than strong.
 * Two at most, since the row has to stay one line.
 */
export function itemFlags(
  catalog: GearCatalog,
  save: SaveGame,
  r: ResolvedItem,
): CardFlag[] {
  const flags: CardFlag[] = [];
  if (r.unique) flags.push({ text: "Unique", tone: "violet" });
  const set = setProgressDetails(
    catalog,
    equippedItems(catalog, save.gear),
    r,
  )[0];
  const count = set?.label.match(/(\d+\/\d+)$/)?.[1];
  if (count) flags.push({ text: `Set ${count}`, tone: "blue" });
  const trait = r.traits[0];
  if (trait) flags.push({ text: trait.label, tone: "gold" });
  return flags.slice(0, 2);
}

/**
 * Whose copy of `uniqueId` the player holds, ignoring `exceptUid` (the copy
 * being sold): worn on the body, in the bag, or not at all.
 */
function uniqueOwnership(
  gear: SaveGame["gear"],
  uniqueId: string,
  exceptUid?: number,
): "equipped" | "owned" | null {
  const copies = gear.items.filter(
    (i) => i.uniqueId === uniqueId && i.uid !== exceptUid,
  );
  if (copies.length === 0) return null;
  const worn = new Set(Object.values(gear.equipped));
  return copies.some((i) => worn.has(i.uid)) ? "equipped" : "owned";
}

/**
 * The biggest stat change of a compare, or null when nothing about it helps.
 * Effect rows read "GAINED", not a number, so they never become a sell reason;
 * a unique that only hands over an effect earns its keep in the unique rule.
 */
function biggestGain(rows: readonly CompareRow[]): CompareRow | null {
  let best: CompareRow | null = null;
  for (const r of rows) {
    if (!r.better || r.effect) continue;
    if (!best || deltaSize(r.delta) > deltaSize(best.delta)) best = r;
  }
  return best;
}

/**
 * The set this piece would finish: a top threshold the worn gear is short of
 * and that this piece reaches. Counted with and without it, because each kind
 * counts its own way (a family counts affixes, an authored set and a subtype
 * set count items).
 */
function finishedSet(
  catalog: GearCatalog,
  gear: SaveGame["gear"],
  r: ResolvedItem,
): string | null {
  const worn = equippedItems(catalog, gear);
  const before = setTotals(catalog, worn).progress;
  for (const p of setTotals(catalog, [...worn, r]).progress) {
    const top = p.bonuses[p.bonuses.length - 1];
    if (!top || p.pieces < top.pieces) continue;
    const was = before.find((b) => b.kind === p.kind && b.id === p.id);
    if ((was?.pieces ?? 0) < top.pieces) return p.label;
  }
  return null;
}

/**
 * What the trader's requests ask out of the bag: each request's best-paying
 * match, and what it pays for it. Empty at a shop that posts no requests.
 */
export function requestAsks(
  ctx: GearPanelContext,
  save: SaveGame,
): { uid: number; gold: number }[] {
  const shop = ctx.shop;
  if (shop?.id !== "trader") return [];
  const config = shop.ctx.shops.trader.requests;
  const asks: { uid: number; gold: number }[] = [];
  for (const request of save.shops.requests ?? []) {
    // The matches come best-paying first, so the first is the one it wants.
    const best = requestMatchesInBag(save, ctx.catalog, request)[0];
    if (!best) continue;
    asks.push({ uid: best.item.uid, gold: requestPayout(best, config) });
  }
  return asks;
}

/**
 * A bag slip's verdict, one rule read in order: KEEP when the piece fills an
 * empty slot or beats what the player wears in it, would finish a set, or is a
 * unique — the band names the fact. SELL otherwise, and the band says why: a
 * stall's request asks for it (with what that pays), or nothing about it beats
 * the worn piece. The tab never calls a piece junk: that would teach nothing.
 */
export function sellVerdict(
  ctx: GearPanelContext,
  save: SaveGame,
  r: ResolvedItem,
  uid: number,
  cmp: CompareView,
): CardVerdict {
  // A piece with no counterpart has nothing to beat: the slot wants it.
  if (cmp.against === "Empty slot") {
    const slot = itemTypeShort(r.base.type).toLowerCase();
    return { action: "keep", reason: `fills your empty ${slot}` };
  }
  const gain = biggestGain(cmp.rows);
  if (gain) {
    const against = cmp.against.replace(/\s*\([^)]*\)$/, "");
    const delta = gain.delta.replace("▲", "+").replace("▼", "−");
    return {
      action: "keep",
      reason: `${delta} ${gain.label} over ${against}`,
    };
  }
  const set = finishedSet(ctx.catalog, save.gear, r);
  if (set) return { action: "keep", reason: `completes the ${set} set` };
  if (r.unique) {
    // The first copy is worth keeping for what only it does; a spare is still
    // worth selling, and the trader's request pays best for it.
    const uniqueId = r.unique.id;
    const spare = uniqueOwnership(save.gear, uniqueId, uid) !== null;
    if (!spare) {
      return {
        action: "keep",
        reason: "a unique — nothing else rolls like it",
      };
    }
    const ask = requestAsks(ctx, save).find((a) => a.uid === uid);
    return ask
      ? { action: "sell", reason: `the trader asks for it · ${ask.gold}g` }
      : { action: "sell", reason: "a spare — you already own this one" };
  }
  const ask = requestAsks(ctx, save).find((a) => a.uid === uid);
  if (ask) {
    return { action: "sell", reason: `the trader asks for it · ${ask.gold}g` };
  }
  return { action: "sell", reason: "beats nothing you wear" };
}

/**
 * The band an item card carries: its own state when it has one, a verdict on
 * the Sell tab, else what it would change against the gear you wear.
 */
export function itemBand(
  entry: PanelEntry & { kind: "item" },
  save: SaveGame,
  selling: boolean,
  ctx: GearPanelContext,
  soldOut: boolean,
): CardBand {
  if (soldOut) return { lead: "Sold out", changes: [] };
  if (!selling) {
    return compareBand(draftItemCompare(ctx.catalog, save.gear, entry.item));
  }
  // A locked piece has no verdict to give: the player already said no.
  if (isItemLocked(save.gear, entry.key)) {
    return {
      lead: "",
      changes: [],
      verdict: { action: "keep", reason: "locked — hold it to unlock" },
    };
  }
  const cmp = ownedItemCompare(ctx.catalog, save.gear, entry.key);
  return {
    lead: "",
    changes: [],
    verdict: sellVerdict(ctx, save, entry.item, entry.key, cmp),
  };
}
