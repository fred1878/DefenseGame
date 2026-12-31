import { describe, expect, it } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import { setTuning } from "../../tuning/gameTuning";
import {
  adventureTalentBuffEntries,
  type AdventureTalentBuffSource,
} from "./adventureTalentBuffs";

function source(
  over: Partial<AdventureTalentBuffSource> = {},
): AdventureTalentBuffSource {
  return {
    shadowformEndsAt: 0,
    shadowformStartedAt: 0,
    frostArmorEndsAt: 0,
    frostArmorStartedAt: 0,
    frostArmorChargesLeft: 0,
    targeting: { focusEnemyId: null },
    findEnemyInstance: () => undefined,
    enemySpellStatus: new EnemySpellStatusMap(),
    playerStatus: new PlayerStatusMap(),
    ...over,
  };
}

describe("adventureTalentBuffEntries", () => {
  it("does not add focus afflictions when no enemy is focused", () => {
    const entries = adventureTalentBuffEntries(source(), 1000);
    expect(entries.some((entry) => entry.id.includes("stunned"))).toBe(false);
  });

  it("does not add focus afflictions when the focused enemy is gone or dead", () => {
    const missing = adventureTalentBuffEntries(
      source({
        targeting: { focusEnemyId: "enemy-1" },
        findEnemyInstance: () => undefined,
      }),
      1000,
    );
    expect(missing.some((entry) => entry.id.includes("stunned"))).toBe(false);

    const dead = adventureTalentBuffEntries(
      source({
        targeting: { focusEnemyId: "enemy-1" },
        findEnemyInstance: () => ({ damageable: { alive: false } }),
      }),
      1000,
    );
    expect(dead.some((entry) => entry.id.includes("stunned"))).toBe(false);
  });

  it("includes focus afflictions, shadowform, frost armor and player debuffs", () => {
    setTuning("shadowform", {
      moveSpeedMult: 1.7,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    const enemySpellStatus = new EnemySpellStatusMap();
    enemySpellStatus.applyStun("enemy-1", 4000, { raw: true });
    const playerStatus = new PlayerStatusMap();
    playerStatus.applyDebuffs([{ kind: "chilled", ms: 4000, slowPct: 20 }]);
    const entries = adventureTalentBuffEntries(
      source({
        shadowformEndsAt: 5000,
        shadowformStartedAt: 1000,
        frostArmorEndsAt: 5000,
        frostArmorStartedAt: 1000,
        frostArmorChargesLeft: 2,
        targeting: { focusEnemyId: "enemy-1" },
        findEnemyInstance: () => ({ damageable: { alive: true } }),
        enemySpellStatus,
        playerStatus,
      }),
      2000,
    );
    expect(entries.some((entry) => entry.id.includes("stunned"))).toBe(true);
    expect(entries.some((entry) => entry.id.includes("chilled"))).toBe(true);
    expect(entries.length).toBeGreaterThanOrEqual(4);
  });
});
