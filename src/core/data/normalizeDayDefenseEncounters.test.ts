import { describe, expect, it } from "vitest";
import { normalizeDayDefenseEncounters } from "./normalizeDayDefenseEncounters";

describe("normalizeDayDefenseEncounters", () => {
  it("normalizes a shipped-shaped encounter wave", () => {
    const cfg = normalizeDayDefenseEncounters({
      encounters: [
        {
          id: "reverse_siege_raid",
          wave: {
            rewardGold: 0,
            groups: [{ atMs: 0, enemyId: "grunt", count: 2, intervalMs: 1000 }],
          },
        },
      ],
    });
    expect(cfg.encounters[0]?.id).toBe("reverse_siege_raid");
    expect(cfg.encounters[0]?.wave.groups).toHaveLength(1);
  });

  it("keeps optional group HP and damage multipliers", () => {
    const cfg = normalizeDayDefenseEncounters({
      encounters: [
        {
          id: "scaled",
          wave: {
            rewardGold: 0,
            groups: [
              {
                atMs: 0,
                enemyId: "grunt",
                count: 1,
                intervalMs: 0,
                hpMul: 2,
                damageMul: 3,
              },
            ],
          },
        },
      ],
    });
    expect(cfg.encounters[0]?.wave.groups[0]).toMatchObject({
      hpMul: 2,
      damageMul: 3,
    });
  });

  it("rejects an empty group list", () => {
    expect(() =>
      normalizeDayDefenseEncounters({
        encounters: [{ id: "empty", wave: { rewardGold: 0, groups: [] } }],
      }),
    ).toThrow(/at least one group/);
  });
});
