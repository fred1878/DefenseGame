import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  inventoryPanelCtx,
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { restoreFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { asScene, fakeScene } from "../../test/fakeScene";
import { talentFixture } from "../../test/talentFixture";
import { InventoryPanel } from "./InventoryPanel";
import { ShopPanel } from "./ShopPanel";
import { TalentPanel } from "./TalentPanel";

function openInventory(save = panelSave(1, 0)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new InventoryPanel(scene, get, change, dismiss, inventoryPanelCtx),
  );
}

function openShop(save: SaveGame) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx("trader", true)),
  );
}

/** The bag tiles and slot cells a panel keeps, for badges e2e does not list. */
type InventoryInternals = {
  tiles: Array<{
    tile: {
      tap: { zone: { emit(event: string): void } };
      infoTap: { zone: { emit(event: string): void } };
    };
  }>;
  slots: Array<{ infoView: unknown }>;
  state: { view: string };
  onTile(key: number | null): void;
  onHold(key: number | null): void;
};

describe("InventoryPanel guards on empty cells", () => {
  beforeEach(resetGearPanelMemory);
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
  });

  it("opens no item card from an empty bag tile's badge", () => {
    const h = openInventory();
    const internals = h.panel as unknown as InventoryInternals;
    const before = h.scene.made("container").length;
    internals.tiles[0]!.tile.infoTap.zone.emit("pointerup");
    expect(h.scene.made("container").length).toBe(before);
  });

  it("ignores a tap and a hold on an empty bag tile", () => {
    const h = openInventory(panelSave(1, 0, [owned(1, "leather_cap")]));
    const internals = h.panel as unknown as InventoryInternals;
    // Tile 0 holds the cap; tile 1 is empty.
    const empty = internals.tiles[1]!;
    const before = h.save();
    empty.tile.tap.zone.emit("pointerup");
    empty.tile.tap.zone.emit("pointerdown");
    empty.tile.tap.zone.emit("pointerup");
    expect(h.save()).toBe(before);
    expect(h.ids()).not.toContain("inv-equip");
  });

  it("ignores a bag tap on the Consumables tab when the slot holds nothing", () => {
    const h = openInventory();
    h.tap("inv-tab-consumables");
    const internals = h.panel as unknown as InventoryInternals;
    expect(internals.state.view).toBe("consumables");
    // A stale key must not select a consumable that is not there.
    internals.onTile(0);
    expect(h.ids()).not.toContain("inv-sell");
  });

  it("ignores a hold that names no item", () => {
    const h = openInventory(panelSave(1, 0, [owned(1, "leather_cap")]));
    const internals = h.panel as unknown as InventoryInternals;
    const before = h.save().gear.lockedUids;
    internals.onHold(null);
    expect(h.save().gear.lockedUids).toEqual(before);
  });
});

describe("ShopPanel slip and upgrade guards", () => {
  beforeEach(resetGearPanelMemory);
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
  });

  it("ignores a tap on a slip that holds nothing", () => {
    const h = openShop(panelSave(1, 5000));
    // Empty slots show a hint and carry no tap zone, so the only way a keyless
    // slip reaches the panel is a stale grid tap: the guard must drop it.
    const before = h.save();
    const tap = (
      h.panel as unknown as { onCardTap(card: { key: null }): void }
    ).onCardTap.bind(h.panel);
    tap({ key: null });
    expect(h.save()).toBe(before);
    expect(h.ids()).not.toContain("shop-buy");
  });

  it("reports a refused purchase after the purse empties mid-sheet", () => {
    const save = panelSave(1, 5000);
    save.buildings.trader = 0;
    const h = openShop(save);
    h.tap("shop-level-upgrade");
    expect(h.ids()).toContain("shop-upgrade-confirm");
    // The purse drops while the sheet is open: the buy fails, and the sheet
    // stays up to say what happened rather than closing under the tap.
    (h.save() as SaveGame).gold = 0;
    h.tap("shop-upgrade-confirm");
    expect(h.save().buildings.trader ?? 0).toBe(0);
    expect(h.ids()).toContain("shop-upgrade-close");
  });

  it("reads a missing building entry as level zero", () => {
    const save = panelSave(1, 5000);
    delete save.buildings.trader;
    const h = openShop(save);
    h.tap("shop-level-upgrade");
    h.tap("shop-upgrade-confirm");
    // The missing entry counts as level 0, so the buy levels it to 1.
    expect(h.save().buildings.trader).toBe(1);
    expect(h.save().gold).toBeLessThan(5000);
    expect(h.texts().join("\n")).toMatch(/Level 1/);
  });
});

describe("TalentPanel without saved talents", () => {
  afterEach(async () => {
    await restoreFontLoading();
  });

  it("paints an empty talent state for a save that never held one", () => {
    const save = panelSave(1, 100);
    delete (save as Partial<SaveGame>).talents;
    const scene = fakeScene();
    Object.assign(scene.textures, {
      addBase64: () => {},
      on: () => {},
      off: () => {},
    });
    const panel = new TalentPanel(
      asScene(scene),
      () => save,
      vi.fn(),
      vi.fn(),
      talentFixture(),
    );
    expect(save.talents).toBeUndefined();
    // The board is built from an empty state, not from the missing field.
    expect(Object.keys(panel.e2eTapTargets()).length).toBeGreaterThan(0);
    panel.destroy();
  });
});
