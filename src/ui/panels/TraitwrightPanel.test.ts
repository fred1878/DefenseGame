import { afterEach, describe, expect, it, vi } from "vitest";
import type { GearCatalog, ItemTraitDef } from "../../gear/gearTypes";
import { owned, panelCatalog, panelSave } from "../../test/gearPanelFixture";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { TRAITWRIGHT_TILES } from "../gearPanel/traitwrightPanelView";
import { TraitwrightPanel } from "./TraitwrightPanel";

const trait = (
  id: string,
  extra: Partial<ItemTraitDef> = {},
): ItemTraitDef => ({
  id,
  label: id,
  weight: 10,
  minRarity: "magic",
  stackable: true,
  learnable: true,
  pricePoints: 5,
  effects: {},
  ...extra,
});

const catalog: GearCatalog = {
  ...panelCatalog,
  traits: {
    keen: trait("keen", {
      label: "Keen",
      pricePoints: 12,
      effects: { modifiers: [{ stat: "critChancePct", value: 4 }] },
    }),
    runed: trait("runed", { label: "Runed", minRarity: "rare" }),
    hollow: trait("hollow", {
      label: "Hollow",
      minRarity: "rare",
      learnable: false,
    }),
  },
};

const withTrait = (uid: number) =>
  owned(uid, "iron_sword", {
    rarity: "rare",
    itemLevel: 5,
    traits: ["keen"],
  });
const plain = (uid: number) =>
  owned(uid, "iron_sword", { rarity: "rare", itemLevel: 5 });

function open(save = panelSave(1, 5000, [withTrait(1)])) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new TraitwrightPanel(scene, get, change, dismiss, catalog),
  );
}

describe("TraitwrightPanel", () => {
  afterEach(async () => {
    await restoreFontLoading();
    vi.restoreAllMocks();
  });

  it("opens on the bag and shows the selected item's detail", () => {
    const h = open();
    expect(h.ids()).toEqual(expect.arrayContaining(["tw-close", "tw-item-0"]));
    expect(h.texts().join("\n")).not.toMatch(/Pick a bag item to work on/);

    h.tap("tw-item-0");
    expect(h.texts().join("\n")).toMatch(/Salvage/);
  });

  it("learns a trait by salvaging the item that carries it", () => {
    const h = open();
    h.tap("tw-item-0");
    h.tap("tw-salvage");
    expect(h.onChange).toHaveBeenCalledTimes(1);
    expect(h.save().learnedTraits).toContain("keen");
    expect(h.save().gear.items).toHaveLength(0);
  });

  it("imprints a learned trait onto another bag item for gold", () => {
    const save = {
      ...panelSave(1, 5000, [withTrait(1), plain(2)]),
      learnedTraits: ["keen"],
    };
    const h = open(save);
    h.tap("tw-item-1");
    h.tap("tw-trait-keen");
    expect(h.ids()).toContain("tw-imprint");
    h.tap("tw-imprint");
    expect(h.onChange).toHaveBeenCalled();
    expect(h.save().gear.items.find((i) => i.uid === 2)?.traits).toContain(
      "keen",
    );
    expect(h.save().gold).toBeLessThan(5000);
  });

  it("pages a long bag and clamps at both ends", () => {
    const items = Array.from({ length: TRAITWRIGHT_TILES + 3 }, (_, i) =>
      i < TRAITWRIGHT_TILES ? plain(i + 1) : withTrait(i + 1),
    );
    const h = open(panelSave(1, 5000, items));
    expect(h.ids()).toContain("tw-next");
    h.tap("tw-next");
    expect(h.ids()).toContain("tw-prev");
    h.tap("tw-prev");
    h.tap("tw-next");
    // The second page holds trait carriers, so salvage is offered there.
    h.tap("tw-item-0");
    expect(h.ids()).toContain("tw-salvage");
  });

  it("sorts the bag and pages a long known-trait list", () => {
    const many = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `t${i}`,
        trait(`t${i}`, { label: `A${String(i).padStart(2, "0")}` }),
      ]),
    );
    const h = openPanel(
      {
        ...panelSave(1, 5000, [plain(1), plain(2)]),
        learnedTraits: Object.keys(many),
      },
      (scene, get, change, dismiss) =>
        new TraitwrightPanel(scene, get, change, dismiss, {
          ...catalog,
          traits: many,
        }),
    );
    expect(h.ids()).toEqual(
      expect.arrayContaining(["tw-sort", "tw-traits-next"]),
    );
    h.tap("tw-sort");
    expect(h.texts().join("\n")).toMatch(/Bag order/);
    h.tap("tw-traits-next");
    expect(h.ids()).toEqual(
      expect.arrayContaining(["tw-trait-t10", "tw-trait-t11"]),
    );
  });

  it("opens an item's card from its info badge", () => {
    const h = open();
    // The card is the overlay container the panel builds at its own depth.
    const cards = () =>
      h.scene
        .made("container")
        .filter((c) => Number(c.last("setDepth")?.[0]) === 560);
    expect(cards()).toHaveLength(0);
    h.tap("tw-item-info-0");
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.last("setVisible")).toEqual([true]);
  });

  it("opens an item's card from the detail box info button", () => {
    const h = open();
    const cards = () =>
      h.scene
        .made("container")
        .filter((c) => Number(c.last("setDepth")?.[0]) === 560);
    h.tap("tw-item-0");
    expect(cards()).toHaveLength(0);
    const ui = h.panel as unknown as TraitwrightInternals;
    ui.detail.infoTap.zone.emit("pointerup");
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.last("setVisible")).toEqual([true]);
  });

  it("re-fits once the title font loads, and not after a teardown", async () => {
    // The panel re-fits its labels when the web font arrives on a cold cache.
    const { settle } = stubFontLoading();
    const refresh = vi.spyOn(
      TraitwrightPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );

    const live = open();
    // The hook re-rasterises each live Text through `style.update` first.
    for (const t of live.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const atOpen = refresh.mock.calls.length;
    expect(await settle()).toBeGreaterThan(1);
    expect(refresh.mock.calls.length).toBe(atOpen + 1);
    expect(live.ids()).toContain("tw-close");

    // A panel gone before the font lands must not refresh itself again.
    const late = open();
    for (const t of late.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    late.panel.destroy();
    const beforeLate = refresh.mock.calls.length;
    await settle();
    expect(refresh.mock.calls.length).toBe(beforeLate);
  });

  it("closes once and dismisses", () => {
    const h = open();
    h.tap("tw-close");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("toggles the bag order back to slot order", () => {
    const h = open();
    h.tap("tw-sort");
    expect(h.texts().join("\n")).toMatch(/Bag order/);
    // A second tap returns to the default order.
    h.tap("tw-sort");
    expect(h.texts().join("\n")).toMatch(/Level/);
  });

  it("clears a chosen trait when its chip is tapped again", () => {
    const save = {
      ...panelSave(1, 5000, [withTrait(1), plain(2)]),
      learnedTraits: ["keen"],
    };
    const h = open(save);
    h.tap("tw-item-1");
    h.tap("tw-trait-keen");
    expect(h.ids()).toContain("tw-imprint");
    h.tap("tw-trait-keen");
    // Nothing chosen: the imprint is no longer on offer.
    expect(h.ids()).not.toContain("tw-imprint");
  });

  it("ignores both actions when nothing is selected", () => {
    const h = open();
    const ui = h.panel as unknown as TraitwrightInternals;
    ui.selectItem(null);
    ui.onSalvage();
    ui.onImprint();
    expect(h.onChange).not.toHaveBeenCalled();
    expect(h.ids()).toContain("tw-close");
  });

  it("reports a refused salvage and leaves the save alone", () => {
    // A piece with no learnable trait: salvageTrait refuses it.
    const h = open(panelSave(1, 5000, [plain(1)]));
    const ui = h.panel as unknown as TraitwrightInternals;
    ui.selectItem(1);
    ui.onSalvage();
    expect(h.onChange).not.toHaveBeenCalled();
    expect(h.save().gear.items).toHaveLength(1);
  });

  it("reports a refused imprint when the gold is short", () => {
    const save = {
      ...panelSave(1, 1, [withTrait(1), plain(2)]),
      learnedTraits: ["keen"],
    };
    const h = open(save);
    h.tap("tw-item-1");
    h.tap("tw-trait-keen");
    const ui = h.panel as unknown as TraitwrightInternals;
    ui.onImprint();
    expect(h.onChange).not.toHaveBeenCalled();
    expect(h.texts().join("\n")).toMatch(/Not enough gold/);
  });

  it("does not hide an overlay the scene already removed", () => {
    const h = open();
    const ui = h.panel as unknown as TraitwrightInternals;
    ui.root.setActive(false);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });
});

type TraitwrightInternals = {
  root: { setActive(value: boolean): void };
  selectItem(uid: number | null): void;
  onSalvage(): void;
  onImprint(): void;
  detail: { infoTap: { zone: { emit(event: string): void } } };
};
