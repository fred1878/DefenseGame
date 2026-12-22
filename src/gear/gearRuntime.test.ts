import { playerTuning } from "../config/player";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import {
  applyDamage,
  enemyHit,
  playerProcHit,
  playerReflectHit,
  playerThornsHit,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { basePlayerTuning } from "../config/player";
import { playerIncomingDamageMult } from "../combat/rules/shadowformRuntime";
import { setTalentHooks } from "../combat/rules/talentHooks";
import { normalizeItems } from "../core/data/normalizeItems";
import { gearFixture, gearFixtureRaw } from "../test/gearFixture";
import { getGearCatalog, setGearCatalog } from "./gearCatalog";
import { applySpellDirectHitProcs, applyWeaponHitEffects } from "./gearProcs";
import { configureRamps, noteRampEvent } from "./affixRamps";
import {
  applyGearLoadout,
  gearActiveAbilities,
  gearActiveCooldownRemaining,
  gearArmourReduction,
  gearDamageTakenMult,
  gearDamageTypeMult,
  gearDefenceStats,
  gearFlushDeferredHits,
  gearNotePlayerMotion,
  gearNoteEnemyKilled,
  gearNoteWeaponHit,
  gearPhysicalDamagePct,
  gearRangedProjectile,
  gearSetTalentArmourBonus,
  gearSetTalentAttackSpeedPct,
  gearSetWallProximity,
  gearSpellCooldownMul,
  gearSpellDamageMult,
  gearSpellEchoRoll,
  gearTick,
  gearUseActiveAbility,
  gearWallbondRangeWu,
  liveGearHudWindows,
  liveGearStackBuffs,
  gearWeaponDamageType,
  gearWeaponProcs,
  setGearEffectHost,
  setGearEnemyLookup,
  setGearPlayerLookup,
  setTalentStackBuffs,
  takeLifestealHeal,
} from "./gearRuntime";
import {
  emptyRuntime,
  gearRuntime,
  replaceGearRuntime,
} from "./gearRuntimeState";
import type { GearCatalog, ItemInstance, SaveGear } from "./gearTypes";
import { createEmptyGear } from "./saveGear";
import {
  gearMechanicBuffViews,
  gearStackBuffViews,
  gearStackBuffWarmIcons,
} from "../talents/talentCombat";
import { useTuning } from "../test/tuningFixture";

const catalog = gearFixture();

function gearOf(items: Omit<ItemInstance, "uid">[], slots: string[]): SaveGear {
  const withUid = items.map((it, i) => ({ ...it, uid: i + 1 }));
  return {
    items: withUid,
    equipped: Object.fromEntries(slots.map((s, i) => [s, i + 1])),
    nextUid: withUid.length + 1,
  };
}

const LOADOUT = gearOf(
  [
    {
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "flamebrand",
      affixes: [],
    },
    { baseId: "bow", rarity: "common", itemLevel: 2, affixes: [] },
    {
      baseId: "cap",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "of_mastery", value: 15, spell: "fire_bolt" }],
    },
    {
      baseId: "band",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "hot", value: 3 }],
    },
  ],
  ["meleeWeapon", "rangedWeapon", "helm", "ring1"],
);

function damageable(hp: number): Damageable {
  return { id: "player", hp, maxHp: 100, alive: true, team: "player" };
}

function enemyTarget(hp = 100): Damageable {
  return { id: "e1", hp, maxHp: hp, alive: true, team: "enemy" };
}

/** Fixture catalog plus one unique that carries mechanics and an active ability. */
const RALLY_CATALOG: GearCatalog = {
  ...catalog,
  uniques: {
    ...catalog.uniques,
    warden_rally: {
      id: "warden_rally",
      name: "Warden Rally",
      rarity: "legendary",
      baseId: "blade",
      itemLevel: 6,
      maxItemLevel: 11,
      price: 300,
      modifiers: [],
      procs: [],
      mechanics: [
        {
          kind: "flurry",
          weapon: "melee",
          perStackPct: 5,
          maxStacks: 3,
          durationMs: 4000,
        },
        { kind: "momentum", perStackPct: 3, maxStacks: 2, durationMs: 2000 },
        { kind: "wallbond", rangeWu: 120, damagePct: 20 },
        { kind: "spellEcho", chancePct: 50, powerPct: 30 },
      ],
      active: {
        id: "rally",
        name: "Rally",
        cooldownMs: 8000,
        effect: {
          kind: "rally",
          healPct: 25,
          attackSpeedPct: 20,
          durationMs: 3000,
        },
      },
      note: "Test only.",
    },
    ember_band: {
      id: "ember_band",
      name: "Ember Band",
      rarity: "legendary",
      baseId: "band",
      itemLevel: 6,
      maxItemLevel: 11,
      price: 300,
      modifiers: [],
      procs: [],
      mechanics: [],
      active: {
        id: "second_wind",
        name: "Second Wind",
        cooldownMs: 12000,
        effect: {
          kind: "rally",
          healPct: 10,
          attackSpeedPct: 10,
          durationMs: 2000,
        },
      },
      note: "Test only.",
    },
  },
};

const PAIR_GEAR = gearOf(
  [
    {
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "warden_rally",
      affixes: [],
    },
    {
      baseId: "band",
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "ember_band",
      affixes: [],
    },
  ],
  ["meleeWeapon", "ring1"],
);

const RALLY_GEAR = gearOf(
  [
    {
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "warden_rally",
      affixes: [],
    },
  ],
  ["meleeWeapon"],
);

/** One unique carrying the two scene-host reactions (stormchain + soulflare). */
const REACTION_CATALOG: GearCatalog = {
  ...catalog,
  uniques: {
    ...catalog.uniques,
    storm_pyre: {
      id: "storm_pyre",
      name: "Storm Pyre",
      rarity: "legendary",
      baseId: "blade",
      itemLevel: 6,
      maxItemLevel: 11,
      price: 300,
      modifiers: [],
      procs: [],
      mechanics: [
        {
          kind: "stormchain",
          everyHits: 2,
          damage: 9,
          jumps: 2,
          rangeWu: 120,
          damageType: "lightning",
        },
        {
          kind: "soulflare",
          damagePctMaxHp: 50,
          radiusWu: 100,
          damageType: "fire",
          cooldownMs: 1000,
        },
      ],
      active: null,
      note: "Test only.",
    },
  },
};

const REACTION_GEAR = gearOf(
  [
    {
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "storm_pyre",
      affixes: [],
    },
  ],
  ["meleeWeapon"],
);

// The DoT tick test below is written for 250 ms ticks, not the shipped value.
useTuning("gameplay", { combat: { dotTickMs: 250 } });

// The "while hurt" riders below use a 100 HP wearer at 40 HP: pin the pool, not the shipped value.
useTuning("player", { maxHp: 100 });

describe("gearRuntime", () => {
  afterEach(() => {
    applyGearLoadout(createEmptyGear(), catalog);
    setGearEffectHost(null);
  });

  it("is neutral with no gear", () => {
    applyGearLoadout(createEmptyGear(), catalog);
    expect(playerTuning()).toEqual(basePlayerTuning());
    expect(gearDamageTakenMult()).toBe(1);
    expect(gearSpellDamageMult()).toBe(1);
    expect(gearSpellCooldownMul("meteor")).toBe(1);
    expect(gearSpellCooldownMul("not_a_spell")).toBe(1);
    expect(gearWeaponProcs()).toEqual([]);
    expect(gearRangedProjectile()).toBeNull();
    expect(takeLifestealHeal(100)).toBe(0);
  });

  it("arcs a stormchain meter and detonates a kill through the scene host", () => {
    const damageEnemy = vi.fn();
    const showArc = vi.fn();
    const showDetonation = vi.fn();
    const enemiesNear = vi.fn(() => ["e1"]);
    applyGearLoadout(REACTION_GEAR, REACTION_CATALOG);
    const host = {
      playerPosition: () => ({ x: 10, y: 20 }),
      enemiesNear,
      damageEnemy,
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc,
      showAuraPulse: () => {},
      showDetonation,
    };
    setGearEffectHost(host);
    // First hit only fills the meter (every two hits arcs).
    gearNoteWeaponHit(0, "melee");
    expect(damageEnemy).not.toHaveBeenCalled();
    gearNoteWeaponHit(100, "melee");
    expect(enemiesNear).toHaveBeenLastCalledWith(10, 20, 120, 2);
    expect(damageEnemy).toHaveBeenCalledWith("e1", 9, "lightning");
    // The arc is drawn from the player through every enemy it hit.
    expect(showArc).toHaveBeenCalledWith({ x: 10, y: 20 }, ["e1"]);
    // A kill queues the soulflare blast and the shared flush lands it.
    damageEnemy.mockClear();
    gearNoteEnemyKilled(200, { id: "e9", x: 50, y: 60, maxHp: 80 });
    gearFlushDeferredHits();
    expect(enemiesNear).toHaveBeenLastCalledWith(
      50,
      60,
      100,
      Number.POSITIVE_INFINITY,
      "e9",
    );
    expect(damageEnemy).toHaveBeenCalledWith("e1", 40, "fire");
    expect(showDetonation).toHaveBeenCalledWith(50, 60, 100, "fire");

    // A chain with no player position must be dropped, not used as a point.
    applyGearLoadout(REACTION_GEAR, REACTION_CATALOG);
    setGearEffectHost({ ...host, playerPosition: () => null });
    damageEnemy.mockClear();
    expect(() => {
      gearNoteWeaponHit(300, "melee");
      gearNoteWeaponHit(400, "melee");
    }).not.toThrow();
    expect(damageEnemy).not.toHaveBeenCalled();
  });

  it("drops a splash when the scene host has no player position", () => {
    const raw = gearFixtureRaw();
    (raw.affixes as Record<string, unknown>).ember_splash = {
      label: "Ember Splash",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 5,
      effect: {
        split: "gain",
        from: "physical",
        to: "fire",
        scope: "weapon",
        splashPct: 50,
        radiusWu: 150,
      },
      tiers: [{ minItemLevel: 1, min: 20, max: 20 }],
    };
    const splitCatalog = normalizeItems(raw);
    applyGearLoadout(
      gearOf(
        [
          {
            baseId: "blade",
            rarity: "magic",
            itemLevel: 1,
            affixes: [{ id: "ember_splash", value: 20 }],
          },
        ],
        ["meleeWeapon"],
      ),
      splitCatalog,
    );
    const enemiesNear = vi.fn(() => ["e2"]);
    const damageEnemy = vi.fn();
    setGearEffectHost({
      playerPosition: () => null,
      enemiesNear,
      damageEnemy,
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
      showDetonation: () => {},
    });
    const enemy = enemyTarget(1000);
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99); // no crit
    try {
      // No origin means no centre for the splash: drop the copy, keep the hit.
      expect(() =>
        applyDamage(enemy, playerWeaponHit(100, "slashing", "melee")),
      ).not.toThrow();
    } finally {
      rnd.mockRestore();
    }
    // The physical hit and its 20% fire gain still land; only the splash drops.
    expect(enemy.hp).toBe(880);
    expect(enemiesNear).not.toHaveBeenCalled();
    expect(damageEnemy).not.toHaveBeenCalled();
  });

  it("draws no detonation for a blast that would deal no damage", () => {
    const zeroCatalog: GearCatalog = {
      ...REACTION_CATALOG,
      uniques: {
        ...REACTION_CATALOG.uniques,
        storm_pyre: {
          ...REACTION_CATALOG.uniques.storm_pyre!,
          mechanics: [
            {
              kind: "soulflare",
              damagePctMaxHp: 0,
              radiusWu: 100,
              damageType: "fire",
              cooldownMs: 1000,
            },
          ],
        },
      },
    };
    const showDetonation = vi.fn();
    const damageEnemy = vi.fn();
    applyGearLoadout(REACTION_GEAR, zeroCatalog);
    setGearEffectHost({
      playerPosition: () => ({ x: 0, y: 0 }),
      enemiesNear: () => ["e1"],
      damageEnemy,
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
      showDetonation,
    });
    gearNoteEnemyKilled(200, { id: "e9", x: 50, y: 60, maxHp: 80 });
    gearFlushDeferredHits();
    // A 0% blast deals 0: no ring is drawn and nothing is hit.
    expect(showDetonation).not.toHaveBeenCalled();
    expect(damageEnemy).not.toHaveBeenCalled();
  });

  it("adds the element and class bonus into one, applied once per hit", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [
        { stat: "elementDamagePct", element: "impact", value: 20 },
        { stat: "classDamagePct", class: "physical", value: 50 },
      ],
      procs: [],
    });
    expect(gearDamageTypeMult("impact", "weapon")).toBeCloseTo(1.7);
    // `classDamagePct` is weapon damage, so it does not lift a plain hit.
    expect(gearDamageTypeMult("impact", "spell")).toBeCloseTo(1.2);
    expect(gearDamageTypeMult("fire", "spell")).toBe(1);

    const target: Damageable = {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    };
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99); // no crit
    try {
      applyDamage(target, playerWeaponHit(10, "impact", "melee"));
    } finally {
      rnd.mockRestore();
    }
    // +20% impact and +50% physical add to one +70% bonus, taken once.
    expect(target.hp).toBeCloseTo(83, 5);
  });

  it("takes the general physical bonus once on a DoT tick", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [
        { stat: "elementDamagePct", element: "fire", value: 25 },
        { stat: "damagePct", value: 25 },
        { stat: "classDamagePct", class: "physical", value: 100 },
      ],
      procs: [],
    });
    const status = new EnemySpellStatusMap();
    status.applyDot("e1", 20, 2000, "fire", "flamestrike");
    status.applyDot("e2", 20, 2000, "impact", "proc");
    const fire: Damageable = {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    };
    const physical: Damageable = { ...fire, id: "e2" };
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99); // no crit
    try {
      status.applyDotTickToDamageable("e1", fire);
      status.applyDotTickToDamageable("e2", physical);
    } finally {
      rnd.mockRestore();
    }
    // One 250 ms tick = 20 × 0.25 = 5. Fire takes +25% fire; impact takes
    // +25% general physical. The +100% physical weapon stat must not reach a
    // tick, so neither hit is doubled.
    expect(fire.hp).toBeCloseTo(93.75, 5);
    expect(physical.hp).toBeCloseTo(93.75, 5);
  });

  it("boosts spell procs, thorns and reflect by type and general physical", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [
        { stat: "elementDamagePct", element: "fire", value: 25 },
        { stat: "elementDamagePct", element: "impact", value: 20 },
        { stat: "elementDamagePct", element: "arcane", value: 40 },
        { stat: "damagePct", value: 10 },
        { stat: "classDamagePct", class: "physical", value: 100 },
        { stat: "classDamagePct", class: "magic", value: 100 },
      ],
      procs: [],
    });
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99); // no crits
    try {
      const proc = enemyTarget();
      applyDamage(proc, playerProcHit(10, "fire", "dot"));
      expect(proc.hp).toBeCloseTo(87.5); // 10 × 1.25 fire

      const thorns = enemyTarget();
      applyDamage(thorns, playerThornsHit(10, "impact"));
      expect(thorns.hp).toBeCloseTo(87); // 10 × (1 + .20 + .10 physical)

      const reflect = enemyTarget();
      applyDamage(reflect, playerReflectHit(10, "arcane"));
      expect(reflect.hp).toBeCloseTo(86); // 10 × 1.40 arcane
    } finally {
      rnd.mockRestore();
    }
  });

  it("does not scale a hit the player takes", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [
        { stat: "elementDamagePct", element: "impact", value: 50 },
        { stat: "classDamagePct", class: "physical", value: 50 },
      ],
      procs: [],
    });
    const player = damageable(100);
    applyDamage(player, enemyHit(10, "impact", "weapon", "melee"));
    expect(player.hp).toBe(90);
  });

  it("scales physical spells with the physical class bonus, not spell power", () => {
    applyGearLoadout(LOADOUT, catalog);
    // LOADOUT has +10% spell power and no physical class bonus.
    expect(gearSpellDamageMult({ id: "rend", damageType: "impact" })).toBe(1);
    expect(
      gearSpellDamageMult({ id: "ice_bolt", damageType: "frost" }),
    ).toBeCloseTo(1.1);

    const physicalCatalog: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        physical_band: {
          ...catalog.bases.band!,
          name: "Physical Band",
          modifiers: [{ stat: "classDamagePct", class: "physical", value: 20 }],
        },
      },
    };
    applyGearLoadout(
      gearOf(
        [
          {
            baseId: "physical_band",
            rarity: "common",
            itemLevel: 1,
            affixes: [],
          },
        ],
        ["ring1"],
      ),
      physicalCatalog,
    );
    expect(
      gearSpellDamageMult({ id: "rend", damageType: "impact" }),
    ).toBeCloseTo(1.2);
    expect(gearSpellDamageMult({ id: "fire_bolt", damageType: "fire" })).toBe(
      1,
    );
  });

  it("applies weapons, armour, spell and cooldown bonuses", () => {
    const stats = applyGearLoadout(LOADOUT, catalog);
    expect(stats.flat.armour).toBe(10);
    expect(playerTuning().meleeDamage).toBe(20);
    expect(playerTuning().rangedMaxRangeWu).toBe(400);
    expect(playerTuning().maxHp).toBe(basePlayerTuning().maxHp + 5);
    expect(gearDamageTakenMult()).toBeCloseTo(1 - 10 / 90);
    expect(playerIncomingDamageMult()).toBeCloseTo(1 - 10 / 90);
    expect(gearSpellDamageMult()).toBeCloseTo(1.1);
    expect(gearSpellDamageMult({ id: "fire_bolt" })).toBeCloseTo(1.1 * 1.15);
    expect(gearSpellDamageMult({ id: "x" })).toBeCloseTo(1.1);
    expect(gearDamageTypeMult("fire", "spell")).toBeCloseTo(1.03);
    expect(gearDamageTypeMult("frost", "spell")).toBe(1);
    expect(gearSpellCooldownMul("meteor")).toBeCloseTo(0.7);
    expect(gearRangedProjectile()).toEqual({
      textureKey: "fx_fire_bolt",
      tint: 0x112233,
    });
    expect(gearWeaponProcs()).toHaveLength(1);
  });

  it("takes each weapon's hit type from its subtype", () => {
    const raw = gearFixtureRaw();
    raw.subtypes = {
      sword: {
        label: "Sword",
        family: "blade",
        tags: [],
        damageType: "slashing",
      },
      bow: { label: "Bow", family: "bow", damageType: "piercing" },
    };
    applyGearLoadout(LOADOUT, normalizeItems(raw));
    expect(gearWeaponDamageType("melee")).toBe("slashing");
    expect(gearWeaponDamageType("ranged")).toBe("piercing");
    // No weapon equipped: the old neutral hit type.
    applyGearLoadout(createEmptyGear(), catalog);
    expect(gearWeaponDamageType("melee")).toBe("impact");
    expect(gearWeaponDamageType("ranged")).toBe("impact");
  });

  it("adds only the live ramp rows for the stat it reads", () => {
    applyGearLoadout(createEmptyGear(), catalog);
    configureRamps([
      {
        key: "1:ramp_swing",
        source: "hitTaken",
        perStack: 10,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "attackSpeedPct", value: 10 },
      },
      {
        key: "2:ramp_damage",
        source: "hitTaken",
        perStack: 25,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "damagePct", value: 25 },
      },
    ]);
    try {
      const swing = playerTuning().meleeWindupMs;
      // A hit taken stacks both rows, then re-applies the player's timing.
      applyDamage(damageable(50), enemyHit(1, "impact", "weapon", "melee"));
      // Only the attack-speed row shortens the wind-up: 10%, not 25%.
      expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.1, 5);
    } finally {
      configureRamps([]);
    }
  });

  it("queues no blast for a kill with no victim", () => {
    const showDetonation = vi.fn();
    const damageEnemy = vi.fn();
    applyGearLoadout(REACTION_GEAR, REACTION_CATALOG);
    setGearEffectHost({
      playerPosition: () => ({ x: 0, y: 0 }),
      enemiesNear: () => ["e1"],
      damageEnemy,
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
      showDetonation,
    });
    // A kill with no reported position has no centre for a blast.
    gearNoteEnemyKilled(200);
    gearFlushDeferredHits();
    expect(showDetonation).not.toHaveBeenCalled();
    expect(damageEnemy).not.toHaveBeenCalled();
  });

  it("adds live ramps to the physical damage bonus it lends", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [
        { stat: "damagePct", value: 7 },
        { stat: "classDamagePct", class: "physical", value: 5 },
        { stat: "classDamagePct", class: "magic", value: 99 },
      ],
      procs: [],
    });
    configureRamps([
      {
        key: "1:of_reprisal",
        source: "hitTaken",
        perStack: 2,
        maxStacks: 2,
        decayMs: 1000,
        modifier: { stat: "damagePct", value: 2 },
      },
      {
        key: "2:of_bulk",
        source: "hitTaken",
        perStack: 3,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "classDamagePct", class: "physical", value: 3 },
      },
      {
        key: "3:of_sorcery",
        source: "hitTaken",
        perStack: 4,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "classDamagePct", class: "magic", value: 4 },
      },
    ]);
    // The general bonus plus the physical class only; magic is not this build's.
    expect(gearPhysicalDamagePct()).toBe(12);
    noteRampEvent("hitTaken", 100);
    expect(gearPhysicalDamagePct()).toBe(17);
    // The class ramp is weapon-only; the general ramp reaches a spell hit too.
    expect(gearDamageTypeMult("impact", "weapon")).toBeCloseTo(1.17);
    expect(gearDamageTypeMult("impact", "spell")).toBeCloseTo(1.09);
  });

  it("adds class and spell ramps to spell damage only where they belong", () => {
    applyGearLoadout(createEmptyGear(), catalog, {
      modifiers: [{ stat: "classDamagePct", class: "physical", value: 20 }],
      procs: [],
    });
    configureRamps([
      {
        key: "1:ramp_phys",
        source: "hitTaken",
        perStack: 10,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "classDamagePct", class: "physical", value: 10 },
      },
      {
        key: "2:ramp_magic",
        source: "hitTaken",
        perStack: 50,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "classDamagePct", class: "magic", value: 50 },
      },
      {
        key: "3:ramp_spell",
        source: "hitTaken",
        perStack: 40,
        maxStacks: 1,
        decayMs: 1000,
        modifier: { stat: "spellDamagePct", spell: "fire_bolt", value: 40 },
      },
    ]);
    try {
      noteRampEvent("hitTaken", 100);
      // A physical spell takes the physical class rows (static + ramp).
      expect(
        gearSpellDamageMult({ id: "rend", damageType: "impact" }),
      ).toBeCloseTo(1.3);
      // A non-physical spell takes only its own spell row, not a class row.
      expect(
        gearSpellDamageMult({ id: "fire_bolt", damageType: "fire" }),
      ).toBeCloseTo(1.4);
    } finally {
      configureRamps([]);
    }
  });

  it("carries fractional lifesteal between hits", () => {
    applyGearLoadout(LOADOUT, catalog); // 50% lifesteal, uncapped in shipped data
    expect(takeLifestealHeal(3)).toBe(1); // 1.5 → 1, carry 0.5
    expect(takeLifestealHeal(3)).toBe(2); // 0.5 + 1.5
    expect(takeLifestealHeal(0)).toBe(0);
    expect(takeLifestealHeal(1)).toBe(0); // 0.5 → 0, carry 0.5
    expect(takeLifestealHeal(1)).toBe(1); // 0.5 + 0.5
  });

  it("uses the gear active ability and its cooldown", () => {
    applyGearLoadout(RALLY_GEAR, RALLY_CATALOG);
    expect(gearActiveAbilities().map((a) => a.id)).toEqual(["rally"]);
    expect(gearActiveCooldownRemaining(1000, "rally")).toBe(0);

    const player = damageable(50);
    expect(gearUseActiveAbility(1000, player, "rally")).toEqual({
      healed: 25,
      attackSpeedPct: 20,
      durationMs: 3000,
    });
    expect(player.hp).toBe(75);
    expect(gearStackBuffViews(1000)).toEqual([
      expect.objectContaining({
        label: "Rally",
        stacks: 1,
        stacksMax: 1,
        remainingMs: 3000,
        durationMs: 3000,
        detail:
          "Now +20% attack speed · at cap · +20% attack speed per stack · up to 1 stack · Gain: on use",
        pulse: true,
      }),
    ]);
    expect(gearActiveCooldownRemaining(2000, "rally")).toBe(7000);
    expect(gearUseActiveAbility(2000, player, "rally")).toBeNull();
  });

  it("keeps both actives when two uniques grant one", () => {
    applyGearLoadout(PAIR_GEAR, RALLY_CATALOG);
    expect(gearActiveAbilities().map((a) => a.id)).toEqual([
      "rally",
      "second_wind",
    ]);
    const player = damageable(50);
    expect(gearUseActiveAbility(1000, player, "rally")?.healed).toBe(25);
    // The second ability is still ready and untouched by the first one's use.
    expect(gearActiveCooldownRemaining(1000, "second_wind")).toBe(0);
    expect(gearUseActiveAbility(1000, player, "second_wind")?.healed).toBe(10);
    expect(gearActiveCooldownRemaining(1000, "rally")).toBe(8000);
    expect(gearActiveCooldownRemaining(1000, "second_wind")).toBe(12000);
    // Each active names its own tile and pulses like a player-cast buff.
    const views = gearStackBuffViews(1000);
    expect(views.map((view) => view.label)).toEqual(["Rally", "Second Wind"]);
    expect(views.every((view) => view.pulse)).toBe(true);
  });

  it("stacks flurry and momentum and drops them on expiry", () => {
    applyGearLoadout(RALLY_GEAR, RALLY_CATALOG);
    const swing = playerTuning().meleeWindupMs;

    gearNoteWeaponHit(1000, "melee");
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.05, 5);
    gearNoteWeaponHit(1100, "melee");
    gearNoteWeaponHit(1200, "melee");
    gearNoteWeaponHit(1300, "melee"); // capped at 3 stacks
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.15, 5);

    gearNoteEnemyKilled(2000);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.18, 5);

    expect(liveGearStackBuffs(2000)).toEqual([
      {
        id: "momentum@1",
        stacks: 1,
        maxStacks: 2,
        perStackPct: 3,
        durationMs: 2000,
        remainingMs: 2000,
      },
      {
        id: "flurryMelee@1",
        stacks: 3,
        maxStacks: 3,
        perStackPct: 5,
        durationMs: 4000,
        remainingMs: 3300,
      },
    ]);
    const views = gearStackBuffViews(2000);
    expect(views.map((view) => view.label)).toEqual(["Momentum", "Flurry"]);
    expect(views[0]).toMatchObject({
      stacks: 1,
      stacksMax: 2,
      remainingMs: 2000,
      durationMs: 2000,
    });
    expect(views[1]).toMatchObject({
      stacks: 3,
      stacksMax: 3,
      remainingMs: 3300,
      durationMs: 4000,
    });
    expect(views[1]?.detail).toContain("Now +15% attack speed");
    expect(views[1]?.detail).toContain("+5% attack speed per stack");
    // Triggered stacks are not player casts, so they do not pulse.
    expect(views.every((view) => view.pulse === undefined)).toBe(true);
    expect(
      gearStackBuffWarmIcons().map((icon) =>
        icon.sheet === "talent" ? icon.name : icon.key,
      ),
    ).toEqual(["bloody-sword", "sword-spin", "windy-stripes"]);

    expect(gearWallbondRangeWu()).toBe(120);
    gearSetWallProximity(true);
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.1);
    try {
      expect(gearSpellEchoRoll()).toEqual({ powerPct: 30, chain: false });
      // Exactly at the chance cap is still a miss.
      rnd.mockReturnValue(0.5);
      expect(gearSpellEchoRoll()).toBeNull();
      rnd.mockReturnValue(0.9);
      expect(gearSpellEchoRoll()).toBeNull();
    } finally {
      rnd.mockRestore();
    }

    gearTick(6001);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing, 5);
  });

  it("falls back to a generic tile for an unknown stack buff id", () => {
    try {
      setTalentStackBuffs([
        {
          id: "mystery@talent",
          perStackPct: 2,
          maxStacks: 2,
          durationMs: 1000,
          trigger: "kill",
        },
      ]);
      applyGearLoadout(createEmptyGear(), catalog);
      gearNoteEnemyKilled(1000);
      expect(gearStackBuffViews(1000)).toEqual([
        expect.objectContaining({
          id: "mystery@talent",
          label: "Buff",
          stacks: 1,
          stacksMax: 2,
          detail:
            "Now +2% attack speed · Next stack +4% attack speed · +2% attack speed per stack · up to 2 stacks · Gain: on kill",
        }),
      ]);
      expect(gearStackBuffWarmIcons()).toEqual([
        { sheet: "talent", name: "crossed-swords" },
      ]);
    } finally {
      setTalentStackBuffs([]);
    }
  });

  it("warms each stack-buff icon once when two defs share art", () => {
    const look = {
      label: "Flurry",
      iconName: "sword-spin",
      effectLabel: "attack speed",
    };
    const def = {
      perStackPct: 2,
      maxStacks: 2,
      durationMs: 1000,
      trigger: "kill" as const,
      look,
    };
    try {
      setTalentStackBuffs([
        { ...def, id: "first@talent" },
        { ...def, id: "second@talent" },
      ]);
      applyGearLoadout(createEmptyGear(), catalog);
      expect(gearStackBuffWarmIcons()).toEqual([
        { sheet: "talent", name: "sword-spin" },
      ]);
    } finally {
      setTalentStackBuffs([]);
    }
  });

  it("takes live talent armour into the damage-taken multiplier", () => {
    applyGearLoadout(RALLY_GEAR, RALLY_CATALOG);
    const base = gearDamageTakenMult();
    gearSetTalentArmourBonus(9);
    expect(gearDamageTakenMult()).toBeLessThan(base);
    gearSetTalentArmourBonus(0);
    expect(gearDamageTakenMult()).toBeCloseTo(base);
  });

  it("adds non-stacking talent attack speed on top of the stacks", () => {
    applyGearLoadout(RALLY_GEAR, RALLY_CATALOG);
    const swing = playerTuning().meleeWindupMs;

    gearSetTalentAttackSpeedPct(10); // the Wager coin's heads window
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.1, 5);
    gearNoteWeaponHit(1000, "melee");
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.15, 5);

    gearSetTalentAttackSpeedPct(0); // heads lapsed
    expect(playerTuning().meleeWindupMs).toBeCloseTo(swing / 1.05, 5);
  });

  it("queues thorns so the hit back lands after the enemy loop", () => {
    const raw = gearFixtureRaw();
    (raw.uniques as Record<string, unknown>).spike_cap = {
      name: "Spike Cap",
      rarity: "legendary",
      baseId: "cap",
      itemLevel: 5,
      maxItemLevel: 10,
      price: 200,
      modifiers: [],
      procs: [],
      mechanics: [
        { kind: "thorns", flat: 4 },
        { kind: "aegis", cooldownMs: 5000 },
      ],
    };
    const spikeCatalog = normalizeItems(raw);
    applyGearLoadout(
      gearOf(
        [
          {
            baseId: "cap",
            rarity: "legendary",
            itemLevel: 5,
            uniqueId: "spike_cap",
            affixes: [],
          },
        ],
        ["helm"],
      ),
      spikeCatalog,
    );

    const attacker: Damageable = {
      id: "e7",
      hp: 10,
      maxHp: 10,
      alive: true,
      team: "enemy",
    };
    setGearEnemyLookup((id) => (id === "e7" ? attacker : undefined));
    try {
      const player = damageable(50);
      const onBlocked = vi.fn();
      player.onBlocked = onBlocked;
      applyDamage(
        player,
        enemyHit(5, "impact", "weapon", "melee", { attackerId: "e7" }),
      );
      // Aegis blocks it, so no HP is lost — but thorns still retaliates.
      expect(player.hp).toBe(50);
      expect(onBlocked).toHaveBeenCalledWith("impact");
      // Not lethal from inside the hit resolver: the attacker is untouched
      // until the frame flushes the queue.
      expect(attacker.hp).toBe(10);
      gearFlushDeferredHits();
      expect(attacker.hp).toBe(6);
      gearFlushDeferredHits();
      expect(attacker.hp).toBe(6);
    } finally {
      setGearEnemyLookup(null);
    }
  });

  it("uses the active catalog by default", () => {
    const prev = getGearCatalog();
    setGearCatalog(catalog);
    try {
      expect(applyGearLoadout(LOADOUT).flat.armour).toBe(10);
    } finally {
      setGearCatalog(prev);
    }
  });
});

describe("kill heal", () => {
  const KILL_CATALOG: GearCatalog = {
    ...catalog,
    uniques: {
      ...catalog.uniques,
      harvest_band: {
        id: "harvest_band",
        name: "Harvest Band",
        rarity: "legendary",
        baseId: "band",
        itemLevel: 1,
        maxItemLevel: 6,
        price: 100,
        modifiers: [],
        procs: [],
        mechanics: [{ kind: "killHeal", healPct: 10 }],
        active: null,
        note: "Test only.",
      },
    },
  };
  const KILL_GEAR = gearOf(
    [
      {
        baseId: "band",
        rarity: "legendary",
        itemLevel: 1,
        uniqueId: "harvest_band",
        affixes: [],
      },
    ],
    ["ring1"],
  );

  it("heals the player on a kill, never past max HP", () => {
    applyGearLoadout(KILL_GEAR, KILL_CATALOG);
    const player = damageable(50);
    setGearPlayerLookup(() => player);
    try {
      expect(gearNoteEnemyKilled(1000)).toBe(10);
      expect(player.hp).toBe(60);
      player.hp = 95;
      expect(gearNoteEnemyKilled(2000)).toBe(5);
      expect(gearNoteEnemyKilled(3000)).toBe(0);
    } finally {
      setGearPlayerLookup(null);
    }
  });

  it("has nothing to heal without a player lookup", () => {
    applyGearLoadout(KILL_GEAR, KILL_CATALOG);
    expect(gearNoteEnemyKilled(1000)).toBe(0);
  });
});

const RIDER_CATALOG: GearCatalog = (() => {
  const raw = gearFixtureRaw();
  const affixes = raw.affixes as Record<string, unknown>;
  affixes.guard_rider = {
    label: "Guarded",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "armour",
      rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 60 },
    },
    tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  };
  affixes.flat_rider = {
    label: "Staunch",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "flatDamageReduction",
      rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 4 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  affixes.vigour_rider = {
    label: "Vigour",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "maxHp",
      rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 40 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  affixes.plated_rider = {
    label: "Plated",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "armourPct",
      rider: { condition: "whileStationaryMs", args: { ms: 1000 }, value: 20 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  affixes.vital_rider = {
    label: "Vital Rider",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "maxHpPct",
      rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 10 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  affixes.moving_rider = {
    label: "Moving",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "armour",
      rider: { condition: "whileMoving", value: 40 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  affixes.fired_rider = {
    label: "Fired",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "elementDamagePct",
      element: "fire",
      rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 50 },
    },
    tiers: [{ minItemLevel: 1, min: 0, max: 0 }],
  };
  return normalizeItems(raw);
})();

const RIDER_GEAR = gearOf(
  [
    {
      baseId: "cap",
      rarity: "rare",
      itemLevel: 1,
      affixes: [
        { id: "guard_rider", value: 5 },
        { id: "flat_rider", value: 0 },
        { id: "vigour_rider", value: 0 },
      ],
    },
  ],
  ["helm"],
);

const MOTION_GEAR = gearOf(
  [
    {
      baseId: "cap",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "plated_rider", value: 0 }],
    },
  ],
  ["helm"],
);

const VITAL_GEAR = gearOf(
  [
    {
      baseId: "cap",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "vital_rider", value: 0 }],
    },
  ],
  ["helm"],
);

const MOVING_GEAR = gearOf(
  [
    {
      baseId: "cap",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "moving_rider", value: 0 }],
    },
  ],
  ["helm"],
);

const FIRE_RIDER_GEAR = gearOf(
  [
    {
      baseId: "cap",
      rarity: "magic",
      itemLevel: 1,
      affixes: [{ id: "fired_rider", value: 0 }],
    },
  ],
  ["helm"],
);

/** Fixture catalog with the shipped Nimble trait (move speed, -2 flat reduction). */
const NIMBLE_CATALOG: GearCatalog = {
  ...catalog,
  traits: { ...catalog.traits, nimble: getGearCatalog().traits.nimble! },
};

const NIMBLE_GEAR = gearOf(
  [
    {
      baseId: "blade",
      rarity: "magic",
      itemLevel: 1,
      traits: ["nimble"],
      affixes: [],
    },
  ],
  ["meleeWeapon"],
);

describe("defensive riders", () => {
  afterEach(() => {
    applyGearLoadout(createEmptyGear(), catalog);
    setGearPlayerLookup(null);
  });

  it("adds armour and flat reduction only while the wearer is hurt", () => {
    applyGearLoadout(RIDER_GEAR, RIDER_CATALOG);
    const player = damageable(40);
    setGearPlayerLookup(() => player);
    gearTick(1000);

    const active = gearDefenceStats();
    expect(active.damageTakenMult).toBeCloseTo(
      1 - gearArmourReduction(10 + 5 + 60),
    );
    expect(active.flatReduction).toBe(4);
    expect(gearDamageTakenMult()).toBe(active.damageTakenMult);

    player.hp = 80;
    gearTick(2000);
    expect(gearDamageTakenMult()).toBeCloseTo(1 - gearArmourReduction(15));
    expect(gearDefenceStats().flatReduction).toBe(0);
  });

  it("applies a percent max-HP rider to the live pool", () => {
    applyGearLoadout(VITAL_GEAR, RIDER_CATALOG);
    const baseMax = playerTuning().maxHp;
    const player = damageable(40);
    player.maxHp = baseMax;
    setGearPlayerLookup(() => player);
    gearTick(1000);
    expect(player.maxHp).toBeGreaterThan(baseMax);
    expect(player.hp / player.maxHp).toBeCloseTo(40 / baseMax);

    player.hp = player.maxHp;
    gearTick(2000);
    expect(player.maxHp).toBeCloseTo(baseMax);
  });

  it("reads movement state for stationary armour riders", () => {
    applyGearLoadout(MOTION_GEAR, RIDER_CATALOG);
    const player = damageable(80);
    setGearPlayerLookup(() => player);
    gearNotePlayerMotion(1000, false);
    gearTick(2500);
    expect(gearDamageTakenMult()).toBeCloseTo(1 - gearArmourReduction(12));

    gearNotePlayerMotion(3000, true);
    gearTick(3000);
    expect(gearDamageTakenMult()).toBeCloseTo(1 - gearArmourReduction(10));
  });

  it("starts not moving, so a whileMoving rider is off", () => {
    applyGearLoadout(MOVING_GEAR, RIDER_CATALOG);
    const player = damageable(80);
    setGearPlayerLookup(() => player);
    // No motion note yet: the runtime must start still. If the rider started
    // on, the before and after values would be equal.
    const still = gearDamageTakenMult();
    gearNotePlayerMotion(1000, true);
    expect(gearDamageTakenMult()).toBeLessThan(still);
  });

  it("applies an elemental rider only to hits of its own type", () => {
    applyGearLoadout(FIRE_RIDER_GEAR, RIDER_CATALOG);
    const player = damageable(40);
    setGearPlayerLookup(() => player);
    const fire = enemyTarget();
    const impact = enemyTarget();
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
      applyDamage(fire, playerWeaponHit(10, "fire", "melee"));
      applyDamage(impact, playerWeaponHit(10, "impact", "melee"));
    } finally {
      rnd.mockRestore();
    }
    expect(fire.hp).toBeCloseTo(85);
    expect(impact.hp).toBeCloseTo(90);
  });

  it("removes the rider's flat reduction in the damage-taken path", () => {
    applyGearLoadout(RIDER_GEAR, RIDER_CATALOG);
    const player = damageable(40);
    setGearPlayerLookup(() => player);
    gearTick(1000);

    const before = player.hp;
    applyDamage(player, enemyHit(50, "impact", "weapon", "melee"));
    expect(player.hp).toBeCloseTo(before - (50 - 4));
  });

  it("adds damage for a negative flat reduction with no other source", () => {
    applyGearLoadout(NIMBLE_GEAR, NIMBLE_CATALOG);
    const player = damageable(50);
    setGearPlayerLookup(() => player);

    expect(gearDefenceStats().flatReduction).toBe(-2);
    applyDamage(player, enemyHit(10, "impact", "weapon", "melee"));
    expect(player.hp).toBeCloseTo(38);
  });

  it("multiplies a positive flat reduction with Still Field, never a penalty", () => {
    setTalentHooks({ flatReductionMult: () => 2 });
    try {
      applyGearLoadout(createEmptyGear(), catalog, {
        modifiers: [{ stat: "flatDamageReduction", value: 2 }],
        procs: [],
      });
      const reduced = damageable(50);
      setGearPlayerLookup(() => reduced);
      applyDamage(reduced, enemyHit(10, "impact", "weapon", "melee"));
      expect(reduced.hp).toBeCloseTo(44);

      applyGearLoadout(NIMBLE_GEAR, NIMBLE_CATALOG);
      const penalised = damageable(50);
      setGearPlayerLookup(() => penalised);
      applyDamage(penalised, enemyHit(10, "impact", "weapon", "melee"));
      expect(penalised.hp).toBeCloseTo(38);
    } finally {
      setTalentHooks(null);
    }
  });

  it("grows the live max HP while the rider holds, keeping the HP fraction", () => {
    applyGearLoadout(RIDER_GEAR, RIDER_CATALOG);
    const baseMax = playerTuning().maxHp;
    const player = damageable(40);
    player.maxHp = baseMax;
    setGearPlayerLookup(() => player);
    gearTick(1000);

    expect(player.maxHp).toBeCloseTo(baseMax + 40);
    expect(player.hp / player.maxHp).toBeCloseTo(40 / baseMax);

    player.hp = player.maxHp;
    gearTick(2000);
    expect(player.maxHp).toBeCloseTo(baseMax);
    expect(player.hp).toBeCloseTo(baseMax);
  });

  it("shrinks the live max HP again after the max-HP gear is removed", () => {
    const baseMax = basePlayerTuning().maxHp;
    applyGearLoadout(VITAL_GEAR, RIDER_CATALOG);
    const gearedMax = playerTuning().maxHp;
    const player = damageable(40);
    player.maxHp = gearedMax;
    setGearPlayerLookup(() => player);
    gearTick(1000);
    expect(player.maxHp).toBeGreaterThan(gearedMax);

    applyGearLoadout(createEmptyGear(), catalog);
    setGearPlayerLookup(() => player);
    gearTick(2000);
    expect(player.maxHp).toBeCloseTo(baseMax);
  });
});

describe("applyWeaponHitEffects", () => {
  afterEach(() => {
    applyGearLoadout(createEmptyGear(), catalog);
  });

  it("heals from lifesteal and rolls each proc", () => {
    const procBlade = gearOf(
      [
        {
          baseId: "blade",
          rarity: "rare",
          itemLevel: 1,
          affixes: [
            { id: "of_burning", value: 4 },
            { id: "of_chill", value: 30 },
          ],
        },
        {
          baseId: "blade",
          rarity: "legendary",
          itemLevel: 6,
          uniqueId: "flamebrand",
          affixes: [],
        },
      ],
      ["meleeWeapon", "trinket1"],
    );
    // Flamebrand in a trinket slot is ignored by normalize but counted raw here.
    applyGearLoadout(procBlade, catalog);
    const status = new EnemySpellStatusMap();
    const dot = vi.spyOn(status, "applyDot");
    const slow = vi.spyOn(status, "applySlow");
    const stun = vi.spyOn(status, "applyStun");
    const player = damageable(50);
    applyWeaponHitEffects({
      enemyId: "e1",
      damage: 10,
      status,
      player,
      rng: () => 0.99,
    });
    expect(player.hp).toBe(55); // 50% of 10, uncapped
    // The proc carries its own source (item uid + affix id), not a shared one.
    expect(dot).toHaveBeenCalledWith(
      "e1",
      4,
      1000,
      "fire",
      "1:of_burning",
      "proc",
    );
    expect(slow).toHaveBeenCalledWith("e1", 0.3, 900);
    // Flamebrand dot is 50%: a 0.99 roll misses it.
    expect(dot).toHaveBeenCalledTimes(1);
    expect(stun).not.toHaveBeenCalled();
  });

  it("gives each item's burn its own DoT, so two items' procs stack", () => {
    const twoBurns = gearOf(
      [
        {
          baseId: "blade",
          rarity: "magic",
          itemLevel: 1,
          affixes: [{ id: "of_burning", value: 4 }],
        },
        {
          baseId: "blade",
          rarity: "magic",
          itemLevel: 1,
          affixes: [{ id: "of_burning", value: 8 }],
        },
      ],
      ["meleeWeapon", "ring1"],
    );
    applyGearLoadout(twoBurns, catalog);
    const status = new EnemySpellStatusMap();
    const player = damageable(10);
    // rng 0 fires every proc: both items' burns land on the same enemy.
    for (let i = 0; i < 2; i++) {
      applyWeaponHitEffects({
        enemyId: "e1",
        damage: 1,
        status,
        player,
        rng: () => 0,
      });
    }
    const ticks: { amount: number; source: string | undefined }[] = [];
    status.tick(250, (_id, amount, _type, source) => {
      ticks.push({ amount, source });
    });
    // 4 dps and 8 dps tick side by side (dps × 0.25) instead of one replacing
    // the other, and each tick keeps its own item's attribution.
    expect(ticks.map((t) => t.amount)).toEqual([1, 2]);
    expect(ticks[0]?.source).not.toBe(ticks[1]?.source);
  });

  it("folds an untagged dot proc into the shared proc channel", () => {
    const before = gearRuntime;
    const next = emptyRuntime();
    next.stats.procs = [
      { kind: "dot", chancePct: 100, dps: 4, ms: 1000, damageType: "fire" },
    ];
    replaceGearRuntime(next);
    try {
      const status = new EnemySpellStatusMap();
      const dot = vi.spyOn(status, "applyDot");
      applyWeaponHitEffects({
        enemyId: "e1",
        damage: 5,
        status,
        player: damageable(10),
        rng: () => 0,
      });
      expect(dot).toHaveBeenCalledWith("e1", 4, 1000, "fire", "proc", "proc");
    } finally {
      replaceGearRuntime(before);
    }
  });

  it("applies stun procs and defaults to Math.random", () => {
    const jolt = gearOf(
      [
        {
          baseId: "blade",
          rarity: "magic",
          itemLevel: 1,
          affixes: [{ id: "of_jolt", value: 300 }],
        },
      ],
      ["meleeWeapon"],
    );
    applyGearLoadout(jolt, catalog);
    const status = new EnemySpellStatusMap();
    const stun = vi.spyOn(status, "applyStun");
    applyWeaponHitEffects({
      enemyId: "e2",
      damage: 5,
      status,
      player: damageable(10),
    });
    expect(stun).toHaveBeenCalledWith("e2", 300);
  });

  it("rolls weaponAndSpellDirect procs on spell direct hits only", () => {
    const before = gearRuntime;
    const next = emptyRuntime();
    next.stats.procs = [
      { kind: "stun", chancePct: 100, ms: 500 },
      {
        kind: "slow",
        chancePct: 100,
        slowPct: 25,
        ms: 600,
        hitScope: "weaponAndSpellDirect",
      },
    ];
    replaceGearRuntime(next);
    try {
      const status = new EnemySpellStatusMap();
      const slow = vi.spyOn(status, "applySlow");
      const stun = vi.spyOn(status, "applyStun");
      applySpellDirectHitProcs({
        enemyId: "e1",
        status,
        rng: () => 0,
      });
      expect(slow).toHaveBeenCalledWith("e1", 0.25, 600);
      expect(stun).not.toHaveBeenCalled();
    } finally {
      replaceGearRuntime(before);
    }
  });
});

describe("gear HUD windows", () => {
  afterEach(() => {
    applyGearLoadout(createEmptyGear(), catalog);
    setGearEffectHost(null);
    setGearPlayerLookup(null);
  });

  it("turns aegis, riposte and thermal shock into buff tiles", () => {
    applyGearLoadout(createEmptyGear(), catalog);
    expect(liveGearHudWindows(0)).toEqual({
      aegis: null,
      riposte: null,
      thermalShock: null,
    });
    expect(gearMechanicBuffViews(0)).toEqual([]);

    const windowCatalog: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        window_blade: {
          id: "window_blade",
          name: "Window Blade",
          rarity: "legendary",
          baseId: "blade",
          itemLevel: 6,
          maxItemLevel: 11,
          price: 300,
          modifiers: [],
          procs: [],
          mechanics: [
            { kind: "aegis", cooldownMs: 5000, charges: 2 },
            { kind: "riposte", charges: 2, bonusPct: 30, durationMs: 2000 },
            {
              kind: "thermalShock",
              damageType: "fire",
              bonusPct: 40,
              stunMs: 500,
              cooldownMs: 6000,
              buffMs: 2000,
            },
          ],
          active: null,
          note: "Test only.",
        },
      },
    };
    const windowGear = gearOf(
      [
        {
          baseId: "blade",
          rarity: "legendary",
          itemLevel: 6,
          uniqueId: "window_blade",
          affixes: [],
        },
      ],
      ["meleeWeapon"],
    );
    applyGearLoadout(windowGear, windowCatalog);
    setGearPlayerLookup(() => damageable(100));
    setGearEffectHost({
      playerPosition: () => ({ x: 0, y: 0 }),
      enemiesNear: () => [],
      damageEnemy: () => {},
      isChilled: () => true,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
      showDetonation: () => {},
    });

    // A full charge has no countdown yet.
    const full = gearMechanicBuffViews(0);
    expect(full).toHaveLength(1);
    expect(full[0]).toMatchObject({
      id: "aegis",
      label: "Aegis",
      category: "buff",
      unit: "charge",
      stacks: 2,
      stacksMax: 2,
    });
    expect(full[0]?.remainingMs).toBeUndefined();

    // A fire hit opens the thermal window, then a hit on the hero spends an
    // aegis charge and banks a riposte charge.
    gearTick(100);
    applyDamage(enemyTarget(), playerWeaponHit(10, "fire", "melee"));
    applyDamage(damageable(100), enemyHit(10, "impact", "weapon", "melee"));
    const views = gearMechanicBuffViews(100);
    expect(views.map((view) => view.id)).toEqual([
      "aegis",
      "riposte",
      "thermal_shock",
    ]);
    expect(views[0]).toMatchObject({
      stacks: 1,
      stacksMax: 2,
      remainingMs: 5000,
      durationMs: 5000,
    });
    expect(views[1]).toMatchObject({
      label: "Riposte",
      stacks: 1,
      stacksMax: 2,
      remainingMs: 2000,
      durationMs: 2000,
    });
    expect(views[2]).toMatchObject({
      label: "Thermal Shock",
      remainingMs: 2000,
      durationMs: 2000,
    });

    // Both timed windows drop off once their clocks run out.
    expect(gearMechanicBuffViews(2200).map((view) => view.id)).toEqual([
      "aegis",
    ]);
  });
});
