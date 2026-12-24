import { describe, expect, it } from "vitest";
import { adventureActiveAbilityTestId } from "./adventureCombatHudIds";

describe("adventureActiveAbilityTestId", () => {
  it("uses the shared id when one active ability is shown", () => {
    expect(adventureActiveAbilityTestId(1, "rally")).toBe(
      "adventure-active-ability",
    );
  });

  it("suffixes the id when several active abilities are shown", () => {
    expect(adventureActiveAbilityTestId(2, "rally")).toBe(
      "adventure-active-ability-rally",
    );
  });
});
