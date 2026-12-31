import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import {
  applyDamage,
  playerSpellHit,
  playerWeaponHit,
  worldHit,
} from "../combat/rules/DamageSystem";
import {
  noteTalentCrit,
  noteTalentHitIgnored,
  talentIgnoreEnemyCrit,
} from "../combat/rules/talentHooks";
import { applyWeaponHitEffects } from "../gear/gearProcs";
import {
  emptyRuntime,
  gearRuntime,
  replaceGearRuntime,
} from "../gear/gearRuntimeState";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../talents/talentAbilities";
import {
  drainTalentHudEvents,
  noteTalentPlayerHitTaken,
  noteTalentSpellCast,
  setTalentAbilities,
} from "../talents/talentCombat";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";
import { worldUnit } from "../config/worldScale";

/**
 * Scene-side talent behaviours (Destruction and Kairos): the hooks the talent
 * runtime calls back into, and the per-frame timers the scene runs.
 */
describe("DefenseScene talent behaviours (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const h = () => boot.h;

  const install = (patch: Partial<TalentAbilities>) =>
    setTalentAbilities({ ...emptyAbilities(), ...patch });

  /** God mode, a wall that holds, no auto swings, and an empty field. */
  const quietField = () => {
    defense.registry.set("e2eGodMode", true);
    const d = defense.run.player.damageable;
    d.hp = d.maxHp;
    defense.run.wallHp = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
    e2e.killAllEnemies();
    h().step(2);
  };

  /** Tanky grunt `dx, dy` from the player; returns its live enemy record. */
  const spawnTank = (dx: number, dy: number, hp = 100_000) => {
    const p = defense.run.player.sprite;
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(p.x + dx, p.y + dy, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("spawn failed");
    return enemy;
  };

  const stunned = (id: string) => defense.run.enemySpellStatus.isStunned(id);

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setTalentAbilities(emptyAbilities());
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a spell crit drops a powder keg that blows after its fuse", () => {
    quietField();
    install({ powderKeg: { damage: 500, fuseMs: 150, radiusWu: 80 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const hp0 = enemy.damageable.hp;
    noteTalentCrit(enemy.id, "weapon");
    h().step(2);
    expect(enemy.damageable.hp).toBe(hp0);
    noteTalentCrit(enemy.id, "spell");
    // An id that isn't on the field leaves no keg.
    noteTalentCrit("nobody", "spell");
    h().step(2);
    expect(enemy.damageable.hp).toBe(hp0);
    h().step(30);
    expect(enemy.damageable.hp).toBeLessThan(hp0);
  });

  it("a keg without the talent does nothing", () => {
    quietField();
    const enemy = spawnTank(60, 0);
    h().step(1);
    const hp0 = enemy.damageable.hp;
    // Hooks still installed, but no powder keg learned.
    install({ powderKeg: null });
    noteTalentCrit(enemy.id, "weapon");
    h().step(30);
    expect(enemy.damageable.hp).toBe(hp0);
  });

  it("a spell crit ignites the target and keeps it burning until it dies", () => {
    quietField();
    install({ spellCritBurn: { pctPerSec: 200 } });
    const enemy = spawnTank(80, 0);
    h().step(1);
    const hp0 = enemy.damageable.hp;
    noteTalentCrit("nobody", "spell", 10, 50, 100);
    noteTalentCrit(enemy.id, "spell", 10, 50, 100);
    h().step(60);
    expect(enemy.damageable.hp).toBeLessThan(hp0);
    // The burn has no timer: it is still running well past any old window.
    expect(defense.run.enemySpellStatus.isBurning(enemy.id)).toBe(true);
    const hp1 = enemy.damageable.hp;
    h().step(300);
    expect(defense.run.enemySpellStatus.isBurning(enemy.id)).toBe(true);
    expect(enemy.damageable.hp).toBeLessThan(hp1);
  });

  it("an ignored hit is thrown back as magic damage and stuns the attacker", () => {
    quietField();
    install({ reflectIgnoredHit: { stunMs: 2000 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const hp0 = enemy.damageable.hp;
    const hits: Array<{ type: string; cause: string; delivery: string }> = [];
    const announce = enemy.damageable.onDamaged;
    enemy.damageable.onDamaged = (amount, hit, crit) => {
      hits.push(hit);
      announce?.(amount, hit, crit);
    };
    noteTalentHitIgnored(25, "nobody");
    noteTalentHitIgnored(25, enemy.id);
    expect(enemy.damageable.hp).toBeLessThan(hp0);
    expect(stunned(enemy.id)).toBe(true);
    // The return is the arcane reflect triple, not the incoming hit's type.
    expect(hits).toContainEqual(
      expect.objectContaining({
        type: "arcane",
        cause: "reflect",
        delivery: "instant",
      }),
    );
  });

  it("a reflected hit that kills the attacker doesn't stun a corpse", () => {
    quietField();
    install({ reflectIgnoredHit: { stunMs: 2000 } });
    const enemy = spawnTank(60, 0, 1);
    h().step(1);
    noteTalentHitIgnored(10_000, enemy.id);
    expect(enemy.damageable.alive).toBe(false);
    expect(stunned(enemy.id)).toBe(false);
    // A dead attacker can't be hit again.
    noteTalentHitIgnored(10, enemy.id);
  });

  it("Kairos' Due stuns the target and the line behind it only", () => {
    quietField();
    install({
      lineStun: { chancePct: 100, widthWu: 40, lengthWu: 200 },
    });
    const beforeRt = gearRuntime;
    const rt = emptyRuntime();
    rt.stats.procs = [
      {
        kind: "stun",
        chancePct: 100,
        ms: 3000,
        source: "node:long_second:0",
        hitScope: "weaponAndSpellDirect",
      },
    ];
    replaceGearRuntime(rt);
    const target = spawnTank(60, 0);
    const behind = spawnTank(120, 0);
    const beside = spawnTank(60, 200);
    const front = spawnTank(-80, 0);
    h().step(1);
    vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      applyWeaponHitEffects({
        enemyId: target.id,
        damage: 1,
        status: defense.run.enemySpellStatus,
        player: defense.run.player.damageable,
        rng: () => 0,
      });
      expect(stunned(target.id)).toBe(true);
      expect(stunned(behind.id)).toBe(true);
      expect(stunned(beside.id)).toBe(false);
      expect(stunned(front.id)).toBe(false);
    } finally {
      replaceGearRuntime(beforeRt);
    }
  });

  it("one swing that catches three enemies refunds Second Cut once", () => {
    quietField();
    install({ meleeCooldownRefund: { ms: 300 } });
    const north = spawnTank(60, 34);
    const east = spawnTank(60, 0);
    const south = spawnTank(60, -34);
    h().step(1);
    const caster = defense.run.spellCaster;
    const refunds = vi.spyOn(caster, "reduceCooldowns");
    e2e.tapMelee();
    h().step(90);
    // The arc caught all three bodies...
    for (const enemy of [north, east, south]) {
      expect(enemy.damageable.hp).toBeLessThan(100_000);
    }
    // ...and the swing took its 0.3 s off once, not once per body.
    expect(refunds.mock.calls).toEqual([[300]]);
  });

  it("Fury of Flames reads the burn and reach hooks on a live enemy", () => {
    quietField();
    install({
      spellCritBurn: { pctPerSec: 200 },
      meleeDamageVsBurningPct: 10,
      spellDamageInMeleeRangePct: 25,
      spellPhysicalRider: { rangeWu: 30 },
      meleeCritBleed: { pct: 50, ms: 3000 },
    });
    const enemy = spawnTank(40, 0);
    h().step(1);
    const bleed = vi.spyOn(defense.run.enemySpellStatus, "applyBleed");
    // A spell crit leaves the enemy burning, which is what rank 1 pays on.
    noteTalentCrit(enemy.id, "spell", 10, 50, 100);
    const hp0 = enemy.damageable.hp;
    applyDamage(enemy.damageable, playerWeaponHit(100, "slashing", "melee"));
    expect(hp0 - enemy.damageable.hp).toBeGreaterThan(100);
    // Rank 2 pays on a spell landing inside melee reach plus its own 30 WU.
    const hp1 = enemy.damageable.hp;
    applyDamage(enemy.damageable, playerSpellHit(100, "fire", "blast"));
    expect(hp1 - enemy.damageable.hp).toBeGreaterThan(100);
    bleed.mockClear();
    // A melee crit bleeds on its own channel: half the hit over three seconds.
    noteTalentCrit(enemy.id, "weapon", 10, 50, 200, "melee");
    expect(bleed).toHaveBeenCalledTimes(1);
    expect(bleed.mock.calls[0]?.[0]).toBe(enemy.id);
    // 100 total over 3 s reaches the status map as a per-second rate.
    expect(bleed.mock.calls[0]?.[1]).toBeCloseTo(100 / 3);
    expect(bleed.mock.calls[0]?.[2]).toBe(3000);
  });

  it("Burning Effigy blasts nearby foes when a burning enemy dies to anything", () => {
    quietField();
    install({
      elementSpellBurn: {
        burnPct: 20,
        burnMs: 3000,
        explodePct: 50,
        radiusWu: 90,
      },
    });
    const victim = spawnTank(60, 0);
    const near = spawnTank(60, 50);
    const far = spawnTank(0, 600);
    h().step(1);
    // A real spell lights the burn and remembers the hit that lit it.
    applyDamage(victim.damageable, playerSpellHit(200, "fire", "blast"));
    expect(defense.run.enemySpellStatus.isBurning(victim.id)).toBe(true);
    const nearHp = near.damageable.hp;
    const farHp = far.damageable.hp;
    const circle = vi.spyOn(defense.add, "circle");
    // A hazard, not the player, lands the killing blow: the burn still blasts.
    applyDamage(victim.damageable, worldHit(999_999, "impact", "instant"));
    expect(victim.damageable.alive).toBe(false);
    // Half of the 200 hit, as shadow, on the foe inside the 90 WU blast.
    expect(nearHp - near.damageable.hp).toBeGreaterThan(90);
    expect(far.damageable.hp).toBe(farHp);
    // The procedural circle is drawn and fades out inside its 0.3 s window.
    const at = circle.mock.calls.findIndex((call) => call[3] === 0x8b4fd6);
    expect(at).toBeGreaterThanOrEqual(0);
    const blast = circle.mock.results[at]!.value as { active: boolean };
    expect(blast.active).toBe(true);
    h().step(40);
    expect(circle.mock.calls[at]?.[2]).toBeCloseTo(
      worldUnit(90, defense.registry),
    );
    h().step(40);
    expect(blast.active).toBe(false);
  });

  it("the coin's heads and Last Ember's low health cast their spells for free", () => {
    quietField();
    install({
      coin: { winChancePct: 100, payoutMs: 2000, penaltyMs: 2000 },
      coinHeadsFreeSpell: { spellId: "fire_nova" },
      lowHpFreeCasts: {
        hpPct: 25,
        spellId: "chain_lightning",
        casts: 3,
        intervalMs: 200,
      },
    });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const director = (
      defense as unknown as {
        spellDirector: { resolveSpellEffect: (def: { id: string }) => void };
      }
    ).spellDirector;
    const resolve = vi.spyOn(director, "resolveSpellEffect");
    const ids = () => resolve.mock.calls.map((call) => call[0].id);
    const caster = defense.run.spellCaster;

    // A heads flip casts Fire Nova without spending its cooldown.
    expect(caster.getCooldownRemaining("fire_nova")).toBe(0);
    noteTalentCrit(enemy.id, "spell", 10, 50, 100, "blast");
    expect(ids()).toEqual(["fire_nova"]);
    expect(caster.getCooldownRemaining("fire_nova")).toBe(0);

    // Below 25% HP, Last Ember casts Chain Lightning three times, 0.2 s apart,
    // once for the night.
    const player = defense.run.player.damageable;
    player.hp = player.maxHp * 0.2;
    h().step(2);
    h().step(30);
    expect(ids().filter((id) => id === "chain_lightning")).toHaveLength(3);
    expect(caster.getCooldownRemaining("chain_lightning")).toBe(0);
    h().step(40);
    expect(ids().filter((id) => id === "chain_lightning")).toHaveLength(3);
    player.hp = player.maxHp;
  });

  it("Stopped Clock stops nearby enemies on its timer", () => {
    quietField();
    const near = spawnTank(50, 0);
    const far = spawnTank(0, 600);
    h().step(1);
    install({ timeStop: { cooldownMs: 100, radiusWu: 120, stunMs: 5000 } });
    h().step(3);
    expect(stunned(near.id)).toBe(false);
    h().step(20);
    expect(stunned(near.id)).toBe(true);
    expect(stunned(far.id)).toBe(false);
  });

  it("Stutter clears every spell cooldown on its timer", () => {
    quietField();
    const reset = vi.spyOn(defense.run.spellCaster, "resetCooldowns");
    install({ cooldownReset: { cooldownMs: 100 } });
    h().step(3);
    expect(reset).not.toHaveBeenCalled();
    h().step(20);
    expect(reset).toHaveBeenCalled();
  });

  it("Echo Step leaves slowing ground while the player moves", () => {
    quietField();
    install({
      slowTrail: {
        dropMs: 50,
        lifeMs: 200,
        radiusWu: 60,
        slowPct: 30,
      },
    });
    const enemy = spawnTank(10, 0);
    h().step(1);
    const stick = vi
      .spyOn(defense.run.stick, "getDirection")
      .mockReturnValue({ x: 1, y: 0 } as never);
    let slowed = false;
    for (let i = 0; i < 20 && !slowed; i++) {
      h().step(1);
      slowed = defense.run.enemySpellStatus.isSlowed(enemy.id);
    }
    expect(slowed).toBe(true);
    // Standing still again: the dots expire on their own.
    stick.mockReturnValue({ x: 0, y: 0 } as never);
    h().step(30);
    install({});
    h().step(2);
  });

  it("drains every kind of talent HUD event", () => {
    quietField();
    const enemy = spawnTank(30, 0);
    h().step(1);

    // Bone Guard asks how many enemies stand in reach.
    expect(defense.talentEnemiesInRange(1000)).toBe(1);
    expect(defense.talentEnemiesInRange(1)).toBe(0);
    // A tap-to-use ability only fires while the player can act.
    defense.run.nightEnded = true;
    defense.useActiveAbility("rally");
    defense.run.nightEnded = false;
    defense.useActiveAbility("rally");

    install({
      thunderousRebuke: {
        hits: 1,
        weaponDamagePct: 10,
        maxHpPct: 1,
        knockbackWu: 0,
        radiusWu: 10,
      },
      nineLives: { hits: 2 },
      stillness: {
        rampMs: 1,
        maxSpellDamagePct: 10,
        lightningKnockbackPct: 0,
      },
      windHeals: [{ hpPct: 90, healPct: 5, ms: 100 }],
      critIgnore: { chancePct: 100 },
    });

    // A hit taken queues the rebuke shockwave.
    noteTalentPlayerHitTaken();
    // A lethal hit on an unarmed Nine Lives is saved.
    const player = defense.run.player.damageable;
    player.hp = player.maxHp * 0.4;
    applyDamage(player, worldHit(999_999, "impact", "instant"));
    expect(player.alive).toBe(true);
    // An enemy crit is turned aside.
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    expect(talentIgnoreEnemyCrit()).toBe(true);
    random.mockRestore();
    // Below the wind's threshold, the next upkeep fires it.
    h().step(2);
    // At a full Static Charge, the next spell cast surges.
    noteTalentSpellCast();
    h().step(1);

    // The scene played every queued event: nothing is left to drain.
    expect(drainTalentHudEvents()).toEqual([]);
    expect(enemy.damageable.alive).toBe(true);
    install({});
    h().step(2);
  });

  it("Stopped Clock freezes a shot already in the air", () => {
    quietField();
    const p = defense.run.player.sprite;
    defense.spawnEnemyAt(p.x + 240, p.y, undefined, "lobber", 100_000);
    // A short clock so the stop lands again while a lob is in flight.
    install({ timeStop: { cooldownMs: 50, radiusWu: 120, stunMs: 5000 } });
    let frozen = false;
    for (let i = 0; i < 600 && !frozen; i++) {
      h().step(1);
      frozen = defense.run.enemyProjectiles.some(
        (shot) => (shot.frozenUntilMs ?? 0) > 0,
      );
    }
    expect(frozen).toBe(true);
    install({});
    h().step(2);
  });
});
