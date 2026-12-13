import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { gearFixture } from "../../test/gearFixture";
import { panelCatalog } from "../../test/gearPanelFixture";
import { UNIQUE_SETS } from "../../gear/uniqueSets";
import { codexBadge, codexPageView, codexPagerText } from "./codexView";

const catalog = gearFixture();

function saveWith(recorded: Record<string, number>) {
  return { ...createNewSave(), discoveredUniques: recorded };
}

describe("codexPageView", () => {
  it("lists the found rows first and hides the locked names", () => {
    const page = codexPageView(catalog, saveWith({ spark_band: 2 }), 0);
    expect(page.found).toBe(1);
    expect(page.total).toBe(4);
    expect(page.pages).toBe(1);
    expect(page.cards[0]?.name).toBe("Spark Band");
    expect(page.cards[0]?.night).toBe("Night 2");
    const locked = page.cards.find((card) => !card.found)!;
    expect(locked.name).toBe("???");
    expect(locked.info).toBeNull();
    expect(locked.line).toContain("Not yet found");
    // A locked row names the item level where the unique starts to roll.
    expect(locked.night).toMatch(/^Rolls at ilvl \d+\+$/);
  });

  it("groups the rows by rarity and by what is still missing", () => {
    const save = saveWith({ spark_band: 2 });
    const magic = codexPageView(catalog, save, 0, "magic");
    expect(magic.cards.length).toBeGreaterThan(0);
    expect(magic.cards.every((card) => card.meta.startsWith("MAGIC"))).toBe(
      true,
    );
    const missing = codexPageView(catalog, save, 0, "missing");
    expect(missing.cards).toHaveLength(3);
    expect(missing.cards.every((card) => !card.found)).toBe(true);
    // The chips count their own group, over the whole codex.
    expect(missing.chips.find((chip) => chip.id === "missing")?.count).toBe(
      "3",
    );
    expect(missing.chips.find((chip) => chip.id === "all")?.count).toBe("1/4");
    expect(missing.chips.find((chip) => chip.id === "missing")?.active).toBe(
      true,
    );
  });

  it("gives a found card its rarity, slot and info card", () => {
    const page = codexPageView(catalog, saveWith({ spark_band: 2 }), 0);
    const found = page.cards[0]!;
    expect(found.meta).toContain("·");
    expect(found.tile.color).toBe(catalog.rarities.magic.color);
    expect(found.info?.title).toContain("Spark Band");
  });

  it("shows a found card's set progress, and the paid note", () => {
    const embers = UNIQUE_SETS.find((set) => set.id === "embers")!;
    // The panel fixture ships Emberbrand, one of Emberwake's five members.
    const found = codexPageView(
      panelCatalog,
      { ...createNewSave(), discoveredUniques: { emberbrand: 2 } },
      0,
    );
    expect(found.cards[0]?.sets).toContain("Emberwake 1/5");
    const all = {
      ...createNewSave(),
      discoveredUniques: Object.fromEntries(
        embers.members.map((id) => [id, 1]),
      ),
      claimedUniqueSets: ["embers"],
    };
    const paid = codexPageView(panelCatalog, all, 0);
    expect(paid.cards[0]?.sets).toContain("Emberwake 5/5 · paid");
    // A locked card names no set.
    const locked = codexPageView(catalog, saveWith({}), 0).cards.find(
      (card) => !card.found,
    )!;
    expect(locked.sets).toEqual([]);
  });

  it("clamps a page past the end", () => {
    expect(codexPageView(catalog, saveWith({}), 9).page).toBe(0);
  });
});

describe("codexPagerText", () => {
  it("reads the page and the page count", () => {
    expect(codexPagerText({ page: 0, pages: 6 })).toBe("1/6");
    expect(codexPagerText({ page: 5, pages: 6 })).toBe("6/6");
  });

  it("is empty for a single-page codex", () => {
    expect(codexPagerText({ page: 0, pages: 1 })).toBe("");
  });
});

describe("codexBadge", () => {
  it("counts found rows over the whole catalog", () => {
    expect(
      codexBadge(catalog, saveWith({ spark_band: 1, warden_idol: 2 })),
    ).toBe("2/4");
    expect(codexBadge(catalog, saveWith({}))).toBe("0/4");
  });
});
