import { describe, expect, it } from "vitest";
import { normalizeTalents } from "../core/data/normalizeTalents";
import {
  abilityAtRank,
  emptyAbilities,
  type TalentAbilities,
  talentAbilities,
} from "./talentAbilities";
import { abilityLine, formatModifierValue, modifierLine } from "./talentText";
import type { TalentAbility } from "./talentTypes";

/**
 * One sample of every ability kind (values picked to read clearly). The merge
 * table below runs one case per sample, so a new kind needs a sample too.
 */
const SAMPLES: TalentAbility[] = [
  { kind: "wideArcStacks", pctPerStack: 5, maxStacks: 4, ms: 4000 },
  { kind: "sweepingStrikes", chancePct: 15 },
  {
    kind: "riposte",
    windowMs: 500,
    cooldownMs: 2000,
    stunMs: 400,
    damagePct: 100,
  },
  { kind: "riposteWard", invulnMs: 300 },
  { kind: "hangOn", maxMultiplier: 1.5 },
  { kind: "heavyBlow", chancePct: 10, multiplier: 1.5 },
  { kind: "flurryStacks", pctPerStack: 2, maxStacks: 5, ms: 4000 },
  { kind: "crushingBlow", knockbackPct: 40 },
  { kind: "momentumStacks", pctPerStack: 3, maxStacks: 5, ms: 6000 },
  { kind: "bloodthirst", hpPerKill: 2 },
  { kind: "spellEcho", chancePct: 10, powerPct: 50, chain: true },
  {
    kind: "stillness",
    rampMs: 3000,
    maxSpellDamagePct: 20,
    lightningKnockbackPct: 30,
  },
  { kind: "combustion", critChancePct: 2, critDamagePct: 5 },
  { kind: "frostBrittle", pct: 5, ms: 3000 },
  { kind: "spellCritBurn", pctPerSec: 10 },
  { kind: "powderKeg", damage: 20, fuseMs: 1500, radiusWu: 60 },
  { kind: "damageVsControlPct", pct: 8 },
  { kind: "critVsControlPct", pct: 6 },
  { kind: "meleeCritChance", pct: 4 },
  { kind: "critDamageOnMeleeKill", pctPerStack: 15, maxStacks: 2, ms: 6000 },
  { kind: "meleeCritBleed", pct: 50, ms: 3000 },
  { kind: "meleeHasteOnHit", attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
  { kind: "meleeDamageVsControl", pct: 10 },
  { kind: "meleeCooldownRefund", ms: 300 },
  { kind: "meleeDamageVsBurning", pct: 10 },
  { kind: "spellDamageInMeleeRange", pct: 25 },
  { kind: "meleeElementalRider" },
  { kind: "spellPhysicalRider", rangeWu: 30 },
  { kind: "armourPerEnemyInRange", armour: 5, rangeWu: 120 },
  { kind: "armourFromMaxHp", pct: 10 },
  { kind: "lifestealFromMaxHp", pct: 1 },
  { kind: "allyKillWeaponDamage", pctPerKill: 3 },
  { kind: "meleeKillHealAllies", healPct: 20 },
  {
    kind: "elementSpellBurn",
    burnPct: 20,
    burnMs: 3000,
    explodePct: 50,
    radiusWu: 90,
  },
  { kind: "controlDuration", pct: 20 },
  { kind: "critMoveSpeed", meleePct: 10, spellPct: 10, ms: 4000 },
  { kind: "frostCritDamage", pctOfFrost: 50 },
  { kind: "controlCrit" },
  {
    kind: "lowHpNova",
    hpPct: 40,
    spellId: "frost_nova",
    radiusMult: 2,
  },
  { kind: "spellCritChance", pct: 4 },
  { kind: "spellCritDamage", pct: 10, pctPerKill: 1 },
  { kind: "coinHeadsFreeSpell", spellId: "fire_nova" },
  {
    kind: "lowHpFreeCasts",
    hpPct: 25,
    spellId: "chain_lightning",
    casts: 3,
    intervalMs: 200,
  },
  { kind: "empoweredBomb", cooldownMs: 8000, multiplier: 2 },
  { kind: "rewind", windowMs: 3000, wardMs: 1000 },
  { kind: "refuseDeath", hpFloor: 1, wardMs: 1500 },
  { kind: "channelGuard", damageTakenMult: 0.5 },
  { kind: "holdTheLine", stepMs: 500, decayMs: 250, maxSteps: 1 },
  { kind: "lowHpReduction", maxBonus: 3, fromHpPct: 50 },
  { kind: "gritStacks", perStack: 0.25, maxStacks: 4, holdMs: 4000 },
  { kind: "cornered", hpPct: 35, damagePct: 10, flatReduction: 1 },
  { kind: "armourStacks", armourPerRank: 3, maxStacks: 3, ms: 5000 },
  { kind: "windHeal", hpPct: 10, healPct: 20, ms: 8000 },
  { kind: "healingReceived", pct: 10 },
  { kind: "slashingArmour", armour: 7 },
  { kind: "outOfCombatRegen", hpPctPerSec: 1, delayMs: 3000 },
  { kind: "mailRangedGuard", reductionPct: 25 },
  { kind: "critIgnore", chancePct: 25 },
  {
    kind: "thunderousRebuke",
    hits: 5,
    weaponDamagePct: 200,
    maxHpPct: 15,
    knockbackWu: 70,
    radiusWu: 140,
  },
  { kind: "lowHpMeleeDamage", maxBonusPct: 30, fromHpPct: 50 },
  { kind: "nineLives", hits: 8 },
  { kind: "castGuard", pctPerRank: 10 },
  { kind: "stillField", stillMs: 1000, multiplier: 2 },
  { kind: "timeStop", cooldownMs: 20000, radiusWu: 120, stunMs: 2000 },
  { kind: "movingSpeed", rampMs: 2000, minPct: 4, maxPct: 12 },
  { kind: "cooldownReset", cooldownMs: 30000 },
  { kind: "enemyPhase" },
  { kind: "dodgeHit", chancePct: 5 },
  { kind: "reflectIgnoredHit", stunMs: 500 },
  { kind: "stunDurationDouble", chancePct: 10, multiplier: 2 },
  {
    kind: "slowTrail",
    dropMs: 250,
    lifeMs: 2000,
    radiusWu: 30,
    slowPct: 25,
  },
  { kind: "slowStrength", pctPerRank: 5, aoeRadiusPct: 10 },
  { kind: "lineStun", chancePct: 10, stunMs: 600, widthWu: 20, lengthWu: 80 },
  { kind: "critReroll", chancePct: 25 },
  { kind: "critHaste", attackSpeedPct: 4, moveSpeedPct: 4, ms: 2000 },
  {
    kind: "loadedDeck",
    chancePct: 0.25,
    damagePct: 0.25,
    maxStacks: 52,
    fullDeckCritChancePct: 100,
  },
  { kind: "wildcard", chancePct: 15 },
  {
    kind: "coinFlip",
    winChancePct: 50,
    payoutMs: 2500,
    penaltyMs: 2000,
  },
  { kind: "coinBias", chancePct: 15 },
  { kind: "coinDouble", multiplier: 2 },
  { kind: "coinGold", gold: 1 },
  { kind: "coinHeadsHaste", attackSpeedPct: 10, moveSpeedPct: 10 },
  { kind: "sureCrit", hits: 21 },
  { kind: "critWeaponDamage", damage: 1, perCritPct: 10 },
  { kind: "snakeEyes" },
  // A plain list, so `as const` does not make the per-rank values readonly.
  { kind: "luckySeven", every: 7, pctByRank: [50, 100, 777] as number[] },
  { kind: "critDamageAtLowHp", maxPct: 100 },
  { kind: "doubleCrit", bonusPct: 30 },
  { kind: "fateRoll", wardMs: 1000 },
  { kind: "risenZombie", count: 1 },
  { kind: "risenWraith", count: 1, lifeStealPct: 5 },
  {
    kind: "zombieRevive",
    kills: 50,
    allyKillsCount: 2,
    reductionPerRank: 5,
  },
  { kind: "allyOnHitSlow", slowPct: 40, ms: 2000, windowMs: 5000 },
  { kind: "spellVampOnAllyHit", pct: 5, ms: 2000 },
  { kind: "summonMaxHp", hp: 6 },
  { kind: "chorusSpeed", pctPerAlly: 4 },
  { kind: "frostShadowRider", pct: 50 },
  {
    kind: "boneWall",
    hp: 60,
    ms: 4000,
    damage: 2,
    slowPct: 10,
    cursePct: 5,
    debuffMs: 2000,
  },
  { kind: "gravePact", healPct: 20, ms: 4000, damageTakenMult: 0.5 },
  {
    kind: "deathlessShadowform",
    durationMs: 50000,
    shadowDamagePct: 100,
    boltPowerPct: 100,
    moveSpeedPct: 8,
  },
  { kind: "allyDamageHeal", healPct: 30 },
  { kind: "allySlowAura", radiusWu: 70, slowPct: 40 },
  { kind: "coinHeadsSpellVamp", pct: 4 },
  { kind: "lowHpSpellVamp", maxPct: 4, fromHpPct: 50 },
  { kind: "allyCrit", chancePct: 20, damagePct: 30 },
  { kind: "summonedMaxHp", pctPerAlly: 5 },
];
/** Catalog with one node per ability (maxRank 2, all in station I). */
function catalogFor(abilities: TalentAbility[]) {
  return normalizeTalents({
    config: {
      pointsPerNightWon: 1,
      pointsPerNightLost: 0,
      startingPoints: 0,
      rowGates: [0],
      capstoneAttunement: 0,
      pactGates: [1],
      freeResetAfterLoss: false,
    },
    trees: [
      {
        id: "a",
        name: "Alpha",
        icon: "sword",
        attunement: [{}, {}, {}],
        nodes: abilities.map((ability, i) => ({
          id: `n${i}`,
          name: `n${i}`,
          icon: "sword",
          station: 1,
          maxRank: 2,
          description: "Test.",
          perRank: { abilities: [ability] },
        })),
      },
    ],
    pacts: [],
  });
}

function learnedAt(abilities: TalentAbility[], rank: number) {
  const catalog = catalogFor(abilities);
  const ranks = Object.fromEntries(abilities.map((_, i) => [`n${i}`, rank]));
  return talentAbilities(catalog, { ranks, earned: 999 });
}

it("merges spread-only lineStun without stunMs on the row", () => {
  const spreadOnly: TalentAbility = {
    kind: "lineStun",
    chancePct: 50,
    widthWu: 35,
    lengthWu: 200,
  };
  expect(learnedAt([spreadOnly], 1).lineStun).toEqual({
    chancePct: 50,
    widthWu: 35,
    lengthWu: 200,
  });
});

/** The one sample of a kind; a missing one fails with the kind's name. */
function byKind(kind: TalentAbility["kind"]): TalentAbility {
  const found = SAMPLES.find((a) => a.kind === kind);
  if (!found) throw new Error(`No sample for ability kind "${kind}".`);
  return found;
}

/** The other spell a pact's copy of a spell ability names. */
const OTHER_SPELL: Record<string, string> = {
  frost_nova: "fire_nova",
  fire_nova: "frost_nova",
  chain_lightning: "frost_nova",
};

/** One step down: a whole number keeps a floor of 1, a share halves. */
function stepDown(value: number): number {
  if (!Number.isInteger(value)) return value / 2;
  return value > 1 ? value - 1 : value;
}

/**
 * A pact's copy of a learned ability with no value equal to the node's, so a
 * plain overwrite reads differently from what the node taught. `up` doubles
 * every number; `down` lowers each one, because a shorter fuse or a smaller
 * price is the better reading for some kinds.
 */
function pactCopy(a: TalentAbility, shift: "up" | "down"): TalentAbility {
  const change = (n: number) => (shift === "up" ? n * 2 : stepDown(n));
  const copy: Record<string, unknown> = { kind: a.kind };
  for (const [key, value] of Object.entries(a)) {
    if (key === "kind") continue;
    if (typeof value === "number") copy[key] = change(value);
    else if (typeof value === "boolean") copy[key] = !value;
    else if (typeof value === "string") copy[key] = OTHER_SPELL[value] ?? value;
    else if (Array.isArray(value))
      copy[key] = value.map((n: number) => change(n));
    else copy[key] = value;
  }
  return copy as TalentAbility;
}

/** A tree with a node that grants `a`, plus a partner tree for the pact. */
function pairCatalog(learned: TalentAbility, fromPact: TalentAbility) {
  const testNode = (id: string, perRank: unknown) => ({
    id,
    name: id,
    icon: "sword",
    station: 1,
    maxRank: 1,
    description: "Test.",
    perRank,
  });
  return normalizeTalents({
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
        attunement: [{}, {}, {}],
        nodes: [
          testNode("filler", { abilities: [{ kind: "enemyPhase" }] }),
          testNode("subject", { abilities: [learned] }),
        ],
      },
      {
        id: "b",
        name: "Beta",
        icon: "bow",
        attunement: [{}, {}, {}],
        nodes: [
          testNode("b1", {
            modifiers: [{ stat: "rangedDamage", value: 1 }],
          }),
        ],
      },
    ],
    pacts: [
      {
        id: "p",
        name: "Pact",
        icon: "wind",
        trees: ["a", "b"],
        // Ranks stack, so each rank repeats the bonus of the one below.
        ranks: [{ abilities: [fromPact] }, { abilities: [fromPact] }],
      },
    ],
  });
}

describe("talentAbilities (every kind): a pact adds to a learned node", () => {
  // These kinds carry a switch only, so a second source has nothing to add.
  const NO_VALUES = new Set<TalentAbility["kind"]>([
    "meleeElementalRider",
    "controlCrit",
    "enemyPhase",
    "snakeEyes",
  ]);

  it("keeps the learned node when a pact grants the same kind", () => {
    const broken: TalentAbility["kind"][] = [];
    for (const learned of SAMPLES) {
      const readings = (["up", "down"] as const).map((shift) => {
        const catalog = pairCatalog(learned, pactCopy(learned, shift));
        return {
          // filler and b1 earn pact rank 1 in both readings.
          withNode: talentAbilities(catalog, {
            ranks: { filler: 1, subject: 1, b1: 1 },
            earned: 4,
          }),
          pactOnly: talentAbilities(catalog, {
            ranks: { filler: 1, b1: 1 },
            earned: 4,
          }),
        };
      });
      if (NO_VALUES.has(learned.kind)) {
        expect(readings[0]!.withNode).toEqual(readings[0]!.pactOnly);
        continue;
      }
      // One shift always leaves the node on top: a bigger value wins for the
      // kinds that keep the larger number, a smaller one for the rest.
      const kept = readings.some(
        (r) => JSON.stringify(r.withNode) !== JSON.stringify(r.pactOnly),
      );
      if (!kept) broken.push(learned.kind);
    }
    expect(broken).toEqual([]);
  });
});

describe("abilityAtRank", () => {
  it("returns the ability unchanged at rank 1", () => {
    for (const a of SAMPLES) expect(abilityAtRank(a, 1)).toBe(a);
  });

  it("scales only chances, per-stack and per-rank values", () => {
    expect(abilityAtRank(byKind("heavyBlow"), 3)).toEqual({
      kind: "heavyBlow",
      chancePct: 30,
      multiplier: 1.5,
    });
    expect(abilityAtRank(byKind("bloodthirst"), 3)).toEqual({
      kind: "bloodthirst",
      hpPerKill: 6,
    });
    expect(abilityAtRank(byKind("damageVsControlPct"), 2)).toEqual({
      kind: "damageVsControlPct",
      pct: 16,
    });
    expect(abilityAtRank(byKind("critVsControlPct"), 2)).toEqual({
      kind: "critVsControlPct",
      pct: 12,
    });
    expect(abilityAtRank(byKind("dodgeHit"), 2)).toEqual({
      kind: "dodgeHit",
      chancePct: 10,
    });
    expect(abilityAtRank(byKind("stunDurationDouble"), 2)).toMatchObject({
      chancePct: 20,
      multiplier: 2,
    });
    expect(abilityAtRank(byKind("lineStun"), 2)).toMatchObject({
      chancePct: 20,
      stunMs: 600,
      widthWu: 20,
    });
    expect(abilityAtRank(byKind("movingSpeed"), 2)).toMatchObject({
      minPct: 4,
      maxPct: 24,
    });
    expect(abilityAtRank(byKind("slowStrength"), 3)).toMatchObject({
      pctPerRank: 15,
      aoeRadiusPct: 30,
    });
    expect(abilityAtRank(byKind("critHaste"), 2)).toEqual({
      kind: "critHaste",
      attackSpeedPct: 8,
      moveSpeedPct: 8,
      ms: 2000,
    });
    expect(abilityAtRank(byKind("loadedDeck"), 5)).toEqual({
      kind: "loadedDeck",
      chancePct: 1.25,
      damagePct: 1.25,
      maxStacks: 52,
      fullDeckCritChancePct: 100,
    });
    // Echo Step: each rank doubles the dot's slow and its life.
    expect(abilityAtRank(byKind("slowTrail"), 2)).toMatchObject({
      slowPct: 50,
      lifeMs: 4000,
      dropMs: 250,
    });
    expect(abilityAtRank(byKind("critReroll"), 2)).toEqual({
      kind: "critReroll",
      chancePct: 50,
    });
    expect(abilityAtRank(byKind("wildcard"), 2)).toEqual({
      kind: "wildcard",
      chancePct: 30,
    });
    expect(abilityAtRank(byKind("coinBias"), 2)).toEqual({
      kind: "coinBias",
      chancePct: 30,
    });
    expect(abilityAtRank(byKind("coinDouble"), 2)).toEqual({
      kind: "coinDouble",
      multiplier: 4,
    });
    expect(abilityAtRank(byKind("coinGold"), 3)).toEqual({
      kind: "coinGold",
      gold: 3,
    });
    expect(abilityAtRank(byKind("coinHeadsHaste"), 2)).toEqual({
      kind: "coinHeadsHaste",
      attackSpeedPct: 20,
      moveSpeedPct: 20,
    });
    expect(abilityAtRank(byKind("critWeaponDamage"), 3)).toEqual({
      kind: "critWeaponDamage",
      damage: 3,
      perCritPct: 10,
    });
    expect(abilityAtRank(byKind("doubleCrit"), 2)).toEqual({
      kind: "doubleCrit",
      bonusPct: 60,
    });
    // Lucky 7 pays its own value per rank, not a linear multiple.
    expect(abilityAtRank(byKind("luckySeven"), 2)).toMatchObject({
      pctByRank: [100],
    });
    expect(abilityAtRank(byKind("luckySeven"), 3)).toMatchObject({
      pctByRank: [777],
    });
    // Each rank of The Twenty-First counts five hits sooner.
    expect(abilityAtRank(byKind("sureCrit"), 3)).toEqual({
      kind: "sureCrit",
      hits: 11,
    });
  });

  it("leaves durations, damage and cooldowns alone", () => {
    for (const kind of [
      "powderKeg",
      "timeStop",
      "rewind",
      "combustion",
      "enemyPhase",
    ] as const) {
      expect(abilityAtRank(byKind(kind), 3)).toEqual(byKind(kind));
    }
  });
});

describe("talentAbilities (every kind)", () => {
  it("turns each learned node ability into its runtime shape", () => {
    const out = learnedAt(SAMPLES, 1);
    expect(out).toEqual({
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
      sweeping: { chancePct: 15 },
      riposte: {
        windowMs: 500,
        cooldownMs: 2000,
        stunMs: 400,
        damagePct: 100,
      },
      riposteWardMs: 300,
      hangOn: { maxMultiplier: 1.5 },
      heavyBlow: { chancePct: 10, multiplier: 1.5 },
      flurry: { pctPerStack: 2, maxStacks: 5, ms: 4000 },
      crushingBlow: { knockbackPct: 40 },
      momentum: { pctPerStack: 3, maxStacks: 5, ms: 6000 },
      bloodthirst: { hpPerKill: 2 },
      spellEcho: { chancePct: 10, powerPct: 50, chain: true },
      stillness: {
        rampMs: 3000,
        maxSpellDamagePct: 20,
        lightningKnockbackPct: 30,
      },
      combustion: { critChancePct: 2, critDamagePct: 5 },
      frostBrittle: { pct: 5, ms: 3000 },
      spellCritBurn: { pctPerSec: 10 },
      powderKeg: { damage: 20, fuseMs: 1500, radiusWu: 60 },
      damageVsControlPct: 8,
      critVsControlPct: 6,
      meleeCritChancePct: 4,
      critDamageOnMeleeKill: { pctPerStack: 15, maxStacks: 2, ms: 6000 },
      meleeCritBleed: { pct: 50, ms: 3000 },
      meleeHaste: { attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
      meleeDamageVsControlPct: 10,
      meleeCooldownRefund: { ms: 300 },
      meleeDamageVsBurningPct: 10,
      spellDamageInMeleeRangePct: 25,
      meleeElementalRider: true,
      spellPhysicalRider: { rangeWu: 30 },
      armourPerEnemyInRange: { armour: 5, rangeWu: 120 },
      armourFromMaxHpPct: 10,
      lifestealFromMaxHpPct: 1,
      allyKillWeaponDamage: { pctPerKill: 3 },
      meleeKillHealAlliesPct: 20,
      elementSpellBurn: {
        burnPct: 20,
        burnMs: 3000,
        explodePct: 50,
        radiusWu: 90,
      },
      controlDurationPct: 20,
      critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 },
      frostCritDamagePct: 50,
      controlCrit: true,
      lowHpNova: {
        hpPct: 40,
        spellId: "frost_nova",
        radiusMult: 2,
      },
      spellCritChancePct: 4,
      spellCritDamagePct: 10,
      spellCritDamagePerKillPct: 1,
      coinHeadsFreeSpell: { spellId: "fire_nova" },
      lowHpFreeCasts: {
        hpPct: 25,
        spellId: "chain_lightning",
        casts: 3,
        intervalMs: 200,
      },
      empoweredBomb: { cooldownMs: 8000, multiplier: 2 },
      rewind: { windowMs: 3000, wardMs: 1000 },
      refuseDeath: { hpFloor: 1, wardMs: 1500 },
      channelGuard: { damageTakenMult: 0.5 },
      castGuard: { pct: 10 },
      holdTheLine: { stepMs: 500, decayMs: 250, maxSteps: 1 },
      lowHpReduction: { maxBonus: 3, fromHpPct: 50 },
      gritStacks: { perStack: 0.25, maxStacks: 4, holdMs: 4000 },
      cornered: { hpPct: 35, damagePct: 10, flatReduction: 1 },
      armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 5000 },
      windHeals: [{ hpPct: 10, healPct: 20, ms: 8000 }],
      healingReceived: { pct: 10 },
      slashingArmour: { armour: 7 },
      outOfCombatRegen: { hpPctPerSec: 1, delayMs: 3000 },
      mailRangedGuard: { reductionPct: 25 },
      critIgnore: { chancePct: 25 },
      thunderousRebuke: {
        hits: 5,
        weaponDamagePct: 200,
        maxHpPct: 15,
        knockbackWu: 70,
        radiusWu: 140,
      },
      lowHpMeleeDamage: { maxBonusPct: 30, fromHpPct: 50 },
      nineLives: { hits: 8 },
      stillField: { stillMs: 1000, multiplier: 2 },
      timeStop: { cooldownMs: 20000, radiusWu: 120, stunMs: 2000 },
      movingSpeed: { rampMs: 2000, minPct: 4, maxPct: 12 },
      cooldownReset: { cooldownMs: 30000 },
      enemyPhase: true,
      dodge: { chancePct: 5 },
      reflectIgnoredHit: { stunMs: 500 },
      stunDouble: { chancePct: 10, multiplier: 2 },
      slowTrail: {
        dropMs: 250,
        lifeMs: 2000,
        radiusWu: 30,
        slowPct: 25,
      },
      slowStrength: { pct: 5, aoeRadiusPct: 10 },
      lineStun: { chancePct: 10, stunMs: 600, widthWu: 20, lengthWu: 80 },
      critReroll: { chancePct: 25 },
      critHaste: { attackSpeedPct: 4, moveSpeedPct: 4, ms: 2000 },
      loadedDeck: {
        chancePct: 0.25,
        damagePct: 0.25,
        maxStacks: 52,
        fullDeckCritChancePct: 100,
      },
      wildcard: { chancePct: 15 },
      coin: {
        winChancePct: 50,
        payoutMs: 2500,
        penaltyMs: 2000,
      },
      coinBiasPct: 15,
      coinDoubleMult: 2,
      coinGold: 1,
      coinHeadsHaste: { attackSpeedPct: 10, moveSpeedPct: 10 },
      sureCrit: { hits: 21 },
      critWeaponDamage: { damage: 1, perCritPct: 10 },
      snakeEyes: true,
      luckySeven: { every: 7, pct: 50 },
      critDamageAtLowHp: { maxPct: 100 },
      doubleCrit: { bonusPct: 30 },
      fateRoll: { wardMs: 1000 },
      zombies: 1,
      wraiths: 1,
      wraithLifeStealPct: 5,
      zombieRevive: { kills: 50, allyKillsCount: 2, reductionPerRank: 5 },
      allyOnHitSlow: { slowPct: 40, ms: 2000, windowMs: 5000 },
      allySpellVamp: { pct: 5, ms: 2000 },
      summonMaxHp: 6,
      chorusSpeed: { pctPerAlly: 4 },
      frostShadowRiderPct: 50,
      boneWall: {
        hp: 60,
        ms: 4000,
        damage: 2,
        slowPct: 10,
        cursePct: 5,
        debuffMs: 2000,
      },
      gravePact: { healPct: 20, ms: 4000, damageTakenMult: 0.5 },
      deathlessShadowform: {
        durationMs: 50000,
        shadowDamagePct: 100,
        boltPowerPct: 100,
        moveSpeedPct: 8,
      },
      allyDamageHealPct: 30,
      allySlowAura: { radiusWu: 70, slowPct: 40 },
      coinHeadsSpellVampPct: 4,
      lowHpSpellVamp: { maxPct: 4, fromHpPct: 50 },
      allyCrit: { chancePct: 20, damagePct: 30 },
      summonedMaxHp: { pctPerAlly: 5 },
    });
  });

  it("scales chances by rank 2 and keeps flat values", () => {
    const out = learnedAt(SAMPLES, 2);
    expect(out.heavyBlow).toEqual({ chancePct: 20, multiplier: 1.5 });
    expect(out.dodge).toEqual({ chancePct: 10 });
    expect(out.movingSpeed).toEqual({ rampMs: 2000, minPct: 4, maxPct: 24 });
    expect(out.slowStrength).toEqual({ pct: 10, aoeRadiusPct: 20 });
    expect(out.powderKeg).toEqual({ damage: 20, fuseMs: 1500, radiusWu: 60 });
    // Due Time: each rank adds 10% mitigation.
    expect(out.castGuard).toEqual({ pct: 20 });
    // Still Hour's multiplier is flat, not per rank.
    expect(out.channelGuard).toEqual({ damageTakenMult: 0.5 });
    // Hold the Line plants one step further per rank; Grit pays more a stack.
    expect(out.holdTheLine).toEqual({ stepMs: 500, decayMs: 250, maxSteps: 2 });
    expect(out.gritStacks?.perStack).toBeCloseTo(0.5);
    // Adaptive Armor pays 3 armour a stack per rank (+6 at 2/3).
    expect(out.armourStacks?.armourPerRank).toBe(6);
    // At 3/3 it is 9 a stack, so three stacks cap at +27.
    expect(abilityAtRank(byKind("armourStacks"), 3)).toEqual({
      kind: "armourStacks",
      armourPerRank: 9,
      maxStacks: 3,
      ms: 5000,
    });
    // Iron Stomach, Bulwark Stance and Regenerate scale by rank too.
    expect(out.healingReceived?.pct).toBe(20);
    expect(out.slashingArmour?.armour).toBe(14);
    expect(out.outOfCombatRegen?.hpPctPerSec).toBe(2);
    // A wind's threshold, heal and duration are the node's own values.
    expect(out.windHeals).toEqual([{ hpPct: 10, healPct: 20, ms: 8000 }]);
  });

  it("clamps the moving speed floor to its ceiling", () => {
    const out = learnedAt(
      [{ kind: "movingSpeed", rampMs: 1000, minPct: 20, maxPct: 10 }],
      1,
    );
    expect(out.movingSpeed).toEqual({ rampMs: 1000, minPct: 10, maxPct: 10 });
  });

  it("stacks repeated abilities from separate nodes", () => {
    const out = learnedAt(
      [
        { kind: "wideArcStacks", pctPerStack: 5, maxStacks: 4, ms: 4000 },
        { kind: "wideArcStacks", pctPerStack: 3, maxStacks: 6, ms: 2000 },
        { kind: "flurryStacks", pctPerStack: 2, maxStacks: 5, ms: 4000 },
        { kind: "flurryStacks", pctPerStack: 1, maxStacks: 3, ms: 5000 },
        { kind: "momentumStacks", pctPerStack: 3, maxStacks: 5, ms: 6000 },
        { kind: "momentumStacks", pctPerStack: 2, maxStacks: 8, ms: 1000 },
        { kind: "sweepingStrikes", chancePct: 60 },
        { kind: "sweepingStrikes", chancePct: 60 },
        { kind: "heavyBlow", chancePct: 70, multiplier: 1.5 },
        { kind: "heavyBlow", chancePct: 70, multiplier: 2 },
        { kind: "riposte", windowMs: 500, cooldownMs: 2000, stunMs: 400 },
        { kind: "riposte", windowMs: 900, cooldownMs: 100, stunMs: 900 },
        { kind: "riposteWard", invulnMs: 300 },
        { kind: "riposteWard", invulnMs: 200 },
        { kind: "hangOn", maxMultiplier: 1.5 },
        { kind: "hangOn", maxMultiplier: 1.2 },
        { kind: "crushingBlow", knockbackPct: 40 },
        { kind: "crushingBlow", knockbackPct: 25 },
        { kind: "bloodthirst", hpPerKill: 2 },
        { kind: "bloodthirst", hpPerKill: 3 },
        { kind: "spellEcho", chancePct: 60, powerPct: 50 },
        { kind: "spellEcho", chancePct: 60, powerPct: 25, chain: true },
        { kind: "slowStrength", pctPerRank: 5, aoeRadiusPct: 10 },
        { kind: "slowStrength", pctPerRank: 4, aoeRadiusPct: 30 },
        { kind: "critReroll", chancePct: 60 },
        { kind: "critReroll", chancePct: 60 },
        { kind: "coinDouble", multiplier: 2 },
        { kind: "coinDouble", multiplier: 2 },
        { kind: "coinGold", gold: 1 },
        { kind: "coinGold", gold: 2 },
        { kind: "coinBias", chancePct: 10 },
        { kind: "coinBias", chancePct: 10 },
        { kind: "sureCrit", hits: 21 },
        { kind: "sureCrit", hits: 14 },
      ],
      1,
    );
    expect(out.wideArc).toEqual({ pctPerStack: 8, maxStacks: 6, ms: 4000 });
    expect(out.flurry).toEqual({ pctPerStack: 3, maxStacks: 5, ms: 5000 });
    expect(out.momentum).toEqual({ pctPerStack: 5, maxStacks: 8, ms: 6000 });
    expect(out.sweeping).toEqual({ chancePct: 100 });
    expect(out.heavyBlow).toEqual({ chancePct: 100, multiplier: 2 });
    // One parry: the wider window and longer stun win, the shorter cooldown wins.
    expect(out.riposte).toEqual({
      windowMs: 900,
      cooldownMs: 100,
      stunMs: 900,
    });
    expect(out.riposteWardMs).toBe(300);
    expect(out.hangOn).toEqual({ maxMultiplier: 1.5 });
    expect(out.crushingBlow).toEqual({ knockbackPct: 40 });
    expect(out.bloodthirst).toEqual({ hpPerKill: 5 });
    expect(out.spellEcho).toEqual({
      chancePct: 100,
      powerPct: 75,
      chain: true,
    });
    expect(out.slowStrength).toEqual({ pct: 9, aoeRadiusPct: 30 });
    expect(out.critReroll).toEqual({ chancePct: 100 });
    expect(out.coinDoubleMult).toBe(4);
    expect(out.coinGold).toBe(3);
    expect(out.coinBiasPct).toBe(20);
    // The shortest cycle of certain crits wins.
    expect(out.sureCrit).toEqual({ hits: 14 });
  });
});

/**
 * The documented merge rule per ability kind (`docs/TALENTS.md`, "Two sources
 * add"): the runtime fields after a learned node and a doubled copy merge.
 * Keyed by kind, so a new kind fails to compile until its rule is stated.
 */
const MERGE_RULES: Record<TalentAbility["kind"], Partial<TalentAbilities>> = {
  wideArcStacks: { wideArc: { pctPerStack: 15, maxStacks: 8, ms: 8000 } },
  sweepingStrikes: { sweeping: { chancePct: 45 } },
  riposte: {
    riposte: { windowMs: 1000, cooldownMs: 2000, stunMs: 800, damagePct: 200 },
  },
  riposteWard: { riposteWardMs: 600 },
  hangOn: { hangOn: { maxMultiplier: 3 } },
  heavyBlow: { heavyBlow: { chancePct: 30, multiplier: 3 } },
  flurryStacks: { flurry: { pctPerStack: 6, maxStacks: 10, ms: 8000 } },
  crushingBlow: { crushingBlow: { knockbackPct: 80 } },
  momentumStacks: { momentum: { pctPerStack: 9, maxStacks: 10, ms: 12000 } },
  bloodthirst: { bloodthirst: { hpPerKill: 6 } },
  spellEcho: { spellEcho: { chancePct: 30, powerPct: 150, chain: true } },
  stillness: {
    stillness: {
      rampMs: 3000,
      maxSpellDamagePct: 60,
      lightningKnockbackPct: 90,
    },
  },
  combustion: { combustion: { critChancePct: 6, critDamagePct: 15 } },
  frostBrittle: { frostBrittle: { pct: 15, ms: 6000 } },
  spellCritBurn: { spellCritBurn: { pctPerSec: 30 } },
  powderKeg: { powderKeg: { damage: 60, fuseMs: 1500, radiusWu: 120 } },
  damageVsControlPct: { damageVsControlPct: 24 },
  critVsControlPct: { critVsControlPct: 18 },
  meleeCritChance: { meleeCritChancePct: 12 },
  critDamageOnMeleeKill: {
    critDamageOnMeleeKill: { pctPerStack: 45, maxStacks: 4, ms: 12000 },
  },
  meleeCritBleed: { meleeCritBleed: { pct: 150, ms: 6000 } },
  meleeHasteOnHit: {
    meleeHaste: { attackSpeedPct: 9, moveSpeedPct: 18, ms: 2000 },
  },
  meleeDamageVsControl: { meleeDamageVsControlPct: 30 },
  meleeCooldownRefund: { meleeCooldownRefund: { ms: 900 } },
  meleeDamageVsBurning: { meleeDamageVsBurningPct: 30 },
  spellDamageInMeleeRange: { spellDamageInMeleeRangePct: 75 },
  meleeElementalRider: { meleeElementalRider: true },
  spellPhysicalRider: { spellPhysicalRider: { rangeWu: 60 } },
  armourPerEnemyInRange: {
    armourPerEnemyInRange: { armour: 15, rangeWu: 240 },
  },
  armourFromMaxHp: { armourFromMaxHpPct: 30 },
  lifestealFromMaxHp: { lifestealFromMaxHpPct: 3 },
  allyKillWeaponDamage: { allyKillWeaponDamage: { pctPerKill: 9 } },
  meleeKillHealAllies: { meleeKillHealAlliesPct: 60 },
  elementSpellBurn: {
    elementSpellBurn: {
      burnPct: 60,
      burnMs: 6000,
      explodePct: 150,
      radiusWu: 180,
    },
  },
  controlDuration: { controlDurationPct: 60 },
  critMoveSpeed: { critMoveSpeed: { meleePct: 30, spellPct: 30, ms: 8000 } },
  frostCritDamage: { frostCritDamagePct: 150 },
  controlCrit: { controlCrit: true },
  lowHpNova: {
    lowHpNova: { hpPct: 80, spellId: "frost_nova", radiusMult: 4 },
  },
  spellCritChance: { spellCritChancePct: 12 },
  spellCritDamage: {
    spellCritDamagePct: 30,
    spellCritDamagePerKillPct: 3,
  },
  coinHeadsFreeSpell: { coinHeadsFreeSpell: { spellId: "fire_nova" } },
  lowHpFreeCasts: {
    lowHpFreeCasts: {
      hpPct: 50,
      spellId: "chain_lightning",
      casts: 9,
      intervalMs: 200,
    },
  },
  empoweredBomb: { empoweredBomb: { cooldownMs: 8000, multiplier: 4 } },
  rewind: { rewind: { windowMs: 6000, wardMs: 2000 } },
  refuseDeath: { refuseDeath: { hpFloor: 2, wardMs: 3000 } },
  channelGuard: { channelGuard: { damageTakenMult: 0.5 } },
  holdTheLine: { holdTheLine: { stepMs: 500, decayMs: 500, maxSteps: 2 } },
  lowHpReduction: { lowHpReduction: { maxBonus: 9, fromHpPct: 100 } },
  gritStacks: { gritStacks: { perStack: 0.75, maxStacks: 8, holdMs: 8000 } },
  cornered: { cornered: { hpPct: 70, damagePct: 30, flatReduction: 3 } },
  armourStacks: { armourStacks: { armourPerRank: 9, maxStacks: 6, ms: 10000 } },
  windHeal: {
    windHeals: [
      { hpPct: 10, healPct: 20, ms: 8000 },
      { hpPct: 20, healPct: 40, ms: 16000 },
    ],
  },
  healingReceived: { healingReceived: { pct: 30 } },
  slashingArmour: { slashingArmour: { armour: 21 } },
  outOfCombatRegen: { outOfCombatRegen: { hpPctPerSec: 3, delayMs: 3000 } },
  mailRangedGuard: { mailRangedGuard: { reductionPct: 75 } },
  critIgnore: { critIgnore: { chancePct: 75 } },
  thunderousRebuke: {
    thunderousRebuke: {
      hits: 15,
      weaponDamagePct: 600,
      maxHpPct: 45,
      knockbackWu: 140,
      radiusWu: 280,
    },
  },
  lowHpMeleeDamage: { lowHpMeleeDamage: { maxBonusPct: 90, fromHpPct: 100 } },
  nineLives: { nineLives: { hits: 24 } },
  castGuard: { castGuard: { pct: 20 } },
  stillField: { stillField: { stillMs: 1000, multiplier: 4 } },
  timeStop: { timeStop: { cooldownMs: 20000, radiusWu: 240, stunMs: 4000 } },
  movingSpeed: { movingSpeed: { rampMs: 2000, minPct: 8, maxPct: 24 } },
  cooldownReset: { cooldownReset: { cooldownMs: 30000 } },
  enemyPhase: { enemyPhase: true },
  dodgeHit: { dodge: { chancePct: 15 } },
  reflectIgnoredHit: { reflectIgnoredHit: { stunMs: 1000 } },
  stunDurationDouble: { stunDouble: { chancePct: 30, multiplier: 4 } },
  slowTrail: {
    slowTrail: { dropMs: 250, lifeMs: 4000, radiusWu: 60, slowPct: 75 },
  },
  slowStrength: { slowStrength: { pct: 15, aoeRadiusPct: 20 } },
  lineStun: {
    lineStun: { chancePct: 30, stunMs: 1200, widthWu: 40, lengthWu: 160 },
  },
  critReroll: { critReroll: { chancePct: 75 } },
  critHaste: { critHaste: { attackSpeedPct: 12, moveSpeedPct: 12, ms: 4000 } },
  loadedDeck: {
    loadedDeck: {
      chancePct: 0.75,
      damagePct: 0.75,
      maxStacks: 104,
      fullDeckCritChancePct: 200,
    },
  },
  wildcard: { wildcard: { chancePct: 45 } },
  coinFlip: { coin: { winChancePct: 100, payoutMs: 5000, penaltyMs: 2000 } },
  coinBias: { coinBiasPct: 45 },
  coinDouble: { coinDoubleMult: 8 },
  coinGold: { coinGold: 3 },
  coinHeadsHaste: { coinHeadsHaste: { attackSpeedPct: 30, moveSpeedPct: 30 } },
  sureCrit: { sureCrit: { hits: 21 } },
  // A second rate pays its damage at the learned 10% rate: 2 × 10 ÷ 20 = 1.
  critWeaponDamage: { critWeaponDamage: { damage: 2, perCritPct: 10 } },
  snakeEyes: { snakeEyes: true },
  luckySeven: { luckySeven: { every: 7, pct: 100 } },
  critDamageAtLowHp: { critDamageAtLowHp: { maxPct: 300 } },
  doubleCrit: { doubleCrit: { bonusPct: 90 } },
  fateRoll: { fateRoll: { wardMs: 2000 } },
  risenZombie: { zombies: 3 },
  risenWraith: { wraiths: 3, wraithLifeStealPct: 15 },
  zombieRevive: {
    zombieRevive: { kills: 50, allyKillsCount: 2, reductionPerRank: 15 },
  },
  allyOnHitSlow: {
    allyOnHitSlow: { slowPct: 100, ms: 4000, windowMs: 10000 },
  },
  spellVampOnAllyHit: {
    allySpellVamp: { pct: 15, ms: 4000 },
  },
  summonMaxHp: { summonMaxHp: 18 },
  chorusSpeed: { chorusSpeed: { pctPerAlly: 12 } },
  frostShadowRider: { frostShadowRiderPct: 150 },
  boneWall: {
    boneWall: {
      hp: 120,
      ms: 8000,
      damage: 4,
      slowPct: 20,
      cursePct: 10,
      debuffMs: 4000,
    },
  },
  gravePact: {
    gravePact: { healPct: 60, ms: 8000, damageTakenMult: 0.5 },
  },
  deathlessShadowform: {
    deathlessShadowform: {
      durationMs: 100000,
      shadowDamagePct: 300,
      boltPowerPct: 300,
      moveSpeedPct: 24,
    },
  },
  allyDamageHeal: { allyDamageHealPct: 90 },
  allySlowAura: { allySlowAura: { radiusWu: 140, slowPct: 100 } },
  coinHeadsSpellVamp: { coinHeadsSpellVampPct: 12 },
  lowHpSpellVamp: { lowHpSpellVamp: { maxPct: 12, fromHpPct: 100 } },
  allyCrit: { allyCrit: { chancePct: 60, damagePct: 90 } },
  summonedMaxHp: { summonedMaxHp: { pctPerAlly: 15 } },
};

describe("documented merge rule per ability kind", () => {
  it.each(Object.entries(MERGE_RULES))(
    "merges a second %s by its documented rule",
    (kind, merged) => {
      const learned = byKind(kind as TalentAbility["kind"]);
      // A learned node, then the same kind again as a pact copy with every
      // number doubled.
      expect(learnedAt([learned, pactCopy(learned, "up")], 1)).toEqual({
        ...emptyAbilities(),
        ...merged,
      });
    },
  );
});

/**
 * The rank rule per ability kind (`docs/TALENTS.md`, "Rank scales what a rank
 * can multiply"): "scales" when a rank multiplies a number the kind owns,
 * "fixed" when the node's own value stands, "table" for Lucky 7, which carries
 * one value per rank. Keyed by kind, so a new kind fails to compile until its
 * rule is stated — the same way `MERGE_RULES` states its combine rule.
 */
const RANK_RULES: Record<TalentAbility["kind"], "scales" | "fixed" | "table"> =
  {
    allyCrit: "fixed",
    allyDamageHeal: "fixed",
    allyKillWeaponDamage: "fixed",
    allyOnHitSlow: "fixed",
    allySlowAura: "fixed",
    armourFromMaxHp: "fixed",
    armourPerEnemyInRange: "fixed",
    armourStacks: "scales",
    bloodthirst: "scales",
    castGuard: "scales",
    channelGuard: "fixed",
    chorusSpeed: "scales",
    coinBias: "scales",
    coinDouble: "scales",
    coinFlip: "fixed",
    coinGold: "scales",
    coinHeadsFreeSpell: "fixed",
    coinHeadsHaste: "scales",
    coinHeadsSpellVamp: "fixed",
    combustion: "fixed",
    controlCrit: "fixed",
    controlDuration: "fixed",
    cooldownReset: "fixed",
    cornered: "fixed",
    critDamageAtLowHp: "fixed",
    critDamageOnMeleeKill: "fixed",
    critIgnore: "fixed",
    critMoveSpeed: "fixed",
    critHaste: "scales",
    critReroll: "scales",
    critVsControlPct: "scales",
    critWeaponDamage: "scales",
    loadedDeck: "scales",
    crushingBlow: "fixed",
    damageVsControlPct: "scales",
    deathlessShadowform: "fixed",
    dodgeHit: "scales",
    doubleCrit: "scales",
    elementSpellBurn: "fixed",
    empoweredBomb: "fixed",
    enemyPhase: "fixed",
    fateRoll: "fixed",
    flurryStacks: "scales",
    frostBrittle: "scales",
    frostCritDamage: "fixed",
    frostShadowRider: "scales",
    boneWall: "scales",
    gravePact: "fixed",
    gritStacks: "scales",
    hangOn: "fixed",
    healingReceived: "scales",
    heavyBlow: "scales",
    holdTheLine: "scales",
    lifestealFromMaxHp: "fixed",
    lineStun: "scales",
    lowHpFreeCasts: "fixed",
    lowHpMeleeDamage: "fixed",
    lowHpNova: "fixed",
    lowHpReduction: "fixed",
    lowHpSpellVamp: "fixed",
    luckySeven: "table",
    mailRangedGuard: "fixed",
    meleeCooldownRefund: "fixed",
    meleeCritBleed: "fixed",
    meleeCritChance: "fixed",
    meleeDamageVsBurning: "fixed",
    meleeDamageVsControl: "fixed",
    meleeElementalRider: "fixed",
    meleeHasteOnHit: "fixed",
    meleeKillHealAllies: "fixed",
    momentumStacks: "scales",
    movingSpeed: "scales",
    nineLives: "fixed",
    outOfCombatRegen: "scales",
    powderKeg: "fixed",
    reflectIgnoredHit: "fixed",
    refuseDeath: "fixed",
    rewind: "fixed",
    riposte: "fixed",
    riposteWard: "fixed",
    risenWraith: "fixed",
    risenZombie: "fixed",
    slashingArmour: "scales",
    slowStrength: "scales",
    slowTrail: "scales",
    snakeEyes: "fixed",
    spellCritBurn: "fixed",
    spellCritChance: "fixed",
    spellCritDamage: "fixed",
    spellDamageInMeleeRange: "fixed",
    spellEcho: "scales",
    spellPhysicalRider: "fixed",
    spellVampOnAllyHit: "fixed",
    stillField: "fixed",
    stillness: "fixed",
    stunDurationDouble: "scales",
    summonMaxHp: "fixed",
    summonedMaxHp: "fixed",
    sureCrit: "scales",
    sweepingStrikes: "scales",
    thunderousRebuke: "fixed",
    timeStop: "fixed",
    wideArcStacks: "fixed",
    wildcard: "scales",
    windHeal: "fixed",
    zombieRevive: "scales",
  };

describe("documented rank rule per ability kind", () => {
  it.each(Object.entries(RANK_RULES))(
    "ranks %s by its documented rule",
    (kind, rule) => {
      const learned = byKind(kind as TalentAbility["kind"]);
      const ranked = abilityAtRank(learned, 2);
      if (rule === "fixed") {
        // Same object: the switch has no case, so the node's value stands.
        expect(ranked).toBe(learned);
        return;
      }
      expect(ranked).not.toEqual(learned);
      if (rule === "table") {
        const table = learned as Extract<TalentAbility, { kind: "luckySeven" }>;
        expect(ranked).toMatchObject({ pctByRank: [table.pctByRank[1]] });
      }
    },
  );
});

/**
 * One tree that reaches attunement I off a single learned node, so a tier's
 * abilities land on their own. The filler node grants a modifier, not an
 * ability: the only ability in the reading comes from the tier.
 */
function tierCatalog(tier: TalentAbility | null) {
  return normalizeTalents({
    config: {
      pointsPerNightWon: 1,
      pointsPerNightLost: 0,
      startingPoints: 0,
      rowGates: [0],
      capstoneAttunement: 0,
      pactGates: [1],
      freeResetAfterLoss: false,
    },
    trees: [
      {
        id: "a",
        name: "Alpha",
        icon: "sword",
        attunement: [{ abilities: tier ? [tier] : [] }, {}, {}],
        nodes: [
          {
            id: "filler",
            name: "filler",
            icon: "sword",
            station: 1,
            // Five vigils in one tree is attunement I (`ATTUNEMENT_THRESHOLDS`).
            maxRank: 5,
            description: "Test.",
            perRank: { modifiers: [{ stat: "rangedDamage", value: 1 }] },
          },
        ],
      },
    ],
    pacts: [],
  });
}

describe("attunement (every kind): a tier grants it on its own", () => {
  it("turns every kind into its runtime shape from one tier", () => {
    const ranks = { filler: 5 };
    // The tier is the only source, so an empty tier must read as nothing.
    expect(talentAbilities(tierCatalog(null), { ranks, earned: 5 })).toEqual(
      emptyAbilities(),
    );
    const broken: TalentAbility["kind"][] = [];
    for (const learned of SAMPLES) {
      const readings = talentAbilities(tierCatalog(learned), {
        ranks,
        earned: 5,
      });
      if (JSON.stringify(readings) === JSON.stringify(emptyAbilities())) {
        broken.push(learned.kind);
      }
    }
    expect(broken).toEqual([]);
  });
});

describe("abilityLine (every kind)", () => {
  it("describes every ability kind in one non-empty line", () => {
    const lines = SAMPLES.map((a) => abilityLine(a));
    for (const line of lines) {
      expect(line.length).toBeGreaterThan(0);
      expect(line).not.toMatch(/undefined|NaN/);
    }
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("reads numbers and seconds the way the panel shows them", () => {
    expect(abilityLine(byKind("spellEcho"))).toBe(
      "10% chance a spell repeats at 50% power · echoes can echo",
    );
    expect(abilityLine(byKind("powderKeg"))).toBe(
      "A spell crit leaves a keg that detonates after 1.5 s for 20 damage",
    );
    expect(abilityLine(byKind("movingSpeed"))).toBe(
      "+4–12% move speed while moving · max after 2 s",
    );
    expect(abilityLine(byKind("enemyPhase"))).toBe("You pass through enemies");
    expect(abilityLine(byKind("empoweredBomb"))).toBe(
      "Every 8 s the next bomb deals 200% damage",
    );
    expect(abilityLine(byKind("lineStun"))).toBe(
      "10% chance to stun for 0.6 s · also stuns a 20 wide, 80 long line behind",
    );
    expect(
      abilityLine({
        kind: "lineStun",
        chancePct: 50,
        widthWu: 35,
        lengthWu: 200,
      }),
    ).toBe(
      "50% chance a Long Second stun hits a 35 wide, 200 long line behind the target instead",
    );
    expect(abilityLine(byKind("coinFlip"))).toBe(
      "50% heads: the coin pays crit chance × crit damage ÷ 50 for 2.5 s, and cuts the same on a loss",
    );
    expect(abilityLine(byKind("luckySeven"))).toBe(
      "Every 7th crit deals +50% crit damage",
    );
    expect(abilityLine(byKind("coinHeadsHaste"))).toBe(
      "While the coin is heads: +10% attack speed, +10% move speed",
    );
    expect(abilityLine(byKind("allySlowAura"))).toBe(
      "Allies slow enemies within 70 WU by 40%",
    );
    expect(abilityLine(byKind("coinHeadsSpellVamp"))).toBe(
      "+4% spell vamp while the coin is heads",
    );
    expect(abilityLine(byKind("lowHpSpellVamp"))).toBe(
      "Up to +4% spell vamp as health falls from 50% to 0",
    );
    expect(abilityLine(byKind("allyCrit"))).toBe(
      "Allies gain +20% crit chance and +30% crit damage",
    );
    expect(abilityLine(byKind("summonedMaxHp"))).toBe(
      "+5% max HP for each ally currently summoned",
    );
    expect(abilityLine(byKind("sureCrit"))).toBe(
      "One hit in every 21 is a guaranteed crit",
    );
    // Reckless Spellweaving's rank 3 carries only the per-kill row.
    expect(
      abilityLine({ kind: "spellCritDamage", pct: 0, pctPerKill: 1 }),
    ).toBe("+1% spell crit damage for each kill this night");
    expect(abilityLine(byKind("spellCritDamage"))).toBe(
      "+10% spell crit damage · +1% more for each kill this night",
    );
  });
});

describe("modifier lines for element and spell stats", () => {
  it("labels element and spell damage, and shows cooldowns as reductions", () => {
    expect(
      modifierLine({ stat: "elementDamagePct", element: "fire", value: 10 }),
    ).toBe("+10% Fire damage");
    const spellDmg = modifierLine({
      stat: "spellDamagePct",
      spell: "fireball",
      value: 5,
    } as never);
    expect(spellDmg).toMatch(/^\+5% .+ damage$/);
    const spellCd = modifierLine({
      stat: "spellCooldownPct",
      spell: "fireball",
      value: -10,
    } as never);
    expect(spellCd).toMatch(/^\+10% .+ cooldown$/);
  });

  it("prints a bare zero without a sign", () => {
    expect(
      formatModifierValue(
        { stat: "elementDamagePct", element: "fire", value: 0 },
        0,
      ),
    ).toBe("0%");
  });
});
