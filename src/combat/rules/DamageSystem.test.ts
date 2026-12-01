import { afterEach, describe, expect, it, vi } from "vitest";
import { applyPlayerTuning, basePlayerTuning } from "../../config/player";
import {
  applyDamage,
  applyKitDamage,
  MELEE_HIT_FLAVOR,
  setPlayerHitResolver,
  swingSpellDamageFlavor,
  type Damageable,
} from "./DamageSystem";
import { setTalentHooks } from "./talentHooks";

function makeTarget(hp = 30): Damageable {
  return {
    id: "t",
    hp,
    maxHp: hp,
    alive: true,
    team: "enemy",
  };
}

describe("refused death", () => {
  afterEach(() => setTalentHooks(null));

  it("leaves the player at the floor and runs the payload", () => {
    const onDeathRefused = vi.fn();
    setTalentHooks({
      refuseLethal: () => 1,
      onDeathRefused,
    });
    const player: Damageable = {
      id: "player",
      hp: 10,
      maxHp: 30,
      alive: true,
      team: "player",
    };
    applyDamage(player, 50, "physical");
    expect(player.hp).toBe(1);
    expect(player.alive).toBe(true);
    expect(onDeathRefused).toHaveBeenCalledOnce();
  });

  it("ignores hits while the ward is up", () => {
    setTalentHooks({ playerWarding: () => true });
    const player: Damageable = {
      id: "player",
      hp: 10,
      maxHp: 30,
      alive: true,
      team: "player",
    };
    applyDamage(player, 50, "physical");
    expect(player.hp).toBe(10);
  });
});

describe("crit reroll", () => {
  afterEach(() => {
    setTalentHooks(null);
    vi.restoreAllMocks();
    applyPlayerTuning(BASE_TUNING);
  });

  it("takes a failed crit roll again when Loaded Dice is learned", () => {
    setCrit(50);
    setTalentHooks({ critRerollPct: () => 100 });
    const rng = vi
      .spyOn(Math, "random")
      .mockReturnValueOnce(0.9) // 90 >= 50: the first roll misses
      .mockReturnValueOnce(0) // 0 < 100: take the roll again
      .mockReturnValueOnce(0.2); // 20 < 50: the second roll crits
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, 10, "physical", "melee");
    expect(rng).toHaveBeenCalledTimes(3);
    expect(onDamaged).toHaveBeenCalledWith(15, "physical", "melee", true);
  });
});

describe("applyDamage", () => {
  it("reduces hp and calls onDamaged with flavor", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, "fire");
    expect(t.hp).toBe(15);
    expect(onDamaged).toHaveBeenCalledWith(5, "fire");
  });

  it("kills at zero hp and calls onDeath", () => {
    const onDeath = vi.fn();
    const t = makeTarget(8);
    t.onDeath = onDeath;
    applyDamage(t, 8, "physical");
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
    expect(onDeath).toHaveBeenCalled();
  });

  it("ignores damage when already dead", () => {
    const t = makeTarget(0);
    t.alive = false;
    applyDamage(t, 10, "frost");
    expect(t.hp).toBe(0);
  });

  it("passes explicit physical flavor to onDamaged", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, MELEE_HIT_FLAVOR);
    expect(onDamaged).toHaveBeenCalledWith(5, "physical");
  });
});

/** Shipped tuning with crits off: the suite's default (see bootPublicConfig). */
const BASE_TUNING = { ...basePlayerTuning(), critChancePct: 0 };

function setCrit(chancePct: number, damagePct = 50): void {
  applyPlayerTuning({
    ...BASE_TUNING,
    critChancePct: chancePct,
    critDamagePct: damagePct,
  });
}

/** Pin the crit roll for a test. */
function rollOf(value: number): void {
  vi.spyOn(Math, "random").mockReturnValue(value);
}

describe("applyDamage crits", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("multiplies a crit and reports it to onDamaged", () => {
    setCrit(100);
    rollOf(0.99); // any roll crits at 100%
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(85);
    expect(onDamaged).toHaveBeenCalledWith(15, "physical", "melee", true);
  });

  it("rolls a miss and keeps the plain damage", () => {
    setCrit(50);
    rollOf(0.9); // 90 >= 50, so no crit
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(90);
    expect(onDamaged).toHaveBeenCalledWith(10, "physical", "melee");
  });

  it("takes the better of Oddsmaker's two rolls at the same chance", () => {
    setCrit(50);
    setTalentHooks({ doubleCritBonusPct: () => 30 });
    // The first roll misses and the second lands: a crit, not a double crit.
    vi.spyOn(Math, "random").mockReturnValueOnce(0.9).mockReturnValueOnce(0.4);
    const t = makeTarget(100);
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(85);
    // Both land: the double crit adds its share of the crit's damage.
    rollOf(0.4);
    const both = makeTarget(100);
    applyDamage(both, 10, MELEE_HIT_FLAVOR, "melee");
    expect(both.hp).toBeCloseTo(80.5, 5); // 10 × 1.5 × 1.3
  });

  it("does not crit while the chance is 0", () => {
    rollOf(0);
    const t = makeTarget(100);
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(90);
  });

  it("crits ticks and procs, but never thorns, untagged damage or the player", () => {
    setCrit(100);
    rollOf(0);
    const proc = makeTarget(100);
    applyDamage(proc, 10, "fire", "proc");
    expect(proc.hp).toBe(85);
    for (const source of ["thorns", undefined] as const) {
      const t = makeTarget(100);
      applyDamage(t, 10, "physical", source);
      expect(t.hp).toBe(90);
    }
    const player: Damageable = { ...makeTarget(100), team: "player" };
    applyDamage(player, 10, "physical", "melee");
    expect(player.hp).toBe(90);
  });
});

describe("applyDamage enemy crits", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  function playerTarget(): Damageable {
    return { ...makeTarget(100), team: "player" };
  }

  const ENEMY_CRIT = { critChancePct: 40, critDamagePct: 50 };

  it("adds the kit's crit damage when the attacker's roll crits", () => {
    const player = playerTarget();
    rollOf(0); // a 40%-chance attacker crits
    applyDamage(player, 10, MELEE_HIT_FLAVOR, undefined, "e1", ENEMY_CRIT);
    expect(player.hp).toBe(85); // 10 × 1.5
  });

  it("stays a plain hit when the roll misses or the kit cannot crit", () => {
    const player = playerTarget();
    rollOf(0.99);
    applyDamage(player, 10, MELEE_HIT_FLAVOR, undefined, "e1", ENEMY_CRIT);
    expect(player.hp).toBe(90);
    rollOf(0);
    applyDamage(player, 10, MELEE_HIT_FLAVOR, undefined, "e1", {
      critChancePct: 0,
      critDamagePct: 50,
    });
    expect(player.hp).toBe(80);
  });

  it("carries the kit's crit on a projectile-style hit", () => {
    const player = playerTarget();
    rollOf(0);
    applyKitDamage(player, 10, MELEE_HIT_FLAVOR, {
      critChancePct: 100,
      critDamagePct: 50,
    });
    expect(player.hp).toBe(85);
  });

  it("tells the player-hit guard whether the hit crit", () => {
    const negatePlayerHit = vi.fn(() => false);
    setTalentHooks({ negatePlayerHit });
    const player = playerTarget();
    rollOf(0);
    applyDamage(player, 10, MELEE_HIT_FLAVOR, undefined, "e1", ENEMY_CRIT);
    applyDamage(player, 10, MELEE_HIT_FLAVOR, undefined, "e1", {
      critChancePct: 0,
      critDamagePct: 50,
    });
    expect(negatePlayerHit.mock.calls).toEqual([
      [0, true],
      [0, false],
    ]);
    expect(player.hp).toBe(75); // 10 × 1.5 plus 10, neither negated
  });
});

describe("applyDamage on the player with a gear resolver", () => {
  afterEach(() => setPlayerHitResolver(null));

  it("calls onBlocked instead of onDamaged when the hit is blocked", () => {
    const onDamaged = vi.fn();
    const onBlocked = vi.fn();
    const t: Damageable = { ...makeTarget(20), team: "player" };
    t.onDamaged = onDamaged;
    t.onBlocked = onBlocked;
    setPlayerHitResolver(() => ({ damage: 0, blocked: true }));
    applyDamage(t, 7, MELEE_HIT_FLAVOR, undefined, "e1");
    expect(t.hp).toBe(20);
    expect(onDamaged).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith("physical");
  });
});

describe("swingSpellDamageFlavor", () => {
  it("maps missing spell flavor to melee physical", () => {
    expect(swingSpellDamageFlavor(undefined)).toBe("physical");
  });

  it("keeps explicit spell flavors", () => {
    expect(swingSpellDamageFlavor("fire")).toBe("fire");
    expect(swingSpellDamageFlavor("frost")).toBe("frost");
    expect(swingSpellDamageFlavor("water")).toBe("water");
    expect(swingSpellDamageFlavor("lightning")).toBe("lightning");
  });
});
