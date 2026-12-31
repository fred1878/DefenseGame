import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import {
  isHealerKit,
  isTankKit,
  isTrapperKit,
  normalizeAllies,
} from "./normalizeAllies";

const TANK = {
  id: "militia-captain",
  displayName: "Captain Thess",
  defenseSpawn: { lane: "north", offsetWu: 120 },
  enemyTemplateId: "bruiser",
  hpMul: 2.2,
  damageMul: 1.1,
  role: "tank",
  ai: "tankHold",
  kit: { interceptRangeWu: 280 },
  contractNightsDefault: 3,
};

const HEALER = {
  ...TANK,
  id: "chapel-medic",
  role: "healer",
  ai: "fieldHeal",
  kit: { healAmount: 22, healIntervalMs: 2000, healRangeWu: 150 },
};

const TRAPPER = {
  ...TANK,
  id: "snare-setter",
  role: "trapper",
  ai: "snareLine",
  kit: {
    snareRadiusWu: 48,
    snareSlowPct: 0.45,
    snareSlowMs: 1800,
    snareCooldownMs: 2600,
    snareLifeMs: 8000,
    maxSnares: 3,
  },
};

describe("normalizeAllies", () => {
  it("parses tank, healer and trapper rows", () => {
    const cfg = normalizeAllies({ allies: [TANK, HEALER, TRAPPER] });
    expect(cfg.allies.map((row) => row.role)).toEqual([
      "tank",
      "healer",
      "trapper",
    ]);
    expect(isTankKit(cfg.allies[0]!.kit)).toBe(true);
    expect(isHealerKit(cfg.allies[1]!.kit)).toBe(true);
    expect(isTrapperKit(cfg.allies[2]!.kit)).toBe(true);
  });

  it("rejects a role whose ai routine does not match", () => {
    expect(() =>
      normalizeAllies({ allies: [{ ...TANK, ai: "fieldHeal" }] }),
    ).toThrow(ConfigLoadError);
  });

  it("rejects a trapper slow above 1", () => {
    expect(() =>
      normalizeAllies({
        allies: [
          {
            ...TRAPPER,
            kit: { ...TRAPPER.kit, snareSlowPct: 1.2 },
          },
        ],
      }),
    ).toThrow(ConfigLoadError);
  });
});
