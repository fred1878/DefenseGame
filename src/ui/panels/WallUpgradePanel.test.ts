import { describe, expect, it, vi } from "vitest";
import type { BuildingDef } from "../../core/data/DataStore";
import { createNewSave } from "../../core/save/GameState";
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

function setup(
  gold = 200,
  buildings: Record<string, BuildingDef> = { wall: WALL },
) {
  const scene = fakeScene();
  let save = createNewSave();
  save.gold = gold;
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
