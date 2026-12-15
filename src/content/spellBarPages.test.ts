import { describe, expect, it } from "vitest";
import { SPELL_BAR } from "../config";
import { getSpellCatalog } from "./spells";
import {
  SPELL_BAR_PAGE_COUNT,
  SPELL_BAR_PAGE_NAME_MAX,
  normalizePageName,
  spellBarFromPages,
  spellBarPages,
} from "./spellBarPages";

const first = getSpellCatalog()[0]!.id;
const second = getSpellCatalog()[1]!.id;
const empty = () => Array(SPELL_BAR.slotCount).fill("");
const withFirst = () => [first, ...empty().slice(1)];

describe("spellBarPages", () => {
  it("turns a save without pages into page I and empty pages after it", () => {
    // Unnamed pages fall back to the mockup's names, so a tab is never blank.
    const state = spellBarPages({
      slots: withFirst(),
      autoCastSpellIds: [first],
    });
    expect(state.pages).toHaveLength(SPELL_BAR_PAGE_COUNT);
    expect(state.activePage).toBe(0);
    expect(state.pages[0]!.slots).toEqual(withFirst());
    expect(state.pages[0]!.autoCastSpellIds).toEqual([first]);
    expect(state.pages[1]!.slots).toEqual(empty());
    expect(state.pages[1]!.autoCastSpellIds).toEqual([]);
    expect(state.pages[0]!.name).toBe("Ember");
    expect(state.pages[2]!.name).toBe("Storm");
  });

  it("keeps a renamed page over its default name", () => {
    const state = spellBarPages({
      slots: [],
      pages: [{ name: "Ash", slots: [], autoCastSpellIds: [] }],
    });
    expect(state.pages[0]!.name).toBe("Ash");
    // An unnamed stored page still gets the default for its slot.
    expect(state.pages[1]!.name).toBe("Rime");
  });

  it("keeps stored pages and their names", () => {
    const state = spellBarPages({
      slots: [],
      pages: [
        { name: " Ember ", slots: [first], autoCastSpellIds: [first] },
        { name: "Rime", slots: [second], autoCastSpellIds: [] },
      ],
      activePage: 1,
    });
    expect(state.pages[0]!.name).toBe("Ember");
    expect(state.pages[1]!.slots[0]).toBe(second);
    expect(state.activePage).toBe(1);
  });

  it("drops unknown spell ids and auto-cast ids that left the bar", () => {
    const state = spellBarPages({
      pages: [
        {
          name: "x",
          slots: ["not-a-spell", first],
          autoCastSpellIds: [second, first],
        },
      ],
    });
    expect(state.pages[0]!.slots).toEqual(["", first, ...empty().slice(2)]);
    expect(state.pages[0]!.autoCastSpellIds).toEqual([first]);
  });

  it("clamps the active page into range", () => {
    expect(spellBarPages({ activePage: 99 }).activePage).toBe(
      SPELL_BAR_PAGE_COUNT - 1,
    );
    expect(spellBarPages({ activePage: -3 }).activePage).toBe(0);
    expect(spellBarPages({ activePage: "x" }).activePage).toBe(0);
  });

  it("falls back to page 0 when activePage is out of range", () => {
    const bar = spellBarFromPages({
      pages: [{ name: "a", slots: [first], autoCastSpellIds: [] }],
      activePage: 9,
    });
    expect(bar.slots[0]).toBe(first);
    expect(bar.activePage).toBe(9);
  });

  it("mirrors the active page into slots and auto-cast ids", () => {
    const state = spellBarPages({
      pages: [
        { name: "a", slots: [first], autoCastSpellIds: [] },
        { name: "b", slots: [second], autoCastSpellIds: [second] },
      ],
      activePage: 1,
    });
    const bar = spellBarFromPages(state);
    expect(bar.slots[0]).toBe(second);
    expect(bar.autoCastSpellIds).toEqual([second]);
    expect(bar.activePage).toBe(1);
    expect(bar.pages).toHaveLength(SPELL_BAR_PAGE_COUNT);
    // The result is a copy: editing it later cannot mutate the panel's pages.
    bar.pages[0]!.slots[0] = "";
    expect(state.pages[0]!.slots[0]).toBe(first);
  });
});

describe("normalizePageName", () => {
  it("trims, clips and ignores non-strings", () => {
    expect(normalizePageName("  Ember  ")).toBe("Ember");
    expect(normalizePageName("x".repeat(50))).toHaveLength(
      SPELL_BAR_PAGE_NAME_MAX,
    );
    expect(normalizePageName(undefined)).toBe("");
    expect(normalizePageName(3)).toBe("");
  });
});
