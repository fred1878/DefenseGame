import { afterEach, describe, expect, it, vi } from "vitest";
import { applyPlayerTuning, basePlayerTuning } from "../../config/player";
import {
  allyWeaponHit,
  applyDamage,
  enemyHit,
  playerProcHit,
  playerThornsHit,
  playerWeaponHit,
  setPlayerHitGuardSink,
  setPlayerHitResolver,
  structureHit,
  worldHit,
  type Damageable,
} from "./DamageSystem";
import { clearLifeStealSink, setLifeStealSink } from "./lifeSteal";
import { clearSpellVampSink, setSpellVampSink } from "./spellVamp";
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
    applyDamage(player, enemyHit(50, "impact", "weapon", "instant"));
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
    applyDamage(player, enemyHit(50, "impact", "weapon", "instant"));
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
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(rng).toHaveBeenCalledTimes(3);
    expect(onDamaged).toHaveBeenCalledWith(
      15,
      expect.objectContaining({ type: "impact", cause: "weapon" }),
      true,
    );
  });
});

describe("applyDamage", () => {
  it("reduces hp and calls onDamaged with the hit", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, worldHit(5, "fire", "instant"));
    expect(t.hp).toBe(15);
    expect(onDamaged).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "fire" }),
    );
  });

  it("kills at zero hp and calls onDeath", () => {
    const onDeath = vi.fn();
    const t = makeTarget(8);
    t.onDeath = onDeath;
    applyDamage(t, worldHit(8, "impact", "instant"));
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
    expect(onDeath).toHaveBeenCalled();
  });

  it("ignores damage when already dead", () => {
    const t = makeTarget(0);
    t.alive = false;
    applyDamage(t, worldHit(10, "frost", "instant"));
    expect(t.hp).toBe(0);
  });

  it("passes explicit physical type to onDamaged", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, worldHit(5, "impact", "instant"));
    expect(onDamaged).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "impact" }),
    );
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
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(85);
    expect(onDamaged).toHaveBeenCalledWith(
      15,
      expect.objectContaining({ type: "impact", cause: "weapon" }),
      true,
    );
  });

  it("rolls a miss and keeps the plain damage", () => {
    setCrit(50);
    rollOf(0.9); // 90 >= 50, so no crit
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(90);
    expect(onDamaged).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ type: "impact", cause: "weapon" }),
    );
  });

  it("takes the better of Oddsmaker's two rolls at the same chance", () => {
    setCrit(50);
    setTalentHooks({ doubleCritBonusPct: () => 30 });
    // The first roll misses and the second lands: a crit, not a double crit.
    vi.spyOn(Math, "random").mockReturnValueOnce(0.9).mockReturnValueOnce(0.4);
    const t = makeTarget(100);
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(85);
    // Both land: the double crit adds its share of the crit's damage.
    rollOf(0.4);
    const both = makeTarget(100);
    applyDamage(both, playerWeaponHit(10, "impact", "melee"));
    expect(both.hp).toBeCloseTo(80.5, 5); // 10 × 1.5 × 1.3
  });

  it("does not crit while the chance is 0", () => {
    rollOf(0);
    const t = makeTarget(100);
    applyDamage(t, playerWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(90);
  });

  it("crits ticks and procs, but never thorns, untagged damage or the player", () => {
    setCrit(100);
    rollOf(0);
    const proc = makeTarget(100);
    applyDamage(proc, playerProcHit(10, "fire", "dot"));
    expect(proc.hp).toBe(85);
    for (const hit of [
      playerThornsHit(10, "impact"),
      worldHit(10, "impact", "instant"),
    ]) {
      const t = makeTarget(100);
      applyDamage(t, hit);
      expect(t.hp).toBe(90);
    }
    const player: Damageable = { ...makeTarget(100), team: "player" };
    applyDamage(player, playerWeaponHit(10, "impact", "melee"));
    expect(player.hp).toBe(90);
  });
});

describe("applyDamage ally crits", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("reports the ally's crit without scaling the finished hit again", () => {
    // A big player crit is what a double-dip would apply: the ally already
    // multiplied its own swing, so `applyDamage` must land the amount as-is.
    setCrit(100, 200);
    rollOf(0);
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, allyWeaponHit(15, "impact", "melee", { crit: true }));
    expect(t.hp).toBe(85);
    expect(onDamaged).toHaveBeenCalledWith(
      15,
      expect.objectContaining({ origin: "ally", cause: "weapon" }),
      true,
    );
  });

  it("keeps a plain ally swing at two arguments", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, allyWeaponHit(10, "impact", "melee"));
    expect(t.hp).toBe(90);
    expect(onDamaged).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ origin: "ally" }),
    );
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
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: ENEMY_CRIT,
      }),
    );
    expect(player.hp).toBe(85); // 10 × 1.5
  });

  it("stays a plain hit when the roll misses or the kit cannot crit", () => {
    const player = playerTarget();
    rollOf(0.99);
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: ENEMY_CRIT,
      }),
    );
    expect(player.hp).toBe(90);
    rollOf(0);
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: { critChancePct: 0, critDamagePct: 50 },
      }),
    );
    expect(player.hp).toBe(80);
  });

  it("carries the kit's crit on a projectile-style hit", () => {
    const player = playerTarget();
    rollOf(0);
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "projectile", {
        attackerCrit: { critChancePct: 100, critDamagePct: 50 },
      }),
    );
    expect(player.hp).toBe(85);
  });

  it("tells the player-hit guard whether the hit crit", () => {
    const negatePlayerHit = vi.fn(() => false);
    setTalentHooks({ negatePlayerHit });
    const player = playerTarget();
    rollOf(0);
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: ENEMY_CRIT,
      }),
    );
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: { critChancePct: 0, critDamagePct: 50 },
      }),
    );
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
    applyDamage(
      t,
      enemyHit(7, "impact", "weapon", "melee", { attackerId: "e1" }),
    );
    expect(t.hp).toBe(20);
    expect(onDamaged).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith("impact");
  });
});

describe("sustain from proc damage", () => {
  afterEach(() => {
    clearSpellVampSink();
    clearLifeStealSink();
    setTalentHooks(null);
    vi.restoreAllMocks();
    applyPlayerTuning(BASE_TUNING);
  });

  function sinks() {
    const spellVamp = vi.fn();
    const lifeSteal = vi.fn();
    setSpellVampSink({ ratePct: () => 100, heal: spellVamp });
    setLifeStealSink({ healHit: lifeSteal });
    return { spellVamp, lifeSteal };
  }

  it("pays spell vamp for a proc whose damage is not physical", () => {
    const { spellVamp, lifeSteal } = sinks();
    applyDamage(makeTarget(100), playerProcHit(10, "fire", "dot"));
    expect(spellVamp).toHaveBeenCalledWith(10);
    expect(lifeSteal).not.toHaveBeenCalled();
  });

  it("pays lifesteal for a physical proc", () => {
    const { spellVamp, lifeSteal } = sinks();
    applyDamage(makeTarget(100), playerProcHit(10, "impact", "dot"));
    expect(lifeSteal).toHaveBeenCalledWith(10);
    expect(spellVamp).not.toHaveBeenCalled();
  });

  it("pays lifesteal for thorns and neither for structure damage", () => {
    const { spellVamp, lifeSteal } = sinks();
    applyDamage(makeTarget(100), playerThornsHit(10, "impact"));
    expect(lifeSteal).toHaveBeenCalledWith(10);
    expect(spellVamp).not.toHaveBeenCalled();
    lifeSteal.mockClear();
    applyDamage(makeTarget(100), structureHit(10, "impact", "instant"));
    expect(spellVamp).not.toHaveBeenCalled();
    expect(lifeSteal).not.toHaveBeenCalled();
  });
});

describe("player hit guard sink", () => {
  afterEach(() => {
    setPlayerHitGuardSink(null);
    setPlayerHitResolver(null);
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  function player(hp = 30): Damageable {
    return { ...makeTarget(hp), team: "player" };
  }

  it("reports a hit's HP before and after mitigation", () => {
    const mitigated = vi.fn();
    const dodged = vi.fn();
    setPlayerHitGuardSink({ dodged, mitigated });
    setPlayerHitResolver((dealt) => ({ damage: dealt - 4, blocked: false }));
    applyDamage(player(), enemyHit(10, "impact", "weapon", "melee"));
    expect(mitigated).toHaveBeenCalledWith(10, 6);
    expect(dodged).not.toHaveBeenCalled();
  });

  it("reports a talent dodge and leaves the hero untouched", () => {
    const mitigated = vi.fn();
    const dodged = vi.fn();
    setPlayerHitGuardSink({ dodged, mitigated });
    setTalentHooks({ dodgePlayerHit: () => true });
    const t = player();
    applyDamage(t, enemyHit(10, "impact", "weapon", "melee"));
    expect(dodged).toHaveBeenCalledOnce();
    expect(mitigated).not.toHaveBeenCalled();
    expect(t.hp).toBe(30);
  });
});
