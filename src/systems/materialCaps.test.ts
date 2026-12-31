import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import * as mc from "./materialCaps";

function saveWithMaterials(materials: Record<string, number>): SaveGame {
  const save = createNewSave();
  return { ...save, materials };
}

describe("materialCaps", () => {
  it("fails on an unknown material", () => {
    const save = saveWithMaterials({ foo: 1 });
    const result = mc.spendMaterial(save, "foo", 1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.save).toBe(save);
      expect(result.message).toBe("Unknown material foo");
    }
  });

  it("fails when a material is missing", () => {
    const save = createNewSave();
    const result = mc.spendMaterial(save, "heartwood", 1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.save).toBe(save);
      expect(result.message).toContain("Need");
    }
  });

  it("spends heartwood and raises only the canonical wall cap", () => {
    const save = saveWithMaterials({ heartwood: 3 });
    const first = mc.spendHeartwood(save, 1);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.save.materials?.heartwood).toBe(2);
      expect(first.save.caps).toEqual({ buildings: { wall: 1 } });
      expect(mc.buildingCapBonus(first.save, "wall")).toBe(1);
      expect(mc.effectiveBuildingMaxLevel(first.save, "wall", 10)).toBe(11);
      const second = mc.spendMaterial(first.save, "heartwood", 1);
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.save.caps).toEqual({ buildings: { wall: 2 } });
      }
    }
  });

  it("spends stone and raises only the structure slot cap", () => {
    const save = saveWithMaterials({ stone: 3 });
    const first = mc.spendStone(save, 2);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.save.materials?.stone).toBe(1);
      expect(first.save.caps).toEqual({ structureSlots: 2 });
      expect(mc.structureCapBonus(first.save)).toBe(2);
      const second = mc.spendStone(first.save, 1);
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.save.caps).toEqual({ structureSlots: 3 });
      }
    }
  });

  it("spends mortar and raises only the build band cap", () => {
    const save = saveWithMaterials({ mortar: 2 });
    const first = mc.spendMortar(save, 1);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.save.caps).toEqual({ buildBandRows: 1 });
      expect(mc.buildBandBonus(first.save)).toBe(1);
      const second = mc.spendMortar(first.save, 1);
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.save.caps).toEqual({ buildBandRows: 2 });
      }
    }
  });

  it("spends resin and sets only the trap charge discount flag", () => {
    const save = saveWithMaterials({ resin: 2 });
    const result = mc.spendResin(save, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.caps).toEqual({ trapChargeDiscount: true });
      expect(result.message).toBe("Trap charge discount active");
      expect(mc.trapChargeDiscount(result.save)).toBe(true);
      expect(mc.trapChargeRepairDiscountPct(result.save)).toBe(
        mc.TRAP_CHARGE_DISCOUNT_PCT,
      );
      const again = mc.spendResin(result.save, 1);
      expect(again.ok).toBe(false);
      if (!again.ok) {
        expect(again.save).toBe(result.save);
        expect(again.message).toBe("Trap charge discount is already active");
      }
    }
  });

  it("keeps other canonical cap fields when spending", () => {
    const save = createNewSave();
    save.caps = {
      buildings: { wall: 1 },
      structureSlots: 2,
      buildBandRows: 3,
      trapChargeDiscount: true,
    };
    save.materials = { stone: 1 };
    const result = mc.spendStone(save, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.caps).toEqual({
        buildings: { wall: 1 },
        structureSlots: 3,
        buildBandRows: 3,
        trapChargeDiscount: true,
      });
    }
  });

  it("read helpers default on an empty save", () => {
    const empty = createNewSave();
    expect(mc.buildingCapBonus(empty, "wall")).toBe(0);
    expect(mc.structureCapBonus(empty)).toBe(0);
    expect(mc.buildBandBonus(empty)).toBe(0);
    expect(mc.trapChargeDiscount(empty)).toBe(false);
    expect(mc.trapChargeRepairDiscountPct(empty)).toBe(0);
    expect(mc.hasMaterial(empty, "heartwood", 1)).toBe(false);
    expect(mc.materialCount(empty, "heartwood")).toBe(0);
    expect(
      mc.hasMaterial(saveWithMaterials({ heartwood: 2 }), "heartwood", 1),
    ).toBe(true);
    expect(
      mc.materialCount(saveWithMaterials({ heartwood: -2 }), "heartwood"),
    ).toBe(0);
  });

  it("reads the canonical building and slot fields", () => {
    const save = createNewSave();
    save.caps = { buildings: { wall: 2 } };
    expect(mc.buildingCapBonus(save, "trader")).toBe(0);
    expect(mc.effectiveBuildingMaxLevel(save, "wall", 10)).toBe(12);
  });
});
