import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { addItem } from "../../gear/inventory";
import { createUniqueItem } from "../../gear/itemGen";
import { createEmptyGear } from "../../gear/saveGear";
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
    // A locked row names the nights where the unique starts and stops rolling.
    expect(locked.night).toMatch(/^Nights \d+–\d+$/);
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
    // Missing is a target list: the earliest night gate comes first.
    expect(missing.cards.map((card) => card.id)).toEqual([
      "warden_idol",
      "prism_cap",
      "flamebrand",
    ]);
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

  it("says when a missing unique rolls on the current night", () => {
    const save = { ...saveWith({ spark_band: 2 }), night: 5 };
    const page = codexPageView(catalog, save, 0);
    const warden = page.cards.find((card) => card.id === "warden_idol")!;
    expect(warden.night).toBe("Nights 4–9");
    expect(warden.line).toBe("Not yet found. Rollable now.");
    const flame = page.cards.find((card) => card.id === "flamebrand")!;
    expect(flame.line).toBe("Not yet found.");
  });

  it("marks a new find from this night or the night just won", () => {
    const base = { ...createNewSave(), discoveredUniques: { spark_band: 3 } };
    const find = (night: number) =>
      codexPageView(catalog, { ...base, night }, 0).cards.find(
        (card) => card.id === "spark_band",
      )!;
    expect(find(3).isNew).toBe(true);
    expect(find(4).isNew).toBe(true);
    expect(find(5).isNew).toBe(false);
  });

  it("carries where each found unique is now, and Found without a record", () => {
    let gear = createEmptyGear();
    gear = addItem(gear, createUniqueItem(catalog, "spark_band")).gear;
    gear = addItem(gear, createUniqueItem(catalog, "warden_idol")).gear;
    gear = addItem(gear, createUniqueItem(catalog, "flamebrand")).gear;
    const [spark] = gear.items;
    const save = {
      ...createNewSave(),
      night: 3,
      gear: { ...gear, equipped: { ring1: spark!.uid } },
      discoveredUniques: { spark_band: 2, warden_idol: 3, prism_cap: 4 },
    };
    const cards = codexPageView(catalog, save, 0).cards;
    const byId = (id: string) => cards.find((card) => card.id === id)!;
    expect(byId("spark_band")).toMatchObject({
      night: "Night 2",
      ownership: "worn",
      isNew: true,
    });
    expect(byId("warden_idol").ownership).toBe("bag");
    expect(byId("flamebrand")).toMatchObject({
      night: "Found",
      ownership: "bag",
      isNew: false,
    });
    expect(byId("prism_cap")).toMatchObject({
      night: "Night 4",
      ownership: "gone",
      isNew: false,
    });
    expect(
      codexPageView(catalog, { ...save, night: 5 }, 0).cards.find(
        (card) => card.id === "warden_idol",
      )?.isNew,
    ).toBe(false);
  });
});

describe("codexPageView sets view", () => {
  it("lists every set with its progress, reward and pieces", () => {
    const page = codexPageView(panelCatalog, saveWith({}), 0, "sets");
    // No card rows on the set page: the rows are the sets themselves.
    expect(page.cards).toEqual([]);
    expect(page.sets).toHaveLength(UNIQUE_SETS.length);
    const embers = page.sets!.find((set) => set.id === "embers")!;
    expect(embers.name).toBe("Emberwake");
    expect(embers.found).toBe(0);
    expect(embers.total).toBe(5);
    expect(embers.complete).toBe(false);
    expect(embers.reward).toBe(250);
    // A missing piece names its rarity and slot, never the unique's name.
    expect(embers.pieces[0]).toEqual({
      id: "emberbrand",
      found: false,
      label: "??? · Legendary Melee",
      color: "",
      ownership: null,
      info: null,
    });
  });

  it("names a found piece and counts the complete sets on the chip", () => {
    const page = codexPageView(
      panelCatalog,
      saveWith({ emberbrand: 2 }),
      0,
      "sets",
    );
    const embers = page.sets!.find((set) => set.id === "embers")!;
    expect(embers.found).toBe(1);
    expect(embers.pieces[0]).toMatchObject({
      id: "emberbrand",
      found: true,
      label: "Emberbrand",
      color: panelCatalog.rarities.legendary.color,
      ownership: "gone",
    });
    expect(embers.pieces[0]?.info?.title).toContain("Emberbrand");
    const chip = page.chips.find((row) => row.id === "sets")!;
    expect(chip.count).toBe("0/4");
    expect(chip.active).toBe(true);
  });

  it("marks a set this run has paid for", () => {
    const embers = UNIQUE_SETS.find((set) => set.id === "embers")!;
    const all = {
      ...createNewSave(),
      discoveredUniques: Object.fromEntries(
        embers.members.map((id) => [id, 1]),
      ),
      claimedUniqueSets: ["embers"],
    };
    const page = codexPageView(panelCatalog, all, 0, "sets");
    const row = page.sets!.find((set) => set.id === "embers")!;
    expect(row.found).toBe(5);
    expect(row.complete).toBe(true);
    expect(row.claimed).toBe(true);
    expect(page.chips.find((chip) => chip.id === "sets")?.count).toBe("1/4");
  });

  it("names a found set piece's ownership and info card", () => {
    let gear = createEmptyGear();
    gear = addItem(gear, createUniqueItem(panelCatalog, "emberbrand")).gear;
    const save = {
      ...saveWith({}),
      gear: { ...gear, equipped: { meleeWeapon: gear.items[0]!.uid } },
      discoveredUniques: { emberbrand: 2 },
    };
    const page = codexPageView(panelCatalog, save, 0, "sets");
    const embers = page.sets!.find((set) => set.id === "embers")!;
    expect(embers.pieces[0]).toMatchObject({
      id: "emberbrand",
      found: true,
      ownership: "worn",
    });
    expect(embers.pieces[0]?.info?.title).toContain("Emberbrand");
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
