/**
 * The shared command path the shop and the bag panels run: close the sheet,
 * reduce, remember the tab, sound, store a changed save, repaint — in that
 * order, and nothing stored for a refused command.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  inventoryPanelCtx,
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { createGearPanelState } from "./gearPanelState";
import {
  dispatchGearPanelCommand,
  type GearPanelDispatchArgs,
} from "./panelDispatch";

const bag = inventoryPanelCtx;
const smith = shopPanelCtx("blacksmith");

function args(
  over: Partial<GearPanelDispatchArgs> = {},
): GearPanelDispatchArgs & { steps: string[] } {
  const steps: string[] = [];
  return {
    ctx: bag,
    save: panelSave(1, 5000, [owned(1, "leather_cap")]),
    state: createGearPanelState("bag"),
    cmd: { type: "view", view: "gear" },
    perPage: 21,
    closeItemInfo: () => steps.push("close"),
    setState: () => steps.push("state"),
    playSfx: () => steps.push("sfx"),
    onSaveChange: () => steps.push("save"),
    refresh: () => steps.push("refresh"),
    steps,
    ...over,
  };
}

describe("gear panel command path", () => {
  beforeEach(resetGearPanelMemory);
  afterEach(resetGearPanelMemory);

  it("returns the state the reducer left and repaints once", () => {
    const a = args({ cmd: { type: "filter", filter: "armour" } });
    const state = dispatchGearPanelCommand(a);
    expect(state.filter).toBe("armour");
    // The panel stores the state before it repaints from it.
    expect(a.steps).toEqual(["close", "state", "sfx", "refresh"]);
  });

  it("remembers the tab's chip and order for the next panel", () => {
    const state = dispatchGearPanelCommand(
      args({
        ctx: smith,
        state: createGearPanelState("shop"),
        cmd: { type: "filter", filter: "armour" },
      }),
    );
    const reopened = createGearPanelState("shop");
    expect(reopened.filter).toBe(state.filter);
    expect(reopened.tabFilter.shop).toBe("armour");
  });

  it("stores a save the command changed and sounds it as a change", () => {
    const save = panelSave(1, 5000, [owned(1, "leather_cap")]);
    const stored = vi.fn();
    const playSfx = vi.fn();
    dispatchGearPanelCommand(
      args({
        save,
        cmd: { type: "lock", uid: 1 },
        onSaveChange: stored,
        playSfx,
      }),
    );
    expect(stored).toHaveBeenCalledTimes(1);
    expect(stored.mock.calls[0]![0]).not.toBe(save);
    expect(playSfx).toHaveBeenCalledWith("lock", true);
  });

  it("stores nothing when the command is refused", () => {
    const save = panelSave(1, 0, []);
    const stored = vi.fn();
    const playSfx = vi.fn();
    dispatchGearPanelCommand(
      args({
        ctx: smith,
        save,
        state: createGearPanelState("shop"),
        cmd: { type: "sell" },
        onSaveChange: stored,
        playSfx,
      }),
    );
    expect(stored).not.toHaveBeenCalled();
    expect(playSfx).toHaveBeenCalledWith("sell", false);
  });
});
