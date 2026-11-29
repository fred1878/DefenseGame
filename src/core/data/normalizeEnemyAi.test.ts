import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import {
  ENEMY_AI_BOOT_KEYS,
  ENEMY_AI_SECTION_KEYS,
  type EnemyAiInput,
  normalizeEnemyAi,
} from "./normalizeEnemyAi";

/** Inline `enemy-ai.json` covering every boot-required key and section. */
function enemyAiFixture(): Record<string, unknown> {
  const flat = Object.fromEntries(ENEMY_AI_BOOT_KEYS.map((key) => [key, 100]));
  const sections = Object.fromEntries(
    Object.entries(ENEMY_AI_SECTION_KEYS).map(([section, keys]) => [
      section,
      Object.fromEntries(keys.map((key) => [key, 0.5])),
    ]),
  );
  return { ...flat, ...sections };
}

describe("normalizeEnemyAi", () => {
  it("requires all chase tuning fields", () => {
    expect(() => normalizeEnemyAi({})).toThrow(ConfigLoadError);
  });

  it("returns parsed numbers from a complete fixture", () => {
    const out = normalizeEnemyAi({
      ...enemyAiFixture(),
      playerAggroRadiusWu: 300,
      wallVelocityBlendMs: 400,
    } as EnemyAiInput);
    expect(out.playerAggroRadiusWu).toBe(300);
    expect(out.wallVelocityBlendMs).toBe(400);
    expect(out.javelineer.closeRetreatBlend).toBe(0.5);
  });

  it("requires every behaviour movement section", () => {
    const { ward: _ward, ...noWard } = enemyAiFixture();
    expect(() => normalizeEnemyAi(noWard)).toThrow(/enemy-ai\.ward/);
    const fixture = enemyAiFixture();
    fixture.pathing = { replanMs: 450 };
    expect(() => normalizeEnemyAi(fixture)).toThrow(
      /enemy-ai\.pathing\.waypointRadiusWu/,
    );
  });
});
