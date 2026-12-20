import { describe, expect, it, vi } from "vitest";
import { spellIconTextureKey } from "../../content/assets";
import type { SpellDefinition } from "../../content/spells";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";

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

const { renderSpellPoolGrid, townSpellPoolCatalog } = await import(
  "./spellBarPoolParts"
);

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

describe("renderSpellPoolGrid pointer paths", () => {
  it("reports a press on a selectable spell's icon", () => {
    const scene = fakeScene({ textures: [spellIconTextureKey(ready.id)] });
    const layer = fakeGameObject("container");
    const onDown = vi.fn();
    const chips = renderSpellPoolGrid(
      asScene(scene),
      layer as never,
      [ready],
      onDown,
      { columns: 1, cell: 44, gap: 4, rowStride: 50, left: 20 },
    );
    const icon = chips[0]!.icon as unknown as FakeGameObject;
    expect(icon).not.toBeNull();
    icon.emit("pointerdown", { id: 7 });
    expect(onDown).toHaveBeenCalledWith(ready.id, { id: 7 });
  });
});
