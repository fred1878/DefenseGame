import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { getSpellCatalog } from "../../content/spells";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
  type FakeScene,
} from "../../test/fakeScene";
import { PALETTE } from "../theme/uiPalette";
import {
  renderSpellPoolSchoolChips,
  type SpellPoolChipRow,
} from "./SpellBarSortPanelBuild";

function row(overrides: Partial<SpellPoolChipRow> = {}): SpellPoolChipRow {
  return {
    catalog: getSpellCatalog(),
    filter: "all",
    y: 100,
    onSelect: vi.fn(),
    ...overrides,
  };
}

function render(
  overrides: Partial<SpellPoolChipRow> = {},
  into?: { scene: FakeScene; layer: FakeGameObject },
) {
  const scene = into?.scene ?? fakeScene();
  const layer = into?.layer ?? fakeGameObject("container");
  renderSpellPoolSchoolChips(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    row(overrides),
  );
  const kids = layer.list as FakeGameObject[];
  return {
    scene,
    layer,
    labels: kids.filter((k) => k.kind === "text").map((k) => k.args[2]),
    pills: kids.filter((k) => k.kind === "rectangle"),
  };
}

describe("renderSpellPoolSchoolChips", () => {
  it("labels one chip per shipped school, All first", () => {
    const { labels, pills } = render();
    expect(labels).toEqual([
      "All",
      "Physical",
      "Fire",
      "Frost",
      "Lightning",
      "Water",
      "Healing",
    ]);
    expect(pills).toHaveLength(labels.length);
    for (const pill of pills) expect(pill.args[1]).toBe(100);
  });

  it("fills only the selected chip", () => {
    const { pills } = render({ filter: "frost" });
    const filled = pills.filter((pill) => pill.args[4] === PALETTE.indigo500);
    expect(filled).toHaveLength(1);
    // Frost is the fourth chip (All, Physical, Fire, Frost).
    expect(pills.indexOf(filled[0]!)).toBe(3);
  });

  it("reports the chip that was pressed", () => {
    const onSelect = vi.fn();
    const { pills } = render({ onSelect });
    pills[2]!.emit("pointerdown");
    expect(onSelect).toHaveBeenCalledWith("fire");
  });

  it("keeps the row inside the game width", () => {
    const { pills } = render();
    for (const pill of pills) {
      const [x, , width] = pill.args as [number, number, number];
      expect(x - width / 2).toBeGreaterThanOrEqual(0);
      expect(x + width / 2).toBeLessThanOrEqual(GAME.width);
    }
  });

  it("destroys the previous row and draws the new one when rebuilt", () => {
    const { scene, layer, labels } = render();
    const drawn = scene.created.length;
    render({ filter: "fire" }, { scene, layer });
    expect(layer.last("removeAll")).toEqual([true]);
    expect(scene.created.length).toBeGreaterThan(drawn);
    expect((layer.list as FakeGameObject[]).length).toBeGreaterThan(
      labels.length,
    );
  });
});
