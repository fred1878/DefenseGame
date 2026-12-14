import { describe, expect, it } from "vitest";
import {
  getSapperPathPickMetrics,
  recordSapperPathPick,
  resetSapperPathPickMetrics,
} from "./sapperPathPickMetrics";

describe("sapperPathPickMetrics", () => {
  it("accumulates and resets", () => {
    resetSapperPathPickMetrics();
    recordSapperPathPick(5, true);
    recordSapperPathPick(2, false);
    expect(getSapperPathPickMetrics()).toEqual({
      picks: 2,
      turretEvals: 7,
      choseTurret: 1,
    });
    resetSapperPathPickMetrics();
    expect(getSapperPathPickMetrics().picks).toBe(0);
  });
});
