import { describe, expect, it, vi } from "vitest";
import type { BuildingDef } from "../../core/data/DataStore";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { blocksBaseLayerInput } from "../../input/inputModality";
import { asScene, fakeScene } from "../../test/fakeScene";
import { useTuning } from "../../test/tuningFixture";
import { WallUpgradePanel } from "./WallUpgradePanel";

useTuning("gameplay", { wall: { baseHp: 100, hpPerLevel: 50 } });

const WALL: BuildingDef = {
  maxLevel: 3,
  costByLevel: [50, 80, 120],
  effect: "wallHpMax",
};

const WALL_10: BuildingDef = {
  maxLevel: 10,
  costByLevel: [50, 80, 120, 170, 230, 300, 380, 470, 570, 680],
  effect: "wallHpMax",
};

function setup(
  gold = 200,
  buildings: Record<string, BuildingDef> = { wall: WALL },
  prepare?: (save: SaveGame) => void,
) {
  const scene = fakeScene();
  let save = createNewSave();
  save.gold = gold;
  prepare?.(save);
  const onSaveChange = vi.fn((next: typeof save, _message: string) => {
    save = next;
  });
  const onDismiss = vi.fn();
  const panel = new WallUpgradePanel(asScene(scene), {
    getSave: () => save,
    buildings,
    onSaveChange,
    onDismiss,
  });
  const at = (id: string) => {
    const p = panel.e2eTapTargets()[id];
    if (!p) throw new Error(`no tap target ${id}`);
    return p;
  };
  const tap = (id: string) => {
    const p = at(id);
    const zone = scene
      .made("rectangle")
      .filter(
        (z) =>
          z.x === p.x &&
          z.y === p.y &&
          (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
      )
      .at(-1);
    if (!zone) throw new Error(`no zone behind ${id}`);
    zone.emit("pointerup");
  };
  const texts = () =>
    scene
      .made("text")
      .filter((t) => t.visible !== false && !t.destroyed)
      .map(
        (t) =>
          (t.last("setText")?.[0] as string | undefined) ??
          String(t.args[2] ?? ""),
      );
  return {
    scene,
    panel,
    tap,
    at,
    texts,
    onSaveChange,
    onDismiss,
    save: () => save,
  };
}

describe("WallUpgradePanel", () => {
  it("opens the confirmation sheet without buying anything", () => {
    const h = setup(200);
    expect(h.save().buildings.wall ?? 0).toBe(0);
    expect(h.save().gold).toBe(200);
    expect(h.onSaveChange).not.toHaveBeenCalled();
    expect(blocksBaseLayerInput(h.scene as never)).toBe(true);
    const t = h.texts().join("\n");
    expect(t).toContain("Wall · Level 0 of 3");
    expect(t).toContain("Wall HP");
    expect(t).toContain("100 HP");
    expect(t).toContain("150 HP");
    expect(t).toContain("UPGRADE · 50g");
    expect(h.at("wall-upgrade-confirm")).toBeDefined();
    expect(h.at("wall-upgrade-close")).toBeDefined();
  });

  it("pays on confirm, reports the level bought, then closes on done", () => {
    const h = setup(200);
    h.tap("wall-upgrade-confirm");
    expect(h.onSaveChange).toHaveBeenCalledTimes(1);
    expect(h.save().buildings.wall).toBe(1);
    expect(h.save().gold).toBe(150);
    expect(h.onSaveChange.mock.calls[0]![1]).toBe("Wall L1 · HP 150/150");
    // The sheet stays on the level it bought and offers only the way back.
    const bought = h.texts().join("\n");
    expect(bought).toContain("Wall · Level 1 of 3");
    expect(bought).toContain("Another course of stone laid — 150 HP.");
    expect(bought).toContain("DONE");
    expect(() => h.at("wall-upgrade-confirm")).toThrow();
    expect(h.at("wall-upgrade-done")).toBeDefined();
    expect(blocksBaseLayerInput(h.scene as never)).toBe(true);
    h.tap("wall-upgrade-done");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    expect(blocksBaseLayerInput(h.scene as never)).toBe(false);
    // Teardown after closing is a no-op.
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves the confirm disabled while the purse is short", () => {
    const h = setup(10);
    const t = h.texts().join("\n");
    expect(t).toContain("UPGRADE · 50g");
    expect(t).toContain("Short 40g. The mason wants coin up front.");
    expect(() => h.at("wall-upgrade-confirm")).toThrow();
    expect(h.save().buildings.wall ?? 0).toBe(0);
  });

  it("keeps the sheet on the refusal when the gold is gone at confirm", () => {
    const h = setup(200);
    // Another purchase or a debug change drops the purse after the quote.
    h.save().gold = 0;
    h.tap("wall-upgrade-confirm");
    expect(h.onSaveChange).not.toHaveBeenCalled();
    expect(h.save().buildings.wall ?? 0).toBe(0);
    expect(h.texts().join("\n")).toContain(
      "Short 50g. The mason wants coin up front.",
    );
    expect(() => h.at("wall-upgrade-confirm")).toThrow();
  });

  it("closes from the close mark and from a missing wall def", () => {
    const h = setup(200);
    h.tap("wall-upgrade-close");
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    expect(blocksBaseLayerInput(h.scene as never)).toBe(false);
    expect(h.panel.e2eTapTargets()).toEqual({});

    // No wall data at all: the panel never opens and hands the tap back.
    const scene = fakeScene();
    const onDismiss = vi.fn();
    const panel = new WallUpgradePanel(asScene(scene), {
      getSave: () => createNewSave(),
      buildings: {},
      onSaveChange: vi.fn(),
      onDismiss,
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(panel.e2eTapTargets()).toEqual({});
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("closes on a refusal when the wall data disappears", () => {
    const buildings: Record<string, BuildingDef> = { wall: WALL };
    const h = setup(200, buildings);
    delete buildings.wall;
    h.tap("wall-upgrade-confirm");
    expect(h.onSaveChange).not.toHaveBeenCalled();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    expect(blocksBaseLayerInput(h.scene as never)).toBe(false);
  });

  it("offers tier chips and saves a picked tier in wallDefenseChoices", () => {
    const h = setup(200, { wall: WALL_10 }, (save) => {
      save.buildings.wall = 10;
    });
    const texts = h.texts().join("\n");
    expect(texts).toContain("PICK TIER");
    expect(texts).toContain("Scatter Bolts");
    expect(texts).toContain("Twin Sentries");
    expect(texts).toContain("Auto (newest)");
    expect(texts).toContain("9dmg/0.7s slow25%/1s AoE36");
    expect(texts).toContain("Active: Scatter Bolts · Auto (newest)");
    for (const id of [
      "wall-upgrade-tier-wall_sentry-auto",
      "wall-upgrade-tier-wall_sentry-1",
      "wall-upgrade-tier-wall_sentry-4",
      "wall-upgrade-tier-wall_sentry-8",
      "wall-upgrade-tier-pitch_spouts-9",
      "wall-upgrade-tier-wall_scorpion-10",
    ]) {
      expect(h.at(id)).toBeDefined();
    }
    // The newest tier is active by default: tapping it changes nothing.
    h.tap("wall-upgrade-tier-wall_sentry-8");
    expect(h.onSaveChange).not.toHaveBeenCalled();
    // Picking a lower tier is free, saves at once and repaints with (chosen).
    h.tap("wall-upgrade-tier-wall_sentry-1");
    expect(h.onSaveChange).toHaveBeenCalledTimes(1);
    expect(h.save().wallDefenseChoices).toEqual({ wall_sentry: 1 });
    expect(h.save().gold).toBe(200);
    expect(h.onSaveChange.mock.calls[0]![1]).toBe(
      "Wall Sentry set to Twin Sentries.",
    );
    expect(h.texts().join("\n")).toContain("Twin Sentries (chosen)");
    expect(h.texts().join("\n")).toContain(
      "Active: Twin Sentries · newest: Scatter Bolts",
    );
    // Tapping the chosen chip again is a no-op.
    h.tap("wall-upgrade-tier-wall_sentry-1");
    expect(h.onSaveChange).toHaveBeenCalledTimes(1);
    // A second defense adds to the map without losing the first choice.
    h.tap("wall-upgrade-tier-wall_scorpion-6");
    expect(h.save().wallDefenseChoices).toEqual({
      wall_sentry: 1,
      wall_scorpion: 6,
    });
    expect(h.onSaveChange.mock.calls[1]![1]).toBe(
      "Wall Scorpion set to Stake Bolt.",
    );
    expect(h.texts().join("\n")).toContain("Stake Bolt (chosen)");
    expect(h.texts().join("\n")).toContain(
      "Active: Stake Bolt · newest: Shatter Bolt",
    );
    // Auto clears only this defense's pin.
    h.tap("wall-upgrade-tier-wall_sentry-auto");
    expect(h.onSaveChange).toHaveBeenCalledTimes(3);
    expect(h.onSaveChange.mock.calls[2]![1]).toBe(
      "Wall Sentry set to Auto (newest).",
    );
    expect(h.save().wallDefenseChoices).toEqual({ wall_scorpion: 6 });
    // Picking the newest unlocked tier also returns to Auto.
    h.tap("wall-upgrade-tier-wall_scorpion-10");
    expect(h.onSaveChange).toHaveBeenCalledTimes(4);
    expect(h.onSaveChange.mock.calls[3]![1]).toBe(
      "Wall Scorpion set to Shatter Bolt.",
    );
    expect(h.save().wallDefenseChoices).toBeUndefined();
    expect(h.texts().join("\n")).not.toContain(" (chosen)");
  });

  it("shows tier chips on a wall below its cap", () => {
    const h = setup(200, { wall: WALL_10 }, (save) => {
      save.buildings.wall = 6;
    });
    expect(h.texts().join("\n")).toContain("PICK TIER");
    expect(h.at("wall-upgrade-tier-wall_scorpion-3")).toBeDefined();
    // Tier 3 of the sentry (L8) is still locked at wall level 6.
    expect(() => h.at("wall-upgrade-tier-wall_sentry-8")).toThrow();
    h.tap("wall-upgrade-tier-wall_scorpion-3");
    expect(h.save().wallDefenseChoices).toEqual({ wall_scorpion: 3 });
  });

  it("hides tier chips until a second tier unlocks and on the bought report", () => {
    const h = setup(200, { wall: WALL_10 }, (save) => {
      save.buildings.wall = 3;
    });
    const tierTargets = () =>
      Object.keys(h.panel.e2eTapTargets()).filter((id) =>
        id.startsWith("wall-upgrade-tier-"),
      );
    expect(h.texts().join("\n")).not.toContain("PICK TIER");
    expect(tierTargets()).toEqual([]);
    // Buying L4 unlocks the second sentry tier, but the report stays clean.
    h.tap("wall-upgrade-confirm");
    expect(h.save().buildings.wall).toBe(4);
    expect(h.at("wall-upgrade-done")).toBeDefined();
    expect(h.texts().join("\n")).not.toContain("PICK TIER");
    expect(tierTargets()).toEqual([]);
  });

  it("ignores a chip tap when the saved wall level has gone", () => {
    const h = setup(200, { wall: WALL_10 }, (save) => {
      save.buildings.wall = 10;
    });
    // The sheet still shows L10 chips, but the save has no wall level now.
    delete h.save().buildings.wall;
    h.tap("wall-upgrade-tier-wall_sentry-1");
    expect(h.onSaveChange).not.toHaveBeenCalled();
    expect(h.save().wallDefenseChoices).toBeUndefined();
  });

  it("releases the modal input when torn down while open", () => {
    const h = setup(200);
    expect(blocksBaseLayerInput(h.scene as never)).toBe(true);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    expect(blocksBaseLayerInput(h.scene as never)).toBe(false);
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
  });
});
