/**
 * The tab memory: a new panel starts on the chip and order its tab was last
 * left on, so closing the panel does not forget a player's choice.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { reduceGearPanel } from "./gearPanelReduce";
import { createGearPanelState } from "./gearPanelState";

const smith = shopPanelCtx("blacksmith");
const save = panelSave(1, 0, [owned(1, "cap")]);

describe("gear panel tab memory", () => {
  beforeEach(resetGearPanelMemory);

  it("brings a reopened panel back on its tab's last filter and sort", () => {
    let state = createGearPanelState("shop");
    state = reduceGearPanel(smith, save, state, {
      type: "filter",
      filter: "armour",
    }).state;
    state = reduceGearPanel(smith, save, state, { type: "sort" }).state;
    const sort = state.sort;
    expect(sort).not.toBe("slot");

    const reopened = createGearPanelState("shop");
    expect(reopened.filter).toBe("armour");
    expect(reopened.sort).toBe(sort);
    expect(reopened.tabFilter.shop).toBe("armour");
    expect(reopened.tabSort.shop).toBe(sort);

    // The bag tab was never touched, so it still starts on its defaults.
    const bag = createGearPanelState("bag");
    expect(bag.filter).toBe("all");
    expect(bag.sort).toBe("slot");
  });

  it("starts on the defaults before anything is remembered", () => {
    const fresh = createGearPanelState("shop");
    expect(fresh.filter).toBe("all");
    expect(fresh.sort).toBe("slot");
  });
});
