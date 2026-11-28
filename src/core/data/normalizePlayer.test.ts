import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import {
  type PlayerConfigInput,
  PLAYER_TUNING_BOOT_KEYS,
  normalizePlayerConfig,
} from "./normalizePlayer";

/** Inline `player.json` covering every boot-required tuning key. */
function playerFixture(): PlayerConfigInput & Record<string, unknown> {
  return {
    ...Object.fromEntries(PLAYER_TUNING_BOOT_KEYS.map((key) => [key, 10])),
    meleeStrikeRangeWu: 40,
    meleeEngageTargetRadiusWu: 20,
    meleeActivationSlackWu: 5,
    endlessPanelDefaultConcurrent: 3,
  } as PlayerConfigInput & Record<string, unknown>;
}

describe("normalizePlayerConfig", () => {
  it("requires complete player tuning", () => {
    expect(() => normalizePlayerConfig({})).toThrow(ConfigLoadError);
  });

  it("derives autoAttackMeleeRange from engage fields", () => {
    const cfg = normalizePlayerConfig(playerFixture());
    expect(cfg.autoAttackMeleeRange).toBe(40 + 20 - 5);
  });

  it("clamps endless panel default concurrent", () => {
    const cfg = normalizePlayerConfig({
      ...playerFixture(),
      endlessPanelDefaultConcurrent: 0,
    });
    expect(cfg.endlessPanelDefaultConcurrent).toBeGreaterThan(0);
  });

  it("omits meleeFxDurationMs when the field is missing", () => {
    const raw = playerFixture();
    delete raw.meleeFxDurationMs;
    const cfg = normalizePlayerConfig(raw);
    expect(cfg.meleeFxDurationMs).toBeUndefined();
  });
});
