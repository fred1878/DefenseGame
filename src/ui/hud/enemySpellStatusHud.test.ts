import { describe, expect, it } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR } from "../../combat/rules/playerDebuffTooltipCopy";
import { enemySpellStatusBuffEntries } from "./enemySpellStatusHud";

describe("enemySpellStatusBuffEntries", () => {
  it("returns nothing when the enemy has no afflictions", () => {
    expect(
      enemySpellStatusBuffEntries("e1", new EnemySpellStatusMap()),
    ).toEqual([]);
  });

  it("mirrors player debuff HUD segments for a focused enemy", () => {
    const status = new EnemySpellStatusMap();
    status.applyStun("e1", 2000);
    status.applyCurse("e1", 30, 3500);
    const entries = enemySpellStatusBuffEntries("e1", status);
    expect(entries.map((e) => e.id)).toEqual([
      "enemy_afflict_stunned",
      "enemy_afflict_cursed",
    ]);
    const cursed = entries.find((e) => e.id === "enemy_afflict_cursed")!;
    expect(cursed.detail).toContain("30%");
    expect(
      cursed.detailSegments?.some((s) => s.value && s.text === "30%"),
    ).toBe(true);
    expect(cursed.detailValueColor).toBe(PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR);
    expect(cursed.remainingMs).toBe(4000);
  });
});
