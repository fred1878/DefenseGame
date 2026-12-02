import { describe, expect, it } from "vitest";
import { itemInfoView } from "../../gear/itemInfo";
import type { AffixDef, GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { resolveItem } from "../../gear/itemStats";
import { gearFixture } from "../../test/gearFixture";
import { itemDetailLines, itemStatText, totalStatRows } from "./gearPanelView";

const RIDER: AffixDef = {
  id: "sturdy_rider",
  label: "Sturdy",
  position: "prefix",
  types: ["helm"],
  weight: 10,
  pool: "stat",
  trigger: "hit",
  effect: {
    stat: "armour",
    rider: {
      condition: "whileStationaryMs",
      args: { ms: { min: 800, max: 1200 } },
      value: { min: 8, max: 11 },
    },
  },
  tiers: [{ minItemLevel: 1, min: 5, max: 8 }],
};

const catalog: GearCatalog = {
  ...gearFixture(),
  affixes: { ...gearFixture().affixes, sturdy_rider: RIDER },
};

const item: ItemInstance = {
  uid: 1,
  baseId: "cap",
  rarity: "common",
  itemLevel: 1,
  affixes: [
    {
      id: "sturdy_rider",
      value: 6,
      params: { "rider.value": 8, "rider.args.ms": 1000 },
    },
  ],
};

const resolved = resolveItem(catalog, item)!;

describe("rider display", () => {
  it("reads on the item card", () => {
    const text = itemStatText(catalog, resolved);
    expect(text).toContain("+6 Armour");
    expect(text).toContain("+8 Armour while stationary 1s");
  });

  it("reads as its own detail line under the affix's name", () => {
    const line = itemDetailLines(catalog, resolved).find(
      (l) => l.text === "+8 Armour while stationary 1s",
    );
    expect(line).toBeDefined();
    expect(line!.tag).toBe("Sturdy");
  });

  it("sits on the hero sheet beside the always-on total", () => {
    const rows = totalStatRows(catalog, {
      items: [item],
      equipped: { helm: 1 },
      nextUid: 2,
    });
    const rider = rows.find((r) => r.label === "Armour (while stationary 1s)");
    expect(rider?.value).toBe("+8");
    expect(rows.some((r) => r.label === "Armour")).toBe(true);
  });

  it("reads on the info card's gameplay numbers", () => {
    const view = itemInfoView(catalog, resolved);
    const field = view.sections
      .find((s) => s.title === "Gameplay numbers")!
      .fields.find((f) => f.label === "rider:whileStationaryMs");
    expect(field?.value).toBe("+8 Armour while stationary 1s");
  });
});
