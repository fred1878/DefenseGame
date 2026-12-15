import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";

/** Two spells, one shipped and one still in a later phase. */
const ready = {
  id: "ready_spell",
  name: "Alpha",
  castableInDefense: true,
  implementationPhase: 1,
} as SpellDefinition;
const later = {
  id: "later_spell",
  name: "Zeta",
  castableInDefense: true,
  implementationPhase: 99,
} as SpellDefinition;

let catalog: SpellDefinition[] = [];

vi.mock("../../content/spells", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../content/spells")>();
  return { ...actual, getSpellCatalog: () => catalog };
});

const { townSpellPoolCatalog } = await import("./spellBarPoolParts");

describe("townSpellPoolCatalog readiness order", () => {
  it("puts the ready spell first whichever side the sort sees", () => {
    // The comparator must answer both `(ready, later)` and `(later, ready)`.
    catalog = [ready, later];
    expect(townSpellPoolCatalog().map((s) => s.id)).toEqual([
      "ready_spell",
      "later_spell",
    ]);
    catalog = [later, ready];
    expect(townSpellPoolCatalog().map((s) => s.id)).toEqual([
      "ready_spell",
      "later_spell",
    ]);
  });
});
