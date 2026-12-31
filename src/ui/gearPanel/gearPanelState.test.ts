/**
 * The tab memory: a new panel starts on the chip and order its tab was last
 * left on, so closing the panel does not forget a player's choice. The reducer
 * stays pure, so a panel writes the memory after it applies a command.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { reduceGearPanel } from "./gearPanelReduce";
import {
  createGearPanelState,
  type GearPanelCommand,
  type GearPanelState,
  isShopInterior,
  rememberTabChoices,
  shopPanelLayoutY,
} from "./gearPanelState";

const smith = shopPanelCtx("blacksmith");
const save = panelSave(1, 0, [owned(1, "cap")]);

/** Apply one command the way a panel does: reduce, then keep the choice. */
function apply(state: GearPanelState, cmd: GearPanelCommand): GearPanelState {
  const next = reduceGearPanel(smith, save, state, cmd).state;
  rememberTabChoices(cmd, next, "blacksmith");
  return next;
}

describe("gear panel tab memory", () => {
  beforeEach(resetGearPanelMemory);
  // Shared module memory: leave the defaults for the files that run next.
  afterEach(resetGearPanelMemory);

  it("brings a reopened panel back on its tab's last filter and sort", () => {
    let state = createGearPanelState("shop");
    state = apply(state, { type: "filter", filter: "armour" });
    state = apply(state, { type: "sort" });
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

  it("writes nothing while the reducer alone runs", () => {
    const state = reduceGearPanel(smith, save, createGearPanelState("shop"), {
      type: "filter",
      filter: "armour",
    }).state;
    expect(state.filter).toBe("armour");
    // The same state, but the memory did not move: the reducer is pure.
    expect(createGearPanelState("shop").filter).toBe("all");
  });

  it("starts on the defaults before anything is remembered", () => {
    const fresh = createGearPanelState("shop");
    expect(fresh.filter).toBe("all");
    expect(fresh.sort).toBe("slot");
  });

  it("keeps each shop's chip and order apart", () => {
    let smithState = createGearPanelState("shop", "blacksmith");
    smithState = reduceGearPanel(smith, save, smithState, {
      type: "filter",
      filter: "armour",
    }).state;
    rememberTabChoices(
      { type: "filter", filter: "armour" },
      smithState,
      "blacksmith",
    );
    smithState = reduceGearPanel(smith, save, smithState, {
      type: "sort",
    }).state;
    rememberTabChoices({ type: "sort" }, smithState, "blacksmith");

    const trader = createGearPanelState("shop", "trader");
    expect(trader.filter).toBe("all");
    expect(trader.sort).toBe("slot");

    const smithAgain = createGearPanelState("shop", "blacksmith");
    expect(smithAgain.filter).toBe("armour");
    expect(smithAgain.sort).toBe(smithState.sort);
  });
});

describe("isShopInterior", () => {
  it("treats a full-screen interior and a squeezed band as interiors", () => {
    expect(isShopInterior({})).toBe(false);
    expect(isShopInterior({ shopInterior: true })).toBe(true);
    expect(isShopInterior({ shopBandTop: 500 })).toBe(true);
  });
});

describe("shopPanelLayoutY", () => {
  it("shifts foot controls up when the shop root sits below interior art", () => {
    expect(shopPanelLayoutY(198, 0)).toBe(198);
    expect(shopPanelLayoutY(214, 500)).toBe(214);
    expect(shopPanelLayoutY(1136, 500)).toBe(636);
    expect(shopPanelLayoutY(1124, 500)).toBe(624);
  });
});
