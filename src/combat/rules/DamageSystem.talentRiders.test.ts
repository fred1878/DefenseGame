import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyGearLoadout, resetGearRuntime } from "../../gear/gearRuntime";
import { createEmptyGear } from "../../gear/saveGear";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import {
  resetTalentCombat,
  setTalentAbilities,
  setTalentSceneHooks,
  type TalentSceneHooks,
} from "../../talents/talentCombat";
import {
  applyDamage,
  playerSpellHit,
  playerWeaponHit,
  type Damageable,
  type DamageType,
} from "./DamageSystem";

/** One landed hit, as the target saw it. */
type RecordedHit = {
  amount: number;
  type: DamageType;
  cause: string;
  delivery: string;
};

function makeTarget(): { d: Damageable; hits: RecordedHit[] } {
  const hits: RecordedHit[] = [];
  const d: Damageable = {
    id: "e1",
    hp: 10_000,
    maxHp: 10_000,
    alive: true,
    team: "enemy",
    onDamaged: (amount, hit) => {
      hits.push({
        amount,
        type: hit.type,
        cause: hit.cause,
        delivery: hit.delivery,
      });
    },
  };
  return { d, hits };
}

/** Scene hooks with only the melee-reach query under test. */
function sceneHooks(inReach: boolean, seen: number[]): TalentSceneHooks {
  return {
    controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
    spawnKeg: () => undefined,
    applyBurn: () => undefined,
    applyBleed: () => undefined,
    isBurning: () => false,
    inMeleeRange: (_id, extraWu) => {
      seen.push(extraWu);
      return inReach;
    },
    reflectHit: () => undefined,
    stunLine: () => undefined,
    coinFlip: () => undefined,
  };
}

const install = (patch: Partial<TalentAbilities>) =>
  setTalentAbilities({ ...emptyAbilities(), ...patch });

/** A build whose only stat is the one the rider borrows. */
function withModifier(stat: "spellPowerPct" | "classDamagePct"): void {
  applyGearLoadout(createEmptyGear(), undefined, {
    modifiers:
      stat === "spellPowerPct"
        ? [{ stat: "spellPowerPct", value: 40 }]
        : [{ stat: "classDamagePct", class: "physical", value: 20 }],
    procs: [],
  });
}

beforeEach(() => {
  resetGearRuntime();
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setTalentSceneHooks(null);
  setTalentAbilities(emptyAbilities());
  resetGearRuntime();
});

describe("Fury of Flames elemental rider", () => {
  it("repeats a melee hit in a random element worth the spell power bonus", () => {
    withModifier("spellPowerPct");
    install({ meleeElementalRider: true });
    // 0.99 picks the last element of the three (shadow).
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { d, hits } = makeTarget();
    applyDamage(d, playerWeaponHit(100, "slashing", "melee"));
    expect(hits).toEqual([
      { amount: 100, type: "slashing", cause: "weapon", delivery: "melee" },
      // A talent hit, so it can never feed a rider of its own.
      { amount: 40, type: "shadow", cause: "talent", delivery: "melee" },
    ]);
  });

  it("pays nothing and rolls no element without spell power", () => {
    install({ meleeElementalRider: true });
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { d, hits } = makeTarget();
    applyDamage(d, playerWeaponHit(100, "slashing", "melee"));
    expect(hits).toHaveLength(1);
    // A rider that pays nothing must not spend a draw on its element.
    expect(rnd).not.toHaveBeenCalled();
  });

  it("stays off shots and spells", () => {
    withModifier("spellPowerPct");
    install({ meleeElementalRider: true });
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const shot = makeTarget();
    applyDamage(shot.d, playerWeaponHit(100, "slashing", "projectile"));
    const spell = makeTarget();
    applyDamage(spell.d, playerSpellHit(100, "fire", "blast"));
    expect(shot.hits).toHaveLength(1);
    expect(spell.hits).toHaveLength(1);
  });
});

describe("Fury of Flames physical rider", () => {
  it("adds slashing damage to a spell landing inside reach plus its range", () => {
    withModifier("classDamagePct");
    install({ spellPhysicalRider: { rangeWu: 30 } });
    const seen: number[] = [];
    setTalentSceneHooks(sceneHooks(true, seen));
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { d, hits } = makeTarget();
    applyDamage(d, playerSpellHit(100, "fire", "blast"));
    // The node's own reach is what the scene is asked about.
    expect(seen).toEqual([30]);
    expect(hits).toEqual([
      { amount: 100, type: "fire", cause: "spell", delivery: "blast" },
      { amount: 20, type: "slashing", cause: "talent", delivery: "blast" },
    ]);
  });

  it("leaves a spell outside that reach alone", () => {
    withModifier("classDamagePct");
    install({ spellPhysicalRider: { rangeWu: 30 } });
    const seen: number[] = [];
    setTalentSceneHooks(sceneHooks(false, seen));
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { d, hits } = makeTarget();
    applyDamage(d, playerSpellHit(100, "fire", "blast"));
    expect(seen).toEqual([30]);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.type).toBe("fire");
  });

  it("does not ride on a weapon hit", () => {
    withModifier("classDamagePct");
    install({ spellPhysicalRider: { rangeWu: 30 } });
    const seen: number[] = [];
    setTalentSceneHooks(sceneHooks(true, seen));
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { d, hits } = makeTarget();
    applyDamage(d, playerWeaponHit(100, "impact", "melee"));
    expect(seen).toEqual([]);
    expect(hits.map((h) => h.type)).toEqual(["impact"]);
  });
});
