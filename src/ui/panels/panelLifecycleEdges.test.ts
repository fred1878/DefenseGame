import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import {
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { restoreFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { asScene, fakeScene } from "../../test/fakeScene";
import { SaveMenuPanel } from "./SaveMenuPanel";
import { ShopPanel } from "./ShopPanel";

function saveMenu() {
  const scene = fakeScene();
  const onDismiss = vi.fn();
  const panel = new SaveMenuPanel(
    asScene(scene),
    () => createNewSave(),
    vi.fn(),
    vi.fn(),
    onDismiss,
  );
  return { panel, onDismiss };
}

function openShop(save = panelSave(1, 5000)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx("trader", true)),
  );
}

describe("SaveMenuPanel lifecycle edges", () => {
  afterEach(async () => {
    await restoreFontLoading();
  });

  it("ignores a close after destroy and refuses a reopen", () => {
    const { panel, onDismiss } = saveMenu();
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // A late close is a no-op, and a reopen after destroy is a bug, not a show.
    panel.close();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(() => panel.reopen()).toThrow(/after destroy/);
  });

  it("does nothing when an open panel is reopened", () => {
    const { panel, onDismiss } = saveMenu();
    const rows = panel.e2eTapTargets();
    panel.reopen();
    expect(panel.e2eTapTargets()).toEqual(rows);
    expect(onDismiss).not.toHaveBeenCalled();
    panel.destroy();
  });
});

describe("ShopPanel lifecycle edges", () => {
  beforeEach(resetGearPanelMemory);
  afterEach(async () => {
    resetGearPanelMemory();
    await restoreFontLoading();
  });

  it("does not lock a held slip on the Buy tab", () => {
    const save = panelSave(1, 5000);
    save.shops.trader = [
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
    ];
    const h = openShop(save);
    expect(h.ids()).toContain("shop-card-0");
    const before = h.save().gear.lockedUids;
    h.hold("shop-card-0");
    expect(h.save().gear.lockedUids).toEqual(before);
  });

  it("destroys only once", () => {
    const h = openShop();
    h.panel.destroy();
    expect(() => h.panel.destroy()).not.toThrow();
  });
});
