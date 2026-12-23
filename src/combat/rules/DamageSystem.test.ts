import { afterEach, describe, expect, it, vi } from "vitest";
import { applyPlayerTuning, basePlayerTuning } from "../../config/player";
import {
  allyWeaponHit,
  applyDamage,
  applyKitDamage,
  enemyHit,
  playerProcHit,
  playerSpellHit,
  playerThornsHit,
  playerWeaponHit,
  setDamageDealtModifier,
  setDamageSplitResolver,
  setPlayerHitGuardSink,
  setPlayerHitResolver,
  structureHit,
  worldHit,
  type Damageable,
  type DamageHit,
} from "./DamageSystem";
import { setPlayerDamagedEnemySink } from "./allyAggro";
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

  it("reports no double crit when a rerolled crit lands", () => {
    setCrit(50);
    setTalentHooks({ critRerollPct: () => 100, doubleCritBonusPct: () => 30 });
    // Oddsmaker's two rolls both miss, then Loaded Dice takes a third roll.
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.9)
      .mockReturnValueOnce(0.9)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.2);
    const target = makeTarget(100);
    applyDamage(target, playerWeaponHit(10, "impact", "melee"));
    // ×1.5 for the crit, with no Oddsmaker double-crit share.
    expect(target.hp).toBe(85);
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

describe("target mitigation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("leaves a hit on the player to the player's own resolver", () => {
    // The target-side armour pass skips the player: its own resolver owns it.
    const player: Damageable = {
      ...makeTarget(50),
      team: "player",
      flatDamageTaken: 5,
    };
    applyDamage(player, enemyHit(10, "impact", "weapon", "melee"));
    expect(player.hp).toBe(40);
  });

  it("applies a flat reduction when the target has no damage-taken multiplier", () => {
    rollOf(0.99); // no crit
    const target: Damageable = { ...makeTarget(30), flatDamageTaken: 4 };
    applyDamage(target, playerWeaponHit(10, "impact", "melee"));
    expect(target.hp).toBe(24); // 10 − 4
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

  it("treats a roll exactly at the kit's crit chance as a miss", () => {
    const player = playerTarget();
    rollOf(0.5); // 50 >= 50: the boundary is a miss
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", {
        attackerId: "e1",
        attackerCrit: { critChancePct: 50, critDamagePct: 50 },
      }),
    );
    expect(player.hp).toBe(90);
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

describe("hits on the player that talents stop", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  function player(hp = 100): Damageable {
    return { ...makeTarget(hp), team: "player" };
  }

  it("ignores the hit Nine Lives absorbs", () => {
    setTalentHooks({ nineLivesAbsorb: () => true });
    const t = player();
    applyDamage(t, enemyHit(10, "impact", "weapon", "melee"));
    expect(t.hp).toBe(100);
  });

  it("ignores the hit Snake Eyes negates", () => {
    setTalentHooks({ negatePlayerHit: () => true });
    const t = player();
    applyDamage(t, enemyHit(10, "impact", "weapon", "melee"));
    expect(t.hp).toBe(100);
  });

  it("saves a hit that is exactly lethal when Nine Lives is armed", () => {
    setTalentHooks({ nineLivesSave: () => true });
    const t = player(10);
    applyDamage(t, enemyHit(10, "impact", "weapon", "melee"));
    expect(t.hp).toBe(1);
    expect(t.alive).toBe(true);
  });
});

describe("melee damage bonus", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("scales a player melee swing, never a hit taken or an ally's swing", () => {
    setTalentHooks({ meleeDamageMult: () => 2 });
    rollOf(0.99); // no crit, so the bonus is the only multiplier
    const swing = makeTarget(100);
    applyDamage(swing, playerWeaponHit(10, "impact", "melee"));
    expect(swing.hp).toBe(80);
    // The bonus is the player's: an ally's finished swing keeps its number.
    const ally = makeTarget(100);
    applyDamage(ally, allyWeaponHit(10, "impact", "melee"));
    expect(ally.hp).toBe(90);
    const taken: Damageable = { ...makeTarget(100), team: "player" };
    applyDamage(taken, enemyHit(10, "impact", "weapon", "melee"));
    expect(taken.hp).toBe(90);
  });
});

describe("periodic deliveries and the wraith", () => {
  afterEach(() => {
    setPlayerDamagedEnemySink(null);
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("retargets the wraith on a direct hit, not on a tick", () => {
    const retarget = vi.fn();
    setPlayerDamagedEnemySink(retarget);
    applyDamage(makeTarget(100), playerProcHit(10, "fire", "dot"));
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "channelAoeTick"));
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "lingerTick"));
    expect(retarget).not.toHaveBeenCalled();
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "instant"));
    expect(retarget).toHaveBeenCalledWith("t");
  });
});

describe("split hits", () => {
  afterEach(() => {
    setDamageSplitResolver(null);
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("keeps a gain one step deep, with no rider or spell report", () => {
    const onSpellHit = vi.fn();
    setTalentHooks({ frostShadowRiderPct: () => 50, onSpellHit });
    const gain: DamageHit = {
      amount: 10,
      type: "frost",
      cause: "spell",
      delivery: "instant",
      origin: "player",
      gain: true,
    };
    const target = makeTarget(100);
    applyDamage(target, gain);
    expect(target.hp).toBe(90);
    expect(onSpellHit).not.toHaveBeenCalled();
  });

  it("does not split a hit that is itself a gain", () => {
    const resolver = vi.fn(() => ({ converts: [], gains: [] }));
    setDamageSplitResolver(resolver);
    const gain: DamageHit = {
      amount: 10,
      type: "impact",
      cause: "weapon",
      delivery: "melee",
      origin: "player",
      gain: true,
    };
    applyDamage(makeTarget(100), gain);
    expect(resolver).not.toHaveBeenCalled();
  });

  it("applies brittle only to non-frost damage on enemies", () => {
    setTalentHooks({
      brittleDamageTakenMult: (id, type) =>
        id === "t" && type !== "frost" ? 1.1 : 1,
    });
    const t = makeTarget(100);
    applyDamage(t, playerSpellHit(10, "frost", "instant"));
    expect(t.hp).toBe(90);
    applyDamage(t, playerSpellHit(10, "fire", "instant"));
    expect(t.hp).toBe(79);
  });

  it("keeps a split's extra hit one step deep", () => {
    const onSpellHit = vi.fn();
    setTalentHooks({ onSpellHit });
    setDamageSplitResolver(() => ({
      converts: [{ type: "frost", pct: 50 }],
      gains: [],
    }));
    applyDamage(makeTarget(100), playerSpellHit(10, "impact", "instant"));
    // The physical spell reports once; its frost copy must not report again.
    expect(onSpellHit).toHaveBeenCalledTimes(1);
  });
});

describe("spell hit report", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("rolls spell-direct procs on a direct spell hit", () => {
    const onSpellDirectHitProcs = vi.fn();
    setTalentHooks({ onSpellDirectHitProcs });
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "instant"));
    expect(onSpellDirectHitProcs).toHaveBeenCalledWith("t");
  });

  it("reports a direct player spell, and nothing else", () => {
    const onSpellHit = vi.fn();
    setTalentHooks({ onSpellHit });
    rollOf(0.99);
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "instant"));
    expect(onSpellHit).toHaveBeenCalledTimes(1);
    onSpellHit.mockClear();
    // A killing blow, a tick, a linger tick and an enemy's spell light no burn.
    applyDamage(makeTarget(10), playerSpellHit(10, "fire", "instant"));
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "dot"));
    applyDamage(makeTarget(100), playerSpellHit(10, "fire", "lingerTick"));
    applyDamage(makeTarget(100), enemyHit(10, "fire", "spell", "instant"));
    expect(onSpellHit).not.toHaveBeenCalled();
  });
});

describe("gear and talent rows on the hit path", () => {
  afterEach(() => {
    setDamageDealtModifier(null);
    vi.restoreAllMocks();
    setTalentHooks(null);
    applyPlayerTuning(BASE_TUNING);
  });

  it("does not send an ally's finished hit through the gear modifier", () => {
    const modifier = vi.fn(() => 0);
    setDamageDealtModifier(modifier);
    const target = makeTarget(100);
    applyDamage(target, allyWeaponHit(10, "impact", "melee"));
    expect(modifier).not.toHaveBeenCalled();
    expect(target.hp).toBe(90);
  });

  it("gives the Sharp Edge bonus only to a player weapon hit", () => {
    setTalentHooks({ weaponFlatDamage: () => 5 });
    const spell = makeTarget(100);
    applyDamage(spell, playerSpellHit(10, "impact", "instant"));
    expect(spell.hp).toBe(90);
    const taken: Damageable = { ...makeTarget(100), team: "player" };
    applyDamage(taken, enemyHit(10, "impact", "weapon", "melee"));
    expect(taken.hp).toBe(90);
    const swing = makeTarget(100);
    applyDamage(swing, playerWeaponHit(10, "impact", "melee"));
    expect(swing.hp).toBe(85);
  });

  it("reports a non-crit for a normal hit that could have crit", () => {
    const onPlayerNonCrit = vi.fn();
    setTalentHooks({ onPlayerNonCrit });
    setCrit(50);
    rollOf(0.9);
    applyDamage(makeTarget(100), playerWeaponHit(10, "impact", "melee"));
    expect(onPlayerNonCrit).toHaveBeenCalledWith(
      "t",
      expect.objectContaining({ cause: "weapon" }),
    );
  });

  it("tags a kit hit with its firing enemy only when one is given", () => {
    const hits: DamageHit[] = [];
    const target: Damageable = {
      ...makeTarget(100),
      team: "player",
      onDamaged: (_dealt, hit) => {
        hits.push(hit);
      },
    };
    applyKitDamage(target, 5, "impact", undefined, "e7");
    applyKitDamage(target, 5, "impact", undefined);
    expect(hits[0]?.sourceEnemyId).toBe("e7");
    expect(hits[1]).not.toHaveProperty("sourceEnemyId");
  });
});
