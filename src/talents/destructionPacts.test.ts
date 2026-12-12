import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  playerSpellHit,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import {
  noteTalentCrit,
  noteTalentEnemyDied,
  noteTalentEnemyKilled,
  noteTalentSpellHit,
  talentControlDurationMult,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
} from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import {
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  setTalentSceneHooks,
  talentNightTick,
  type TalentSceneHooks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

type Burn = { id: string; total: number; ms: number };
type Blast = { id: string; damage: number; radiusWu: number };

function sceneHooks(opts?: {
  burns?: Burn[];
  blasts?: Blast[];
  freeCasts?: string[];
  bursts?: Array<{ spellId: string; casts: number; intervalMs: number }>;
}): TalentSceneHooks {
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
    applySpellBurn: (id, total, ms) => opts?.burns?.push({ id, total, ms }),
    detonateBurn: (id, damage, radiusWu) =>
      opts?.blasts?.push({ id, damage, radiusWu }),
    castFreeSpell: (spellId) => {
      opts?.freeCasts?.push(spellId);
      return true;
    },
    castFreeSpellBurst: (spellId, casts, intervalMs) =>
      opts?.bursts?.push({ spellId, casts, intervalMs }),
  };
}

const MELEE = playerWeaponHit(100, "slashing", "melee");
const SPELL = playerSpellHit(100, "fire", "blast");

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

afterEach(() => {
  setTalentPlayer(null);
  setTalentSceneHooks(null);
  setTalentAbilities(emptyAbilities());
});

describe("Burning Effigy", () => {
  it("burns for 20% of a fire or shadow spell and detonates on death", () => {
    install({
      elementSpellBurn: {
        burnPct: 20,
        burnMs: 3000,
        explodePct: 50,
        radiusWu: 90,
      },
    });
    const burns: Burn[] = [];
    const blasts: Blast[] = [];
    setTalentSceneHooks(sceneHooks({ burns, blasts }));
    noteTalentMovement(1000, false);
    noteTalentSpellHit("e1", 100, "fire");
    noteTalentSpellHit("e2", 100, "shadow");
    // Frost is neither of the two schools the pact rides.
    noteTalentSpellHit("e3", 100, "frost");
    expect(burns).toEqual([
      { id: "e1", total: 20, ms: 3000 },
      { id: "e2", total: 20, ms: 3000 },
    ]);
    noteTalentEnemyDied(1500, "e1");
    expect(blasts).toEqual([{ id: "e1", damage: 50, radiusWu: 90 }]);
    // The window pays once.
    noteTalentEnemyDied(1600, "e1");
    expect(blasts).toHaveLength(1);
  });

  it("does not blast a death after the burn window has closed", () => {
    install({
      elementSpellBurn: {
        burnPct: 20,
        burnMs: 3000,
        explodePct: 50,
        radiusWu: 90,
      },
    });
    const blasts: Blast[] = [];
    setTalentSceneHooks(sceneHooks({ blasts }));
    noteTalentMovement(1000, false);
    noteTalentSpellHit("e1", 100, "fire");
    noteTalentEnemyDied(4000, "e1");
    expect(blasts).toEqual([]);
  });
});

describe("Warlock", () => {
  it("stretches stuns and slows by 20%", () => {
    install({ controlDurationPct: 20 });
    expect(talentControlDurationMult()).toBeCloseTo(1.2);
    const status = new EnemySpellStatusMap();
    status.applyStun("e1", 1000);
    status.applySlow("e2", 0.3, 1000);
    status.tick(1100);
    expect(status.isStunned("e1")).toBe(true);
    expect(status.isSlowed("e2")).toBe(true);
    status.tick(200);
    expect(status.isStunned("e1")).toBe(false);
    expect(status.isSlowed("e2")).toBe(false);
  });

  it("leaves controls alone when the pact is not learned", () => {
    expect(talentControlDurationMult()).toBe(1);
  });
});

describe("Reckless Spellweaving", () => {
  it("pays its crit chance and crit damage on spell hits only", () => {
    install({
      spellCritChancePct: 4,
      spellCritDamagePct: 10,
      spellCritDamagePerKillPct: 1,
    });
    expect(talentCritChanceBonusPct("e", SPELL)).toBe(4);
    expect(talentCritChanceBonusPct("e", MELEE)).toBe(0);
    expect(talentCritDamageBonusPct("spell")).toBe(10);
    expect(talentCritDamageBonusPct("weapon")).toBe(0);
    noteTalentEnemyKilled(1000, MELEE);
    noteTalentEnemyKilled(1100, MELEE);
    expect(talentCritDamageBonusPct("spell")).toBe(12);
    expect(talentCritDamageBonusPct("weapon")).toBe(0);
  });

  it("casts the free spell only on a heads flip", () => {
    install({
      coin: { winChancePct: 100, payoutMs: 2000, penaltyMs: 2000 },
      coinHeadsFreeSpell: { spellId: "fire_nova" },
    });
    const freeCasts: string[] = [];
    setTalentSceneHooks(sceneHooks({ freeCasts }));
    noteTalentMovement(1000, false);
    noteTalentCrit("e", "spell", 10, 50, 100, "blast");
    expect(freeCasts).toEqual(["fire_nova"]);
  });
});

describe("Last Ember", () => {
  it("fires its free burst once a night below 25% HP", () => {
    install({
      lowHpFreeCasts: {
        hpPct: 25,
        spellId: "chain_lightning",
        casts: 3,
        intervalMs: 200,
      },
    });
    const bursts: Array<{
      spellId: string;
      casts: number;
      intervalMs: number;
    }> = [];
    setTalentSceneHooks(sceneHooks({ bursts }));
    const player = {
      hp: 50,
      maxHp: 100,
      alive: true,
    } as unknown as Damageable;
    setTalentPlayer(player);
    talentNightTick(1000);
    expect(bursts).toEqual([]);
    player.hp = 20;
    talentNightTick(2000);
    expect(bursts).toEqual([
      { spellId: "chain_lightning", casts: 3, intervalMs: 200 },
    ]);
    talentNightTick(3000);
    expect(bursts).toHaveLength(1);
  });
});
