import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { gearFixture } from "../../test/gearFixture";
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
  });

  it("gives a found card its rarity, slot and info card", () => {
    const page = codexPageView(catalog, saveWith({ spark_band: 2 }), 0);
    const found = page.cards[0]!;
    expect(found.meta).toContain("·");
    expect(found.tile.color).toBe(catalog.rarities.magic.color);
    expect(found.info?.title).toContain("Spark Band");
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
