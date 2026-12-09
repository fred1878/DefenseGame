import { describe, expect, it } from "vitest";
import shipped from "../../public/data/talents.json";
import { normalizeTalents } from "../core/data/normalizeTalents";
import { learnTalent, talentAbilities } from "./talentLogic";
import type { SaveTalents } from "./talentTypes";

/** The shipped tree, cut down to the ability rows a source can grant. */
type Abilities = { abilities?: { kind: string }[] };
type ShippedTalents = {
  trees?: { nodes?: { perRank?: Abilities }[]; attunement?: Abilities[] }[];
  pacts?: { ranks?: Abilities[] }[];
};

function kinds(rows: (Abilities | undefined)[] = []): string[] {
  return rows.flatMap((row) => (row?.abilities ?? []).map((a) => a.kind));
}

function rawCatalog(nodes: unknown[]): Record<string, unknown> {
  return {
    config: {
      pointsPerNightWon: 1,
      pointsPerNightLost: 0,
      startingPoints: 0,
      rowGates: [0, 2],
      capstoneAttunement: 2,
      pactGates: [1, 2],
      freeResetAfterLoss: false,
    },
    trees: [
      {
        id: "a",
        name: "Alpha",
        icon: "sword",
        attunement: [
          {
            abilities: [{ kind: "hangOn", maxMultiplier: 1.5 }],
          },
          {},
          {},
        ],
        nodes,
      },
      {
        id: "b",
        name: "Beta",
        icon: "bow",
        attunement: [{}, {}, {}],
        nodes: [
          {
            id: "b1",
            name: "b1",
            icon: "bow",
            station: 1,
            maxRank: 1,
            description: "Test.",
            perRank: { modifiers: [{ stat: "rangedDamage", value: 1 }] },
          },
        ],
      },
    ],
    pacts: [
      {
        id: "p",
        name: "Pact",
        icon: "wind",
        trees: ["a", "b"],
        ranks: [{}, {}],
      },
    ],
  };
}

const node = (id: string, station: number, perRank: unknown) => ({
  id,
  name: id,
  icon: "sword",
  station,
  maxRank: 6,
  description: "Test.",
  perRank,
});

describe("talentAbilities", () => {
  it("is all-off with nothing learned", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, {
          abilities: [
            { kind: "riposte", windowMs: 500, cooldownMs: 2000, stunMs: 400 },
          ],
        }),
      ]),
    );
    const talents: SaveTalents = { ranks: {}, earned: 2 };
    expect(talentAbilities(catalog, talents)).toEqual({
      wideArc: null,
      sweeping: null,
      riposte: null,
      riposteWardMs: 0,
      hangOn: null,
      heavyBlow: null,
      flurry: null,
      crushingBlow: null,
      momentum: null,
      bloodthirst: null,
      spellEcho: null,
      stillness: null,
      combustion: null,
      spellCritBurn: null,
      powderKeg: null,
      damageVsControlPct: 0,
      critVsControlPct: 0,
      meleeCritChancePct: 0,
      critDamageOnMeleeKill: null,
      meleeCritBleed: null,
      meleeHaste: null,
      meleeDamageVsControlPct: 0,
      meleeCooldownRefund: null,
      meleeDamageVsBurningPct: 0,
      spellDamageInMeleeRangePct: 0,
      meleeElementalRider: false,
      spellPhysicalRider: null,
      armourPerEnemyInRange: null,
      armourFromMaxHpPct: 0,
      lifestealFromMaxHpPct: 0,
      allyKillWeaponDamage: null,
      meleeKillHealAlliesPct: 0,
      elementSpellBurn: null,
      controlDurationPct: 0,
      critMoveSpeed: null,
      frostCritDamagePct: 0,
      controlCrit: false,
      lowHpNova: null,
      spellCritChancePct: 0,
      spellCritDamagePct: 0,
      spellCritDamagePerKillPct: 0,
      coinHeadsFreeSpell: null,
      lowHpFreeCasts: null,
      empoweredBomb: null,
      rewind: null,
      refuseDeath: null,
      channelGuard: null,
      castGuard: null,
      holdTheLine: null,
      lowHpReduction: null,
      gritStacks: null,
      cornered: null,
      armourStacks: null,
      windHeals: [],
      healingReceived: null,
      slashingArmour: null,
      outOfCombatRegen: null,
      mailRangedGuard: null,
      critIgnore: null,
      thunderousRebuke: null,
      lowHpMeleeDamage: null,
      nineLives: null,
      stillField: null,
      timeStop: null,
      movingSpeed: null,
      cooldownReset: null,
      enemyPhase: false,
      dodge: null,
      reflectIgnoredHit: null,
      stunDouble: null,
      slowTrail: null,
      slowStrength: null,
      lineStun: null,
      critReroll: null,
      coin: null,
      coinBiasPct: 0,
      coinDoubleMult: 1,
      coinGold: 0,
      coinHeadsHaste: null,
      sureCrit: null,
      critWeaponDamage: null,
      snakeEyes: false,
      luckySeven: null,
      critDamageAtLowHp: null,
      doubleCrit: null,
      fateRoll: null,
      zombies: 0,
      wraiths: 0,
      wraithLifeStealPct: 0,
      zombieRevive: null,
      allyOnHitSlow: null,
      allySpellVamp: null,
      summonMaxHp: 0,
      chorusSpeed: null,
      frostShadowRiderPct: 0,
      gravePact: null,
      deathlessShadowform: null,
      allyDamageHealPct: 0,
      allySlowAura: null,
      coinHeadsSpellVampPct: 0,
      lowHpSpellVamp: null,
      allyCrit: null,
      summonedMaxHp: null,
    });
  });

  it("scales chances by rank but leaves durations alone", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, {
          abilities: [
            { kind: "sweepingStrikes", chancePct: 15 },
            { kind: "wideArcStacks", pctPerStack: 5, maxStacks: 4, ms: 4000 },
          ],
        }),
      ]),
    );
    let talents: SaveTalents = { ranks: {}, earned: 4 };
    talents = learnTalent(catalog, talents, "a1");
    talents = learnTalent(catalog, talents, "a1");
    const abilities = talentAbilities(catalog, talents);
    expect(abilities.sweeping).toEqual({ chancePct: 30 });
    expect(abilities.wideArc).toEqual({
      pctPerStack: 5,
      maxStacks: 4,
      ms: 4000,
    });
  });

  it("scales momentum attack speed per rank", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, {
          abilities: [
            {
              kind: "momentumStacks",
              pctPerStack: 3,
              maxStacks: 5,
              ms: 6000,
            },
          ],
        }),
      ]),
    );
    let talents: SaveTalents = { ranks: {}, earned: 4 };
    talents = learnTalent(catalog, talents, "a1");
    talents = learnTalent(catalog, talents, "a1");
    expect(talentAbilities(catalog, talents).momentum).toEqual({
      pctPerStack: 6,
      maxStacks: 5,
      ms: 6000,
    });
  });

  it("scales flurry attack speed per rank", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, {
          abilities: [
            {
              kind: "flurryStacks",
              pctPerStack: 2,
              maxStacks: 5,
              ms: 4000,
            },
          ],
        }),
      ]),
    );
    let talents: SaveTalents = { ranks: {}, earned: 4 };
    talents = learnTalent(catalog, talents, "a1");
    talents = learnTalent(catalog, talents, "a1");
    expect(talentAbilities(catalog, talents).flurry).toEqual({
      pctPerStack: 4,
      maxStacks: 5,
      ms: 4000,
    });
  });

  it("scales the spell echo chance per rank, not its power", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, {
          abilities: [{ kind: "spellEcho", chancePct: 10, powerPct: 50 }],
        }),
      ]),
    );
    let talents: SaveTalents = { ranks: {}, earned: 4 };
    talents = learnTalent(catalog, talents, "a1");
    talents = learnTalent(catalog, talents, "a1");
    expect(talentAbilities(catalog, talents).spellEcho).toEqual({
      chancePct: 20,
      powerPct: 50,
      chain: false,
    });
  });

  it("adds a node and a pact that share a kind", () => {
    const pactRanks = [
      {
        abilities: [
          { kind: "critDamageAtLowHp", maxPct: 15 },
          { kind: "lowHpReduction", maxBonus: 2, fromHpPct: 60 },
        ],
      },
      {
        abilities: [
          { kind: "critDamageAtLowHp", maxPct: 15 },
          { kind: "lowHpReduction", maxBonus: 2, fromHpPct: 60 },
        ],
      },
    ];
    const catalog = normalizeTalents({
      ...rawCatalog([
        node("a1", 1, {
          abilities: [
            { kind: "critDamageAtLowHp", maxPct: 30 },
            { kind: "lowHpReduction", maxBonus: 3, fromHpPct: 50 },
          ],
        }),
      ]),
      pacts: [
        {
          id: "p",
          name: "Pact",
          icon: "wind",
          trees: ["a", "b"],
          ranks: pactRanks,
        },
      ],
    });
    let talents: SaveTalents = { ranks: {}, earned: 4 };
    talents = learnTalent(catalog, talents, "a1");
    talents = learnTalent(catalog, talents, "b1");
    const abilities = talentAbilities(catalog, talents);
    // 30 from the node plus 15 from the pact, and 3 plus 2 for the reduction.
    expect(abilities.critDamageAtLowHp).toEqual({ maxPct: 45 });
    expect(abilities.lowHpReduction).toEqual({ maxBonus: 5, fromHpPct: 60 });
  });

  it("includes attunement passives", () => {
    const catalog = normalizeTalents(
      rawCatalog([
        node("a1", 1, { abilities: [{ kind: "riposteWard", invulnMs: 300 }] }),
      ]),
    );
    let talents: SaveTalents = { ranks: {}, earned: 6 };
    for (let i = 0; i < 6; i++) talents = learnTalent(catalog, talents, "a1");
    const abilities = talentAbilities(catalog, talents);
    expect(abilities.riposteWardMs).toBe(300);
    // Attunement I costs a fixed 6 vigils in one tree.
    expect(abilities.hangOn).toEqual({ maxMultiplier: 1.5 });
  });

  it("shares only additive kinds between a node or attunement and a pact", () => {
    // A pact is read after every node, so a plain overwrite would replace what
    // the player learned. Only these two sum today.
    const additive = new Set(["critDamageAtLowHp", "lowHpReduction"]);
    const raw = shipped as ShippedTalents;
    const learned = new Set([
      ...(raw.trees ?? []).flatMap((tree) => [
        ...kinds(tree.nodes?.map((node) => node.perRank)),
        ...kinds(tree.attunement),
      ]),
    ]);
    const fromPacts = new Set(
      (raw.pacts ?? []).flatMap((pact) => kinds(pact.ranks)),
    );
    expect(
      [...fromPacts].filter((kind) => learned.has(kind) && !additive.has(kind)),
    ).toEqual([]);
  });
});
