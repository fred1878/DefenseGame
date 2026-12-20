import { describe, expect, it } from "vitest";
import {
  formatDefenseHudText,
  type DefenseHudTextInput,
} from "./DefenseHudController";

const input = (
  patch: Partial<DefenseHudTextInput> = {},
): DefenseHudTextInput => ({
  header: "Night 3",
  wallHp: 40.7,
  playerHp: 12.2,
  playerHpMax: 30,
  infiniteHp: false,
  invulnerable: false,
  livingEnemies: 2,
  hasFocus: false,
  mode: "melee",
  autoAttackEnabled: true,
  castPhase: null,
  castPct: 0,
  attackPhase: "idle",
  ...patch,
});

describe("formatDefenseHudText cast line", () => {
  it("says Casting through the windup", () => {
    const text = formatDefenseHudText(
      input({ castPhase: "windup", castPct: 40 }),
    );
    expect(text.split("\n").at(-1)).toBe("Casting… 40%");
  });

  it("says Channeling once the cast holds", () => {
    const text = formatDefenseHudText(
      input({ castPhase: "channeling", castPct: 75 }),
    );
    expect(text.split("\n").at(-1)).toBe("Channeling… 75%");
  });
});
