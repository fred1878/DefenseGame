import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import { GAMEPLAY_SECTION_KEYS, normalizeGameplay } from "./normalizeGameplay";

type LooseJson = Record<string, Record<string, unknown>>;

/** Inline `gameplay.json` with every boot-required section (not shipped data). */
function gameplayFixture(): LooseJson {
  return Object.fromEntries(
    Object.entries(GAMEPLAY_SECTION_KEYS).map(([section, keys]) => [
      section,
      Object.fromEntries(keys.map((key) => [key, 1])),
    ]),
  );
}

describe("normalizeGameplay", () => {
  it("returns the authored numbers for every section", () => {
    const raw = gameplayFixture();
    raw.wall = { baseHp: 3, hpPerLevel: 2, campaignWinWear: 1 };
    raw.feel = { ...raw.feel, resetConfirmWindowMs: 900 };
    const out = normalizeGameplay(raw);
    expect(out.wall).toEqual({ baseHp: 3, hpPerLevel: 2, campaignWinWear: 1 });
    expect(out.feel.resetConfirmWindowMs).toBe(900);
    expect(out.combat.dotTickMs).toBe(1);
  });

  it("names the missing section or field", () => {
    expect(() => normalizeGameplay(null)).toThrow(ConfigLoadError);
    const { wall: _wall, ...noWall } = gameplayFixture();
    expect(() => normalizeGameplay(noWall)).toThrow(/gameplay\.wall/);
    const raw = gameplayFixture();
    raw.spawn = { ...raw.spawn, jitterYWu: "x" };
    expect(() => normalizeGameplay(raw)).toThrow(/gameplay\.spawn\.jitterYWu/);
  });
});
