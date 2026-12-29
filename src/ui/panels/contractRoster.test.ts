import { describe, expect, it } from "vitest";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import { contractRoster } from "./contractRoster";

const CAPTAIN = {
  id: "militia-captain",
  displayName: "Captain Thess",
  defenseSpawn: { lane: "north" as const, offsetWu: 120 },
  enemyTemplateId: "grunt_t3",
  hpMul: 2.5,
  damageMul: 0.8,
  role: "tank" as const,
  ai: "tankHold" as const,
  kit: { interceptRangeWu: 280 },
  contractNightsDefault: 3,
};

const CONFIG: AlliesConfig = { allies: [CAPTAIN] };

describe("contractRoster", () => {
  it("shows the empty line with no contracts", () => {
    expect(contractRoster(undefined, CONFIG)).toEqual({
      line: "No active contracts",
      hasExpiring: false,
    });
    expect(contractRoster([], CONFIG).line).toBe("No active contracts");
  });

  it("skips expired contracts and maps known and unknown ally ids", () => {
    const roster = contractRoster(
      [
        { allyId: "militia-captain", nightsLeft: 0 },
        { allyId: "militia-captain", nightsLeft: 3 },
        { allyId: "north-guard", nightsLeft: 2 },
        { allyId: "---", nightsLeft: 1 },
      ],
      CONFIG,
    );
    expect(roster).toEqual({
      line: "Contracts: Captain Thess (3 nights), North guard (2 nights), Unknown ally (1 night left)",
      hasExpiring: true,
    });
  });

  it("rounds fractional nights down without marking it expiring", () => {
    const roster = contractRoster(
      [{ allyId: "militia-captain", nightsLeft: 2.2 }],
      CONFIG,
    );
    expect(roster).toEqual({
      line: "Contracts: Captain Thess (2 nights)",
      hasExpiring: false,
    });
  });
});
