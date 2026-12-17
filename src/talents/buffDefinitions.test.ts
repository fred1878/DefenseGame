import { describe, expect, it } from "vitest";
import {
  buffDef,
  buffTile,
  frostArmorBuffDef,
  shadowformBuffDef,
  stackBuffDef,
  talentBuffDef,
  wardBuffDef,
  type BuffDefinition,
} from "./buffDefinitions";

describe("buff definitions", () => {
  it("builds a tile from the shared definition and live numbers", () => {
    const def: BuffDefinition = {
      id: "test",
      label: "Test",
      icon: { sheet: "talent", name: "spears" },
      priority: 7,
      pulse: "ending",
      tooltip: "Test tooltip",
    };
    expect(
      buffTile(def, {
        stacks: 2,
        stacksMax: 4,
        remainingMs: 3000,
        durationMs: 5000,
        counter: { current: 1, max: 3 },
      }),
    ).toEqual({
      id: "test",
      label: "Test",
      icon: { sheet: "talent", name: "spears" },
      priority: 7,
      pulse: true,
      detail: "Test tooltip",
      stacks: 2,
      stacksMax: 4,
      remainingMs: 3000,
      durationMs: 5000,
      counter: { current: 1, max: 3 },
    });
    // A live label overrides the base label; a never-pulse rule adds no pulse.
    expect(buffTile({ ...def, pulse: "never" }, { label: "Override" })).toEqual(
      {
        id: "test",
        label: "Override",
        icon: { sheet: "talent", name: "spears" },
        priority: 7,
        detail: "Test tooltip",
      },
    );
  });

  it("fills the shared defaults and keeps explicit priority and pulse", () => {
    const icon = { sheet: "talent", name: "spears" } as const;
    expect(buffDef("plain", { label: "Plain", icon }, "Plain tooltip")).toEqual(
      {
        id: "plain",
        label: "Plain",
        icon,
        priority: 0,
        pulse: "never",
        tooltip: "Plain tooltip",
      },
    );
    expect(
      buffDef(
        "ranked",
        { label: "Ranked", icon, priority: 7, pulse: "ending" },
        "Ranked tooltip",
      ),
    ).toMatchObject({ priority: 7, pulse: "ending" });
  });

  it("gives every source the same definition shape", () => {
    const coin = talentBuffDef("coin", {
      kind: "coinFlip",
      winChancePct: 50,
      payoutMs: 9000,
      penaltyMs: 4000,
    });
    expect(coin).toMatchObject({
      id: "coin",
      label: "Coin",
      pulse: "ending",
      priority: 0,
    });
    expect(coin.tooltip.length).toBeGreaterThan(0);

    const frost = frostArmorBuffDef(2);
    expect(frost).toMatchObject({
      id: "frost_armor",
      pulse: "ending",
      priority: 0,
    });
    expect(frost.tooltip).toContain("2 charges");

    const shadow = shadowformBuffDef({
      moveSpeedMult: 1.7,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    expect(shadow).toMatchObject({
      id: "shadowform",
      pulse: "ending",
      priority: 0,
    });
    expect(shadow.tooltip).toContain("Speed ×1.7");

    const stack = stackBuffDef(
      {
        id: "rally@1",
        perStackPct: 20,
        maxStacks: 1,
        durationMs: 3000,
        trigger: "use",
        look: {
          label: "Rally",
          iconName: "windy-stripes",
          effectLabel: "attack speed",
        },
      },
      { stacks: 1, maxStacks: 1, perStackPct: 20 },
    );
    expect(stack).toMatchObject({
      id: "rally@1",
      label: "Rally",
      pulse: "ending",
      priority: 0,
    });
    expect(stack.tooltip).toContain("at cap");

    expect(wardBuffDef(null)).toMatchObject({
      id: "ward",
      pulse: "ending",
      tooltip: "",
    });
  });
});
