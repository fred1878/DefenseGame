import { describe, expect, it } from "vitest";
import { panelCatalog, panelSave, owned } from "../../test/gearPanelFixture";
import type { GearCatalog, ItemTraitDef } from "../../gear/gearTypes";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  createTraitwrightState,
  imprintRefusalText,
  TRAITWRIGHT_CHIPS,
  TRAITWRIGHT_TILES,
  traitwrightView,
  type TraitwrightState,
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
  effects: { modifiers: [{ stat: "moveSpeedPct", value: 2 }] },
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
    runed: trait("runed", {
      label: "Runed",
      minRarity: "rare",
      effects: { modifiers: [{ stat: "spellPowerPct", value: 8 }] },
    }),
    ancient: trait("ancient", {
      label: "Ancient",
      learnable: false,
      effects: { affixValueMulPct: 25 },
    }),
  },
};

const view = (save: SaveGame, state: Partial<TraitwrightState> = {}) =>
  traitwrightView(catalog, save, { ...createTraitwrightState(), ...state });

const withTrait = (uid: number, traits = ["keen"]) =>
  owned(uid, "iron_sword", { rarity: "rare", itemLevel: 5, traits });

const learned = (save: SaveGame, ...ids: string[]): SaveGame => ({
  ...save,
  learnedTraits: ids,
});

describe("Traitwright view", () => {
  it("starts idle with both actions off and a sort label", () => {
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
    expect(v.footnote.text).toBe("");
    expect(v.sortLabel).toBe("Level");
    expect(v.subtitle).toBe("0 traits known · 0 in bag");
  });

  it("offers to salvage a trait the player has not learned", () => {
    const v = view(panelSave(1, 100, [withTrait(1)]), { selectedUid: 1 });
    expect(v.actions[0]).toMatchObject({
      label: "Salvage · learn Keen",
      enabled: true,
    });
    expect(v.footnote.text).toMatch(/Crit/i);
  });

  it("shows trait summaries on known-trait chips and when a chip is selected", () => {
    const save = learned(panelSave(1, 100, [withTrait(1)]), "keen");
    const chip = view(save, { selectedTrait: "keen" }).chips.find(
      (c) => c.id === "keen",
    );
    expect(chip?.summary).toMatch(/Crit/i);
    expect(view(save, { selectedTrait: "keen" }).footnote.text).toMatch(
      /Crit/i,
    );
  });

  it("turns salvage off on a locked piece and still imprints it", () => {
    const save = panelSave(1, 1000, [withTrait(1)]);
    const locked = { ...save, gear: { ...save.gear, lockedUids: [1] } };
    const v = view(locked, { selectedUid: 1 });
    // The lesson is there, so only the lock keeps the button off.
    expect(v.actions[0]).toMatchObject({
      label: "Salvage · learn Keen",
      enabled: false,
    });
    expect(v.footnote.text).toMatch(/Locked/);
    const imprinting = view(learned(locked, "runed"), {
      selectedUid: 1,
      selectedTrait: "runed",
    });
    expect(imprinting.actions[1]?.enabled).toBe(true);
    // A refused imprint explains itself first; the lock is only the fallback.
    const refused = view(learned(locked, "runed"), {
      selectedUid: 1,
      selectedTrait: "keen",
    });
    expect(refused.footnote.text).toMatch(/Learn Keen first/);
    expect(refused.footnote.text).not.toMatch(/Locked/);
  });

  it("lists only learnable traits the player knows and stops offering salvage", () => {
    const save = learned(panelSave(1, 100, [withTrait(1)]), "runed", "keen");
    const v = view(save, { selectedUid: 1 });
    expect(v.chips.map((c) => c.id)).toEqual(["keen", "runed"]);
    expect(v.actions[0]).toMatchObject({ label: "Salvage", enabled: false });
  });

  it("prices an imprint from the trait's points and the item level", () => {
    const save = learned(panelSave(1, 1000, [withTrait(1, [])]), "runed");
    const v = view(save, { selectedUid: 1, selectedTrait: "runed" });
    // runed: 5 points × (4 + 5) = 45 → 45g.
    expect(v.actions[1]).toMatchObject({
      label: "Imprint Runed · 45g",
      enabled: true,
    });
    expect(v.chips.find((c) => c.id === "runed")?.ready).toBe(true);
  });

  it("refuses a legacy roll-time trait with the reason in the footnote", () => {
    // A save from before the runtime gate can still hold Ancient.
    const save = learned(panelSave(1, 1000, [withTrait(1, [])]), "ancient");
    const v = view(save, { selectedUid: 1, selectedTrait: "ancient" });
    expect(v.actions[1]?.enabled).toBe(false);
    expect(v.footnote.text).toMatch(/only shapes how an item rolls/);
  });

  it("says why an imprint cannot happen yet", () => {
    const poor = view(learned(panelSave(1, 0, [withTrait(1, [])]), "runed"), {
      selectedUid: 1,
      selectedTrait: "runed",
    });
    expect(poor.footnote.text).toBe("Not enough gold.");
    expect(poor.actions[1]?.enabled).toBe(false);

    const unlearned = view(panelSave(1, 999, [withTrait(1, [])]), {
      selectedUid: 1,
      selectedTrait: "keen",
    });
    expect(unlearned.actions[1]?.enabled).toBe(false);
    expect(unlearned.footnote.text).toMatch(/Learn Keen first/);
  });

  it("shows the last action's note over the hint", () => {
    const v = view(panelSave(1, 100), { note: "Learned Keen." });
    expect(v.footnote.text).toBe("Learned Keen.");
  });

  it("pages the bag and the known traits, clamping both", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      trait(`t${i}`, { label: `Trait ${i}` }),
    );
    const big: GearCatalog = {
      ...catalog,
      traits: Object.fromEntries(many.map((t) => [t.id, t])),
    };
    const items = Array.from({ length: TRAITWRIGHT_TILES + 3 }, (_, i) =>
      owned(i + 1, "iron_sword"),
    );
    const save = learned(panelSave(1, 100, items), ...many.map((t) => t.id));
    const v = traitwrightView(big, save, {
      ...createTraitwrightState(),
      page: 9,
      traitPage: 9,
    });
    expect(v.pages).toBe(2);
    expect(v.page).toBe(1);
    expect(v.traitPages).toBe(2);
    expect(v.traitPage).toBe(1);
    expect(v.chips).toHaveLength(12 - TRAITWRIGHT_CHIPS);
    expect(v.tiles).toHaveLength(3);
  });

  it("names the magic rarity when the refused trait is unknown", () => {
    // A save can name a trait the catalog no longer carries.
    expect(imprintRefusalText(catalog, "rarity")).toBe(
      "That trait needs a Magic item.",
    );
  });

  it("sorts the bag by level or by bag order", () => {
    const save = panelSave(1, 100, [
      owned(1, "iron_sword", { itemLevel: 1 }),
      owned(2, "iron_sword", { itemLevel: 9 }),
    ]);
    expect(view(save).tiles.map((t) => t.uid)).toEqual([2, 1]);
    const bySlot = view(save, { sort: "slot" });
    expect(bySlot.tiles.map((t) => t.uid)).toEqual([1, 2]);
    expect(bySlot.sortLabel).toBe("Bag order");
  });
});
