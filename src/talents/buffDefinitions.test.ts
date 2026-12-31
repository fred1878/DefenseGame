import { describe, expect, it } from "vitest";
import {
  aegisBuffDef,
  buffDef,
  buffDefinitionWarmIcons,
  buffTile,
  enemyAfflictionBuffDef,
  fatesClockBuffDef,
  frostArmorBuffDef,
  playerDebuffBuffDef,
  riposteBuffDef,
  shadowformBuffDef,
  stackBuffDef,
  talentBuffDef,
  thermalShockBuffDef,
  wardBuffDef,
  type BuffDefinition,
} from "./buffDefinitions";

describe("buff definitions", () => {
  it("builds a tile from the shared definition and live numbers", () => {
    const def: BuffDefinition = {
      id: "test",
      label: "Test",
      icon: { sheet: "talent", name: "spears" },
      category: "buff",
      priority: 7,
      pulse: "ending",
      tooltip: "Test tooltip",
    };
    expect(
      buffTile(def, {
        stacks: 2,
        stacksMax: 4,
        unit: "charge",
        remainingMs: 3000,
        durationMs: 5000,
        counter: { current: 1, max: 3 },
      }),
    ).toEqual({
      id: "test",
      label: "Test",
      icon: { sheet: "talent", name: "spears" },
      category: "buff",
      priority: 7,
      pulse: true,
      detail: "Test tooltip",
      unit: "charge",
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
        category: "buff",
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
        category: "buff",
        priority: 20,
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

  it("sorts categories into bands, with an explicit priority override", () => {
    const icon = { sheet: "talent", name: "spears" } as const;
    expect(
      buffDef("debuff", { label: "Debuff", icon, category: "debuff" }, ""),
    ).toMatchObject({ category: "debuff", priority: 30 });
    expect(
      buffDef(
        "affliction",
        { label: "Affliction", icon, category: "affliction" },
        "",
      ),
    ).toMatchObject({ category: "affliction", priority: 10 });
    expect(
      buffDef(
        "override",
        { label: "Override", icon, category: "debuff", priority: 99 },
        "",
      ),
    ).toMatchObject({ category: "debuff", priority: 99 });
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
      category: "buff",
      pulse: "ending",
      priority: 20,
    });
    expect(coin.tooltip.length).toBeGreaterThan(0);

    const frost = frostArmorBuffDef(2);
    expect(frost).toMatchObject({
      id: "frost_armor",
      category: "buff",
      pulse: "ending",
      priority: 20,
    });
    expect(frost.tooltip).toContain("2 charges");

    const shadow = shadowformBuffDef({
      moveSpeedMult: 1.7,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    expect(shadow).toMatchObject({
      id: "shadowform",
      category: "buff",
      pulse: "ending",
      priority: 20,
    });
    expect(shadow.tooltip).toContain("Speed ×1.7");

    const clock = fatesClockBuffDef("spell", {
      meleePct: 10,
      spellPct: 8,
      ms: 4000,
    });
    expect(clock.id).toBe("fatesClockSpell");
    expect(
      fatesClockBuffDef("melee", {
        meleePct: 10,
        spellPct: 8,
        ms: 4000,
      }).id,
    ).toBe("fatesClockMelee");

    expect(wardBuffDef(null)).toMatchObject({
      id: "ward",
      category: "buff",
      pulse: "ending",
      priority: 20,
      tooltip: "",
    });
  });

  it("defines player debuffs and enemy afflictions in the shared table", () => {
    const grievous = playerDebuffBuffDef("grievous", "Healing −50%");
    expect(grievous).toMatchObject({
      id: "debuff_grievous",
      label: "Grievous",
      category: "debuff",
      priority: 30,
      pulse: "never",
      tooltip: "Healing −50%",
    });
    expect(playerDebuffBuffDef("silence", "Silenced").label).toBe("Silenced");

    const stunned = enemyAfflictionBuffDef("stunned", "Stunned 2s");
    expect(stunned).toMatchObject({
      id: "enemy_afflict_stunned",
      label: "Stunned",
      category: "affliction",
      priority: 10,
      tooltip: "Stunned 2s",
    });
    expect(enemyAfflictionBuffDef("burning", "Burning").icon).toEqual({
      sheet: "spell",
      key: "spell_icon_fire_bolt",
    });
  });

  it("tells a stack buff how it gains a stack", () => {
    const look = {
      label: "Rally",
      iconName: "windy-stripes",
      effectLabel: "attack speed",
    };
    const stack = stackBuffDef(
      {
        id: "rally@1",
        perStackPct: 20,
        maxStacks: 1,
        durationMs: 3000,
        trigger: "use",
        look,
      },
      { stacks: 1, maxStacks: 1, perStackPct: 20 },
    );
    expect(stack).toMatchObject({
      id: "rally@1",
      label: "Rally",
      category: "buff",
      pulse: "ending",
      priority: 20,
    });
    expect(stack.tooltip).toContain("at cap");
    expect(stack.tooltip).toContain("Gain: on use");

    const flurry = stackBuffDef(
      {
        id: "flurry",
        perStackPct: 3,
        maxStacks: 4,
        durationMs: 3000,
        trigger: "meleeHit",
        look,
      },
      { stacks: 1, maxStacks: 4, perStackPct: 3 },
    );
    expect(flurry.tooltip).toContain("Now +3% attack speed");
    expect(flurry.tooltip).toContain("Next stack +6% attack speed");
    expect(flurry.tooltip).toContain("up to 4 stacks");
    expect(flurry.tooltip).toContain("Gain: on melee hit");

    const quiet = stackBuffDef(
      { id: "plain", perStackPct: 2, maxStacks: 2, durationMs: 1000 },
      { stacks: 1, maxStacks: 2, perStackPct: 2 },
    );
    expect(quiet.label).toBe("Buff");
    expect(quiet.tooltip).not.toContain("Gain:");
  });

  it("defines the gear mechanic windows: aegis, riposte and thermal shock", () => {
    expect(aegisBuffDef(1, 4000)).toMatchObject({
      id: "aegis",
      label: "Aegis",
      category: "buff",
      priority: 20,
      pulse: "ending",
    });
    expect(aegisBuffDef(1, 4000).tooltip).toContain("Ignore 1 hit ");
    expect(aegisBuffDef(3, 6000).tooltip).toContain("Ignore 3 hits ");
    expect(aegisBuffDef(3, 6000).tooltip).toContain("every 6s");

    expect(riposteBuffDef(50)).toMatchObject({
      id: "riposte",
      label: "Riposte",
      category: "buff",
      pulse: "ending",
    });
    expect(riposteBuffDef(50).tooltip).toContain("+50% damage");

    expect(thermalShockBuffDef(12.5)).toMatchObject({
      id: "thermal_shock",
      label: "Thermal Shock",
      category: "buff",
      pulse: "ending",
    });
    expect(thermalShockBuffDef(12.5).tooltip).toContain("+12.5% damage");
  });

  it("lists every icon the shared definitions can draw, once each", () => {
    const icons = buffDefinitionWarmIcons();
    const keys = icons.map((icon) =>
      icon.sheet === "talent"
        ? `t:${icon.name}:${icon.tint ?? ""}`
        : `s:${icon.key}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(icons).toContainEqual({ sheet: "talent", name: "bleeding-wound" });
    expect(icons).toContainEqual({
      sheet: "talent",
      name: "snowflake-2",
      tint: 0x9ed4ff,
    });
    expect(icons).toContainEqual({
      sheet: "talent",
      name: "magic-swirl",
      tint: 0x7a6e8a,
    });
    expect(icons).toContainEqual({
      sheet: "spell",
      key: "spell_icon_fire_bolt",
    });
    expect(icons).toContainEqual({
      sheet: "spell",
      key: "spell_icon_shadowform",
    });
    expect(icons).toContainEqual({
      sheet: "spell",
      key: "spell_icon_frost_armor",
    });
    expect(icons).toContainEqual({ sheet: "talent", name: "crossed-swords" });
  });
});
