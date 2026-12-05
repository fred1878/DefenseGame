import { describe, expect, it } from "vitest";
import { talentFixture } from "../test/talentFixture";
import { findTalent, type TalentLocation } from "./talentLogic";
import type { SaveTalents, TalentAbility } from "./talentTypes";
import {
  abilityLine,
  attunementLabel,
  nextRankHint,
  nextStationStrip,
  effectLines,
  formatModifierValue,
  lockLine,
  modifierLine,
  nodeEffectLines,
  nodeTag,
  pactGateLines,
  pactRankLabel,
  pactTag,
  rankLabel,
  requirementLine,
} from "./talentText";

const cat = talentFixture();
const loc = (id: string) => findTalent(cat, id)!;
const empty: SaveTalents = { ranks: {}, earned: 9 };

describe("talentText", () => {
  it("labels class damage and prints a zero value", () => {
    expect(
      modifierLine({ stat: "classDamagePct", class: "physical", value: 12 }),
    ).toBe("+12% Physical damage");
    expect(
      modifierLine({ stat: "spellCooldownPct", school: "shadow", value: 15 }),
    ).toBe("−15% Shadow cooldown");
    expect(formatModifierValue({ stat: "cooldownPct", value: 6 }, 0)).toBe(
      "0%",
    );
    expect(formatModifierValue({ stat: "meleeDamage", value: 3 }, 0)).toBe("0");
  });

  it("reads a rise's count and lifesteal as written", () => {
    expect(abilityLine({ kind: "risenZombie", count: 1 })).toBe(
      "Raises a zombie at the start of the night",
    );
    expect(abilityLine({ kind: "risenZombie", count: 3 })).toBe(
      "Raises 3 zombies at the start of the night",
    );
    expect(abilityLine({ kind: "risenWraith", count: 1 })).toBe(
      "Raises a wraith at the start of the night",
    );
    expect(
      abilityLine({ kind: "risenWraith", count: 2, lifeStealPct: 10 }),
    ).toBe(
      "Raises 2 wraiths at the start of the night · +10% wraith lifesteal",
    );
  });

  it("prints an empty Lucky 7 ladder as a zero bonus", () => {
    const lucky: TalentAbility = {
      kind: "luckySeven",
      every: 7,
      pctByRank: [],
    };
    expect(abilityLine(lucky)).toBe("Every 7th crit deals +0% crit damage");
  });

  it("falls back to the raw id for a pact tree the catalog lost", () => {
    const pact = cat.pacts[0]!;
    expect(pactTag(cat, { ...pact, trees: ["a", "ghost"] })).toBe(
      "PACT · ALPHA + GHOST",
    );
    expect(
      pactGateLines(cat, empty, { ...pact, trees: ["ghost", "spirit"] }),
    ).toEqual([
      "R1 · 1 EACH · 1 + 1 TO GO",
      "R2 · 2 EACH · 2 + 2 TO GO",
      "R3 · 3 EACH · 3 + 3 TO GO",
    ]);
  });

  it("shows the chain a node sits behind, met or not", () => {
    expect(requirementLine(cat, empty, loc("a2y"))).toBe("Needs A One 0/1");
    expect(
      requirementLine(cat, { ranks: { a1: 1 }, earned: 9 }, loc("a2y")),
    ).toBe("After A One 1/1");
    expect(requirementLine(cat, empty, loc("a1"))).toBe("");
  });

  it("names ranks", () => {
    expect(attunementLabel(2)).toBe("ATTUNED 2/3");
    expect(rankLabel(empty, loc("a1"))).toBe("RANK 0 / 2");
  });

  it("names the next locked station, then says every station is open", () => {
    expect(nextStationStrip(cat, empty)).toBe("2 TO OPEN II");
    expect(nextStationStrip(cat, { ranks: { a1: 2 }, earned: 4 })).toBe(
      "2 TO OPEN III",
    );
    expect(nextStationStrip(cat, { ranks: { a1: 2, b1: 2 }, earned: 4 })).toBe(
      "ALL OPEN",
    );
    expect(
      nextStationStrip(
        { ...cat, config: { ...cat.config, rowGates: [] } },
        empty,
      ),
    ).toBe("ALL OPEN");
  });

  it("points a maxed node at the next rank that can be bought", () => {
    const maxed = { ranks: { a1: 2 }, earned: 4 };
    expect(nextRankHint(cat, maxed, "missing")).toBeNull();
    expect(nextRankHint(cat, { ranks: { a1: 1 }, earned: 4 }, "a1")).toBeNull();
    expect(nextRankHint(cat, { ranks: { a1: 2 }, earned: 2 }, "a1")).toBeNull();
    expect(nextRankHint(cat, maxed, "a1")).toBe("Next · A Two X");
    // A Two Y is closed by the pick, and station III is still shut, so the
    // spare vigil is named on the other tree.
    expect(
      nextRankHint(cat, { ranks: { a1: 2, a2x: 1 }, earned: 6 }, "a2x"),
    ).toBe("Next · B One");
    const full: SaveTalents = {
      ranks: { a1: 2, a2x: 1, a3: 2, b1: 2, b2: 1 },
      earned: 9,
    };
    expect(nextRankHint(cat, full, "a1")).toBeNull();
  });

  it("formats effects, procs and modifiers", () => {
    expect(nodeEffectLines(loc("a1"))).toEqual(["+3 Melee damage"]);
    expect(effectLines(loc("a2y").node.perRank)).toEqual([
      "10% on hit: Stun 0.3s",
    ]);
    expect(modifierLine({ stat: "cooldownPct", value: 6 })).toBe(
      "−6% Spell cooldowns",
    );
    expect(nodeEffectLines(loc("b2"))).toEqual([]);
  });

  it("shows Lucky 7's bonus at the saved rank", () => {
    const lucky: TalentLocation = {
      ...loc("a1"),
      node: {
        ...loc("a1").node,
        maxRank: 3,
        perRank: {
          modifiers: [],
          procs: [],
          abilities: [
            { kind: "luckySeven", every: 7, pctByRank: [50, 100, 777] },
          ],
        },
      },
    };
    expect(nodeEffectLines(lucky)[0]).toContain("+50%");
    expect(nodeEffectLines(lucky, 2)[0]).toContain("+100%");
    expect(nodeEffectLines(lucky, 3)[0]).toContain("+777%");
  });

  it("shows a node's effects at the saved rank", () => {
    expect(nodeEffectLines(loc("a1"), 1)).toEqual(["+3 Melee damage"]);
    expect(nodeEffectLines(loc("a1"), 2)).toEqual(["+6 Melee damage"]);
    // A rank past maxRank reads as maxed, and rank 0 reads as one rank.
    expect(nodeEffectLines(loc("a1"), 5)).toEqual(["+6 Melee damage"]);
    expect(nodeEffectLines(loc("a1"), 0)).toEqual(["+3 Melee damage"]);
    // Proc chances scale with rank too.
    const procNode: TalentLocation = {
      ...loc("a2y"),
      node: { ...loc("a2y").node, maxRank: 2 },
    };
    expect(nodeEffectLines(procNode, 1)).toEqual(["10% on hit: Stun 0.3s"]);
    expect(nodeEffectLines(procNode, 2)).toEqual(["20% on hit: Stun 0.3s"]);
    // So do abilities, which resolve their own per-rank values.
    const heavy: TalentLocation = {
      ...loc("a1"),
      node: {
        ...loc("a1").node,
        maxRank: 2,
        perRank: {
          modifiers: [],
          procs: [],
          abilities: [{ kind: "heavyBlow", chancePct: 15, multiplier: 1.7 }],
        },
      },
    };
    expect(nodeEffectLines(heavy, 2)).toEqual([
      "30% chance for a heavy blow at +70%",
    ]);
  });

  it("describes runtime behaviours", () => {
    expect(
      abilityLine({
        kind: "wideArcStacks",
        pctPerStack: 5,
        maxStacks: 4,
        ms: 4000,
      }),
    ).toBe("+5% melee damage per enemy hit · 4 max");
    expect(abilityLine({ kind: "sweepingStrikes", chancePct: 45 })).toBe(
      "45% chance to also strike an enemy in reach",
    );
    expect(
      abilityLine({
        kind: "riposte",
        windowMs: 500,
        cooldownMs: 2000,
        stunMs: 500,
      }),
    ).toBe(
      "A hit taken opens 0.5 s to answer with a 0.5 s stun · 2 s cooldown",
    );
    expect(abilityLine({ kind: "riposteWard", invulnMs: 500 })).toBe(
      "0.5 s invulnerable when the answer lands",
    );
    expect(abilityLine({ kind: "hangOn", maxMultiplier: 2 })).toBe(
      "Lifesteal rises to ×2 at low health",
    );
    expect(
      abilityLine({ kind: "heavyBlow", chancePct: 30, multiplier: 1.7 }),
    ).toBe("30% chance for a heavy blow at +70%");
    expect(
      abilityLine({
        kind: "flurryStacks",
        pctPerStack: 2,
        maxStacks: 5,
        ms: 4000,
      }),
    ).toBe("+2% attack speed per melee hit · 5 max");
    expect(abilityLine({ kind: "crushingBlow", knockbackPct: 100 })).toBe(
      "Heavy blows push 100% further and hurt what they throw into",
    );
    expect(
      abilityLine({
        kind: "momentumStacks",
        pctPerStack: 3,
        maxStacks: 5,
        ms: 6000,
      }),
    ).toBe("+3% attack speed per kill · 5 max");
    expect(
      abilityLine({ kind: "spellEcho", chancePct: 20, powerPct: 50 }),
    ).toBe("20% chance a spell repeats at 50% power");
    expect(abilityLine({ kind: "bloodthirst", hpPerKill: 3 })).toBe(
      "A kill adds 3 current and max HP for the fight",
    );
    expect(
      effectLines({
        modifiers: [],
        procs: [],
        abilities: [{ kind: "riposteWard", invulnMs: 500 }],
      }),
    ).toEqual(["0.5 s invulnerable when the answer lands"]);
  });

  it("tags capstones", () => {
    expect(nodeTag(cat, loc("a1"))).toBe("STATION I");
    expect(nodeTag(cat, loc("a3"))).toBe("STATION III · CAPSTONE");
  });

  it("explains a lock with the reason only", () => {
    expect(lockLine(cat, empty, loc("a2x"))).toBe(
      "2 vigils to open this station",
    );
    expect(
      lockLine(cat, { ranks: { a1: 0, b1: 1, b2: 1 }, earned: 9 }, loc("a2x")),
    ).toBe("Needs A One 1/2");
    expect(lockLine(cat, { ranks: { a1: 2 }, earned: 9 }, loc("a1"))).toBe("");
  });

  it("describes pacts and their gates", () => {
    const pact = cat.pacts[0]!;
    const one: SaveTalents = { ranks: { a1: 1, b1: 1 }, earned: 9 };
    expect(pactTag(cat, pact)).toBe("PACT · ALPHA + BETA");
    expect(pactRankLabel(cat, empty, pact)).toBe("RANK 0 / 3");
    expect(pactRankLabel(cat, one, pact)).toBe("RANK 1 / 3");
    expect(pactGateLines(cat, empty, pact)).toEqual([
      "R1 · 1 EACH · 1 + 1 TO GO",
      "R2 · 2 EACH · 2 + 2 TO GO",
      "R3 · 3 EACH · 3 + 3 TO GO",
    ]);
    expect(pactGateLines(cat, one, pact)).toEqual([
      "R1 · 1 EACH · EARNED",
      "R2 · 2 EACH · 1 + 1 TO GO",
      "R3 · 3 EACH · 2 + 2 TO GO",
    ]);
  });
});
