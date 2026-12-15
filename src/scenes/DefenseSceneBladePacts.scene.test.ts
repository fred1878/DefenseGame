import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  applyDamage,
  playerSpellHit,
  playerWeaponHit,
  type DamageHit,
} from "../combat/rules/DamageSystem";
import { playerTuning } from "../config/player";
import * as rng from "../core/rng";
import { talentCritDamageBonusPct } from "../combat/rules/talentHooks";
import type { SaveGear } from "../gear/gearTypes";
import { gearPhysicalDamagePct, gearSpellPowerPct } from "../gear/gearRuntime";
import { getTalentCatalog } from "../talents/talentCatalog";
import {
  meleeHastePct,
  setTalentAbilities,
  talentCombatAbilities,
} from "../talents/talentCombat";
import { learnTalent } from "../talents/talentLearning";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../talents/talentAbilities";
import { pactRank } from "../talents/talentRanks";
import type { SaveTalents } from "../talents/talentTypes";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";

/**
 * The Blade pacts in a live night (Gambler's Edge, Second Cut, Fury of Flames).
 * The save carries a legal build that reaches rank 3 in all three pacts and a
 * loadout with spell power and physical damage, so the riders have a bonus to
 * pay; every check below runs against the real scene, real enemies and the
 * real damage pipeline, not a fixture.
 */
describe("Blade pacts in a live night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const h = () => boot.h;
  /** One seed for the boot and for every test, so a rerun replays the night. */
  const RUN_SEED = 23;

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
  const spawnTank = (dx: number, dy: number, hp = 400_000) => {
    const p = defense.run.player.sprite;
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(p.x + dx, p.y + dy, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("spawn failed");
    return enemy;
  };

  /** Put an enemy back at `dx, dy` from the player (knockback and pathing move it). */
  const pin = (
    enemy: { sprite: { x: number; y: number } },
    dx: number,
    dy: number,
  ) => {
    const p = defense.run.player.sprite;
    enemy.sprite.x = p.x + dx;
    enemy.sprite.y = p.y + dy;
  };

  const burning = (id: string) => defense.run.enemySpellStatus.isBurning(id);

  /**
   * Pin the gameplay roll between the bare weapon crit chance and the 4%
   * Gambler's Edge buys, so a hit crits only once the pact is armed and every
   * jittered damage roll lands on the same number: two hits compare exactly.
   */
  const pinRolls = () => {
    // Combat rolls use gameplayRandom(); do not mock Math.random here — Phaser
    // Text UUIDs also draw from Math.random and a constant mock collides texture
    // keys when damage numbers spawn a second pooled Text.
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(
      (playerTuning().critChancePct + 2) / 100,
    );
  };

  /** The hero's walk speed in world units a frame, from a real stick push. */
  const walkSpeed = () => {
    e2e.setStick(1, 0);
    h().step(3);
    const dx = defense.run.player.sprite.body?.velocity.x ?? 0;
    e2e.setStick(0, 0);
    return Math.abs(dx);
  };

  /** Every hit an enemy takes, in order (wrapping whatever hook it had). */
  const captureHits = (enemy: {
    damageable: DefenseScene["run"]["player"]["damageable"];
  }) => {
    const out: Array<{ amount: number; hit: DamageHit; crit: boolean }> = [];
    const announce = enemy.damageable.onDamaged;
    enemy.damageable.onDamaged = (
      amount: number,
      hit: DamageHit,
      crit?: boolean,
    ) => {
      out.push({ amount, hit, crit: crit ?? false });
      announce?.(amount, hit, crit ?? false);
    };
    return out;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(RUN_SEED);
    boot = await bootToTown({
      save: (s) => ({ ...s, gold: 400, gear: GEAR, talents: pactBuild() }),
    });
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  // `restoreAllMocks` drops the seeded `Math.random`; re-seed both before each
  // test. Damage-number canvas textures are cleared in `afterEach` so a fresh
  // `Math.random` stream cannot collide with keys left from the prior case.
  beforeEach(() => {
    seedMathRandom(RUN_SEED);
    rng.seedGameplay(RUN_SEED);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setTalentAbilities(emptyAbilities());
    defense.damageNumbersResetForTests();
    h().step(1);
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a legal build arms all three rewritten pacts for the night", () => {
    const catalog = getTalentCatalog();
    const build = defense.run.save.talents;
    for (const id of ["gamblers_edge", "second_cut", "skirmisher"]) {
      const pact = catalog.pacts.find((p) => p.id === id);
      if (!pact) throw new Error(`no pact ${id}`);
      expect(pactRank(catalog, build, pact)).toBe(3);
    }
    // Ranks stack, so a rank-3 pact keeps every earlier rank's effect.
    const armed = talentCombatAbilities();
    expect(armed.meleeCritChancePct).toBe(4);
    expect(armed.critDamageOnMeleeKill).toEqual({
      pctPerStack: 15,
      maxStacks: 2,
      ms: 6000,
    });
    expect(armed.meleeCritBleed).toEqual({ pct: 50, ms: 3000 });
    expect(armed.meleeHaste).toEqual({
      attackSpeedPct: 3,
      moveSpeedPct: 6,
      ms: 1000,
    });
    expect(armed.meleeDamageVsControlPct).toBe(10);
    expect(armed.meleeCooldownRefund).toEqual({ ms: 300 });
    expect(armed.meleeDamageVsBurningPct).toBe(10);
    expect(armed.spellDamageInMeleeRangePct).toBe(25);
    expect(armed.meleeElementalRider).toBe(true);
    expect(armed.spellPhysicalRider).toEqual({ rangeWu: 120 });
  });

  it("a melee crit's bleed ticks beside a live burn", () => {
    quietField();
    install({
      meleeCritBleed: { pct: 50, ms: 3000 },
      meleeDamageVsBurningPct: 10,
    });
    const enemy = spawnTank(40, 0);
    h().step(2);
    // A real Fire Bolt leaves a fire DoT burning on the elemental channel.
    defense.onSpellCastRequest("fire_bolt");
    h().step(50);
    expect(burning(enemy.id)).toBe(true);
    const hits = captureHits(enemy);
    const bleed = vi.spyOn(defense.run.enemySpellStatus, "applyBleed");

    // Swing for real until a crit lands (the weapon crits about one hit in ten).
    for (
      let attempt = 0;
      attempt < 60 && bleed.mock.calls.length === 0;
      attempt++
    ) {
      if (!burning(enemy.id)) {
        defense.onSpellCastRequest("fire_bolt");
        h().step(40);
      }
      pin(enemy, 40, 0);
      e2e.tapMelee();
      h().step(45);
    }
    expect(bleed).toHaveBeenCalledTimes(1);
    expect(bleed.mock.calls[0]?.[0]).toBe(enemy.id);
    expect(bleed.mock.calls[0]?.[2]).toBe(3000);

    // Cast a fresh burn (the spell carries it on its own DoT channel), then
    // watch both channels tick side by side.
    defense.onSpellCastRequest("fire_bolt");
    h().step(70);
    expect(burning(enemy.id)).toBe(true);
    const hpBefore = enemy.damageable.hp;
    const seenFrom = hits.length;
    h().step(45);
    const ticks = hits.slice(seenFrom);
    const burnTicks = ticks.filter(
      (t) => t.hit.delivery === "dot" && t.hit.type === "fire",
    );
    const bleedTicks = ticks.filter(
      (t) =>
        t.hit.delivery === "dot" &&
        t.hit.type === "slashing" &&
        t.hit.cause === "talent",
    );
    expect(burnTicks.length).toBeGreaterThan(0);
    expect(bleedTicks.length).toBeGreaterThan(0);
    // The bleed never took the burn's channel: Fury of Flames rank 1 stays live.
    expect(burning(enemy.id)).toBe(true);
    expect(enemy.damageable.hp).toBeLessThan(hpBefore);
  });

  it("one real swing that catches three enemies refunds Second Cut once", () => {
    quietField();
    install({ meleeCooldownRefund: { ms: 300 } });
    const caster = defense.run.spellCaster;
    const slots = defense.run.save.spellBar.slots;
    for (let i = 0; i < slots.length; i++) slots[i] = "";
    slots[0] = "lightning_shield";
    slots[1] = "fire_nova";
    caster.resetCooldowns();
    // A real cast puts Lightning Shield on its 12 s cooldown; Fire Nova is
    // still ready and must not hold the refund back. (Heal used to be the
    // long-cooldown spell here, but its cooldown now equals its 1 s channel.)
    defense.onSpellCastRequest("lightning_shield");
    h().step(2);
    const armed = caster.getCooldownRemaining("lightning_shield");
    expect(armed).toBeGreaterThan(5000);
    h().step(68);
    const before = caster.getCooldownRemaining("lightning_shield");
    expect(before).toBeGreaterThan(armed - 2000);
    expect(caster.getCooldownRemaining("fire_nova")).toBe(0);
    const refunds = vi.spyOn(caster, "reduceCooldowns");
    const north = spawnTank(60, 34);
    const east = spawnTank(60, 0);
    const south = spawnTank(60, -34);
    h().step(1);
    const startedAt = h().now;
    e2e.tapMelee();
    h().step(45);
    const elapsed = h().now - startedAt;
    const after = caster.getCooldownRemaining("lightning_shield");
    for (const enemy of [north, east, south]) {
      expect(enemy.damageable.hp).toBeLessThan(400_000);
    }
    // The arc took 0.3 s off once for the whole swing, not once per body.
    expect(refunds.mock.calls).toEqual([[300]]);
    expect(Math.abs(before - after - (300 + elapsed))).toBeLessThan(25);

    // Every landing swing pays, whatever else is ready.
    const beforeIdle = caster.getCooldownRemaining("lightning_shield");
    const calls = refunds.mock.calls.length;
    for (const [enemy, dy] of [
      [north, 34],
      [east, 0],
      [south, -34],
    ] as const) {
      pin(enemy, 60, dy);
    }
    h().step(1);
    const recalledAt = h().now;
    e2e.tapMelee();
    h().step(45);
    const again = h().now - recalledAt;
    const afterIdle = caster.getCooldownRemaining("lightning_shield");
    expect(refunds.mock.calls.length).toBe(calls + 1);
    expect(Math.abs(beforeIdle - afterIdle - (300 + again))).toBeLessThan(25);

    // A partial reset, never a negative cooldown: a spell with less than the
    // refund left simply goes ready, and its next cast arms its own full time.
    caster.resetCooldowns();
    defense.onSpellCastRequest("lightning_shield");
    h().step(70);
    caster.tickCooldowns(caster.getCooldownRemaining("lightning_shield") - 150);
    expect(caster.getCooldownRemaining("lightning_shield")).toBeCloseTo(150, 0);
    for (const [enemy, dy] of [
      [north, 34],
      [east, 0],
      [south, -34],
    ] as const) {
      pin(enemy, 60, dy);
    }
    h().step(1);
    e2e.tapMelee();
    h().step(45);
    expect(caster.getCooldownRemaining("lightning_shield")).toBe(0);
    defense.onSpellCastRequest("lightning_shield");
    h().step(3);
    expect(caster.getCooldownRemaining("lightning_shield")).toBeGreaterThan(
      armed - 500,
    );
    // Let that cast finish, so the next test starts with the hero idle.
    h().step(80);
  });

  it("Second Cut's haste window and control damage pay on live swings", () => {
    quietField();
    install({
      meleeHaste: { attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
      meleeDamageVsControlPct: 10,
    });
    pinRolls();
    const enemy = spawnTank(40, 0);
    h().step(2);

    // Before any hit: no window, and the walk speed it multiplies.
    const calmRecovery = playerTuning().meleeRecoveryMs;
    expect(meleeHastePct()).toEqual({ attackSpeedPct: 0, moveSpeedPct: 0 });
    const calmWalk = walkSpeed();
    expect(calmWalk).toBeGreaterThan(0);
    h().step(2);

    // A real swing opens the 1 s window as it lands.
    const hits = captureHits(enemy);
    pin(enemy, 40, 0);
    e2e.tapMelee();
    h().step(45);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.crit)).toBe(false);
    expect(meleeHastePct()).toEqual({ attackSpeedPct: 3, moveSpeedPct: 6 });
    // Attack speed is not cosmetic: the real swing phases shorten while the
    // window is open. Three points on top of the gear's own attack speed drop
    // each phase by 3/(100 + total) of its length, not a flat 3%.
    const hastedRecovery = playerTuning().meleeRecoveryMs;
    expect(hastedRecovery).toBeLessThan(calmRecovery);
    expect(1 - hastedRecovery / calmRecovery).toBeGreaterThan(0.015);
    expect(1 - hastedRecovery / calmRecovery).toBeLessThan(0.0305);
    // Move speed is the multiplier the frame tick puts on the walk.
    const hastedWalk = walkSpeed();
    expect(hastedWalk / calmWalk).toBeCloseTo(1.06, 3);

    // The window shuts on its own after its second.
    h().step(40);
    expect(meleeHastePct()).toEqual({ attackSpeedPct: 0, moveSpeedPct: 0 });

    // A rooted enemy takes the control damage on the same swing.
    const free = Math.min(...hits.map((h) => h.amount));
    hits.length = 0;
    defense.run.enemySpellStatus.applyRoot(enemy.id, 8000);
    pin(enemy, 40, 0);
    h().step(1);
    e2e.tapMelee();
    h().step(45);
    const controlled = Math.min(...hits.map((h) => h.amount));
    expect(controlled / free).toBeCloseTo(1.1, 2);
  });

  it("Gambler's Edge's crit chance and kill stacks show on live hits", () => {
    quietField();
    install({});
    pinRolls();
    const tank = spawnTank(40, 0);
    h().step(2);
    const hits = captureHits(tank);

    // The pinned roll sits under the bare weapon crit chance.
    pin(tank, 40, 0);
    e2e.tapMelee();
    h().step(45);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => !h.crit)).toBe(true);
    const plain = Math.min(...hits.map((h) => h.amount));

    // Gambler's Edge buys 4% more, and the same swing now crits.
    const critMul = 1 + playerTuning().critDamagePct / 100;
    install({
      meleeCritChancePct: 4,
      critDamageOnMeleeKill: { pctPerStack: 15, maxStacks: 2, ms: 6000 },
    });
    const critRatio = () => {
      hits.length = 0;
      pin(tank, 40, 0);
      h().step(1);
      e2e.tapMelee();
      h().step(45);
      expect(hits.every((h) => h.crit)).toBe(true);
      return Math.min(...hits.map((h) => h.amount)) / plain;
    };
    expect(critRatio()).toBeCloseTo(critMul, 2);

    // Each melee kill banks a stack the crit it lands then pays.
    const meleeKill = () => {
      pin(tank, 300, 0);
      const victim = spawnTank(40, 0, 30);
      h().step(1);
      e2e.tapMelee();
      h().step(45);
      expect(victim.damageable.alive).toBe(false);
    };
    meleeKill();
    expect(talentCritDamageBonusPct()).toBe(15);
    expect(critRatio()).toBeCloseTo(critMul + 0.15, 2);
    meleeKill();
    expect(talentCritDamageBonusPct()).toBe(30);
    expect(critRatio()).toBeCloseTo(critMul + 0.3, 2);
    // A third kill is past the two-stack cap.
    meleeKill();
    expect(talentCritDamageBonusPct()).toBe(30);

    // Six seconds after the last kill the stacks lapse and the crit shrinks.
    h().step(400);
    expect(talentCritDamageBonusPct()).toBe(0);
    expect(critRatio()).toBeCloseTo(critMul, 2);
  });

  it("Fury of Flames pays both riders on live enemies", () => {
    quietField();
    install({
      meleeDamageVsBurningPct: 10,
      spellDamageInMeleeRangePct: 25,
      meleeElementalRider: true,
      spellPhysicalRider: { rangeWu: 30 },
    });
    const near = spawnTank(40, 0);
    h().step(2);
    defense.onSpellCastRequest("fire_bolt");
    h().step(50);
    expect(burning(near.id)).toBe(true);
    const far = spawnTank(300, 0);
    h().step(1);
    pin(near, 40, 0);
    pin(far, 300, 0);
    h().step(1);

    const spellPower = gearSpellPowerPct();
    const physical = gearPhysicalDamagePct();
    expect(spellPower).toBeGreaterThan(0);
    expect(physical).toBeGreaterThan(0);
    const nearHits = captureHits(near);
    const farHits = captureHits(far);
    const melee = (target: typeof near) =>
      applyDamage(target.damageable, playerWeaponHit(100, "slashing", "melee"));
    const spell = (target: typeof near) =>
      applyDamage(target.damageable, playerSpellHit(100, "fire", "blast"));

    // Rank 3: every melee hit carries an extra hit in a random element, worth
    // the build's spell power bonus.
    melee(near);
    const carried = nearHits.slice(0);
    const weaponHit = carried.find((hit) => hit.hit.cause === "weapon");
    const riders = carried.filter((hit) => hit.hit.cause === "talent");
    if (!weaponHit) throw new Error("no weapon hit");
    expect(riders).toHaveLength(1);
    expect(["fire", "lightning", "shadow"]).toContain(riders[0]!.hit.type);
    // The rider's own payload is the share of the hit it rode (crit included).
    expect(riders[0]!.hit.amount).toBeCloseTo(
      (weaponHit.amount * spellPower) / 100,
      5,
    );

    // Rank 1: melee pays 10% more on an enemy that is burning. A crit can
    // double either hit, so compare the smallest (never-crit) values.
    for (let i = 0; i < 12; i++) {
      melee(near);
      melee(far);
    }
    const minOf = (hits: typeof nearHits, cause: string) =>
      Math.min(
        ...hits
          .filter((hit) => hit.hit.cause === cause)
          .map((hit) => hit.amount),
      );
    const minWeapon = (hits: typeof nearHits) => minOf(hits, "weapon");
    expect(minWeapon(nearHits) / minWeapon(farHits)).toBeCloseTo(1.1, 2);
    expect(minOf(farHits, "talent")).toBeGreaterThan(0);

    // Rank 2 + rank 3: a spell on a target inside melee reach plus its 30 WU
    // pays 25% more and adds a slashing hit worth the physical damage bonus.
    const nearFrom = nearHits.length;
    const farFrom = farHits.length;
    for (let i = 0; i < 12; i++) {
      spell(near);
      spell(far);
    }
    const nearSpells = nearHits
      .slice(nearFrom)
      .filter((hit) => hit.hit.cause === "spell");
    const farSpells = farHits
      .slice(farFrom)
      .filter((hit) => hit.hit.cause === "spell");
    const minSpell = (hits: typeof nearSpells) =>
      Math.min(...hits.map((hit) => hit.amount));
    expect(minSpell(nearSpells) / minSpell(farSpells)).toBeCloseTo(1.25, 2);
    const slashing = nearHits
      .slice(nearFrom)
      .filter(
        (hit) => hit.hit.cause === "talent" && hit.hit.type === "slashing",
      );
    expect(slashing).toHaveLength(12);
    for (const [i, rider] of slashing.entries()) {
      expect(rider.hit.amount).toBeCloseTo(
        (nearSpells[i]!.amount * physical) / 100,
        5,
      );
    }
    expect(
      farHits.slice(farFrom).filter((hit) => hit.hit.cause === "talent"),
    ).toHaveLength(0);
  });
});

/** Gear the riders can pay from: a slashing sword, two rings and a relic. */
const GEAR: SaveGear = {
  items: [
    {
      uid: 1,
      baseId: "rusty_sword",
      rarity: "common",
      itemLevel: 6,
      affixes: [],
    },
    {
      uid: 2,
      baseId: "silver_ring",
      rarity: "common",
      itemLevel: 6,
      affixes: [],
    },
    {
      uid: 3,
      baseId: "gold_ring",
      rarity: "common",
      itemLevel: 9,
      affixes: [],
    },
    {
      uid: 4,
      baseId: "war_relic",
      rarity: "common",
      itemLevel: 14,
      affixes: [],
    },
  ],
  equipped: { meleeWeapon: 1, ring1: 2, ring2: 3, trinket1: 4 },
  nextUid: 5,
};

/**
 * A legal spend that reaches 12 vigils (pact rank 3) in each of the trees the
 * three pacts pair: blade, kairos, wager and destruction.
 */
function pactBuild(): SaveTalents {
  const catalog = getTalentCatalog();
  const trees = ["blade", "kairos", "wager", "destruction"];
  let talents: SaveTalents = { ranks: {}, earned: 400 };
  const vigils = (treeId: string) => {
    const tree = catalog.trees.find((t) => t.id === treeId);
    return (tree?.nodes ?? []).reduce(
      (n, node) => n + (talents.ranks[node.id] ?? 0),
      0,
    );
  };
  for (let pass = 0; pass < 40; pass++) {
    let learned = false;
    for (const treeId of trees) {
      const tree = catalog.trees.find((t) => t.id === treeId);
      if (!tree) continue;
      for (const node of tree.nodes) {
        if (vigils(treeId) >= 12) break;
        const next = learnTalent(catalog, talents, node.id);
        if (next !== talents) {
          talents = next;
          learned = true;
        }
      }
    }
    if (!learned) break;
  }
  return talents;
}
