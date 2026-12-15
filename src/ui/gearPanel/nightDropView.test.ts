import { describe, expect, it } from "vitest";
import { AFFIX_ROLL_COLORS } from "../../gear/affixQuality";
import { gearFixture } from "../../test/gearFixture";
import { owned, panelBuildings, panelSave } from "../../test/gearPanelFixture";
import { bagItems } from "../../gear/inventory";
import {
  dropVerdict,
  equipNightDrop,
  keptDropUids,
  nightDropCompare,
  nightDropRows,
  nightLossTips,
  shatteredGearTips,
} from "./nightDropView";

const catalog = gearFixture();
const tough = { affixes: [{ id: "tough", value: 5 }] };
const vital = { affixes: [{ id: "vital", value: 4 }] };

function saveWith(
  worn: ReturnType<typeof owned>,
  drop: ReturnType<typeof owned>,
) {
  return panelSave(1, 100, [worn, drop], { helm: worn.uid });
}

describe("dropVerdict", () => {
  it("is New when the target slot is empty", () => {
    const s = panelSave(1, 100, [owned(1, "cap")]);
    expect(dropVerdict(catalog, s.gear, 1)).toBe("new");
  });
  it("is Same when nothing changes", () => {
    const s = saveWith(owned(1, "cap"), owned(2, "cap"));
    expect(dropVerdict(catalog, s.gear, 2)).toBe("same");
  });
  it("is Better / Worse when every changed stat moves one way", () => {
    expect(
      dropVerdict(
        catalog,
        saveWith(owned(1, "cap"), owned(2, "cap", vital)).gear,
        2,
      ),
    ).toBe("better");
    expect(
      dropVerdict(
        catalog,
        saveWith(owned(1, "cap", vital), owned(2, "cap")).gear,
        2,
      ),
    ).toBe("worse");
  });
  it("is Mixed when some stats rise and some fall", () => {
    const s = saveWith(owned(1, "cap", tough), owned(2, "cap", vital));
    expect(dropVerdict(catalog, s.gear, 2)).toBe("mixed");
  });
});

describe("night drop rows", () => {
  it("finds drops kept this night by uid", () => {
    const before = { items: [owned(1, "cap")], equipped: {}, nextUid: 5 };
    const after = {
      items: [owned(1, "cap"), owned(6, "band"), owned(5, "blade")],
      equipped: {},
      nextUid: 7,
    };
    expect(keptDropUids(before, after)).toEqual([5, 6]);
  });

  it("equip is a swap and keeps working with a full bag", () => {
    const s = saveWith(owned(1, "cap"), owned(2, "cap", vital));
    const bagBefore = bagItems(s.gear).length;
    const next = equipNightDrop(catalog, s, 2);
    expect(next.gear.equipped.helm).toBe(2);
    expect(bagItems(next.gear).map((i) => i.uid)).toEqual([1]);
    expect(bagItems(next.gear).length).toBe(bagBefore);
    const [row] = nightDropRows(catalog, next.gear, [2]);
    expect(row?.equipped).toBe(true);
  });

  it("shows a weapon's rolled affix in its band colour", () => {
    const s = panelSave(
      1,
      100,
      [
        owned(1, "cap"),
        owned(2, "blade", {
          rarity: "magic",
          affixes: [{ id: "of_haste", value: 10 }],
        }),
      ],
      { helm: 1 },
    );
    const [row] = nightDropRows(catalog, s.gear, [2]);
    expect(row?.statParts.map((p) => p.text).join("")).toBe(
      "20 dmg · 0.40s · 100 reach · +10% Attack speed",
    );
    expect(row?.statParts[2]).toMatchObject({
      text: "+10%",
      bold: true,
      color: AFFIX_ROLL_COLORS.legendary,
    });
  });

  it("rows carry name, verdict and the compare rows", () => {
    const s = saveWith(owned(1, "cap"), owned(2, "cap", vital));
    const [row] = nightDropRows(catalog, s.gear, [2]);
    expect(row).toMatchObject({ uid: 2, verdict: "better", equipped: false });
    expect(row?.sub).toContain("ilvl 1");
    const cmp = nightDropCompare(catalog, s.gear, 2);
    expect(cmp.rows.length).toBeGreaterThan(0);
    expect(cmp.rows.every((r) => r.better)).toBe(true);
  });
});

describe("nightLossTips", () => {
  it("returns no coaching tips", () => {
    const save = panelSave(3, 10);
    const tips = nightLossTips({
      catalog,
      buildings: panelBuildings,
      wallHpPerLevel: 20,
      wallBuildingName: "Witchlight Beacon",
      blacksmithName: "Moon Brazier",
      traderName: "Market Stall",
      save,
    });
    expect(tips).toEqual([]);
  });
});

describe("shatteredGearTips", () => {
  it("names the Fragile piece the hero's death destroyed", () => {
    expect(shatteredGearTips(catalog, [owned(1, "cap")])).toEqual([
      {
        icon: "hammer",
        title: "Fragile",
        body: expect.stringContaining("shattered when you fell."),
      },
    ]);
  });

  it("falls back to the base id when the piece will not resolve", () => {
    expect(
      shatteredGearTips(catalog, [{ ...owned(1, "cap"), baseId: "ghost" }]),
    ).toEqual([
      {
        icon: "hammer",
        title: "Fragile",
        body: "ghost shattered when you fell.",
      },
    ]);
  });

  it("adds no tip when nothing shattered", () => {
    expect(shatteredGearTips(catalog, [])).toEqual([]);
  });
});

describe("night drop edge cases", () => {
  it("treats a missing item as Same and skips unknown rows", () => {
    const s = panelSave(1, 100, [owned(1, "cap")]);
    expect(dropVerdict(catalog, s.gear, 99)).toBe("same");
    expect(nightDropRows(catalog, s.gear, [99])).toEqual([]);
  });

  it("equipping an unknown uid leaves the save untouched", () => {
    const s = panelSave(1, 100, [owned(1, "cap")]);
    expect(equipNightDrop(catalog, s, 99)).toBe(s);
  });
});
