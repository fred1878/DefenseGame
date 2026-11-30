import { describe, expect, it } from "vitest";
import { panelCatalog, panelSave, owned } from "../../test/gearPanelFixture";
import type { GearCatalog, ItemTraitDef } from "../../gear/gearTypes";
import {
  createTraitwrightState,
  TRAITWRIGHT_TILES,
  traitwrightView,
} from "./traitwrightPanelView";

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

const view = (
  save: ReturnType<typeof panelSave>,
  state: Partial<ReturnType<typeof createTraitwrightState>> = {},
) =>
  traitwrightView(catalog, save, {
    ...createTraitwrightState(),
    ...state,
  });

const withTrait = (uid: number) =>
  owned(uid, "iron_sword", { rarity: "rare", itemLevel: 5, traits: ["keen"] });

describe("Traitwright view", () => {
  it("starts idle with both actions off", () => {
    const v = view(panelSave(1, 100));
    expect(v.tiles).toEqual([]);
    expect(v.actions).toEqual([
      expect.objectContaining({
        id: "salvage",
        label: "Salvage",
        enabled: false,
      }),
      expect.objectContaining({
        id: "imprint",
        label: "Imprint",
        enabled: false,
      }),
    ]);
    expect(v.footnote.text).toMatch(/Pick a bag item/);
  });

  it("offers to salvage a trait the player has not learned", () => {
    const v = view(panelSave(1, 100, [withTrait(1)]), { selectedUid: 1 });
    expect(v.actions[0]).toMatchObject({
      label: "Salvage · learn Keen",
      enabled: true,
    });
    expect(v.footnote.text).toMatch(/teaches Keen/);
  });

  it("lists only learnable traits the player knows, and shows no salvage once learned", () => {
    const save = {
      ...panelSave(1, 100, [withTrait(1)]),
      learnedTraits: ["runed", "keen", "hollow"],
    };
    const v = view(save, { selectedUid: 1 });
    expect(v.chips.map((c) => c.id)).toEqual(["keen", "runed"]);
    expect(v.actions[0]).toMatchObject({ label: "Salvage", enabled: false });
  });

  it("prices an imprint from the trait's points and the item level", () => {
    const save = {
      ...panelSave(1, 1000, [withTrait(1)]),
      learnedTraits: ["runed"],
    };
    const v = view(save, { selectedUid: 1, selectedTrait: "runed" });
    // runed: 5 points × (4 + 5) = 45 → 45g, rounded to 5.
    expect(v.actions[1]).toMatchObject({
      label: "Imprint Runed · 45g",
      enabled: true,
    });
    expect(v.chips[0]).toMatchObject({ id: "runed", cost: 45, ready: true });
    expect(v.tiles).toHaveLength(1);
  });

  it("says why an imprint cannot happen yet", () => {
    const poor = view(
      { ...panelSave(1, 0, [withTrait(1)]), learnedTraits: ["runed"] },
      { selectedUid: 1, selectedTrait: "runed" },
    );
    expect(poor.footnote.text).toBe("Not enough gold.");
    expect(poor.actions[1]?.enabled).toBe(false);

    const unlearned = view(panelSave(1, 999, [withTrait(1)]), {
      selectedUid: 1,
      selectedTrait: "keen",
    });
    expect(unlearned.actions[1]?.enabled).toBe(false);
    expect(unlearned.footnote.text).toMatch(/Learn Keen first/);
  });

  it("pages the bag and clamps the page", () => {
    const items = Array.from({ length: TRAITWRIGHT_TILES + 3 }, (_, i) =>
      owned(i + 1, "iron_sword"),
    );
    const save = panelSave(1, 100, items);
    expect(view(save).pages).toBe(2);
    expect(view(save, { page: 1 }).tiles).toHaveLength(3);
    expect(view(save, { page: 9 }).page).toBe(1);
  });
});
