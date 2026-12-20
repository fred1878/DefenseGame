import { describe, expect, it, vi } from "vitest";
import * as inventory from "../../gear/inventory";
import { normalizeItems } from "../../core/data/normalizeItems";
import { createEmptyGear } from "../../gear/saveGear";
import type { SaveGear } from "../../gear/gearTypes";
import {
  buyEquipBlockedByCurse,
  equipBlockedStatus,
} from "./gearPanelReduce";
import {
  inventoryPanelCtx,
  owned,
  panelItemsRaw,
  panelSave,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { createGearPanelState, reduceGearPanel } from "./gearPanelLogic";

describe("equipBlockedStatus", () => {
  it("falls back when the slot choice does not explain the failure", () => {
    expect(
      equipBlockedStatus(inventoryPanelCtx, createEmptyGear(), undefined),
    ).toBe("Cannot equip there");
  });

  it("names an unresolvable occupant when the slot is cursed", () => {
    const gear: SaveGear = {
      ...createEmptyGear(),
      items: [
        {
          uid: 1,
          baseId: "orphan_base",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
          traits: ["cursed"],
        },
      ],
      equipped: { helm: 1 },
    };
    const catalog = normalizeItems({
      ...panelItemsRaw(),
      traits: {
        cursed: {
          label: "Cursed",
          weight: 1,
          minRarity: "common",
          stackable: true,
          learnable: false,
          effects: { cannotUnequip: true },
        },
      },
    });
    expect(
      equipBlockedStatus({ ...inventoryPanelCtx, catalog }, gear, "helm"),
    ).toBe("That piece is cursed — slot locked");
  });
});

describe("buyEquipBlockedByCurse", () => {
  const catalog = normalizeItems({
    ...panelItemsRaw(),
    traits: {
      cursed: {
        label: "Cursed",
        weight: 1,
        minRarity: "common",
        stackable: true,
        learnable: false,
        effects: { cannotUnequip: true },
      },
    },
  });
  const ctx = { ...inventoryPanelCtx, catalog };

  it("is false without a target slot or occupant", () => {
    const gear = createEmptyGear();
    expect(buyEquipBlockedByCurse(ctx, gear, undefined)).toBe(false);
    gear.equipped = { helm: 9 };
    expect(buyEquipBlockedByCurse(ctx, gear, "helm")).toBe(false);
  });

  it("is true when the occupant cannot be unequipped", () => {
    const gear = {
      ...createEmptyGear(),
      items: [owned(1, "leather_cap", { traits: ["cursed"] })],
      equipped: { helm: 1 },
    };
    expect(buyEquipBlockedByCurse(ctx, gear, "helm")).toBe(true);
    expect(buyEquipBlockedByCurse(ctx, gear, "boots")).toBe(false);
  });
});

describe("reduceGearPanelBuy auto-equip edge cases", () => {
  it("keeps the buy message when auto-equip fails for a non-curse reason", () => {
    const smith = shopPanelCtx("blacksmith");
    const save = panelSave(1, 5000);
    let state = reduceGearPanel(smith, save, createGearPanelState("shop"), {
      type: "selectOffer",
      index: 0,
    }).state;
    const spy = vi
      .spyOn(inventory, "equipItem")
      .mockImplementation((_catalog, gear) => gear);
    const r = reduceGearPanel(smith, save, state, { type: "buyEquip" });
    spy.mockRestore();
    expect(r.state.status).toMatch(/^Bought /);
    expect(r.state.status).not.toMatch(/equipped it/);
    expect(r.state.status).not.toMatch(/cursed/);
  });
});