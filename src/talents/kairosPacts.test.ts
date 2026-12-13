import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import {
  noteTalentCrit,
  talentCritDamageBonusPct,
} from "../combat/rules/talentHooks";
import type { Damageable } from "../combat/rules/DamageSystem";
import { applyEffectivePlayerTuning, basePlayerTuning } from "../config/player";
import { normalizeTalents } from "../core/data/normalizeTalents";
import { applyGearLoadout } from "../gear/gearRuntime";
import { createEmptyGear } from "../gear/saveGear";
import { gearFixture } from "../test/gearFixture";
import { talentBonus } from "./talentEffects";
import {
  emptyAbilities,
  talentAbilities,
  type TalentAbilities,
} from "./talentAbilities";
import {
  critMoveSpeedPct,
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  setTalentSceneHooks,
  talentNightTick,
  type TalentSceneHooks,
} from "./talentCombat";
import type { TalentCatalog, TalentPactDef } from "./talentTypes";

// The pact ranks this file reads, written here rather than taken from the
// shipped data, so a balance change never fails this test.
const CRIT_MOVE_SPEED = {
  kind: "critMoveSpeed",
  meleePct: 6,
  spellPct: 8,
  ms: 3000,
} as const;
const FROST_CRIT_PCT_OF_FROST = 50;
const MAX_HP = { stat: "maxHp", value: 7 };
const FLAT_REDUCTION = { stat: "flatDamageReduction", value: 3 };
const NOVA_HP_PCT = 35;
const NOVA_SPELL_ID = "frost_nova";
const NOVA_RADIUS_MULT = 1.5;
const LOW_HP_NOVA = {
  kind: "lowHpNova",
  hpPct: NOVA_HP_PCT,
  spellId: NOVA_SPELL_ID,
  radiusMult: NOVA_RADIUS_MULT,
};

/** One empty station-I node: only a pact arms anything. */
function treeRow(id: string, name: string) {
  return {
    id,
    name,
    icon: "clock",
    attunement: [{}, {}, {}],
    nodes: [
      {
        id: `${id}_node`,
        name: `${name} Node`,
        icon: "clock",
        station: 1,
        maxRank: 1,
        description: "Fixture node.",
        perRank: {},
      },
    ],
  };
}

/** A small catalog with the two Kairos pacts written inline. */
function fixtureCatalog(): TalentCatalog {
  return normalizeTalents({
    config: {
      pointsPerNightWon: 2,
      pointsPerNightLost: 1,
      startingPoints: 0,
      rowGates: [0],
      capstoneAttunement: 2,
      pactGates: [2, 4, 6],
      freeResetAfterLoss: true,
    },
    trees: [
      treeRow("kairos", "Kairos"),
      treeRow("wager", "Wager"),
      treeRow("survivor", "Survivor"),
    ],
    pacts: [
      {
        id: "fates_clock",
        name: "Fate's Clock",
        icon: "refresh",
        trees: ["kairos", "wager"],
        ranks: [
          { abilities: [CRIT_MOVE_SPEED] },
          {
            abilities: [
              CRIT_MOVE_SPEED,
              { kind: "frostCritDamage", pctOfFrost: FROST_CRIT_PCT_OF_FROST },
            ],
          },
          {
            abilities: [
              CRIT_MOVE_SPEED,
              { kind: "frostCritDamage", pctOfFrost: FROST_CRIT_PCT_OF_FROST },
              { kind: "controlCrit" },
            ],
          },
        ],
      },
      {
        id: "borrowed_time",
        name: "Borrowed Time",
        icon: "refresh",
        trees: ["kairos", "survivor"],
        ranks: [
          { modifiers: [MAX_HP] },
          { modifiers: [MAX_HP], abilities: [LOW_HP_NOVA] },
          { modifiers: [MAX_HP, FLAT_REDUCTION], abilities: [LOW_HP_NOVA] },
        ],
      },
    ],
  });
}

const CATALOG = fixtureCatalog();

function pactNamed(name: string): TalentPactDef {
  const pact = CATALOG.pacts.find((p) => p.name === name);
  if (!pact) throw new Error(`fixture has no pact named ${name}`);
  return pact;
}

function firstNodeIn(treeId: string): string {
  const tree = CATALOG.trees.find((t) => t.id === treeId);
  if (!tree?.nodes[0]) throw new Error(`fixture has no tree ${treeId}`);
  return tree.nodes[0].id;
}

/** Abilities a rank changed from their off state. */
function armedAbilities(abilities: TalentAbilities): Record<string, unknown> {
  const base = emptyAbilities() as unknown as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(abilities).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key]),
    ),
  );
}

/** The modifiers and abilities a pact rank arms. */
function armedAt(pact: TalentPactDef, rank: number) {
  const gate = CATALOG.config.pactGates[rank - 1]!;
  const [treeA, treeB] = pact.trees;
  const talents = {
    ranks: { [firstNodeIn(treeA)]: gate, [firstNodeIn(treeB)]: gate },
    earned: gate * 2,
  };
  return {
    modifiers: talentBonus(CATALOG, talents).modifiers,
    abilities: armedAbilities(talentAbilities(CATALOG, talents)),
  };
}

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

/** Every required scene hook, with the ones a test needs overridden. */
function sceneHooks(overrides?: Partial<TalentSceneHooks>): TalentSceneHooks {
  return {
    controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
    spawnKeg: () => undefined,
    applyBurn: () => undefined,
    applyBleed: () => undefined,
    isBurning: () => false,
    inMeleeRange: () => false,
    reflectHit: () => undefined,
    stunLine: () => undefined,
    coinFlip: () => undefined,
    ...overrides,
  };
}

function playerAt(hpPct: number): Damageable {
  return {
    id: "player",
    hp: hpPct,
    maxHp: 100,
    alive: true,
    team: "player",
  };
}

const BASE_TUNING = {
  ...basePlayerTuning(),
  critChancePct: 0,
  critDamagePct: 50,
};

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
  applyEffectivePlayerTuning(BASE_TUNING);
});

afterEach(() => {
  vi.restoreAllMocks();
  setTalentPlayer(null);
  setTalentSceneHooks(null);
  setTalentAbilities(emptyAbilities());
  applyEffectivePlayerTuning(basePlayerTuning());
  applyGearLoadout(createEmptyGear());
});

describe("Fate's Clock", () => {
  const pact = pactNamed("Fate's Clock");

  it("keeps the Kairos–Wager pairing and its id", () => {
    expect(pact.id).toBe("fates_clock");
    expect(pact.trees).toEqual(["kairos", "wager"]);
  });

  it("arms crit move speed, then frost crit damage, then control crits", () => {
    const speed = {
      critMoveSpeed: {
        meleePct: CRIT_MOVE_SPEED.meleePct,
        spellPct: CRIT_MOVE_SPEED.spellPct,
        ms: CRIT_MOVE_SPEED.ms,
      },
    };
    expect(armedAt(pact, 1)).toEqual({ modifiers: [], abilities: speed });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [],
      abilities: { ...speed, frostCritDamagePct: FROST_CRIT_PCT_OF_FROST },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [],
      abilities: {
        ...speed,
        frostCritDamagePct: FROST_CRIT_PCT_OF_FROST,
        controlCrit: true,
      },
    });
    expect(pact.ranks[0]?.abilities).toContainEqual(CRIT_MOVE_SPEED);
  });
});

describe("Borrowed Time", () => {
  const pact = pactNamed("Borrowed Time");

  it("keeps the Kairos–Survivor pairing and its id", () => {
    expect(pact.id).toBe("borrowed_time");
    expect(pact.trees).toEqual(["kairos", "survivor"]);
  });

  it("arms max HP, then the low-health nova, then flat reduction", () => {
    const nova = {
      lowHpNova: {
        hpPct: NOVA_HP_PCT,
        spellId: NOVA_SPELL_ID,
        radiusMult: NOVA_RADIUS_MULT,
      },
    };
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [MAX_HP],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [MAX_HP],
      abilities: nova,
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [MAX_HP, FLAT_REDUCTION],
      abilities: nova,
    });
    expect(pact.ranks[2]?.abilities).toContainEqual(LOW_HP_NOVA);
  });
});

describe("Fate's Clock rank 1", () => {
  it("opens a melee window and a spell window apart, and both stack", () => {
    install({ critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 } });
    noteTalentMovement(1000, false);
    noteTalentCrit("e", "weapon", 10, 50, 100, "melee");
    expect(critMoveSpeedPct()).toEqual({ meleePct: 10, spellPct: 0 });
    noteTalentMovement(2000, false);
    noteTalentCrit("e", "spell", 10, 50, 100, "blast");
    expect(critMoveSpeedPct()).toEqual({ meleePct: 10, spellPct: 10 });
    // Each window keeps its own clock: the spell crit did not refresh melee.
    noteTalentMovement(5000, false);
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 10 });
    noteTalentMovement(6000, false);
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 0 });
  });

  it("keeps a damage-over-time tick from refreshing the spell window", () => {
    install({ critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 } });
    noteTalentMovement(1000, false);
    // Neither a burn tick nor a ground-zone tick opens the window on its own.
    noteTalentCrit("e", "spell", 10, 50, 100, "dot");
    noteTalentCrit("e", "spell", 10, 50, 100, "lingerTick");
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 0 });
    // The direct hit opens it, and a later burn tick does not push it out.
    noteTalentCrit("e", "spell", 10, 50, 100, "blast");
    noteTalentMovement(4500, false);
    expect(critMoveSpeedPct().spellPct).toBe(10);
    noteTalentCrit("e", "spell", 10, 50, 100, "dot");
    noteTalentMovement(5500, false);
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 0 });
  });

  it("ignores shots and non-weapon crits", () => {
    install({ critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 } });
    noteTalentMovement(1000, false);
    noteTalentCrit("e", "weapon", 10, 50, 100, "projectile");
    noteTalentCrit("e", "proc", 10, 50, 100, "instant");
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 0 });
  });
});

describe("Fate's Clock rank 2", () => {
  it("adds half the frost damage bonus as crit damage", () => {
    applyGearLoadout(createEmptyGear(), gearFixture(), {
      modifiers: [{ stat: "elementDamagePct", element: "frost", value: 40 }],
      procs: [],
    });
    install({ frostCritDamagePct: 50 });
    expect(talentCritDamageBonusPct()).toBeCloseTo(20);
    expect(talentCritDamageBonusPct("spell")).toBeCloseTo(20);
  });

  it("pays nothing without the frost bonus", () => {
    install({ frostCritDamagePct: 50 });
    expect(talentCritDamageBonusPct()).toBe(0);
  });
});

describe("Fate's Clock rank 3", () => {
  it("rolls each control's crit on its own and stretches its duration", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({ ...BASE_TUNING, critChancePct: 100 });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const status = new EnemySpellStatusMap();
    status.applyRoot("e", 1000);
    status.tick(1400);
    expect(status.isRooted("e")).toBe(true);
    status.tick(200);
    expect(status.isRooted("e")).toBe(false);
  });

  it("stretches stuns and slows by the same crit damage", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({ ...BASE_TUNING, critChancePct: 100 });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const status = new EnemySpellStatusMap();
    status.applyStun("e", 1000);
    status.applySlow("e", 0.4, 1000);
    status.tick(1400);
    expect(status.isStunned("e")).toBe(true);
    expect(status.isSlowed("e")).toBe(true);
    status.tick(200);
    expect(status.isStunned("e")).toBe(false);
    expect(status.isSlowed("e")).toBe(false);
  });

  it("rolls the spell crit chance talents add, not just the base stat", () => {
    install({ controlCrit: true, spellCritChancePct: 100 });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const status = new EnemySpellStatusMap();
    status.applyRoot("e", 1000);
    status.tick(1400);
    expect(status.isRooted("e")).toBe(true);
  });

  it("leaves a control alone when its own roll misses", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({ ...BASE_TUNING, critChancePct: 50 });
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    const status = new EnemySpellStatusMap();
    status.applyRoot("e", 1000);
    status.tick(1100);
    expect(status.isRooted("e")).toBe(false);
  });

  it("does not stretch a structure's raw slow", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({ ...BASE_TUNING, critChancePct: 100 });
    const roll = vi.spyOn(Math, "random").mockReturnValue(0);
    const status = new EnemySpellStatusMap();
    status.applySlow("e", 0.4, 1000, { raw: true });
    expect(roll).not.toHaveBeenCalled();
    status.tick(1100);
    expect(status.isSlowed("e")).toBe(false);
  });
});

describe("Borrowed Time rank 2", () => {
  it("casts the wide nova once, the first time health reaches 40%", () => {
    install({ lowHpNova: { hpPct: 40, spellId: "frost_nova", radiusMult: 2 } });
    const casts: Array<{ id: string; mult: number | undefined }> = [];
    setTalentSceneHooks(
      sceneHooks({
        castFreeSpell: (id, mult) => {
          casts.push({ id, mult });
          return true;
        },
      }),
    );
    const player = playerAt(50);
    setTalentPlayer(player);
    talentNightTick(1000);
    expect(casts).toEqual([]);
    player.hp = 40;
    talentNightTick(1200);
    expect(casts).toEqual([{ id: "frost_nova", mult: 2 }]);
    // The first drop is the only one: the cast never repeats this night.
    player.hp = 10;
    talentNightTick(1400);
    expect(casts).toHaveLength(1);
  });

  it("waits for the first tick it can act on instead of being spent", () => {
    install({ lowHpNova: { hpPct: 40, spellId: "frost_nova", radiusMult: 2 } });
    const casts: string[] = [];
    let canAct = false;
    setTalentSceneHooks(
      sceneHooks({
        castFreeSpell: (id) => {
          if (!canAct) return false;
          casts.push(id);
          return true;
        },
      }),
    );
    const player = playerAt(20);
    setTalentPlayer(player);
    // Low health for several ticks while busy (a channel): no cast, no waste.
    talentNightTick(1000);
    talentNightTick(1100);
    talentNightTick(1200);
    expect(casts).toEqual([]);
    canAct = true;
    talentNightTick(1300);
    expect(casts).toEqual(["frost_nova"]);
    talentNightTick(1400);
    expect(casts).toEqual(["frost_nova"]);
  });

  it("re-arms for the next night", () => {
    install({ lowHpNova: { hpPct: 40, spellId: "frost_nova", radiusMult: 2 } });
    const casts: string[] = [];
    setTalentSceneHooks(
      sceneHooks({
        castFreeSpell: (id) => {
          casts.push(id);
          return true;
        },
      }),
    );
    const player = playerAt(10);
    setTalentPlayer(player);
    talentNightTick(1000);
    resetTalentCombat();
    talentNightTick(2000);
    expect(casts).toEqual(["frost_nova", "frost_nova"]);
  });
});
