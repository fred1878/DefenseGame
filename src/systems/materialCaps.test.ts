import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import * as mc from "./materialCaps";

function saveWithMaterials(materials: Record<string, number>): SaveGame {
  const save = createNewSave();
  return { ...save, materials };
}

describe("materialCaps", () => {
  it("fails when a material is missing", () => {
    const save = createNewSave();
    const result = mc.spendMaterial(save, "heartwood", 1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.save).toBe(save);
      expect(result.message).toContain("Need");
    }
  });

  it("spends heartwood and raises wall cap aliases", () => {
    const save = saveWithMaterials({ heartwood: 2 });
    const result = mc.spendHeartwood(save, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.materials?.heartwood).toBe(1);
      expect(result.save.caps?.heartwood).toBe(1);
      expect(result.save.caps?.wall).toBe(1);
      expect(result.save.caps?.wallMaxLevel).toBe(1);
      expect(result.save.caps?.buildings?.wall).toBe(1);
      expect(mc.buildingCapBonus(result.save, "wall")).toBe(1);
      expect(mc.effectiveBuildingMaxLevel(result.save, "wall", 10)).toBe(11);
    }
  });

  it("spends stone and raises structure cap", () => {
    const save = saveWithMaterials({ stone: 3 });
    const result = mc.spendStone(save, 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.materials?.stone).toBe(1);
      expect(result.save.caps?.structureSlots).toBe(2);
      expect(mc.structureCapBonus(result.save)).toBe(2);
    }
  });

  it("spends mortar and raises build band", () => {
    const save = saveWithMaterials({ mortar: 1 });
    const result = mc.spendMortar(save, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(mc.buildBandBonus(result.save)).toBe(1);
    }
  });

  it("spends resin and enables trap charge discount", () => {
    const save = saveWithMaterials({ resin: 1 });
    const result = mc.spendResin(save, 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(mc.trapChargeDiscount(result.save)).toBe(true);
    }
  });

  it("supports flexible spend signature with a store argument", () => {
    const save = saveWithMaterials({ heartwood: 1 });
    const result = mc.spendMaterial(save, {} as never, "heartwood", 1);
    expect(result.ok).toBe(true);
  });

  it("raiseCap returns save and raise helpers work", () => {
    const save = saveWithMaterials({ heartwood: 1, stone: 1 });
    const raised = mc.raiseCap(save, "heartwood", 1);
    expect(raised.caps?.wall).toBe(1);
    expect(mc.raiseWallCap(save, 1).caps?.wall).toBe(1);
    expect(mc.raiseStructureCap(save, 1).caps?.structureSlots).toBe(1);
    expect(
      mc.raiseBuildBandCap(saveWithMaterials({ mortar: 1 }), 1).caps
        ?.buildBandRows,
    ).toBe(1);
    expect(
      mc.enableTrapChargeDiscount(saveWithMaterials({ resin: 1 })).caps
        ?.trapChargeDiscount,
    ).toBe(true);
  });

  it("handles unknown materials and read helpers defaults", () => {
    const save = saveWithMaterials({ foo: 1 });
    const result = mc.spendMaterial(save, "foo", 1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.caps?.foo).toBe(1);
    }
    const empty = createNewSave();
    expect(mc.buildingCapBonus(empty, "wall")).toBe(0);
    expect(mc.structureCapBonus(empty)).toBe(0);
    expect(mc.buildBandBonus(empty)).toBe(0);
    expect(mc.trapChargeDiscount(empty)).toBe(false);
    expect(mc.hasMaterial(empty, "heartwood", 1)).toBe(false);
    expect(
      mc.hasMaterial(saveWithMaterials({ heartwood: 2 }), "heartwood", 1),
    ).toBe(true);
  });

  it("covers read-helper fallbacks and spendMaterialFlexible store path", () => {
    const flatWall = createNewSave();
    flatWall.caps = { heartwood: 2 };
    expect(mc.buildingCapBonus(flatWall, "wall")).toBe(2);

    const otherBuilding = createNewSave();
    otherBuilding.caps = {};
    expect(mc.buildingCapBonus(otherBuilding, "trader")).toBe(0);

    const slots = createNewSave();
    slots.caps = { structureSlots: 3 };
    expect(mc.structureCapBonus(slots)).toBe(3);
    const slotFallback = createNewSave();
    slotFallback.caps = { stone: 2 };
    expect(mc.structureCapBonus(slotFallback)).toBe(2);

    const band = createNewSave();
    band.caps = { buildBandRows: 4 };
    expect(mc.buildBandBonus(band)).toBe(4);
    const bandFallback = createNewSave();
    bandFallback.caps = { mortar: 1 };
    expect(mc.buildBandBonus(bandFallback)).toBe(1);

    const boolDiscount = createNewSave();
    boolDiscount.caps = { trapChargeDiscount: true };
    expect(mc.trapChargeDiscount(boolDiscount)).toBe(true);
    const numDiscount = createNewSave();
    numDiscount.caps = { resin: 2 };
    expect(mc.trapChargeDiscount(numDiscount)).toBe(true);
    const emptyCaps = createNewSave();
    emptyCaps.caps = {};
    expect(mc.trapChargeDiscount(emptyCaps)).toBe(false);
    expect(mc.structureCapBonus(emptyCaps)).toBe(0);
    expect(mc.buildBandBonus(emptyCaps)).toBe(0);

    const boolAliasCaps = createNewSave();
    boolAliasCaps.caps = { resin: true };
    expect(mc.trapChargeDiscount(boolAliasCaps)).toBe(true);

    const save = saveWithMaterials({ heartwood: 1 });
    const flex = mc.spendMaterialFlexible(save, {} as never, "heartwood", 1);
    expect(flex.ok).toBe(true);
    const weird = mc.spendMaterial(saveWithMaterials({}), 123 as never, 456);
    expect(weird.ok).toBe(false);

    // Cover flexible branches and failure returns.
    const flexString = mc.spendMaterialFlexible(
      saveWithMaterials({ heartwood: 1 }),
      "heartwood",
      1,
    );
    expect(flexString.ok).toBe(true);
    expect(
      mc.spendMaterialFlexible(saveWithMaterials({ heartwood: 1 }), "heartwood")
        .ok,
    ).toBe(true);
    expect(
      mc.spendMaterialFlexible(
        saveWithMaterials({ heartwood: 1 }),
        {} as never,
        "heartwood",
      ).ok,
    ).toBe(true);
    const flexObject = mc.spendMaterialFlexible(
      saveWithMaterials({ heartwood: 1 }),
      {} as never,
      "heartwood",
      1,
    );
    expect(flexObject.ok).toBe(true);

    const bottomIf = mc.spendMaterial(
      saveWithMaterials({ heartwood: 1 }),
      "heartwood",
      1,
    );
    expect(bottomIf.ok).toBe(true);
    expect(
      mc.spendMaterial(saveWithMaterials({ heartwood: 1 }), "heartwood").ok,
    ).toBe(true);
    expect(
      mc.spendMaterial(
        saveWithMaterials({ heartwood: 1 }),
        {} as never,
        "heartwood",
      ).ok,
    ).toBe(true);
    expect(mc.spendMaterial(saveWithMaterials({}), 123 as never).ok).toBe(
      false,
    );
    const bottomElseIf = mc.spendMaterial(
      saveWithMaterials({ heartwood: 1 }),
      {} as never,
      "heartwood",
      1,
    );
    expect(bottomElseIf.ok).toBe(true);

    const originalSave = createNewSave();
    const raiseFail = mc.raiseCap(originalSave, "heartwood", 1);
    expect(raiseFail).toBe(originalSave);

    const nonNumberAlias = createNewSave();
    nonNumberAlias.caps = { wall: true as unknown as number };
    nonNumberAlias.materials = { heartwood: 1 };
    const spentAlias = mc.spendMaterial(nonNumberAlias, "heartwood", 1);
    expect(spentAlias.ok).toBe(true);

    // Hit the numeric-current branch in addCap.
    const numericCaps = createNewSave();
    numericCaps.caps = { structureSlots: 1, buildBandRows: 1, wall: 1 };
    numericCaps.materials = { stone: 1, mortar: 1, heartwood: 1 };
    expect(mc.spendMaterial(numericCaps, "stone", 1).ok).toBe(true);
    expect(mc.spendMaterial(numericCaps, "mortar", 1).ok).toBe(true);
    expect(mc.spendMaterial(numericCaps, "heartwood", 1).ok).toBe(true);

    const flatWall2 = createNewSave();
    flatWall2.caps = { wall: 2 };
    expect(mc.buildingCapBonus(flatWall2, "wall")).toBe(2);
  });

  it("covers aliases and spendMaterialFlexible", () => {
    const save = saveWithMaterials({ heartwood: 1 });
    const result = mc.spendMaterialFlexible(save, "heartwood", 1);
    expect(result.ok).toBe(true);
    // alias exports callable
    expect(
      mc.spendCapMaterial(saveWithMaterials({ heartwood: 1 }), "heartwood", 1)
        .ok,
    ).toBe(true);
    expect(
      mc.spendMaterialCap(saveWithMaterials({ heartwood: 1 }), "heartwood", 1)
        .ok,
    ).toBe(true);
    expect(
      mc.spendTownMaterial(saveWithMaterials({ heartwood: 1 }), "heartwood", 1)
        .ok,
    ).toBe(true);
    expect(
      mc.spendCap(saveWithMaterials({ heartwood: 1 }), "heartwood", 1).ok,
    ).toBe(true);
    expect(
      mc.buyCap(saveWithMaterials({ heartwood: 1 }), "heartwood", 1).ok,
    ).toBe(true);
    expect(
      mc.purchaseCap(saveWithMaterials({ heartwood: 1 }), "heartwood", 1).ok,
    ).toBe(true);
    expect(
      mc.applyMaterialSpend(saveWithMaterials({ heartwood: 1 }), "heartwood", 1)
        .ok,
    ).toBe(true);
    expect(
      mc.applyCapSpend(saveWithMaterials({ heartwood: 1 }), "heartwood", 1).ok,
    ).toBe(true);
    expect(
      mc.capSpend(saveWithMaterials({ heartwood: 1 }), "heartwood", 1).ok,
    ).toBe(true);
    expect(
      mc.materialCapSpend(saveWithMaterials({ heartwood: 1 }), "heartwood", 1)
        .ok,
    ).toBe(true);
  });
});
