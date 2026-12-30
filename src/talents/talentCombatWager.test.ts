import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  enemyHit,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { applyEffectivePlayerTuning, basePlayerTuning } from "../config/player";
import {
  noteTalentCrit,
  noteTalentEnemyKilled,
  noteTalentNonCrit,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentCritRerollPct,
  talentDamageDealtMult,
} from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import { coinHeadsBuffPct, coinHeadsSpellVampPct } from "./talentCoin";
import {
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentSceneHooks,
  talentBuffViews,
  wagerCoinPct,
  type TalentSceneHooks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

function hooks() {
  const flips: boolean[] = [];
  const gold: number[] = [];
  const h: TalentSceneHooks = {
    controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
    spawnKeg: () => undefined,
    applyBurn: () => undefined,
    applyBleed: () => undefined,
    isBurning: () => false,
    inMeleeRange: () => false,
    reflectHit: () => undefined,
    stunLine: () => undefined,
    coinFlip: (heads, jackpotGold) => {
      flips.push(heads);
      if (jackpotGold > 0) gold.push(jackpotGold);
    },
  };
  setTalentSceneHooks(h);
  return { flips, gold };
}

const COIN = {
  winChancePct: 50,
  payoutMs: 2000,
  penaltyMs: 2000,
};

/** Shipped tuning with crits off (the suite boots that way); never mutates base. */
const BASE_TUNING = { ...basePlayerTuning(), critChancePct: 0 };

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setTalentSceneHooks(null);
  setTalentAbilities(emptyAbilities());
  applyEffectivePlayerTuning(BASE_TUNING);
});

describe("Wager coin", () => {
  it("pays crit chance × crit damage on heads, and the same cut on tails", () => {
    const { flips } = hooks();
    install({ coin: COIN });
    noteTalentMovement(0, false);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    // 20% crit chance × 100% crit damage pays 40%, and cuts 40%.
    noteTalentCrit("e1", undefined, 20, 100);
    expect(flips).toEqual([true]);
    expect(wagerCoinPct(true)).toBeCloseTo(40, 5);
    expect(wagerCoinPct(false)).toBeCloseTo(40, 5);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.4, 5);
    // The window closes with time, not with the next flip.
    noteTalentMovement(2000, false);
    expect(talentDamageDealtMult("e1")).toBe(1);
    random.mockReturnValue(0.99);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(flips).toEqual([true, false]);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(0.6, 5);
  });

  it("flips the window to the side that lands instead of stacking both", () => {
    hooks();
    install({ coin: COIN });
    noteTalentMovement(0, false);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100); // heads, window to 2000
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.4, 5);
    // A tails one second in replaces the heads window rather than multiplying
    // with it: only the cut applies from here.
    noteTalentMovement(1000, false);
    random.mockReturnValue(0.99);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(0.6, 5);
    // The heads window would still be running here had it not flipped.
    noteTalentMovement(2000, false);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(0.6, 5);
  });

  it("replaces the window at most once every 0.5 s", () => {
    const { flips } = hooks();
    install({ coin: COIN });
    noteTalentMovement(0, false);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100); // heads, refresh spent until 500
    expect(flips).toEqual([true]);
    random.mockReturnValue(0.99);
    noteTalentMovement(300, false);
    noteTalentCrit("e1", undefined, 20, 100); // inside the gap: no flip
    expect(flips).toEqual([true]);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.4, 5);
    noteTalentMovement(500, false);
    noteTalentCrit("e1", undefined, 20, 100); // the gate has passed
    expect(flips).toEqual([true, false]);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(0.6, 5);
  });

  it("leaves a hit the uncapped tails cut would zero at 1 damage instead", () => {
    hooks();
    // ×4 on 40% × 100% is a 320% payout and a 320% cut, with no cap.
    install({ coin: COIN, coinDoubleMult: 4 });
    noteTalentMovement(0, false);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    noteTalentCrit("e1", undefined, 40, 100);
    expect(wagerCoinPct(true)).toBeCloseTo(320, 5);
    expect(wagerCoinPct(false)).toBeCloseTo(320, 5);
    const enemy: Damageable = {
      id: "e1",
      hp: 10,
      maxHp: 10,
      alive: true,
      team: "enemy",
    };
    applyDamage(enemy, playerWeaponHit(10, "impact", "melee"));
    expect(enemy.hp).toBe(9);
  });

  it("re-prices the open window when crit stats have moved since the flip", () => {
    hooks();
    install({ coin: COIN });
    noteTalentMovement(0, false);
    vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100); // 20% × 100% pays 40%
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.4, 5);
    // 40% × 200% pays 160%, with no cap, and the window is read live.
    applyEffectivePlayerTuning({
      ...BASE_TUNING,
      critChancePct: 40,
      critDamagePct: 200,
    });
    expect(wagerCoinPct(true)).toBeCloseTo(160, 5);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(2.6, 5);
    // The next refresh opens at the stats it lands with.
    noteTalentMovement(3000, false);
    expect(talentDamageDealtMult("e1")).toBe(1);
    noteTalentCrit("e1", undefined, 40, 200);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(2.6, 5);
  });

  it("doubles the payout and the cut with Double or Nothing, without a cap", () => {
    hooks();
    install({ coin: COIN, coinDoubleMult: 4 });
    noteTalentMovement(0, false);
    vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(wagerCoinPct(true)).toBeCloseTo(160, 5);
    expect(wagerCoinPct(false)).toBeCloseTo(160, 5);
    // Smaller crit stats show the ×4 on the base formula.
    noteTalentMovement(3000, false);
    noteTalentCrit("e1", undefined, 5, 100);
    expect(wagerCoinPct(true)).toBeCloseTo(40, 5);
    expect(wagerCoinPct(false)).toBeCloseTo(40, 5);
    // Big numbers keep growing on both sides instead of stopping at 100%.
    applyEffectivePlayerTuning({
      ...BASE_TUNING,
      critChancePct: 100,
      critDamagePct: 1000,
    });
    expect(wagerCoinPct(true)).toBeCloseTo(8000, 5);
    expect(wagerCoinPct(false)).toBeCloseTo(8000, 5);
  });

  it("adds bias to the flip and pays gold on a win", () => {
    const { flips, gold } = hooks();
    install({ coin: COIN, coinBiasPct: 10, coinGold: 1 });
    noteTalentMovement(0, false);
    // 60/40: a 0.55 roll is a head that a 50/50 coin would have lost.
    vi.spyOn(Math, "random").mockReturnValue(0.55);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(flips).toEqual([true]);
    expect(gold).toEqual([1]);
    noteTalentMovement(2000, false);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(gold).toEqual([1]);
  });

  it("does not flip on a kill: only a crit moves the coin", () => {
    const { flips } = hooks();
    install({ coin: COIN });
    noteTalentMovement(0, false);
    noteTalentEnemyKilled(0);
    expect(flips).toEqual([]);
  });

  it("stays off with no crits when no coin node is learned", () => {
    const { flips } = hooks();
    noteTalentMovement(0, false);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(flips).toEqual([]);
    expect(talentDamageDealtMult("e1")).toBe(1);
  });
});

describe("Loaded Deck", () => {
  it("loads one card a kill, caps at 52, and crits every hit at a full deck", () => {
    hooks();
    install({
      loadedDeck: {
        chancePct: 1,
        damagePct: 1,
        maxStacks: 52,
        fullDeckCritChancePct: 100,
      },
    });
    noteTalentMovement(0, false);
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritDamageBonusPct()).toBe(0);
    for (let i = 0; i < 10; i++) noteTalentEnemyKilled(0);
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(10, 5);
    expect(talentCritDamageBonusPct()).toBeCloseTo(10, 5);
    expect(
      talentBuffViews().find((view) => view.id === "loadedDeck"),
    ).toMatchObject({ label: "Loaded Deck", stacks: 10, stacksMax: 52 });
    for (let i = 0; i < 41; i++) noteTalentEnemyKilled(0);
    // 51 cards: still one short of the full deck.
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(51, 5);
    noteTalentEnemyKilled(0);
    // 52 cards: the deck is full, so every hit crits; extra kills add nothing.
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(152, 5);
    expect(talentCritDamageBonusPct()).toBeCloseTo(52, 5);
    expect(
      talentBuffViews().find((view) => view.id === "loadedDeck"),
    ).toMatchObject({ stacks: 52, stacksMax: 52 });
    for (let i = 0; i < 10; i++) noteTalentEnemyKilled(0);
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(152, 5);
    expect(talentCritDamageBonusPct()).toBeCloseTo(52, 5);
  });
  it("discards one card for each hit the player takes, losing the full-deck bonus", () => {
    hooks();
    install({
      loadedDeck: {
        chancePct: 1,
        damagePct: 1,
        maxStacks: 52,
        fullDeckCritChancePct: 100,
      },
    });
    const player: Damageable = {
      id: "player",
      hp: 1000,
      maxHp: 1000,
      alive: true,
      team: "player",
    };
    const hitPlayer = () =>
      applyDamage(player, enemyHit(1, "impact", "weapon", "melee"));
    const tile = () =>
      talentBuffViews().find((view) => view.id === "loadedDeck");

    // Nothing below zero.
    hitPlayer();
    expect(talentCritChanceBonusPct("e1")).toBe(0);

    for (let i = 0; i < 60; i++) noteTalentEnemyKilled(0);
    expect(tile()).toMatchObject({ stacks: 52, stacksMax: 52 });

    hitPlayer();
    // Extra kills past a full deck do not bank spare cards.
    expect(tile()).toMatchObject({ stacks: 51, stacksMax: 52 });
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(51, 5);
    expect(talentCritDamageBonusPct()).toBeCloseTo(51, 5);

    noteTalentEnemyKilled(0);
    expect(tile()).toMatchObject({ stacks: 52 });
    expect(talentCritChanceBonusPct("e1")).toBeCloseTo(152, 5);

    for (let i = 0; i < 55; i++) hitPlayer();
    expect(tile()).toBeUndefined();
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    noteTalentEnemyKilled(0);
    expect(tile()).toMatchObject({ stacks: 1 });
  });
});

describe("The House Always Wins", () => {
  it("gives spell vamp only while the coin is heads", () => {
    hooks();
    install({ coinHeadsSpellVampPct: 4 });
    noteTalentMovement(0, false);
    expect(coinHeadsSpellVampPct()).toBe(0);
    install({ coin: COIN, coinHeadsSpellVampPct: 4 });
    vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100); // heads
    expect(coinHeadsSpellVampPct()).toBe(4);
    noteTalentMovement(2000, false); // the window lapsed
    expect(coinHeadsSpellVampPct()).toBe(0);
  });

  it("hastes attack and move speed only while the coin is heads", () => {
    hooks();
    install({
      coin: COIN,
      coinHeadsHaste: { attackSpeedPct: 10, moveSpeedPct: 10 },
    });
    noteTalentMovement(0, false);
    expect(coinHeadsBuffPct()).toEqual({ attackSpeedPct: 0, moveSpeedPct: 0 });
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100); // heads
    expect(coinHeadsBuffPct()).toEqual({
      attackSpeedPct: 10,
      moveSpeedPct: 10,
    });
    noteTalentMovement(2600, false); // the heads window lapsed
    expect(coinHeadsBuffPct()).toEqual({ attackSpeedPct: 0, moveSpeedPct: 0 });
    random.mockReturnValue(0.99);
    noteTalentCrit("e1", undefined, 20, 100); // tails
    expect(coinHeadsBuffPct()).toEqual({ attackSpeedPct: 0, moveSpeedPct: 0 });
  });

  it("needs the coin, not just the node", () => {
    hooks();
    install({ coinHeadsHaste: { attackSpeedPct: 10, moveSpeedPct: 10 } });
    noteTalentMovement(0, false);
    vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentCrit("e1", undefined, 20, 100);
    expect(coinHeadsBuffPct().attackSpeedPct).toBe(0);
  });
});

/** A kit that crits 40% of the time for +50% damage (a grunt's swipe). */
const ENEMY_CRIT = { critChancePct: 40, critDamagePct: 50 };

describe("Snake Eyes", () => {
  // The suite boots with crits off; Snake Eyes rolls the player's own chance.
  beforeEach(() => {
    applyEffectivePlayerTuning({ ...BASE_TUNING, critChancePct: 50 });
  });

  function player(): Damageable {
    return { id: "player", hp: 40, maxHp: 40, alive: true, team: "player" };
  }

  it("takes nothing from an enemy crit when the player's crit roll hits", () => {
    install({ snakeEyes: true });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const p = player();
    applyDamage(
      p,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: ENEMY_CRIT,
      }),
    );
    expect(p.hp).toBe(40);
  });

  it("does not answer a hit that did not crit", () => {
    install({ snakeEyes: true });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const p = player();
    applyDamage(
      p,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: { critChancePct: 0, critDamagePct: 50 },
      }),
    );
    expect(p.hp).toBe(30);
  });

  it("lets a crit through when the player's roll misses", () => {
    install({ snakeEyes: true });
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0) // the enemy crits
      .mockReturnValueOnce(0.99); // the player's crit roll fails
    const p = player();
    applyDamage(
      p,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: ENEMY_CRIT,
      }),
    );
    expect(p.hp).toBe(25); // 10 × 1.5
  });
});

const WEAPON_HIT = {
  amount: 10,
  type: "impact" as const,
  cause: "weapon" as const,
  delivery: "melee" as const,
  origin: "player" as const,
};

describe("Wildcard", () => {
  it("can flip the coin when a hit fails to crit", () => {
    const { flips } = hooks();
    install({ coin: COIN, wildcard: { chancePct: 100 } });
    applyEffectivePlayerTuning({
      ...BASE_TUNING,
      critChancePct: 20,
      critDamagePct: 100,
    });
    noteTalentMovement(0, false);
    vi.spyOn(Math, "random").mockReturnValue(0);
    noteTalentNonCrit("e1", WEAPON_HIT);
    expect(flips).toEqual([true]);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.4, 5);
  });

  it("does not flip when the wildcard roll fails", () => {
    const { flips } = hooks();
    install({ coin: COIN, wildcard: { chancePct: 100 } });
    noteTalentMovement(0, false);
    const random = vi.spyOn(Math, "random").mockReturnValue(1);
    noteTalentNonCrit("e1", WEAPON_HIT);
    expect(flips).toEqual([]);
    random.mockRestore();
  });
});

describe("crit luck", () => {
  it("reports Loaded Dice's reroll chance to the crit roll", () => {
    install({ critReroll: { chancePct: 80 } });
    expect(talentCritRerollPct()).toBe(80);
    install({});
    expect(talentCritRerollPct()).toBe(0);
  });

  it("makes every Nth hit certain to crit", () => {
    install({ sureCrit: { hits: 3 } });
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritChanceBonusPct("e1")).toBe(100);
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritChanceBonusPct("e1")).toBe(100);
  });
});
