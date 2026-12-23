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
    for (const entry of entries) {
      expect(entry.category).toBe("affliction");
      expect(entry.priority).toBe(10);
    }
    const cursed = entries.find((e) => e.id === "enemy_afflict_cursed")!;
    expect(cursed.detail).toContain("30%");
    expect(
      cursed.detailSegments?.some((s) => s.value && s.text === "30%"),
    ).toBe(true);
    expect(cursed.detailValueColor).toBe(PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR);
    expect(cursed.remainingMs).toBe(4000);
  });

  it("lists brittle after a frost spell marks the target", () => {
    const status = new EnemySpellStatusMap();
    status.applyBrittle("e1", 10, 2500);
    const entries = enemySpellStatusBuffEntries("e1", status);
    expect(entries.map((e) => e.id)).toEqual(["enemy_afflict_brittled"]);
    expect(entries[0]?.detail).toContain("non-frost");
    expect(entries[0]?.pulse).toBe(true);
    expect(entries[0]?.icon).toEqual({
      sheet: "talent",
      name: "snowflake-2",
      tint: 0x5eb0f0,
    });
  });

  it("lists a bleed on its own channel", () => {
    // A bleed ticks apart from the elemental DoT, so the strip needs its own
    // row with the whole seconds the other afflictions use.
    const status = new EnemySpellStatusMap();
    status.applyBleed("e1", 6, 2500, "deep_wounds");
    const entries = enemySpellStatusBuffEntries("e1", status);
    const bleeding = entries.find((e) => e.id === "enemy_afflict_bleeding")!;
    expect(bleeding.remainingMs).toBe(3000);
    expect(bleeding.detail).toContain("Bleeding");
  });
});
