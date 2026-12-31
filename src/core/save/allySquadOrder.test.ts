import { describe, expect, it } from "vitest";
import {
  ALLY_SQUAD_ORDER_LABEL,
  DEFAULT_ALLY_SQUAD_ORDER,
  isAllySquadOrder,
  nextAllySquadOrder,
  normalizeAllySquadOrder,
  writeAllySquadOrder,
  cycleAllySquadOrderOnSave,
} from "./allySquadOrder";

describe("allySquadOrder", () => {
  it("defaults missing and junk values to Follow", () => {
    expect(normalizeAllySquadOrder(undefined)).toBe(DEFAULT_ALLY_SQUAD_ORDER);
    expect(normalizeAllySquadOrder("hold")).toBe("hold");
    expect(normalizeAllySquadOrder("nope")).toBe("follow");
    expect(isAllySquadOrder("charge")).toBe(true);
    expect(isAllySquadOrder(2)).toBe(false);
  });

  it("cycles Follow → Hold → Charge → Back → Follow", () => {
    expect(nextAllySquadOrder("follow")).toBe("hold");
    expect(nextAllySquadOrder("hold")).toBe("charge");
    expect(nextAllySquadOrder("charge")).toBe("regroup");
    expect(nextAllySquadOrder("regroup")).toBe("follow");
  });

  it("omits Follow on the save and stores the other orders", () => {
    const save: { allySquadOrder?: "hold" | "charge" | "regroup" } = {
      allySquadOrder: "hold",
    };
    writeAllySquadOrder(save, "follow");
    expect(save.allySquadOrder).toBeUndefined();
    writeAllySquadOrder(save, "charge");
    expect(save.allySquadOrder).toBe("charge");
    expect(ALLY_SQUAD_ORDER_LABEL.regroup).toBe("BACK");
    expect(cycleAllySquadOrderOnSave(save)).toBe("regroup");
    expect(save.allySquadOrder).toBe("regroup");
  });
});
