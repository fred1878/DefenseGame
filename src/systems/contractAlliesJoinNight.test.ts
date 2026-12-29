import { describe, expect, it } from "vitest";
import {
  contractAlliesJoinNight,
  hasActiveAllyContract,
} from "./contractAlliesJoinNight";

describe("contractAlliesJoinNight", () => {
  it("treats missing, empty and expired contracts as inactive", () => {
    expect(hasActiveAllyContract(undefined)).toBe(false);
    expect(hasActiveAllyContract([])).toBe(false);
    expect(
      hasActiveAllyContract([{ allyId: "militia-captain", nightsLeft: 0 }]),
    ).toBe(false);
    expect(
      hasActiveAllyContract([{ allyId: "militia-captain", nightsLeft: 1 }]),
    ).toBe(true);
  });

  it("joins a campaign night only when a contract is still active", () => {
    const active = [{ allyId: "chapel-medic", nightsLeft: 2 }];
    expect(contractAlliesJoinNight({ contracts: active, campaign: true })).toBe(
      true,
    );
    expect(
      contractAlliesJoinNight({ contracts: active, campaign: false }),
    ).toBe(false);
    expect(
      contractAlliesJoinNight({
        contracts: [{ allyId: "chapel-medic", nightsLeft: 0 }],
        campaign: true,
      }),
    ).toBe(false);
  });
});
