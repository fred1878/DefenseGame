import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import type { GearCatalog } from "../../gear/gearTypes";
import {
  inventoryPanelCtx,
  owned,
  panelCatalog,
  panelLoot,
  panelSave,
  resetGearPanelMemory,
} from "../../test/gearPanelFixture";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { CodexGrid } from "./codexGrid";
import { GEAR_CARD, InventoryPanel } from "./InventoryPanel";
import { InventoryFilterChips } from "./inventoryFilterChips";

function open(save = panelSave(1, 100), textures?: string[]) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new InventoryPanel(scene, get, change, dismiss, inventoryPanelCtx),
    textures,
  );
}

/** A ring with enough extra stats to fill two hero stat pages. */
function richCatalog(): GearCatalog {
  return {
    ...panelCatalog,
    bases: {
      ...panelCatalog.bases,
      rich_ring: {
        ...panelCatalog.bases.copper_ring!,
        id: "rich_ring",
        name: "Rich Ring",
        modifiers: [
          { stat: "elementDamagePct", element: "fire", value: 5 },
          { stat: "moveSpeedPct", value: 5 },
          { stat: "spellPowerPct", value: 5 },
          { stat: "lifestealPct", value: 2 },
        ],
      },
    },
  };
}

/** The expanded item card's root: the one container above the panel's depth. */
function itemCard(h: ReturnType<typeof open>) {
  return h.scene
    .made("container")
    .filter((c) => c.last("setDepth")?.[0] === 560);
}

/** The gear card: the graphics painted at its rect. */
function gearCardBox(h: ReturnType<typeof open>) {
  const found = h.scene
    .made("graphics")
    .find((g) =>
      g
        .callsTo("fillRoundedRect")
        .some(
          ([x, y, w, height]) =>
            x === GEAR_CARD.x &&
            y === GEAR_CARD.y &&
            w === GEAR_CARD.w &&
            height === GEAR_CARD.h,
        ),
    );
  if (!found) throw new Error("no graphics painted at the gear card rect");
  return found;
}

describe("InventoryPanel", () => {
  // Same-file sort/filter tests; bootPublicConfig also forgets tab memory each file.
  beforeEach(resetGearPanelMemory);
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
    vi.restoreAllMocks();
  });

  it("shows 12 slots (relic included), an empty bag and disabled actions", () => {
    const h = open();
    const ids = h.ids();
    expect(ids.filter((i) => i.startsWith("inv-slot-"))).toHaveLength(12);
    expect(ids.filter((i) => /^inv-bag-\d+$/.test(i))).toEqual([]);
    expect(ids.filter((i) => i.startsWith("inv-bag-info-"))).toEqual([]);
    expect(ids).not.toContain("inv-equip");
    expect(ids).not.toContain("inv-sell");
    expect(h.texts().join("\n")).toContain(
      `Night 1 · 0/${panelLoot.inventoryCapacity} items in bag`,
    );
  });

  it("keeps the Equip and Sell buttons inside the canvas", () => {
    const h = open(panelSave(1, 0, [owned(1, "leather_cap")]));
    h.tap("inv-bag-0");
    for (const id of ["inv-equip", "inv-sell"]) {
      const z = h.zone(id);
      expect(z.y + Number(z.height) / 2).toBeLessThanOrEqual(GAME.height - 8);
    }
    h.panel.destroy();
  });

  it("locks a held bag item and greys its Sell", () => {
    const h = open(panelSave(1, 0, [owned(1, "leather_cap")]));
    h.hold("inv-bag-0");
    expect(h.save().gear.lockedUids).toEqual([1]);
    expect(h.texts().join("\n")).toMatch(/Locked Leather Cap/);
    // A hold is not a tap: the item is not selected, so Sell has no target.
    expect(h.ids()).not.toContain("inv-sell");
    h.hold("inv-bag-0");
    expect(h.save().gear.lockedUids).toEqual([]);
    expect(h.texts().join("\n")).toMatch(/Unlocked Leather Cap/);
  });

  it("selects, equips, unequips and sells", () => {
    const h = open(
      panelSave(2, 0, [owned(1, "leather_cap"), owned(2, "iron_sword")]),
    );
    h.tap("inv-bag-0");
    expect(h.ids()).toEqual(expect.arrayContaining(["inv-equip", "inv-sell"]));
    h.tap("inv-bag-0"); // toggle off
    expect(h.ids()).not.toContain("inv-equip");
    h.tap("inv-bag-0");
    h.tap("inv-equip");
    const equipped = Object.values(h.save().gear.equipped);
    expect(equipped).toHaveLength(1);
    const slot = Object.keys(h.save().gear.equipped)[0]!;
    // Selection follows the item into its slot; tapping the slot toggles it.
    expect(h.texts().join("\n")).toMatch(/IF UNEQUIPPED/);
    h.tap(`inv-slot-${slot}`);
    expect(h.ids()).not.toContain("inv-unequip");
    h.tap(`inv-slot-${slot}`);
    h.tap("inv-unequip");
    expect(Object.values(h.save().gear.equipped)).toHaveLength(0);
    expect(h.ids()).toContain("inv-equip"); // still selected, now in the bag
    h.tap("inv-sell");
    expect(h.save().gear.items).toHaveLength(1);
    expect(h.save().gold).toBeGreaterThan(0);
    h.tap("inv-sort");
    expect(h.texts().join("\n")).toMatch(/Rarity/);
    h.tap("inv-close");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("closes without tearing down, and reopens on the current save", () => {
    const h = open(panelSave(1, 0, [owned(1, "leather_cap")]));
    const built = h.scene.created.length;

    h.tap("inv-close");
    // A closed panel keeps every object but reports no tap targets.
    expect(h.ids()).toEqual([]);
    expect(h.scene.created).toHaveLength(built);
    expect(h.onDismiss).toHaveBeenCalledTimes(1);

    // Town applies a change while it is closed; reopening refreshes from it.
    h.onChange(panelSave(2, 500));
    h.panel.reopen();
    expect(h.scene.created).toHaveLength(built);
    expect(h.ids()).toContain("inv-close");
    expect(h.texts().join("\n")).toContain("Night 2");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);

    // Destroying the kept panel dismisses once more and drops its targets.
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(2);
    expect(h.ids()).toEqual([]);
  });

  it("lists the unique codex and hides the names not found yet", () => {
    const h = open(panelSave(3, 0));
    expect(h.texts().join("\n")).toContain("0/1");
    h.tap("inv-tab-uniques");
    const text = h.texts().join("\n");
    expect(text).toContain("???");
    expect(text).toContain("LEGENDARY · Melee");
    expect(text).toContain("Not yet found");
    expect(h.ids()).not.toContain("inv-codex-0");
    h.tap("inv-tab-gear");
    expect(h.ids()).toContain("inv-slot-helm");
    h.panel.destroy();
  });

  it("holds the bag and slots under the codex, then gives them back", () => {
    const h = open(panelSave(2, 0, [owned(1, "leather_cap")]));
    expect(h.ids()).toEqual(
      expect.arrayContaining(["inv-bag-0", "inv-slot-helm"]),
    );
    h.tap("inv-tab-uniques");
    const under = h.ids();
    expect(under).not.toContain("inv-bag-0");
    expect(under).not.toContain("inv-slot-helm");
    expect(under).not.toContain("inv-sort");
    h.tap("inv-tab-gear");
    h.tap("inv-bag-0");
    expect(h.ids()).toContain("inv-equip");
    h.panel.destroy();
  });

  it("keeps hidden gear controls disabled when the codex refreshes", () => {
    const items = [
      owned(1, "rich_ring"),
      ...Array.from({ length: 22 }, (_, i) => owned(i + 2, "leather_cap")),
    ];
    const save = panelSave(1, 0, items, { ring1: 1 });
    const h = openPanel(
      save,
      (scene, get, change, dismiss) =>
        new InventoryPanel(scene, get, change, dismiss, {
          ...inventoryPanelCtx,
          catalog: richCatalog(),
        }),
    );
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "inv-stats-next",
        "inv-slot-info-ring1",
        "inv-bag-info-0",
        "inv-next",
      ]),
    );
    h.tap("inv-tab-uniques");
    // A group tap refreshes the panel while the codex still covers the body.
    h.tap("inv-codex-group-missing");
    const under = h.ids();
    for (const id of [
      "inv-stats-next",
      "inv-slot-info-ring1",
      "inv-bag-info-0",
      "inv-prev",
      "inv-next",
      "inv-sort",
    ]) {
      expect(under).not.toContain(id);
    }
    h.tap("inv-tab-gear");
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "inv-stats-next",
        "inv-slot-info-ring1",
        "inv-bag-info-0",
        "inv-next",
      ]),
    );
    h.panel.destroy();
  });

  it("hides the gear card under the codex and shows it on the Gear tab", () => {
    const h = open(panelSave(2, 0, [owned(1, "leather_cap")]));
    const card = gearCardBox(h);
    expect(card.visible).toBe(true);
    h.tap("inv-tab-uniques");
    expect(card.visible).toBe(false);
    h.tap("inv-tab-gear");
    expect(card.visible).toBe(true);
    h.panel.destroy();
  });

  it("shows a found unique with its night and opens its info card", () => {
    const s = panelSave(4, 0);
    s.discoveredUniques = { emberbrand: 2 };
    const h = open(s);
    h.tap("inv-tab-uniques");
    const text = h.texts().join("\n");
    expect(text).toContain("Emberbrand");
    expect(text).toContain("Night 2");
    expect(text).toContain("1/1");
    // Its set row counts the other Emberwake members still missing.
    expect(text).toContain("Emberwake 1/5");
    expect(h.ids()).toContain("inv-codex-0");
    h.tap("inv-codex-0");
    // The info card's identity fields prove the overlay opened.
    expect(h.texts().join("\n")).toContain("uid");
    h.panel.destroy();
  });

  it("filters the codex to the missing rows and back", () => {
    const s = panelSave(3, 0);
    s.discoveredUniques = { emberbrand: 2 };
    const h = open(s);
    h.tap("inv-tab-uniques");
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "inv-codex-group-all",
        "inv-codex-group-magic",
        "inv-codex-group-missing",
      ]),
    );
    expect(h.ids()).toContain("inv-codex-0");
    h.tap("inv-codex-group-missing");
    expect(h.ids()).not.toContain("inv-codex-0");
    expect(h.texts().join("\n")).not.toContain("Emberbrand");
    h.tap("inv-codex-group-all");
    expect(h.ids()).toContain("inv-codex-0");
    expect(h.texts().join("\n")).toContain("Emberbrand");
    h.panel.destroy();
  });

  it("opens the sets view with each set's progress, pieces and reward", () => {
    const s = panelSave(3, 0);
    s.discoveredUniques = { emberbrand: 2 };
    const h = open(s);
    h.tap("inv-tab-uniques");
    h.tap("inv-codex-group-sets");
    const text = h.texts().join("\n");
    expect(text).toContain("Emberwake");
    expect(text).toContain("Reward 250g");
    expect(text).toContain("1/5");
    expect(text).toContain("Emberbrand");
    // The set page gives the card grid up: no card is tappable.
    expect(h.ids()).not.toContain("inv-codex-0");
    h.tap("inv-codex-group-all");
    expect(h.ids()).toContain("inv-codex-0");
    h.panel.destroy();
  });

  it("compares and equips a ring into the other ring slot", () => {
    const h = open(
      panelSave(
        2,
        0,
        [
          owned(1, "copper_ring"),
          owned(2, "copper_ring"),
          owned(3, "copper_ring"),
        ],
        { ring1: 1, ring2: 2 },
      ),
    );
    h.tap("inv-bag-0");
    const chips = h.scene
      .made("rectangle")
      .filter((r) => r.args[2] === 68 && r.args[3] === 20);
    expect(chips).toHaveLength(2);
    chips[1]!.emit("pointerup");
    h.tap("inv-equip");
    expect(h.save().gear.equipped).toEqual({ ring1: 1, ring2: 3 });
  });

  it("opens a bag item's card from its info badge", () => {
    const h = open(panelSave(2, 0, [owned(1, "leather_cap")]));
    expect(itemCard(h)).toHaveLength(0);
    h.tap("inv-bag-info-0");
    expect(itemCard(h)).toHaveLength(1);
    expect(itemCard(h)[0]!.last("setVisible")).toEqual([true]);
    h.panel.destroy();
  });

  it("opens an item's card from the detail box info button", () => {
    const h = open(panelSave(2, 0, [owned(1, "leather_cap")]));
    h.tap("inv-bag-0");
    expect(itemCard(h)).toHaveLength(0);
    h.tap("inv-item-info");
    expect(itemCard(h)).toHaveLength(1);
    expect(itemCard(h)[0]!.last("setVisible")).toEqual([true]);
    h.panel.destroy();
  });

  it("opens an equipped slot's card from its info badge", () => {
    const h = open(
      panelSave(2, 0, [owned(2, "iron_sword")], { meleeWeapon: 2 }),
    );
    expect(itemCard(h)).toHaveLength(0);
    h.tap("inv-slot-info-meleeWeapon");
    expect(itemCard(h)).toHaveLength(1);
    expect(itemCard(h)[0]!.last("setVisible")).toEqual([true]);
    h.panel.destroy();
  });

  it("re-fits once the title font loads, and not after a teardown", async () => {
    // The panel re-fits its labels when the web font arrives on a cold cache.
    const { settle } = stubFontLoading();
    const refresh = vi.spyOn(
      InventoryPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );
    const live = open(panelSave(1, 0, [owned(1, "leather_cap")]));
    // The hook re-rasterises each live Text through `style.update` first.
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const atOpen = refresh.mock.calls.length;
    expect(await settle()).toBeGreaterThan(1);
    expect(refresh.mock.calls.length).toBe(atOpen + 1);
    expect(live.ids()).toContain("inv-close");

    // A panel gone before the font lands must not refresh itself again.
    const late = open(panelSave(2, 0));
    for (const t of late.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    late.panel.destroy();
    const beforeLate = refresh.mock.calls.length;
    await settle();
    expect(refresh.mock.calls.length).toBe(beforeLate);
  });

  it("lays the codex chips out again when the title font arrives", async () => {
    // A cold codex measured its chips in the fallback face; the face's arrival
    // must re-measure the row, not only the labels.
    const { settle } = stubFontLoading();
    const relayout = vi.spyOn(CodexGrid.prototype, "relayout");
    const live = open(panelSave(2, 0, [owned(1, "leather_cap")]));
    live.tap("inv-tab-uniques");
    // The hook re-renders every text it tracks, the codex cards included.
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const before = relayout.mock.calls.length;
    await settle();
    expect(relayout.mock.calls.length).toBe(before + 1);
    expect(live.ids()).toContain("inv-codex-group-all");
    live.panel.destroy();
  });

  it("lays the gear filter chips out again when the title font arrives", async () => {
    // The cold row measured its chips in the fallback face; the face's arrival
    // must repaint the pills, not only the text.
    const { settle } = stubFontLoading();
    const relayout = vi.spyOn(InventoryFilterChips.prototype, "relayout");
    const live = open(
      panelSave(2, 0, [owned(1, "leather_cap"), owned(2, "iron_sword")]),
    );
    // The hook re-renders each live Text through `style.update` first.
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const labels = live.scene
      .made("text")
      .filter((t) =>
        ["ALL", "WEAPONS", "ARMOUR", "JEWELLERY"].includes(
          String(t.last("setText")?.[0]),
        ),
      );
    expect(labels).toHaveLength(4);
    // The cold labels measured zero wide in this fake scene; the real face
    // gives every chip a wider box.
    const before = Number(live.zone("inv-chip-all").width);
    for (const label of labels) label.width = 30;
    await settle();
    expect(relayout).toHaveBeenCalled();
    expect(Number(live.zone("inv-chip-all").width)).toBeGreaterThan(before);
    live.panel.destroy();
  });

  it("filters the bag with the gear chips and hides them on other tabs", () => {
    const save = panelSave(2, 0, [
      owned(1, "leather_cap"),
      owned(2, "iron_sword"),
    ]);
    save.consumables = { minor_healing_potion: 1 };
    const h = open(save);
    const bagCount = () =>
      h.ids().filter((id) => /^inv-bag-\d+$/.test(id)).length;
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "inv-chip-all",
        "inv-chip-weapons",
        "inv-chip-armour",
        "inv-chip-jewellery",
      ]),
    );
    // Consumables have their own tab, so the gear row has no dead chip.
    expect(h.ids()).not.toContain("inv-chip-consumables");
    expect(bagCount()).toBe(2);
    h.tap("inv-chip-weapons");
    expect(bagCount()).toBe(1);
    h.tap("inv-chip-armour");
    expect(bagCount()).toBe(1);
    h.tap("inv-chip-all");
    expect(bagCount()).toBe(2);
    h.tap("inv-tab-uniques");
    expect(h.ids().filter((id) => id.startsWith("inv-chip-"))).toEqual([]);
    h.tap("inv-tab-consumables");
    expect(h.ids().filter((id) => id.startsWith("inv-chip-"))).toEqual([]);
    h.tap("inv-tab-gear");
    expect(h.ids()).toContain("inv-chip-all");
    h.panel.destroy();
  });

  it("pages more than eight hero stat rows with the stat pager", () => {
    const save = panelSave(1, 0, [owned(1, "rich_ring")], { ring1: 1 });
    const h = openPanel(
      save,
      (scene, get, change, dismiss) =>
        new InventoryPanel(scene, get, change, dismiss, {
          ...inventoryPanelCtx,
          catalog: richCatalog(),
        }),
    );
    expect(h.zone("inv-stats-next").x).toBe(304);
    expect(h.texts()).toContain("1/2");
    expect(h.texts()).toContain("Max HP");
    expect(h.texts()).not.toContain("Lifesteal");
    h.tap("inv-stats-next");
    expect(h.zone("inv-stats-prev").x).toBe(236);
    expect(h.texts()).toContain("2/2");
    expect(h.texts()).toContain("Lifesteal");
    h.tap("inv-stats-prev");
    expect(h.texts()).toContain("1/2");
    expect(h.texts()).not.toContain("Lifesteal");
    h.panel.destroy();
  });

  it("pages the unique codex with its own arrows", () => {
    const template = panelCatalog.uniques.emberbrand!;
    const uniques = { ...panelCatalog.uniques };
    const found: Record<string, number> = {};
    for (let i = 0; i < 20; i++) {
      const id = `unique_${i}`;
      uniques[id] = { ...template, name: `Unique ${i}`, price: 100 };
      found[id] = 2;
    }
    const save = panelSave(2, 0);
    save.discoveredUniques = found;
    const h = openPanel(
      save,
      (scene, get, change, dismiss) =>
        new InventoryPanel(scene, get, change, dismiss, {
          ...inventoryPanelCtx,
          catalog: { ...panelCatalog, uniques },
        }),
    );
    h.tap("inv-tab-uniques");
    expect(h.ids()).toContain("inv-codex-next");
    h.tap("inv-codex-next");
    expect(h.texts().join("\n")).toContain("2/2");
    h.tap("inv-codex-prev");
    expect(h.texts().join("\n")).toContain("1/2");
    h.panel.destroy();
  });

  it("opens a found set piece's info card and names its ownership", () => {
    const s = panelSave(3, 0);
    s.discoveredUniques = { emberbrand: 2 };
    const h = open(s);
    h.tap("inv-tab-uniques");
    h.tap("inv-codex-group-sets");
    expect(h.texts().join("\n")).toContain("Emberbrand · Not owned");
    expect(h.ids().filter((id) => id.startsWith("inv-codex-piece-"))).toEqual([
      "inv-codex-piece-embers-emberbrand",
    ]);
    h.tap("inv-codex-piece-embers-emberbrand");
    expect(h.texts().join("\n")).toContain("uid");
    h.panel.destroy();
  });

  it("pages a full bag and lists consumables, without icon textures", () => {
    const items = Array.from({ length: 25 }, (_, i) =>
      owned(i + 1, "leather_cap"),
    );
    const s = panelSave(1, 0, items);
    s.consumables = { minor_healing_potion: 2 };
    const h = open(s, []);
    expect(h.ids()).toContain("inv-next");
    expect(h.ids()).toContain("inv-bag-info-0");
    h.tap("inv-next");
    expect(h.ids().filter((i) => /^inv-bag-\d+$/.test(i))).toHaveLength(4);
    expect(h.ids().filter((i) => i.startsWith("inv-bag-info-"))).toHaveLength(
      4,
    );
    h.tap("inv-prev");
    h.tap("inv-tab-consumables");
    expect(h.ids()).not.toContain("inv-sell");
    h.tap("inv-bag-0");
    expect(h.texts().join("\n")).toMatch(/Carrying 2\//);
    h.tap("inv-tab-gear");
    expect(h.ids().filter((i) => /^inv-bag-\d+$/.test(i))).toHaveLength(21);
  });
});

describe("InventoryPanel lifecycle", () => {
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
  });

  it("ignores a reopen while open and a second close or destroy", () => {
    const h = open(panelSave(1, 100, [owned(1, "leather_cap")]));
    // Already open: a reopen changes nothing.
    h.panel.reopen();
    expect(h.ids().length).toBeGreaterThan(0);
    h.panel.close();
    h.panel.close();
    h.panel.destroy();
    h.panel.destroy();
  });

  it("refuses a reopen after destroy", () => {
    const h = open();
    h.panel.destroy();
    expect(() => h.panel.reopen()).toThrow(/after destroy/);
  });
});
