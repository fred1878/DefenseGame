import { describe, expect, it } from "vitest";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import { talentFixture } from "../test/talentFixture";
import { getTalentCatalog } from "./talentCatalog";
import { requirementLine } from "./talentText";
import {
  attunementEffect,
  kairosSlowStunHitScope,
  talentBonus,
  talentEffectAt,
} from "./talentEffects";
import {
  awardNightTalentPoints,
  canLearn,
  canResetTalents,
  learnTalent,
  nightTalentPoints,
  resetTalents,
} from "./talentLearning";
import { abilityAtRank, talentAbilities } from "./talentAbilities";
import { normalizeSaveTalents, talentsLegal } from "./talentNormalize";
import {
  attunementOf,
  attunementThreshold,
  attunementTier,
  choiceTakenElsewhere,
  createEmptyTalents,
  earnedPacts,
  findTalent,
  lockReason,
  nodeAttunementGate,
  nodeState,
  pactRank,
  pointsAvailable,
  pointsSpent,
  requirementLabel,
  romanNumeral,
  rowGate,
  rowUnlocked,
  talentParents,
  treePointsSpent,
} from "./talentRanks";
import type { SaveTalents, TalentCatalog } from "./talentTypes";

const cat = talentFixture();
const loc = (id: string) => findTalent(cat, id)!;
const learnAll = (t: SaveTalents, ids: string[]) =>
  ids.reduce((acc, id) => learnTalent(cat, acc, id), t);
const alpha = cat.trees[0]!;
/**
 * The fixture with both trees' station-I nodes deepened to 18 ranks, so a save
 * can reach the fixed 5 / 10 / 15 attunement tiers.
 */
const deepCat = () => {
  const c = structuredClone(talentFixture());
  for (const tree of c.trees) {
    const first = tree.nodes.find((n) => n.station === 1);
    if (first) first.maxRank = 18;
  }
  return c;
};

describe("talents", () => {
  it("reads attunement below tier 1 and past the last tier as nothing", () => {
    expect(attunementEffect(alpha, 0)).toEqual({ modifiers: [], procs: [] });
    expect(attunementEffect(alpha, 9)).toEqual({ modifiers: [], procs: [] });
  });

  it("drops a required parent the catalog no longer has", () => {
    expect(
      talentParents(cat, {
        ...loc("a2x").node,
        requires: [{ node: "ghost", minRank: 1 }],
      }),
    ).toEqual([]);
  });

  it("clamps Lucky 7 to the last bonus the node lists", () => {
    expect(
      abilityAtRank({ kind: "luckySeven", every: 7, pctByRank: [] }, 2),
    ).toEqual({ kind: "luckySeven", every: 7, pctByRank: [0] });
  });

  it("scales Bloodthirsty HP per kill with rank", () => {
    const shipped = getTalentCatalog();
    for (const rank of [1, 2, 3] as const) {
      const thirst = talentAbilities(shipped, {
        ranks: { bloodthirsty: rank, bloodletting: 2 },
        earned: 99,
      }).bloodthirst;
      expect(thirst).toEqual({ hpPerKill: rank });
    }
  });

  it("earns no pact rank from spend in trees that do not exist", () => {
    const ghost = {
      ...cat.pacts[0]!,
      trees: ["ghost", "spirit"] as [string, string],
    };
    expect(pactRank(cat, { ranks: { a1: 2 }, earned: 9 }, ghost)).toBe(0);
  });

  it("reads a node's behaviours, with no lifesteal unless it says so", () => {
    const raisesOnly: TalentCatalog = {
      config: cat.config,
      trees: [
        {
          ...alpha,
          nodes: [
            {
              ...loc("a1").node,
              perRank: {
                modifiers: [],
                procs: [],
                abilities: [{ kind: "risenWraith", count: 1 }],
              },
            },
          ],
        },
      ],
      pacts: [],
    };
    const abilities = talentAbilities(raisesOnly, {
      ranks: { a1: 1 },
      earned: 1,
    });
    expect(abilities.wraiths).toBe(1);
    expect(abilities.wraithLifeStealPct).toBe(0);
  });

  it("starts with the configured vigils and nothing learned", () => {
    const t = createEmptyTalents(cat);
    expect(t).toEqual({ ranks: {}, earned: 1 });
    expect(pointsAvailable(t)).toBe(1);
    expect(findTalent(cat, "missing")).toBeNull();
    expect(rowGate(cat, 9)).toBe(0);
  });

  it("learns ranks within vigils, then locks on max rank", () => {
    let t: SaveTalents = { ranks: {}, earned: 3 };
    expect(nodeState(cat, t, loc("a1"))).toBe("available");
    t = learnTalent(cat, t, "a1");
    expect(nodeState(cat, t, loc("a1"))).toBe("partial");
    t = learnTalent(cat, t, "a1");
    expect(nodeState(cat, t, loc("a1"))).toBe("maxed");
    expect(lockReason(cat, t, loc("a1"))).toBe("Maxed");
    expect(learnTalent(cat, t, "a1")).toBe(t);
    expect(pointsSpent(t)).toBe(2);
    expect(treePointsSpent(t, alpha)).toBe(2);
    expect(canLearn(cat, t, "nope")).toBe(false);
  });

  it("opens stations from total spend, not from one tree", () => {
    const oneTree: SaveTalents = { ranks: { a1: 1 }, earned: 9 };
    expect(rowUnlocked(cat, oneTree, 2)).toBe(false);
    expect(nodeState(cat, oneTree, loc("a2x"))).toBe("rowLocked");
    expect(lockReason(cat, oneTree, loc("a2x"))).toBe("Station II needed");
    // A vigil in another tree opens the row for everyone.
    const spread: SaveTalents = { ranks: { a1: 1, b1: 1 }, earned: 9 };
    expect(rowUnlocked(cat, spread, 2)).toBe(true);
    expect(canLearn(cat, spread, "a2x")).toBe(true);
    expect(canLearn(cat, spread, "b2")).toBe(true);
  });

  it("keeps chains pointing down the same tree", () => {
    const spread: SaveTalents = { ranks: { a1: 2, b1: 1 }, earned: 9 };
    const noParent: SaveTalents = { ranks: { a1: 0, b1: 1, b2: 1 }, earned: 9 };
    expect(canLearn(cat, spread, "a2x")).toBe(true);
    expect(nodeState(cat, noParent, loc("a2x"))).toBe("prereqLocked");
    expect(lockReason(cat, noParent, loc("a2x"))).toBe("Needs A One 0/1");
    expect(requirementLabel(talentParents(cat, loc("a2x").node)[0]!, 0)).toBe(
      "Needs A One 0/1",
    );
    // A parent held past the needed rank still reads as met, not "3/1".
    expect(requirementLabel(talentParents(cat, loc("a2x").node)[0]!, 3)).toBe(
      "Needs A One 1/1",
    );
  });

  it("labels every max-rank prerequisite as N/N, not progress", () => {
    const shipped = getTalentCatalog();
    for (const tree of shipped.trees) {
      for (const node of tree.nodes) {
        for (const req of node.requires ?? []) {
          const parentLoc = findTalent(shipped, req.node);
          const childLoc = findTalent(shipped, node.id);
          if (!parentLoc || !childLoc || req.minRank < parentLoc.node.maxRank) {
            continue;
          }
          const talents: SaveTalents = {
            ranks: { [req.node]: req.minRank - 1 },
            earned: 99,
          };
          expect(requirementLine(shipped, talents, childLoc)).toBe(
            `Needs ${parentLoc.node.name} ${req.minRank}/${req.minRank}`,
          );
        }
      }
    }
  });

  it("reads a full-parent gate as 2/2, not progress 1/2", () => {
    const shipped = getTalentCatalog();
    const thirsty = findTalent(shipped, "bloodthirsty")!;
    const bleedParent = talentParents(shipped, thirsty.node)[0]!;
    expect(requirementLabel(bleedParent, 0)).toBe("Needs Bloodletting 2/2");
    expect(requirementLabel(bleedParent, 1)).toBe("Needs Bloodletting 2/2");
    const bloodFury = findTalent(shipped, "blood_fury")!;
    const furyParent = talentParents(shipped, bloodFury.node)[0]!;
    expect(requirementLabel(furyParent, 1)).toBe("Needs Bloodletting 1/1");
  });

  it("locks the other side of a pick-one group", () => {
    let t = learnAll({ ranks: {}, earned: 9 }, ["a1", "b1", "a2x"]);
    expect(t.ranks.a2x).toBe(1);
    expect(choiceTakenElsewhere(t, loc("a2y"))).toBe(true);
    expect(choiceTakenElsewhere(t, loc("b2"))).toBe(false);
    expect(lockReason(cat, t, loc("a2y"))).toBe("Pick one");
    expect(learnTalent(cat, t, "a2y")).toBe(t);
    t = learnTalent(cat, t, "a1");
    expect(t.ranks.a1).toBe(2);
  });

  it("writes stations and tiers as roman numerals", () => {
    expect(romanNumeral(1)).toBe("I");
    expect(romanNumeral(2)).toBe("II");
    expect(romanNumeral(5)).toBe("V");
    expect(romanNumeral(9)).toBe("9");
  });

  it("derives attunement from fixed 5 / 10 / 15 vigils in one tree", () => {
    const deep = deepCat();
    const [deepAlpha, deepBeta] = deep.trees;
    expect(attunementThreshold(0)).toBe(0);
    expect(attunementThreshold(1)).toBe(5);
    expect(attunementThreshold(2)).toBe(10);
    expect(attunementThreshold(3)).toBe(15);
    const at = (spent: number): SaveTalents => ({
      ranks: { a1: spent },
      earned: 20,
    });
    expect(attunementTier(deep, at(4), deepAlpha!)).toBe(0);
    expect(attunementTier(deep, at(5), deepAlpha!)).toBe(1);
    expect(attunementTier(deep, at(10), deepAlpha!)).toBe(2);
    expect(attunementTier(deep, at(15), deepAlpha!)).toBe(3);
    expect(attunementTier(deep, at(15), deepBeta!)).toBe(0);
    expect(
      attunementOf(deep, { ranks: { a1: 10, b1: 5 }, earned: 20 }),
    ).toEqual([
      { treeId: "a", tier: 2, maxTier: 3 },
      { treeId: "b", tier: 1, maxTier: 3 },
    ]);
  });

  it("lists station and attunement when a capstone is row- and attunement-locked", () => {
    const deep = deepCat();
    deep.config.rowGates = [0, 2, 4];
    deep.config.capstoneAttunement = 3;
    const cap = findTalent(deep, "a3")!;
    const empty: SaveTalents = { ranks: {}, earned: 0 };
    expect(lockReason(deep, empty, cap)).toBe(
      "Station III needed · Attunement III needed",
    );
  });

  it("gates a capstone on attunement II", () => {
    const deep = deepCat();
    const a3 = findTalent(deep, "a3")!;
    const attuned: SaveTalents = { ranks: { a1: 10 }, earned: 20 };
    expect(nodeState(deep, attuned, a3)).toBe("available");
    const wide: SaveTalents = { ranks: { a1: 1, b1: 2, b2: 1 }, earned: 9 };
    expect(nodeState(deep, wide, a3)).toBe("prereqLocked");
    expect(lockReason(deep, wide, a3)).toBe("Attunement II needed");
  });

  it("reads a node's own attunement gate over the capstone rule", () => {
    const a3 = loc("a3");
    expect(nodeAttunementGate(cat, a3.node)).toBe(
      cat.config.capstoneAttunement,
    );
    expect(nodeAttunementGate(cat, loc("a1").node)).toBe(0);
    // A top-station node can opt out (Ironclad): no capstone attunement.
    const optedOut = { ...a3.node, attunement: 0 };
    expect(nodeAttunementGate(cat, optedOut)).toBe(0);
    const wide: SaveTalents = { ranks: { a1: 1, b1: 2, b2: 1 }, earned: 9 };
    expect(lockReason(cat, wide, a3)).toBe("Attunement II needed");
    expect(lockReason(cat, wide, { tree: a3.tree, node: optedOut })).toBeNull();
  });

  it("Kairos Due Time opts out of capstone attunement; Rewind keeps attunement III", () => {
    const live = getTalentCatalog();
    const kairos = live.trees.find((t) => t.id === "kairos");
    expect(kairos).toBeDefined();
    const dueTime = kairos!.nodes.find((n) => n.id === "due_time");
    const rewind = kairos!.nodes.find((n) => n.id === "rewind");
    const stillField = kairos!.nodes.find((n) => n.id === "still_field");
    expect(dueTime).toBeDefined();
    expect(rewind).toBeDefined();
    expect(stillField).toBeDefined();
    expect(nodeAttunementGate(live, dueTime!)).toBe(0);
    expect(nodeAttunementGate(live, stillField!)).toBe(0);
    expect(nodeAttunementGate(live, rewind!)).toBe(3);
  });

  it("only station-V pick-one nodes need capstone attunement in shipped trees", () => {
    const live = getTalentCatalog();
    const top = live.config.rowGates.length;
    const cap = live.config.capstoneAttunement;
    for (const tree of live.trees) {
      for (const node of tree.nodes) {
        const gate = nodeAttunementGate(live, node);
        if (node.attunement !== undefined) {
          expect(gate, `${tree.id}/${node.id}`).toBe(node.attunement);
        } else if (node.station === top && node.group) {
          expect(gate, `${tree.id}/${node.id}`).toBe(cap);
        } else {
          expect(gate, `${tree.id}/${node.id}`).toBe(0);
        }
        if (node.station === 3 && node.group) {
          expect(node.attunement, `${tree.id}/${node.id}`).toBe(2);
        }
      }
    }
  });

  it("earns pact ranks from spend in both trees, for free", () => {
    expect(pactRank(cat, { ranks: {}, earned: 9 }, cat.pacts[0]!)).toBe(0);
    const one = { ranks: { a1: 1, b1: 1 }, earned: 9 };
    expect(pactRank(cat, one, cat.pacts[0]!)).toBe(1);
    expect(earnedPacts(cat, one)).toBe(1);
    const two = { ranks: { a1: 2, b1: 1, a2x: 1, b2: 1 }, earned: 9 };
    expect(pactRank(cat, two, cat.pacts[0]!)).toBe(2);
    const three = { ranks: { a1: 2, a2x: 1, b1: 1, b2: 1, a3: 1 }, earned: 9 };
    expect(pactRank(cat, three, cat.pacts[0]!)).toBe(2);
  });

  it("needs a free vigil to learn", () => {
    const t: SaveTalents = { ranks: { a1: 1 }, earned: 1 };
    expect(canLearn(cat, t, "a1")).toBe(false);
    expect(nodeState(cat, t, loc("a1"))).toBe("partial");
  });

  it("resets for free whenever something is spent", () => {
    expect(canResetTalents({ ranks: {}, earned: 3 })).toBe(false);
    expect(resetTalents({ ranks: {}, earned: 3 })).toBeNull();
    const t = learnAll({ ranks: {}, earned: 3 }, ["a1", "b1"]);
    expect(canResetTalents(t)).toBe(true);
    expect(resetTalents(t)).toEqual({ ranks: {}, earned: 3 });
  });

  it("awards vigils per night and refunds them after a loss", () => {
    const t = createEmptyTalents(cat);
    expect(nightTalentPoints(cat, true)).toBe(2);
    expect(awardNightTalentPoints(cat, t, true).earned).toBe(3);
    const spent: SaveTalents = { ranks: { a1: 1 }, earned: 3 };
    const lost = awardNightTalentPoints(cat, spent, false);
    expect(lost.earned).toBe(4);
    expect(lost.ranks).toEqual({});
    const keepsRanks = {
      ...cat,
      config: { ...cat.config, freeResetAfterLoss: false },
    };
    const kept = awardNightTalentPoints(keepsRanks, spent, false);
    expect(kept.ranks).toEqual({ a1: 1 });
    const none = {
      ...cat,
      config: {
        ...cat.config,
        pointsPerNightLost: 0,
        freeResetAfterLoss: false,
      },
    };
    expect(awardNightTalentPoints(none, t, false)).toBe(t);
  });

  it("scales node effects by rank and adds attunement and pacts", () => {
    const deep = deepCat();
    expect(talentEffectAt(findTalent(deep, "a1")!.node, 0)).toEqual({
      modifiers: [],
      procs: [],
    });
    expect(
      talentEffectAt(findTalent(deep, "a2y")!.node, 2).procs[0],
    ).toMatchObject({ kind: "stun", chancePct: 20 });
    const t: SaveTalents = { ranks: { a1: 12, b1: 1 }, earned: 20 };
    const bonus = talentBonus(deep, t);
    // a1 12 ranks → +36 melee; attunement II → +2 armour, +4 max HP;
    // beta has no tier yet, so no ranged damage; pact rank 1 → +4% attack speed.
    expect(bonus.modifiers).toEqual([
      { stat: "meleeDamage", value: 36 },
      { stat: "armour", value: 2 },
      { stat: "maxHp", value: 4 },
      { stat: "elementDamagePct", element: "fire", value: 10 },
      { stat: "spellDamagePct", spell: "meteor", value: 5 },
      { stat: "attackSpeedPct", value: 4 },
    ]);
    expect(bonus.procs).toEqual([]);
  });

  it("tags only Kairos slow and stun procs", () => {
    expect(
      kairosSlowStunHitScope("blade", {
        kind: "stun",
        chancePct: 10,
        ms: 500,
      }),
    ).toEqual({ kind: "stun", chancePct: 10, ms: 500 });
    expect(
      kairosSlowStunHitScope("kairos", {
        kind: "dot",
        damageType: "fire",
        chancePct: 5,
        dps: 2,
        ms: 1000,
      }).hitScope,
    ).toBeUndefined();
    expect(
      kairosSlowStunHitScope("kairos", {
        kind: "slow",
        chancePct: 12,
        slowPct: 20,
        ms: 1000,
      }),
    ).toMatchObject({ hitScope: "weaponAndSpellDirect" });
  });

  it("tags Kairos slow and stun procs for spell direct hits", () => {
    const catalog = getTalentCatalog();
    const bonus = talentBonus(catalog, {
      ranks: { slowglass: 2, long_second: 1 },
      earned: 20,
    });
    const slow = bonus.procs.find((p) => p.kind === "slow");
    const stun = bonus.procs.find((p) => p.kind === "stun");
    expect(slow).toMatchObject({
      hitScope: "weaponAndSpellDirect",
      chancePct: 60,
    });
    expect(stun).toMatchObject({ hitScope: "weaponAndSpellDirect" });
  });

  it("gives each talent proc its own DoT source, so two burns stack", () => {
    const c = structuredClone(talentFixture());
    const burn = (dps: number) => ({
      kind: "dot" as const,
      damageType: "fire" as const,
      chancePct: 100,
      dps,
      ms: 2000,
    });
    const x = findTalent(c, "a2y")!.node;
    x.perRank = { ...x.perRank, procs: [burn(4)] };
    const y = findTalent(c, "b1")!.node;
    y.perRank = { ...y.perRank, procs: [burn(8)] };
    const bonus = talentBonus(c, {
      ranks: { a1: 1, a2y: 1, b1: 1 },
      earned: 9,
    });
    // Each proc names its own node, never a shared channel.
    expect(bonus.procs.map((p) => p.kind === "dot" && p.source)).toEqual([
      "node:a2y:0",
      "node:b1:0",
    ]);
    // Both burns land on one enemy and keep ticking beside each other.
    const status = new EnemySpellStatusMap();
    for (const p of bonus.procs) {
      if (p.kind === "dot") {
        status.applyDot("e1", p.dps, p.ms, p.damageType, p.source, "talent");
      }
    }
    const amounts: number[] = [];
    status.tick(250, (_id, amount) => {
      amounts.push(amount);
    });
    // 4 dps and 8 dps × 0.25s, not one burn replacing the other.
    expect(amounts).toEqual([1, 2]);
  });

  it("gives attunement and pact procs their own DoT sources", () => {
    const c = structuredClone(talentFixture());
    const burn = (dps: number) => ({
      kind: "dot" as const,
      damageType: "fire" as const,
      chancePct: 100,
      dps,
      ms: 2000,
    });
    // Attunement I in Alpha and pact rank 1 each carry one burn.
    const tree = c.trees[0]!;
    tree.attunement[0] = { ...tree.attunement[0]!, procs: [burn(2)] };
    const pact = c.pacts[0]!;
    pact.ranks[0] = { ...pact.ranks[0]!, procs: [burn(3)] };
    const bonus = talentBonus(c, { ranks: { a1: 12, b1: 1 }, earned: 20 });
    // The tier names its tree and rank; the pact names itself.
    expect(
      bonus.procs.map((p) => (p.kind === "dot" ? p.source : null)),
    ).toEqual(["attunement:a:1:0", "pact:p1:0"]);
  });

  it("replays a rank map to decide legality and scales modifiers", () => {
    expect(talentsLegal(cat, {})).toBe(true);
    // a2y needs a1 first, so the replay drops it and the map stops matching.
    expect(talentsLegal(cat, { a2y: 1 })).toBe(false);
    expect(talentEffectAt(loc("a1").node, 2).modifiers[0]).toEqual({
      stat: "meleeDamage",
      value: 6,
    });
  });

  describe("normalizeSaveTalents", () => {
    it("credits legacy saves with vigils for nights already won", () => {
      expect(normalizeSaveTalents(undefined, cat, 4)).toEqual({
        ranks: {},
        earned: 9,
      });
      expect(normalizeSaveTalents("junk", cat, -2).earned).toBe(1);
    });

    it("keeps valid ranks, drops unknown ids and clamps ranks", () => {
      const t = normalizeSaveTalents(
        {
          earned: 7.8,
          ranks: { a1: 9, ghost: 1, b1: 1, a2x: 1, a3: 0 },
        },
        cat,
        0,
      );
      expect(t).toEqual({ earned: 7, ranks: { a1: 2, b1: 1, a2x: 1 } });
    });

    it("refunds only the ranks that no longer fit", () => {
      // a2y clashes with a2x in the pick-one group: keep a2x, refund a2y.
      const conflict = normalizeSaveTalents(
        { earned: 9, ranks: { a1: 1, b1: 1, a2x: 1, a2y: 1 } },
        cat,
        0,
      );
      expect(conflict).toEqual({ earned: 9, ranks: { a1: 1, b1: 1, a2x: 1 } });
      // A rank whose parent is gone is dropped; unrelated ranks stay.
      expect(
        normalizeSaveTalents({ earned: 9, ranks: { b1: 1, a2y: 1 } }, cat, 0),
      ).toEqual({ earned: 9, ranks: { b1: 1 } });
      // Repairing the repaired save changes nothing, so a load cannot keep
      // trimming a build over several sessions.
      expect(normalizeSaveTalents(conflict, cat, 0)).toEqual(conflict);
      expect(
        normalizeSaveTalents({ earned: Number.NaN, ranks: null }, cat, 1),
      ).toEqual({ earned: 3, ranks: {} });
    });
  });
});
