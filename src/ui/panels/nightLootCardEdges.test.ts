import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DgKit } from "../gearPanel/dgPanelKit";
import {
  noteAfterRepair,
  paintEmptySpoils,
  paintStructureLine,
  paintTips,
} from "./nightLootSummaryCard";
import { layoutNightLootSummary } from "./nightLootSummaryLayout";

function summary(patch: Partial<NightLootSummary> = {}): NightLootSummary {
  return {
    won: true,
    night: 7,
    headline: "Night 7 defended!",
    flavor: "Dawn breaks.",
    progressNote: null,
    goldEarned: 90,
    goldTotal: 310,
    goldEarnedText: "+90 gold",
    goldTotalText: "310 gold",
    items: [
      { name: "Blade", rarityLabel: "Rare", color: "#facc15", sold: false },
    ],
    emptyLootText: null,
    soldCount: 0,
    soldGold: 0,
    soldNote: null,
    wallHp: 60,
    wallHpMax: 100,
    wallDamage: 40,
    wallText: "60 / 100 HP",
    wallRatio: 0.6,
    wallFill: 0x4ade80,
    structureNote: null,
    vigilsEarned: 1,
    ...patch,
  } as unknown as NightLootSummary;
}

function makeKit() {
  const scene = fakeScene();
  const root = (
    scene.add as unknown as { container: (...a: unknown[]) => unknown }
  ).container(0, 0) as unknown as Phaser.GameObjects.Container;
  return { scene, kit: new DgKit(asScene(scene), root) };
}

/**
 * The spoils block of a card: the empty box, the structure line and the tips
 * all sit behind layout flags, and each is drawn only when its flag is set.
 */
describe("night loot card sections", () => {
  it("counts the rows of unsold items when the caller gives no row count", () => {
    const two = summary({
      items: [
        { name: "Blade", rarityLabel: "Rare", color: "#fff", sold: true },
        { name: "Ring", rarityLabel: "Magic", color: "#fff", sold: false },
        { name: "Boots", rarityLabel: "Common", color: "#fff", sold: false },
      ],
    });
    // No counts: the layout falls back to the unsold items of the summary.
    const L = layoutNightLootSummary(two, {});
    expect(L.rows.count).toBe(2);
    expect(L.emptyY).toBeNull();
  });

  it("draws nothing in the empty-loot slot when there is loot", () => {
    const { scene, kit } = makeKit();
    const L = layoutNightLootSummary(summary(), {});
    expect(L.emptyY).toBeNull();
    paintEmptySpoils(kit, L, summary());
    // No box, no lock icon and no line: the rows take that space instead.
    expect(scene.made("graphics")).toHaveLength(0);
    expect(scene.made("text")).toHaveLength(0);
  });

  it("writes the empty-loot text of a night that kept nothing", () => {
    const { scene, kit } = makeKit();
    const empty = summary({ items: [], emptyLootText: null });
    const L = layoutNightLootSummary(empty, {});
    expect(L.emptyY).not.toBeNull();
    paintEmptySpoils(kit, L, empty);
    expect((scene.made("text")[0]!.args[2] as string).length).toBeGreaterThan(
      0,
    );
  });

  it("returns no structure line when the card has no structure note", () => {
    const { kit } = makeKit();
    const L = layoutNightLootSummary(summary(), {});
    expect(L.structuresY).toBeNull();
    expect(paintStructureLine(kit, L, "Wall 60 / 100")).toBeNull();
  });

  it("draws the structure line when a note sets its place", () => {
    const { kit } = makeKit();
    const noted = summary({ structureNote: "Wall 60 / 100HP · repair 20g" });
    const L = layoutNightLootSummary(noted, {});
    expect(L.structuresY).not.toBeNull();
    const made = paintStructureLine(kit, L, noted.structureNote!);
    expect(made).not.toBeNull();
  });

  it("skips the tips block when there are no tips, and when there is no block", () => {
    const { scene, kit } = makeKit();
    const noBlock = layoutNightLootSummary(summary(), {});
    expect(noBlock.tips).toBeNull();
    paintTips(kit, noBlock, [{ title: "Tip", body: "Do it." } as never]);
    expect(scene.made("text")).toHaveLength(0);

    // A block with no tips in it draws nothing either.
    const withBlock = layoutNightLootSummary(summary(), { tips: 1 });
    expect(withBlock.tips).not.toBeNull();
    paintTips(kit, withBlock, []);
    expect(scene.made("text")).toHaveLength(0);
  });

  it("turns a paid repair into the card's outcome line", () => {
    // No structure note at all: the outcome stands on its own.
    expect(noteAfterRepair(summary(), 25)).toBe("repaired for 25g");
    expect(noteAfterRepair(summary(), 0)).toBe("not enough gold");
  });

  it("keeps the losses and swaps the bill for the outcome", () => {
    const noted = summary({ structureNote: "2 wall pieces lost · repair 40g" });
    expect(noteAfterRepair(noted, 40)).toBe(
      "2 wall pieces lost · repaired for 40g",
    );
  });

  it("uses the layout's own tips block when one is forced", () => {
    const { scene, kit } = makeKit();
    const withBlock = layoutNightLootSummary(summary(), { tips: 2 });
    paintTips(kit, withBlock, [
      { title: "Rotate", body: "Sell old gear." } as never,
      { title: "Wall", body: "Repair early." } as never,
    ]);
    expect(scene.made("text").length).toBeGreaterThan(0);
  });
});

describe("night loot layout flags", () => {
  it("lays out the repair plate only when asked", () => {
    const noRepair = layoutNightLootSummary(summary(), {});
    const withRepair = layoutNightLootSummary(summary(), { repair: true });
    expect(noRepair.repair).toBeNull();
    expect(withRepair.repair).not.toBeNull();
    // The plate pushes the Back button down by its own height and air.
    expect(withRepair.button.y).toBeGreaterThan(noRepair.button.y);
  });
});
