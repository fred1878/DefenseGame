import { describe, expect, it } from "vitest";
import { setSpellCatalog, type SpellId } from "../../content/spells";
import { createEmptyGear } from "../../gear/saveGear";
import type { SaveGear, StatBonus } from "../../gear/gearTypes";
import {
  calibrationOffset,
  calibrationSteepness,
  combinedPressureRatio,
  consumableBoost,
  crowdTargets,
  DEFAULT_POWER_MODEL,
  gearMechanicPower,
  nightPressure,
  playerPower,
  spellAreaWu2,
  autoCastRates,
  spellCastDamage,
  spellDpsFor,
  winChance,
} from "./power";
import { autoCastOrder } from "./spellBars";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import type { NightDifficulty } from "./simData";
import { loadSimFixture } from "./simFixture";
import { getConsumablesConfig } from "../../gear/consumables";

const data = loadSimFixture();

function gearWith(
  items: {
    uid: number;
    baseId: string;
    affixes?: { id: string; value: number; spell?: string }[];
    uniqueId?: string;
    rarity?: "common" | "legendary";
  }[],
  slots: Record<string, number>,
): SaveGear {
  return {
    items: items.map((i) => ({
      uid: i.uid,
      baseId: i.baseId,
      rarity: i.rarity ?? "common",
      itemLevel: 5,
      affixes: i.affixes ?? [],
      ...(i.uniqueId ? { uniqueId: i.uniqueId } : {}),
    })),
    equipped: slots,
    nextUid: 100,
  };
}

/** The control and exposure terms on (the fitted defaults set them to 0). */
const CC_MODEL = { ...DEFAULT_POWER_MODEL, crowdControl: 0.3, exposure: 0.5 };

const night: NightDifficulty = {
  night: 1,
  rewardGold: 10,
  enemyCount: 4,
  totalHp: 300,
  totalDamage: 40,
  totalWallDamage: 20,
  spawnSpanSec: 10,
};

describe("power", () => {
  it("rates the bare player from the fixture player rows", () => {
    const p = playerPower(data.catalog, createEmptyGear());
    const dmg = DEFAULT_POWER_MODEL.damageCalibration;
    // 15 dmg / (120+120+260 ms) = 30 DPS melee; 12 / 530 ms ranged, then
    // scaled by the measured damage calibration.
    expect(p.meleeDps).toBeCloseTo(30 * dmg);
    expect(p.rangedDps).toBeCloseTo((12 / 0.53) * dmg);
    expect(p.weaponDps).toBeCloseTo(30 * dmg);
    expect(p.procDps).toBe(0);
    expect(p.spellMult).toBe(1);
    expect(p.spells.length).toBeGreaterThan(0);
    // The bar sets its own cast shares, so the sum uses the build's, not the
    // model's fitted ones.
    expect(p.spellDps).toBeCloseTo(
      p.spells.reduce(
        (a, s) =>
          a +
          spellDpsFor(
            s,
            DEFAULT_POWER_MODEL,
            p.castStillShare,
            p.castMovingShare,
          ),
        0,
      ) * dmg,
    );
    // Every damaging spell on the bar is priced, not one filler; placed
    // objects (the totem) still stay out.
    expect(p.spells.map((s) => s.id)).not.toContain("water_totem");
    expect(p.spells.map((s) => s.id)).toContain("ice_bolt");
    // Moving: only instant spells (fire nova) fire.
    expect(
      p.spells.find((s) => s.id === "fire_nova")!.movingDps,
    ).toBeGreaterThan(0);
    expect(p.spells.find((s) => s.id === "fire_bolt")!.movingDps).toBe(0);
    expect(
      p.spells.find((s) => s.id === "fire_bolt")!.stillDps,
    ).toBeGreaterThan(0);
    expect(p.meleeBest).toBe(true);
    // 121° arc × 93 wu reach.
    expect(p.meleeAreaWu2).toBeCloseTo((121 / 360) * Math.PI * 93 ** 2);
    // The starting bar holds no slow, root or stun, so the bare player has no
    // crowd control until a control spell or an arc bomb joins the bar.
    expect(p.ccUptime).toBe(0);
    expect(p.ehp).toBe(100);
    expect(p.damageReduction).toBe(0);
  });

  it("adds armour, attack speed, spell power and burn procs", () => {
    const gear = gearWith(
      [
        {
          uid: 1,
          baseId: "chainmail",
          affixes: [
            { id: "sturdy", value: 20 },
            { id: "arcane", value: 10 },
          ],
        },
        {
          uid: 2,
          baseId: "iron_sword",
          affixes: [
            { id: "of_haste", value: 10 },
            { id: "of_embers", value: 8 },
          ],
        },
      ],
      { chest: 1, meleeWeapon: 2 },
    );
    const p = playerPower(data.catalog, gear);
    expect(p.armour).toBeGreaterThan(20);
    expect(p.damageReduction).toBeGreaterThan(0);
    expect(p.ehp).toBeGreaterThan(100);
    expect(p.attackSpeedPct).toBe(10);
    expect(p.spellPowerPct).toBe(10);
    expect(p.spellMult).toBeGreaterThan(1.09);
    expect(p.procDps).toBeGreaterThan(0);
  });

  it("adds talent bonuses and shortens spell cooldowns", () => {
    const base = playerPower(data.catalog, createEmptyGear());
    const p = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      {
        modifiers: [
          { stat: "meleeDamage", value: 3 },
          { stat: "cooldownPct", value: 20 },
        ],
        procs: [],
      },
    );
    expect(p.meleeDps).toBeGreaterThan(base.meleeDps);
    expect(p.spellDps).toBeGreaterThan(base.spellDps);
    const capped = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      {
        modifiers: [{ stat: "cooldownPct", value: 500 }],
        procs: [],
      },
    );
    expect(Number.isFinite(capped.spellDps)).toBe(true);
    expect(capped.spellDps).toBeGreaterThan(p.spellDps);
  });

  it("turns slow and stun procs into crowd-control uptime", () => {
    const p = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      {
        modifiers: [],
        procs: [
          { kind: "slow", chancePct: 40, slowPct: 35, ms: 1500 },
          { kind: "stun", chancePct: 15, ms: 400 },
        ],
      },
    );
    expect(p.ccUptime).toBeGreaterThan(0);
    expect(p.ccUptime).toBeLessThanOrEqual(1);
    const lots = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      {
        modifiers: [],
        procs: [{ kind: "stun", chancePct: 100, ms: 60000 }],
      },
    );
    expect(lots.ccUptime).toBe(1);
  });

  it("prices bomb knockback as crowd control (Fuse Cutter)", () => {
    const plain = playerPower(data.catalog, createEmptyGear());
    const fuseCutter = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      { modifiers: [{ stat: "bombKnockbackPct", value: 80 }], procs: [] },
    );
    expect(plain.bombKnockbackMult).toBe(1);
    expect(fuseCutter.bombKnockbackMult).toBeCloseTo(1.8, 5);
    const bomb = { healHp: 0, bombDamage: 60, bombCount: 1 };
    const pushed = nightPressure(plain, night, 100, CC_MODEL, {
      ...bomb,
      bombKnockbackWu: 120,
    });
    const still = nightPressure(plain, night, 100, CC_MODEL, bomb);
    // The push costs no damage: the blast's knockback is control, so it shows
    // up as less damage taken.
    expect(pushed.offenceRatio).toBeCloseTo(still.offenceRatio, 6);
    expect(pushed.defenceRatio).toBeGreaterThan(still.defenceRatio);
    // Fuse Cutter's +80% bomb knockback pushes the same bomb further.
    const cut = nightPressure(fuseCutter, night, 100, CC_MODEL, {
      ...bomb,
      bombKnockbackWu: 120,
    });
    expect(cut.defenceRatio).toBeGreaterThan(pushed.defenceRatio);
  });

  it("prices reflect and bombs off their own spell def, not the bar average", () => {
    const bonus = {
      modifiers: [
        { stat: "spellPowerPct" as const, value: 50 },
        { stat: "blastDamagePct" as const, value: 20 },
        {
          stat: "elementDamagePct" as const,
          element: "frost" as const,
          value: 100,
        },
        { stat: "spellDamagePct" as const, spell: "fire_bolt", value: 100 },
      ],
      procs: [],
    };
    const p = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      bonus,
    );
    // Stolen Frame's reflect is arcane spell power only: no fire/frost element
    // and no named-spell bonus from the bar.
    expect(p.reflectMult).toBeCloseTo(1.5, 5);
    // The bar average is lifted by fire element and fire_bolt's named bonus.
    expect(p.spellMult).toBeGreaterThan(p.reflectMult);
    // A bomb blast takes spell power, the blast bonus and its own element.
    expect(p.bombElementMult.fire).toBeCloseTo(1.5 * 1.2, 5);
    expect(p.bombElementMult.frost).toBeCloseTo(1.5 * 1.2 * 2, 5);

    const reflect = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      bonus,
      {
        ...emptyAbilities(),
        dodge: { chancePct: 100 },
        reflectIgnoredHit: { stunMs: 1000 },
      },
    );
    const plain = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      bonus,
    );
    const fightSec = night.spawnSpanSec + DEFAULT_POWER_MODEL.graceSec;
    const reflectDps =
      (night.totalDamage * DEFAULT_POWER_MODEL.threatScale * p.reflectMult) /
      fightSec;
    const requiredDps = night.totalHp / fightSec;
    // One enemy at a time: no crowd feedback, so the reflected DPS shows up
    // directly in the offence ratio.
    const solo = { ...night, enemyCount: 1 };
    const reflectNight = nightPressure(reflect, solo, 100);
    const plainNight = nightPressure(plain, solo, 100);
    expect(reflectNight.offenceRatio - plainNight.offenceRatio).toBeCloseTo(
      reflectDps / requiredDps,
      5,
    );

    const consumables = getConsumablesConfig().items;
    const fireDef = Object.values(consumables).find(
      (d) => d.bomb?.damageType === "fire",
    )!;
    const boost = consumableBoost(consumables, { [fireDef.id]: 1 });
    expect(boost.bombs).toEqual([
      {
        damage: fireDef.bomb!.damage,
        damageType: "fire",
        radiusWu: fireDef.bomb!.radiusWu,
      },
    ]);
    const bombNight = nightPressure(p, night, 100, DEFAULT_POWER_MODEL, boost);
    const frostBomb = nightPressure(p, night, 100, DEFAULT_POWER_MODEL, {
      ...boost,
      bombs: boost.bombs!.map((b) => ({ ...b, damageType: "frost" as const })),
    });
    expect(frostBomb.offenceRatio).toBeGreaterThan(bombNight.offenceRatio);
    const tinyBomb = nightPressure(p, night, 100, DEFAULT_POWER_MODEL, {
      ...boost,
      bombs: boost.bombs!.map((b) => ({ ...b, radiusWu: 1 })),
    });
    expect(bombNight.offenceRatio).toBeGreaterThan(tinyBomb.offenceRatio);
  });

  it("counts a blast spell's knockback as crowd control", () => {
    const plain = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      emptyAbilities(),
      ["fire_bolt"],
    );
    const blast = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      emptyAbilities(),
      ["combustion", "fire_bolt"],
    );
    // combustion is an instant blast with 110 wu knockback; fire_bolt's push
    // is single-target, so it is not crowd control.
    expect(plain.ccUptime).toBe(0);
    expect(blast.ccUptime).toBeGreaterThan(plain.ccUptime);
    expect(
      nightPressure(blast, night, 100, CC_MODEL).defenceRatio,
    ).toBeGreaterThan(nightPressure(plain, night, 100, CC_MODEL).defenceRatio);
  });

  it("prices Survivor's armour, winds, hit buffer and rebuke", () => {
    const withAbilities = (abilities: TalentAbilities) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        undefined,
        abilities,
      );
    const base = withAbilities(emptyAbilities());
    const survivor = withAbilities({
      ...emptyAbilities(),
      armourStacks: { armourPerRank: 9, maxStacks: 3, ms: 6000 },
      gritStacks: { perStack: 0.75, maxStacks: 4, holdMs: 6000 },
      windHeals: [{ hpPct: 10, healPct: 20, ms: 4000 }],
      healingReceived: { pct: 10 },
      nineLives: { hits: 8 },
      thunderousRebuke: {
        hits: 5,
        weaponDamagePct: 200,
        maxHpPct: 15,
        knockbackWu: 70,
        radiusWu: 140,
      },
    });
    // Adaptive Armor is live armour: 9 a rank × 3 stacks, half up on average.
    expect(survivor.armour).toBeCloseTo(base.armour + 13.5, 5);
    // A wind is max-HP healing, and Iron Stomach multiplies it.
    expect(survivor.windHp).toBeCloseTo(survivor.maxHp * 0.2 * 1.1, 5);
    expect(survivor.ehp).toBeGreaterThan(base.ehp * 1.2);
    expect(survivor.flatDamageReduction).toBeGreaterThan(
      base.flatDamageReduction,
    );
    const plainNight = nightPressure(base, night, 100);
    const tankNight = nightPressure(survivor, night, 100);
    expect(tankNight.defenceRatio).toBeGreaterThan(
      plainNight.defenceRatio * 1.3,
    );
    // Rebuke turns hits taken into damage, so a tank night kills faster.
    expect(tankNight.offenceRatio).toBeGreaterThan(plainNight.offenceRatio);
    // Shieldwall only turns away damage in a full mail set.
    const guardOnly = withAbilities({
      ...emptyAbilities(),
      mailRangedGuard: { reductionPct: 25 },
    });
    expect(nightPressure(guardOnly, night, 100).defenceRatio).toBeCloseTo(
      nightPressure(withAbilities(emptyAbilities()), night, 100).defenceRatio,
      6,
    );
  });

  it("prices Last Stand's damage and keeps Undying Will out of Rebuke", () => {
    const withAbilities = (abilities: TalentAbilities) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        undefined,
        abilities,
      );
    const base = withAbilities(emptyAbilities());
    const cornered = withAbilities({
      ...emptyAbilities(),
      cornered: { hpPct: 35, damagePct: 40, flatReduction: 0 },
    });
    // 40% at the low-HP share of a fight (20%) is +8% on every damage source.
    const lowHpMult = 1 + 0.4 * DEFAULT_POWER_MODEL.lowHpShare;
    expect(cornered.meleeDps).toBeCloseTo(base.meleeDps * lowHpMult, 6);
    expect(cornered.spellDps).toBeCloseTo(base.spellDps * lowHpMult, 6);

    const rebuke = {
      hits: 5,
      weaponDamagePct: 200,
      maxHpPct: 15,
      knockbackWu: 70,
      radiusWu: 140,
    };
    const plain = withAbilities({
      ...emptyAbilities(),
      thunderousRebuke: rebuke,
    });
    const undying = withAbilities({
      ...emptyAbilities(),
      thunderousRebuke: rebuke,
      lowHpMeleeDamage: { maxBonusPct: 30, fromHpPct: 50 },
    });
    // Undying Will pays melee swings, not the shockwave's per-hit damage.
    expect(undying.meleeHitDamage).toBeCloseTo(plain.meleeHitDamage, 6);
    expect(undying.meleeDps).toBeGreaterThan(plain.meleeDps);
  });

  it("uses the ranged weapon's procs when ranged is stronger", () => {
    const gear = gearWith(
      [
        {
          uid: 1,
          baseId: "heavy_crossbow",
          affixes: [
            { id: "keen", value: 40 },
            { id: "of_embers", value: 8 },
          ],
        },
      ],
      { rangedWeapon: 1 },
    );
    const p = playerPower(data.catalog, gear);
    expect(p.rangedDps).toBeGreaterThan(p.meleeDps);
    expect(p.procDps).toBeGreaterThan(0);
  });

  it("falls back to a spell multiplier of 1 with no damaging bar spells", () => {
    setSpellCatalog([]);
    try {
      const p = playerPower(data.catalog, createEmptyGear());
      expect(p.spellMult).toBe(1);
    } finally {
      setSpellCatalog(data.spells);
    }
  });

  it("turns power into a pressure ratio and win chance", () => {
    const p = playerPower(data.catalog, createEmptyGear());
    const easy = nightPressure(p, night, 100);
    expect(easy.requiredDps).toBeCloseTo(
      300 / (night.spawnSpanSec + DEFAULT_POWER_MODEL.graceSec),
    );
    expect(easy.powerRatio).toBeGreaterThan(1);
    expect(easy.winChance).toBeGreaterThan(0.5);
    const boosted = nightPressure(p, night, 100, DEFAULT_POWER_MODEL, {
      healHp: 100,
      bombDamage: 100,
    });
    expect(boosted.offenceRatio).toBeGreaterThan(easy.offenceRatio);
    expect(boosted.defenceRatio).toBeGreaterThan(easy.defenceRatio);
    const empty = nightPressure(
      p,
      { ...night, totalHp: 0, totalDamage: 0, totalWallDamage: 0 },
      100,
    );
    // A night with nothing to beat is capped at the safe-ratio sentinel, not
    // infinite, so the win chance reads as certain instead of turning NaN.
    expect(empty.offenceRatio).toBeGreaterThan(100);
    expect(Number.isFinite(empty.offenceRatio)).toBe(true);
    // Lifesteal heals a share of weapon damage over the fight into EHP.
    const leech = nightPressure({ ...p, lifestealPct: 10 }, night, 100);
    expect(leech.defenceRatio).toBeGreaterThan(easy.defenceRatio);
    expect(p.lifestealPct).toBe(0);
  });

  it("lets area attacks hit crowds and fast kills cut incoming damage", () => {
    const p = playerPower(data.catalog, createEmptyGear());
    const crowd: NightDifficulty = {
      ...night,
      enemyCount: 40,
      totalHp: 4000,
      totalDamage: 400,
      totalWallDamage: 200,
    };
    // Full melee crowd hits and a modest crowd area for the checks below.
    const m = { ...CC_MODEL, weaponCrowd: 1, crowdAreaWu2: 40000 };
    const r = nightPressure(p, crowd, 100, m);
    expect(r.alive).toBeGreaterThan(1);
    expect(r.weaponTargets).toBeGreaterThan(1);
    // `spellUptime` scales the spells in `effectiveDps` but not in
    // `offenceDps` (paper DPS), so the single-target baseline is the same
    // fight at one enemy.
    expect(r.effectiveDps).toBeGreaterThan(
      nightPressure(p, { ...crowd, enemyCount: 1 }, 100, m).effectiveDps,
    );
    const ranged = nightPressure({ ...p, meleeBest: false }, crowd, 100, m);
    expect(ranged.weaponTargets).toBe(1);
    // The fitted default counts the whole arc: `weaponCrowd` sits on the top
    // of its grid at 1 after the 11 Dec 2026 refit. At 0 a swing hits one
    // enemy, the pre-refit default.
    expect(nightPressure(p, crowd, 100).weaponTargets).toBeGreaterThan(1);
    expect(
      nightPressure(p, crowd, 100, { ...m, weaponCrowd: 0 }).weaponTargets,
    ).toBe(1);
    // A tighter crowd (smaller spread area) means more targets per swing.
    const tight = nightPressure(p, crowd, 100, { ...m, crowdAreaWu2: 5000 });
    expect(tight.effectiveDps).toBeGreaterThan(r.effectiveDps);
    // Exposure 0 is the old flat threat; with exposure, faster kills defend.
    const flat = nightPressure(p, crowd, 100, { ...m, exposure: 0 });
    expect(flat.defenceRatio).not.toBeCloseTo(r.defenceRatio);
    // Slow / stun procs take a share off incoming damage.
    const cc = nightPressure({ ...p, ccUptime: 0.5 }, crowd, 100, m);
    expect(cc.defenceRatio).toBeGreaterThan(r.defenceRatio);
    // One enemy: everything is single target.
    const solo = nightPressure(p, { ...night, enemyCount: 1 }, 100, m);
    expect(solo.alive).toBe(1);
    expect(solo.weaponTargets).toBe(1);
    expect(crowdTargets(1, 1000, DEFAULT_POWER_MODEL)).toBe(1);
    expect(crowdTargets(10, 0, DEFAULT_POWER_MODEL)).toBe(1);
    expect(crowdTargets(11, 1e9, DEFAULT_POWER_MODEL)).toBe(11);
  });

  it("prices HP sitting in elites as a duel, not a crowd", () => {
    const p = playerPower(data.catalog, createEmptyGear());
    const crowd: NightDifficulty = {
      ...night,
      enemyCount: 40,
      totalHp: 4000,
      totalDamage: 400,
      totalWallDamage: 200,
    };
    // `exposure: 0` holds incoming damage flat across kill times: at the
    // shipped 1.5 the crowd also changes the kill time, so more than the
    // crowd's damage would move.
    const m = {
      ...DEFAULT_POWER_MODEL,
      weaponCrowd: 1,
      crowdAreaWu2: 40000,
      exposure: 0,
    };
    const chaff = nightPressure(p, { ...crowd, eliteHpShare: 0 }, 100, m);
    // Half the night's HP is in one big body: no extra bodies per swing.
    const elites = nightPressure(p, { ...crowd, eliteHpShare: 0.5 }, 100, m);
    expect(elites.weaponTargets).toBeLessThan(chaff.weaponTargets);
    expect(elites.effectiveDps).toBeLessThan(chaff.effectiveDps);
    // Only the crowd is repriced, so the damage the night deals is unchanged.
    expect(elites.defenceRatio).toBe(chaff.defenceRatio);
    expect(elites.powerRatio).toBeLessThan(chaff.powerRatio);
    // All elite: exactly single target, whatever the crowd knobs say.
    const duel = nightPressure(p, { ...crowd, eliteHpShare: 1 }, 100, m);
    expect(duel.weaponTargets).toBe(1);
  });

  it("prices a night's composition, not only its totals", () => {
    const p = playerPower(data.catalog, createEmptyGear());
    const meleeNight: NightDifficulty = {
      ...night,
      composition: { rangedDamageShare: 0 },
    };
    const rangedNight: NightDifficulty = {
      ...night,
      composition: { rangedDamageShare: 0.6 },
    };
    // The night carries its mix even when the model does not price it.
    const unpriced = { ...DEFAULT_POWER_MODEL, rangedThreat: 0 };
    expect(nightPressure(p, rangedNight, 100, unpriced).threatDamage).toBe(
      nightPressure(p, meleeNight, 100, unpriced).threatDamage,
    );
    const reach = { ...DEFAULT_POWER_MODEL, rangedThreat: 1 };
    const plain = nightPressure(p, meleeNight, 100, reach);
    const priced = nightPressure(p, rangedNight, 100, reach);
    // 60% of the damage arrives over the wall: 1.6× the bare total.
    expect(priced.threatDamage).toBeCloseTo(night.totalDamage * 1.6);
    expect(priced.defenceRatio).toBeLessThan(plain.defenceRatio);
    // The knob is signed, so the fit can say range is the cheaper answer.
    const cheaper = nightPressure(p, rangedNight, 100, {
      ...DEFAULT_POWER_MODEL,
      rangedThreat: -0.5,
    });
    expect(cheaper.threatDamage).toBeCloseTo(night.totalDamage * 0.7);
  });

  it("prices wide-arc and sweeping talents from the swing a pack allows", () => {
    const crowd: NightDifficulty = {
      ...night,
      enemyCount: 40,
      totalHp: 4000,
      totalDamage: 400,
      totalWallDamage: 200,
    };
    const plain = playerPower(data.catalog, createEmptyGear());
    const arcAbilities = {
      ...emptyAbilities(),
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
    };
    const arc = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      arcAbilities,
    );
    const withSweep = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      { ...arcAbilities, sweeping: { chancePct: 45 } },
    );
    const plainNight = nightPressure(plain, crowd, 100);
    const arcNight = nightPressure(arc, crowd, 100);
    const sweepNight = nightPressure(withSweep, crowd, 100);
    expect(arcNight.effectiveDps).toBeGreaterThan(plainNight.effectiveDps);
    expect(sweepNight.effectiveDps).toBeGreaterThan(arcNight.effectiveDps);
    // The same talent is worth more the wider the swing: arc is not free.
    // (A 40-enemy night already caps the stacks, so compare a mid-sized pack.)
    const pack: NightDifficulty = {
      ...night,
      enemyCount: 20,
      totalHp: 3000,
      totalDamage: 300,
      totalWallDamage: 150,
    };
    const narrowSwing = nightPressure(arc, pack, 100);
    const wideSwing = nightPressure(
      { ...arc, meleeAreaWu2: arc.meleeAreaWu2 * 1.3 },
      pack,
      100,
    );
    expect(wideSwing.effectiveDps).toBeGreaterThan(narrowSwing.effectiveDps);
    // Nothing to sweep in a single-enemy night.
    const solo = nightPressure(withSweep, { ...night, enemyCount: 1 }, 100);
    expect(solo.effectiveDps).toBeCloseTo(
      nightPressure(plain, { ...night, enemyCount: 1 }, 100).effectiveDps,
      5,
    );
  });

  it("prices Kairos resets, control, dodge and death cheats", () => {
    const base = playerPower(data.catalog, createEmptyGear());
    const kairos = {
      ...emptyAbilities(),
      slowStrength: { pct: 9, aoeRadiusPct: 30 },
      stunDouble: { chancePct: 30, multiplier: 2 },
      timeStop: { cooldownMs: 10_000, radiusWu: 130, stunMs: 700 },
      cooldownReset: { cooldownMs: 12_000 },
      dodge: { chancePct: 15 },
      slowTrail: {
        dropMs: 250,
        lifeMs: 1500,
        radiusWu: 26,
        slowPct: 25,
      },
      lineStun: { chancePct: 20, stunMs: 500, widthWu: 35, lengthWu: 200 },
    };
    const withAbilities = (abilities: TalentAbilities) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        undefined,
        abilities,
      );
    const p = withAbilities(kairos);
    // Stutter replays the bar with every cooldown cleared on the pulse.
    expect(p.spellDps).toBeGreaterThan(base.spellDps);
    // De-sync turns 15% of hits into no damage.
    expect(p.ehp).toBeCloseTo(base.ehp / 0.85, 5);
    // Stopped Clock, Kairos' Due and Echo Step hold enemies the procs do not.
    expect(p.ccUptime).toBeGreaterThan(0);
    expect(p.ccUptime).toBeGreaterThan(
      withAbilities({
        ...emptyAbilities(),
        slowStrength: kairos.slowStrength,
      }).ccUptime,
    );
    const plainNight = nightPressure(base, night, 100);
    const kairosNight = nightPressure(p, night, 100);
    expect(kairosNight.offenceRatio).toBeGreaterThan(plainNight.offenceRatio);
    expect(kairosNight.defenceRatio).toBeGreaterThan(plainNight.defenceRatio);
    // Second Chance / Rewind survive a killing blow.
    const rewind = withAbilities({
      ...kairos,
      rewind: { windowMs: 3000, wardMs: 1000 },
    });
    expect(nightPressure(rewind, night, 100).defenceRatio).toBeGreaterThan(
      kairosNight.defenceRatio,
    );
    // Stolen Frame throws ignored hits back at their attackers.
    const reflect = withAbilities({
      ...kairos,
      reflectIgnoredHit: { stunMs: 2000 },
    });
    expect(nightPressure(reflect, night, 100).offenceRatio).toBeGreaterThan(
      kairosNight.offenceRatio,
    );
  });

  it("prices Wager's crit luck and the coin's payout and cut", () => {
    const base = playerPower(data.catalog, createEmptyGear());
    const withAbilities = (abilities: TalentAbilities) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        undefined,
        abilities,
      );
    const wager = withAbilities({
      ...emptyAbilities(),
      critReroll: { chancePct: 80 },
      sureCrit: { hits: 11 },
      coin: {
        winChancePct: 50,
        payoutMs: 2500,
        penaltyMs: 2500,
      },
      coinBiasPct: 25,
    });
    // A reroll and a sure crit both raise the expected crit rate, so the
    // crit multiplier pays for them.
    expect(wager.critChancePct).toBeGreaterThan(base.critChancePct);
    expect(wager.critMult).toBeGreaterThan(base.critMult);
    const plainNight = nightPressure(base, night, 100);
    const wagerNight = nightPressure(wager, night, 100);
    expect(wagerNight.effectiveDps).toBeGreaterThan(plainNight.effectiveDps);
    // A coin that only ever comes up tails is a cost, not a bonus.
    const cutOnly = withAbilities({
      ...emptyAbilities(),
      coin: {
        winChancePct: 0,
        payoutMs: 2500,
        penaltyMs: 2500,
      },
    });
    expect(nightPressure(cutOnly, night, 100).effectiveDps).toBeLessThan(
      plainNight.effectiveDps,
    );
    // Wildcard flips the coin on failed crits, so coin uptime rises. A fair
    // coin with equal payout and cut has no expected bonus; bias the coin so
    // more uptime pays.
    const coinBuild = {
      ...emptyAbilities(),
      coin: {
        winChancePct: 50,
        payoutMs: 400,
        penaltyMs: 400,
      },
      coinBiasPct: 25,
    };
    const coinOnly = withAbilities(coinBuild);
    const coinWildcard = withAbilities({
      ...coinBuild,
      wildcard: { chancePct: 100 },
    });
    expect(coinWildcard.critChancePct).toBe(coinOnly.critChancePct);
    expect(
      nightPressure(coinWildcard, night, 100).effectiveDps,
    ).toBeGreaterThan(nightPressure(coinOnly, night, 100).effectiveDps);
  });

  it("prices spells as a control source and move speed as avoidance", () => {
    const frostBar = [
      "frost_nova",
      "deep_freeze",
      "cone_of_cold",
      "blizzard",
    ] as const satisfies readonly SpellId[];
    const plain = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      emptyAbilities(),
      frostBar,
    );
    // The frost bar slows, roots and stuns: spell control is a source.
    expect(plain.ccUptime).toBeGreaterThan(0);
    const winds = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      { ...emptyAbilities(), slowStrength: { pct: 9, aoeRadiusPct: 30 } },
      frostBar,
    );
    expect(winds.ccUptime).toBeGreaterThan(plain.ccUptime);
    // Winds also widens the control blasts, so they catch more of a crowd.
    const crowd: NightDifficulty = {
      ...night,
      enemyCount: 30,
      totalHp: 3000,
      totalDamage: 300,
      totalWallDamage: 150,
    };
    // A wide crowd spread keeps the bar's areas below the spread, so the
    // widened blasts catch more targets; at the shipped 20000 the areas
    // saturate and the bump cannot show.
    const wideSpread = { ...DEFAULT_POWER_MODEL, crowdAreaWu2: 640000 };
    expect(
      nightPressure(winds, crowd, 100, wideSpread).effectiveDps,
    ).toBeGreaterThan(
      nightPressure(plain, crowd, 100, wideSpread).effectiveDps,
    );
    // Sands of Time is priced at 60% of its moving-speed cap.
    const fast = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      {
        ...emptyAbilities(),
        movingSpeed: { rampMs: 4000, minPct: 1, maxPct: 20 },
      },
      frostBar,
    );
    expect(fast.moveSpeedPct).toBeCloseTo(12);
    expect(nightPressure(fast, night, 100).defenceRatio).toBeGreaterThan(
      nightPressure(plain, night, 100).defenceRatio,
    );
  });

  it("prices Destruction's crit, burn, keg, bomb and stillness talents", () => {
    const base = playerPower(data.catalog, createEmptyGear());
    const withCrit = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      {
        modifiers: [
          { stat: "critChancePct", value: 25 },
          { stat: "critDamagePct", value: 50 },
        ],
        procs: [],
      },
    );
    expect(withCrit.critChancePct).toBeGreaterThan(base.critChancePct);
    expect(withCrit.critMult).toBeGreaterThan(base.critMult);
    expect(nightPressure(withCrit, night, 100).effectiveDps).toBeGreaterThan(
      nightPressure(base, night, 100).effectiveDps,
    );
    const withAbilities = (abilities: TalentAbilities) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        undefined,
        abilities,
      );
    // Combustion stacks between spell crits only: weapon crit unchanged.
    const combustion = withAbilities({
      ...emptyAbilities(),
      combustion: { critChancePct: 5, critDamagePct: 10 },
    });
    expect(combustion.weaponCritMult).toBeCloseTo(base.weaponCritMult);
    expect(combustion.spellCritMult).toBeGreaterThan(base.spellCritMult);
    expect(combustion.critChancePct).toBeGreaterThan(base.critChancePct);
    expect(combustion.critDamagePct).toBeGreaterThan(base.critDamagePct);
    // Ignite and Powder Keg leave damage behind a crit.
    const ignite = withAbilities({
      ...emptyAbilities(),
      spellCritBurn: { pctPerSec: 20 },
    });
    expect(ignite.bonusDps.length).toBe(1);
    const keg = withAbilities({
      ...emptyAbilities(),
      powderKeg: { damage: 20, fuseMs: 1500, radiusWu: 60 },
    });
    expect(keg.bonusDps[0]!.dps).toBeGreaterThan(0);
    expect(keg.bonusDps[0]!.areaWu2).toBeGreaterThan(0);
    // Kindling raises the burn part of every spell; Static Charge the whole
    // spell while the player stands still.
    const dot = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      { modifiers: [{ stat: "dotDamagePct", value: 50 }], procs: [] },
    );
    expect(dot.spellDps).toBeGreaterThan(base.spellDps);
    const stillness = withAbilities({
      ...emptyAbilities(),
      stillness: {
        rampMs: 2500,
        maxSpellDamagePct: 100,
        lightningKnockbackPct: 150,
      },
    });
    expect(stillness.spellDps).toBeGreaterThan(base.spellDps);
    // Shatterpoint / Deep Shatter need a control source; the frost bar has one.
    const frostBar = [
      "frost_nova",
      "deep_freeze",
      "cone_of_cold",
      "blizzard",
    ] as const satisfies readonly SpellId[];
    const shatter = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      {
        ...emptyAbilities(),
        damageVsControlPct: 10,
        critVsControlPct: 50,
      },
      frostBar,
    );
    const frostPlain = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      emptyAbilities(),
      frostBar,
    );
    expect(shatter.damageVsControlMult).toBeGreaterThan(1);
    expect(shatter.critChancePct).toBeGreaterThan(frostPlain.critChancePct);
    // Detonate pays only on carried bombs, and multiplies one of them.
    const detonate = {
      ...emptyAbilities(),
      empoweredBomb: { cooldownMs: 15_000, multiplier: 4 },
    };
    const bombUser = withAbilities(detonate);
    const plainNight = nightPressure(bombUser, night, 100);
    const oneBomb = nightPressure(bombUser, night, 100, DEFAULT_POWER_MODEL, {
      healHp: 0,
      bombDamage: 60,
      bombCount: 1,
    });
    const noBombs = nightPressure(bombUser, night, 100, DEFAULT_POWER_MODEL, {
      healHp: 0,
      bombDamage: 0,
      bombCount: 0,
    });
    expect(oneBomb.offenceRatio).toBeGreaterThan(noBombs.offenceRatio);
    expect(noBombs.offenceRatio).toBeCloseTo(plainNight.offenceRatio, 5);
  });

  it("prices Bone Choir's risen roster, summon HP, chorus and ally stats", () => {
    const withBonus = (
      abilities: TalentAbilities,
      modifiers: StatBonus["modifiers"] = [],
      slots?: readonly SpellId[],
    ) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        { modifiers, procs: [] },
        abilities,
        slots,
      );
    const plain = withBonus(emptyAbilities());
    const risen = {
      ...emptyAbilities(),
      zombies: 1,
      wraiths: 1,
      chorusSpeed: { pctPerAlly: 5 },
      summonMaxHp: 6,
      summonedMaxHp: { pctPerAlly: 2 },
      allyCrit: { chancePct: 20, damagePct: 100 },
      wraithLifeStealPct: 5,
    };
    const ally = withBonus(risen, [
      { stat: "attackSpeedPct", value: 20 },
      { stat: "damagePct", value: 10 },
      { stat: "allyDamagePct", value: 20 },
      { stat: "allyAttackSpeedPct", value: 10 },
      { stat: "allyFrostRiderPct", value: 20 },
      { stat: "allyMaxHpPct", value: 20 },
      { stat: "allyArmour", value: 10 },
      { stat: "allyFlatReduction", value: 3 },
      { stat: "allyLifeStealPct", value: 4 },
      { stat: "lifestealPct", value: 4 },
    ]);
    expect(ally.allyDps).toBeGreaterThan(0);
    expect(ally.wraithDps).toBeGreaterThan(ally.zombieDps);
    expect(ally.offenceDps).toBeCloseTo(
      ally.weaponDps + ally.spellDps + ally.allyDps,
      8,
    );
    expect(ally.zombieLifeStealPct).toBeCloseTo(0.5 * 4 + 4, 6);
    expect(ally.allyEhp).toBeGreaterThan(0);
    expect(ally.allyFlatReduction).toBe(3);
    expect(ally.maxHp).toBeCloseTo(
      plain.maxHp + 6 * 2 + plain.maxHp * 0.02 * 2,
      6,
    );
    // Chorus Master has a 10% attack-speed swing load on two allies.
    expect(ally.attackSpeedPct).toBeGreaterThan(plain.attackSpeedPct + 29);
    // The wraith dies the same way its body does not exist for targeting: a
    // wraith-only roster keeps its damage and adds no zombie EHP.
    expect(withBonus({ ...emptyAbilities(), wraiths: 1 }).allyEhp).toBe(0);
    // Ally crit clamps to 100%, and a negative rider/damage contribution floors
    // at zero instead of healing enemies or reducing damage below zero.
    const capped = withBonus(risen, [
      { stat: "critChancePct", value: 200 },
      { stat: "critDamagePct", value: -1000 },
      { stat: "allyFrostRiderPct", value: -20 },
    ]);
    expect(Number.isFinite(capped.allyDps)).toBe(true);
    expect(capped.allyDps).toBeGreaterThan(0);
    expect(
      withBonus({
        ...emptyAbilities(),
        zombies: 1,
        allyCrit: { chancePct: 0, damagePct: -10 },
      }).allyDps,
    ).toBeGreaterThan(0);
    // Risen bodies and their flat cut raise the night's effective HP.
    expect(nightPressure(ally, night, 100).defenceRatio).toBeGreaterThan(
      nightPressure(plain, night, 100).defenceRatio,
    );
    expect(nightPressure(ally, night, 100).effectiveDps).toBeGreaterThan(
      nightPressure(plain, night, 100).effectiveDps,
    );
  });

  it("prices Bone Choir's spell vamp, sustain and coin-heads windows", () => {
    const withBonus = (
      abilities: TalentAbilities,
      modifiers: StatBonus["modifiers"] = [],
    ) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        { modifiers, procs: [] },
        abilities,
      );
    const vampGear = withBonus(emptyAbilities(), [
      { stat: "spellVampPct", value: 5 },
    ]);
    expect(vampGear.spellVampPct).toBe(5);
    const coin = {
      winChancePct: 50,
      payoutMs: 2500,
      penaltyMs: 2500,
    };
    const requiem = withBonus(
      {
        ...emptyAbilities(),
        zombies: 1,
        wraiths: 1,
        allySpellVamp: { pct: 5, ms: 2000 },
        lowHpSpellVamp: { maxPct: 20, fromHpPct: 50 },
        coinHeadsSpellVampPct: 3,
        coin,
      },
      [{ stat: "spellVampPct", value: 5 }],
    );
    // Gear 5 + Requiem (at most one window per ally) + coin + low-HP ramp
    // (20% cap × 50% threshold / 2).
    expect(requiem.spellVampPct).toBeGreaterThan(15);
    const sustain = nightPressure(requiem, night, 100);
    const plainGear = nightPressure(vampGear, night, 100);
    expect(sustain.defenceRatio).toBeGreaterThan(plainGear.defenceRatio);
    // A coin with no chance to flip (zero crit and no wildcard) is inert.
    const inert = withBonus(
      {
        ...emptyAbilities(),
        coin,
      },
      [{ stat: "critChancePct", value: -200 }],
    );
    const noCoin = withBonus(emptyAbilities(), [
      { stat: "critChancePct", value: -200 },
    ]);
    expect(nightPressure(inert, night, 100).effectiveDps).toBeCloseTo(
      nightPressure(noCoin, night, 100).effectiveDps,
      6,
    );
    // Gear without the coin or other vamp sources still prices spell vamp.
    expect(withBonus(emptyAbilities()).spellVampPct).toBe(0);
  });

  it("prices Bone Choir control, riders, Deathless and Grave Pact", () => {
    const withBonus = (
      abilities: TalentAbilities,
      modifiers: StatBonus["modifiers"] = [],
      slots?: readonly SpellId[],
    ) =>
      playerPower(
        data.catalog,
        createEmptyGear(),
        DEFAULT_POWER_MODEL,
        { modifiers, procs: [] },
        abilities,
        slots,
      );
    const frostBar: SpellId[] = ["ice_bolt", "fire_bolt"];
    const chill = withBonus(
      {
        ...emptyAbilities(),
        zombies: 1,
        wraiths: 1,
        allyOnHitSlow: { slowPct: 40, ms: 2000, windowMs: 5000 },
      },
      [],
      frostBar,
    );
    const noChill = withBonus(
      { ...emptyAbilities(), zombies: 1, wraiths: 1 },
      [],
      frostBar,
    );
    expect(chill.ccUptime).toBeGreaterThan(noChill.ccUptime);
    // Cold Hands with no frost spell still prices zero on-hit slow.
    const dryChill = withBonus(
      {
        ...emptyAbilities(),
        zombies: 1,
        allyOnHitSlow: { slowPct: 40, ms: 2000, windowMs: 5000 },
      },
      [],
      ["fire_bolt"],
    );
    expect(dryChill.ccUptime).toBe(0);
    const aura = withBonus(
      {
        ...emptyAbilities(),
        zombies: 1,
        allySlowAura: { radiusWu: 120, slowPct: 20 },
      },
      [],
      frostBar,
    );
    expect(aura.ccUptime).toBeGreaterThan(noChill.ccUptime);
    expect(
      withBonus(
        { ...emptyAbilities(), allySlowAura: { radiusWu: 120, slowPct: 20 } },
        [],
        frostBar,
      ).ccUptime,
    ).toBe(0);
    // Necrotic Bloom repeats a share of frost spell damage as shadow, and
    // leaves a fire spell's damage alone.
    const bloom = withBonus(
      { ...emptyAbilities(), frostShadowRiderPct: 50 },
      [{ stat: "elementDamagePct", element: "shadow", value: 20 }],
      ["ice_bolt"],
    );
    const noBloom = withBonus(
      emptyAbilities(),
      [{ stat: "elementDamagePct", element: "shadow", value: 20 }],
      ["ice_bolt"],
    );
    expect(bloom.spellDps).toBeGreaterThan(noBloom.spellDps);
    const fireBloom = withBonus(
      { ...emptyAbilities(), frostShadowRiderPct: 50 },
      [],
      ["fire_bolt"],
    );
    const firePlain = withBonus(emptyAbilities(), [], ["fire_bolt"]);
    expect(fireBloom.spellDps).toBeCloseTo(firePlain.spellDps, 8);
    // Deathless needs Shadowform on the bar; with it, shadows hit harder, a
    // bolt rides each cast and the window cuts damage taken and adds speed.
    const bolt = data.spells.find((d) => d.id === "ice_bolt")!;
    const shadowBolt = {
      ...bolt,
      id: "shadow_bolt" as SpellId,
      damageType: "shadow" as const,
    };
    const shadowform = {
      ...bolt,
      id: "shadowform" as SpellId,
      mechanicType: "buff" as const,
      damageType: "impact" as const,
      baseDamage: 0,
      castMs: 0,
      cooldownMs: 15000,
      shadowformDurationMs: 7000,
      shadowformMoveSpeedMult: 1.7,
      shadowformDamageTakenMult: 0.6,
      shadowformAggroRadiusMult: 0.5,
    };
    setSpellCatalog([...data.spells, shadowBolt, shadowform]);
    try {
      const deathless = {
        ...emptyAbilities(),
        deathlessShadowform: {
          durationMs: 7500,
          shadowDamagePct: 100,
          boltPowerPct: 100,
          moveSpeedPct: 8,
        },
      };
      const noForm = withBonus(deathless, [], ["shadow_bolt", "fire_bolt"]);
      const form = withBonus(
        deathless,
        [],
        ["shadowform", "shadow_bolt", "fire_bolt"],
      );
      expect(noForm.deathlessBoltDps).toBe(0);
      expect(noForm.incomingMult).toBe(1);
      expect(form.deathlessBoltDps).toBeGreaterThan(0);
      expect(form.incomingMult).toBeCloseTo(0.8, 6);
      expect(form.spellDps).toBeGreaterThan(noForm.spellDps);
      expect(form.moveSpeedPct).toBeGreaterThan(noForm.moveSpeedPct + 40);
      expect(nightPressure(form, night, 100).effectiveDps).toBeGreaterThan(
        nightPressure(noForm, night, 100).effectiveDps,
      );
      // Full uptime clamps to one (50 s window over a 15 s cooldown).
      const fullForm = withBonus(
        {
          ...emptyAbilities(),
          deathlessShadowform: {
            durationMs: 50000,
            shadowDamagePct: 100,
            boltPowerPct: 100,
            moveSpeedPct: 8,
          },
        },
        [],
        ["shadowform", "shadow_bolt"],
      );
      expect(fullForm.incomingMult).toBeCloseTo(0.6, 6);
    } finally {
      setSpellCatalog(data.spells);
    }
    // Grave Pact heals on an ally death and cuts incoming damage while its
    // window is up; without allies it pays neither.
    const pact = withBonus({
      ...emptyAbilities(),
      zombies: 1,
      gravePact: { healPct: 20, ms: 4000, damageTakenMult: 0.5 },
    });
    const lonePact = withBonus({
      ...emptyAbilities(),
      gravePact: { healPct: 20, ms: 4000, damageTakenMult: 0.5 },
    });
    const plain = withBonus(emptyAbilities());
    expect(nightPressure(pact, night, 100).defenceRatio).toBeGreaterThan(
      nightPressure(plain, night, 100).defenceRatio,
    );
    expect(nightPressure(lonePact, night, 100).defenceRatio).toBeCloseTo(
      nightPressure(plain, night, 100).defenceRatio,
      6,
    );
    // Deathless Vow turns wraith damage into player healing.
    const vow = withBonus({
      ...emptyAbilities(),
      wraiths: 1,
      allyDamageHealPct: 30,
    });
    const noVow = withBonus({ ...emptyAbilities(), wraiths: 1 });
    expect(nightPressure(vow, night, 100).defenceRatio).toBeGreaterThan(
      nightPressure(noVow, night, 100).defenceRatio,
    );
  });

  it("measures spell areas and max cast rates from the fixture spells", () => {
    const def = (id: string) => data.spells.find((s) => s.id === id)!;
    expect(spellAreaWu2(def("fire_bolt"))).toBe(0);
    expect(spellAreaWu2(def("fire_nova"))).toBeCloseTo(Math.PI * 100 ** 2);
    expect(spellAreaWu2(def("cone_of_cold"))).toBeCloseTo(
      (90 / 360) * Math.PI * 200 ** 2,
    );
    expect(spellAreaWu2(def("rend"))).toBeCloseTo(
      (110 / 360) * Math.PI * 72 ** 2,
    );
    expect(spellAreaWu2(def("chain_lightning"))).toBeCloseTo(
      Math.PI * 110 ** 2,
    );
    expect(
      spellAreaWu2({ ...def("chain_lightning"), chainLightningHops: 0 }),
    ).toBe(0);
    expect(
      spellAreaWu2({
        ...def("cone_of_cold"),
        coneArcDeg: undefined,
        coneRangeWu: undefined,
      } as never),
    ).toBe(0);
    expect(
      spellAreaWu2({
        ...def("rend"),
        swingArcDeg: undefined,
        swingRangeWu: undefined,
      } as never),
    ).toBe(0);
    expect(
      spellAreaWu2({
        ...def("chain_lightning"),
        chainLightningHopRangeWu: undefined,
      } as never),
    ).toBe(0);
    // Fire bolt: 30 + 8 dps × 2.5 s burn.
    expect(spellCastDamage(def("fire_bolt"))).toBe(50);
    expect(spellCastDamage(def("heal"))).toBe(0);
  });

  it("orders auto-cast by cooldown and replays the game's slot priority", () => {
    const bar = autoCastOrder([
      "fire_bolt",
      "heal",
      "lightning_bolt",
      "fire_nova",
      "missing" as never,
    ]);
    expect(bar).toEqual(["fire_nova", "heal", "lightning_bolt", "fire_bolt"]);
    // Standing: lightning every 3 s, fire bolt fills the gaps (800 ms casts).
    const still = autoCastRates(["lightning_bolt", "fire_bolt"], 0, false);
    expect(still.get("lightning_bolt")).toBeCloseTo(1 / 3, 1);
    expect(still.get("fire_bolt")!).toBeGreaterThan(0.8);
    // Moving: cast-windup spells never fire.
    const moving = autoCastRates(
      ["lightning_bolt", "fire_bolt", "water_totem"],
      0,
      true,
    );
    expect(moving.get("lightning_bolt")).toBeUndefined();
    // The instant totem is the only moving cast: one per 9 s cooldown.
    expect(moving.get("water_totem")).toBeCloseTo(1 / 9, 1);
    // Cooldown reduction casts more often; an empty bar casts nothing.
    const fast = autoCastRates(["lightning_bolt", "fire_bolt"], 50, false);
    expect(fast.get("lightning_bolt")!).toBeGreaterThan(
      still.get("lightning_bolt")!,
    );
    // Stutter clears every cooldown on the pulse, so long spells cast more.
    const stutter = autoCastRates(
      ["lightning_bolt", "fire_bolt"],
      0,
      false,
      12_000,
    );
    expect(stutter.get("lightning_bolt")!).toBeGreaterThan(
      still.get("lightning_bolt")!,
    );
    expect(autoCastRates([], 0, false).size).toBe(0);
    const zero = autoCastRates(
      ["lightning_bolt", "fire_bolt"],
      0,
      false,
      0,
      true,
    );
    expect(zero.get("lightning_bolt")!).toBeGreaterThan(
      still.get("lightning_bolt")!,
    );
  });

  it("maps ratio 1 to a coin flip and adds calibration offsets in log odds", () => {
    expect(winChance(1, 3)).toBe(0.5);
    expect(winChance(0, 3)).toBe(0);
    expect(winChance(2, 3)).toBeCloseTo(8 / 9);
    // An offset multiplies the odds by exp(offset).
    const base = winChance(0.5, 1);
    const shifted = winChance(0.5, 1, Math.log(3));
    expect(shifted / (1 - shifted)).toBeCloseTo((base / (1 - base)) * 3, 10);
    expect(winChance(1, 1, 0)).toBe(0.5);
    const model = {
      ...DEFAULT_POWER_MODEL,
      nightOffsets: { "7": 0.5 },
      strategyOffsets: { balanced: 0.25, ranged: -0.75 },
    };
    expect(calibrationOffset(model, 7, "balanced")).toBeCloseTo(0.75);
    expect(calibrationOffset(model, 7, "ranged")).toBeCloseTo(-0.25);
    // A bar or school suffix falls back to its base strategy.
    expect(calibrationOffset(model, 7, "ranged/frost")).toBeCloseTo(-0.25);
    // An unmeasured strategy has only the night offset.
    expect(calibrationOffset(model, 7, "unknown")).toBeCloseTo(0.5);
    expect(calibrationOffset(model, 8, "unknown")).toBe(0);
  });

  it("ships the halfway joint refit of night and strategy offsets", () => {
    expect(DEFAULT_POWER_MODEL.nightOffsets).toEqual({
      "1": 0.545,
      "2": 0.455,
      "3": 1.773,
      "4": 1.908,
      "5": 1.362,
      "6": 0.114,
      "7": 1.712,
      "8": -0.247,
      "9": -1.249,
      "10": -0.155,
      "11": -0.722,
      "12": -0.539,
      "13": -0.875,
      "14": -1.065,
      "15": -0.185,
      "16": -0.224,
      "17": -1.206,
      "18": -0.82,
      "19": -0.034,
      "20": -0.05,
      "21": -0.07,
      "22": -0.526,
      "23": -0.839,
      "24": -0.925,
      "25": -0.958,
    });
    expect(DEFAULT_POWER_MODEL.strategyOffsets).toEqual({
      "fire-caster": -1.786,
      "frost-caster": -2.427,
      "lightning-caster": -2.225,
      "spell-caster": -1.444,
      destruction: -0.217,
      "gear-first": -0.492,
      kairos: 2.122,
      "no-spend": -0.125,
      ranged: -1.203,
      survivor: -0.756,
      tank: -0.288,
      "walls-first": -1.284,
    });
    expect(DEFAULT_POWER_MODEL.steepness).toBe(1);
    expect(DEFAULT_POWER_MODEL.strategySteepness).toEqual({
      "frost-caster": 1.35,
    });
  });

  it("steepens the frost-caster log-odds and leaves the others alone", () => {
    // Only frost-caster carries a steepness; fire and lightning stay at 1.
    expect(Object.keys(DEFAULT_POWER_MODEL.strategySteepness)).toEqual([
      "frost-caster",
    ]);
    expect(DEFAULT_POWER_MODEL.strategySteepness["frost-caster"]).toBe(1.35);
    expect(DEFAULT_POWER_MODEL.strategyOffsets["fire-caster"]).toBe(-1.786);
    expect(DEFAULT_POWER_MODEL.strategyOffsets["frost-caster"]).toBe(-2.427);
    expect(DEFAULT_POWER_MODEL.strategyOffsets["lightning-caster"]).toBe(
      -2.225,
    );
    const model = {
      ...DEFAULT_POWER_MODEL,
      nightOffsets: { "1": 0.25 },
      strategyOffsets: {
        "fire-caster": -1.786,
        "frost-caster": -2.427,
        "lightning-caster": -2.225,
        "spell-caster": -1.444,
      },
      strategySteepness: { "frost-caster": 1.35 },
    };
    expect(calibrationSteepness(model, "frost-caster")).toBe(1.35);
    // A bar or school suffix falls back to its base strategy.
    expect(calibrationSteepness(model, "frost-caster/fire")).toBe(1.35);
    expect(calibrationSteepness(model, "fire-caster")).toBe(1);
    expect(calibrationSteepness(model, "lightning-caster")).toBe(1);
    expect(calibrationSteepness(model, "spell-caster")).toBe(1);
    expect(calibrationSteepness(model, "ranged")).toBe(1);
    expect(calibrationSteepness(model, "unknown")).toBe(1);
    expect(calibrationSteepness(model)).toBe(1);
    // The steepness scales the whole log-odds: power ratio and offset.
    const p = playerPower(data.catalog, createEmptyGear());
    const frost = nightPressure(
      p,
      night,
      100,
      model,
      undefined,
      "frost-caster",
    );
    const fire = nightPressure(p, night, 100, model, undefined, "fire-caster");
    const spell = nightPressure(
      p,
      night,
      100,
      model,
      undefined,
      "spell-caster",
    );
    expect(frost.winChance).toBeCloseTo(
      winChance(
        frost.powerRatio,
        model.steepness * 1.35,
        calibrationOffset(model, night.night, "frost-caster") * 1.35,
      ),
      10,
    );
    expect(fire.winChance).toBeCloseTo(
      winChance(
        fire.powerRatio,
        model.steepness,
        calibrationOffset(model, night.night, "fire-caster"),
      ),
      10,
    );
    expect(spell.winChance).toBeCloseTo(
      winChance(
        spell.powerRatio,
        model.steepness,
        calibrationOffset(model, night.night, "spell-caster"),
      ),
      10,
    );
  });

  it("multiplies offence, defence and wall without a wall cap", () => {
    const m = {
      ...DEFAULT_POWER_MODEL,
      offenceWeight: 1,
      defenceWeight: 1,
      wallWeight: 0.5,
    };
    // A defence surplus still covers a wall deficit: 100 × 0.25^0.5 = 50.
    expect(combinedPressureRatio(1, 100, 0.25, m)).toBeCloseTo(50);
    expect(combinedPressureRatio(1, 100, 0.5, m)).toBeCloseTo(
      100 * Math.sqrt(0.5),
    );
    expect(combinedPressureRatio(4, 100, 0.25, m)).toBeCloseTo(200);
    expect(combinedPressureRatio(0.5, 1, 0.25, m)).toBeCloseTo(0.25);
    expect(combinedPressureRatio(1, 0.25, 0.25, m)).toBeCloseTo(0.125);
    expect(combinedPressureRatio(2, 3, 2, m)).toBeCloseTo(6 * Math.sqrt(2));
    // With no wall weight the wall term drops out.
    expect(combinedPressureRatio(1, 100, 0.25, { ...m, wallWeight: 0 })).toBe(
      100,
    );
  });
});

describe("gear mechanics", () => {
  const model = DEFAULT_POWER_MODEL;

  it("prices nothing without uniques", () => {
    expect(gearMechanicPower([], [], model)).toEqual({
      thornsFlat: 0,
      aegisCharges: 0,
      aegisCooldownMs: 0,
      damageMult: 1,
      healPctPerSec: 0,
      meleeFlurryPct: 0,
      rangedFlurryPct: 0,
      attackSpeedPct: 0,
      echo: null,
    });
  });

  it("sums each mechanic and prices actives at their uptime", () => {
    const g = gearMechanicPower(
      [
        { kind: "thorns", flat: 4 },
        { kind: "thorns", flat: 1 },
        { kind: "aegis", cooldownMs: 5000 },
        { kind: "aegis", cooldownMs: 3000, charges: 2 },
        { kind: "spellEcho", chancePct: 15, powerPct: 50 },
        { kind: "spellEcho", chancePct: 5, powerPct: 10 },
        { kind: "execute", belowPct: 25, bonusPct: 35 },
        { kind: "wallbond", rangeWu: 220, damagePct: 20 },
        { kind: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
        {
          kind: "flurry",
          weapon: "melee",
          perStackPct: 5,
          maxStacks: 6,
          durationMs: 4000,
        },
        {
          kind: "flurry",
          weapon: "ranged",
          perStackPct: 2,
          maxStacks: 5,
          durationMs: 4000,
        },
      ],
      [
        {
          id: "rally",
          name: "Rally",
          cooldownMs: 25000,
          effect: {
            kind: "rally",
            healPct: 12,
            attackSpeedPct: 25,
            durationMs: 6000,
          },
        },
      ],
      { ...model, nearWallShare: 0.5 },
    );
    expect(g.thornsFlat).toBe(5);
    expect(g.aegisCharges).toBe(3);
    expect(g.aegisCooldownMs).toBe(5000);
    expect(g.echo).toEqual({ chancePct: 20, powerPct: 60 });
    // Execute: 1 / (0.75 + 0.25 / 1.35); wallbond: 1 + 0.2 × 0.5.
    expect(g.damageMult).toBeCloseTo((1 / (0.75 + 0.25 / 1.35)) * 1.1, 6);
    expect(g.meleeFlurryPct).toBeCloseTo(18);
    expect(g.rangedFlurryPct).toBeCloseTo(6);
    // Momentum 7.5 (50% of 15) + Rally 25 × 6/25.
    expect(g.attackSpeedPct).toBeCloseTo(7.5 + 6);
    expect(g.healPctPerSec).toBeCloseTo(12 / 25);
  });

  it("skips actives with no cooldown", () => {
    const g = gearMechanicPower(
      [],
      [
        {
          id: "rally",
          name: "Rally",
          cooldownMs: 0,
          effect: {
            kind: "rally",
            healPct: 12,
            attackSpeedPct: 25,
            durationMs: 6000,
          },
        },
      ],
      model,
    );
    expect(g.healPctPerSec).toBe(0);
    expect(g.attackSpeedPct).toBe(0);
  });

  const bare = playerPower(data.catalog, createEmptyGear());
  const busy: NightDifficulty = {
    ...night,
    enemyCount: 40,
    totalHp: 4000,
    totalDamage: 400,
    spawnSpanSec: 60,
  };

  it("feeds unique mechanics into player power and the night", () => {
    const withUnique = (baseId: string, uniqueId: string, slot: string) =>
      playerPower(
        data.catalog,
        gearWith([{ uid: 1, baseId, uniqueId, rarity: "legendary" }], {
          [slot]: 1,
        }),
      );
    const thorns = withUnique("chainmail", "ironbark_vest", "chest");
    expect(thorns.gear.thornsFlat).toBe(4);
    const aegis = withUnique("spell_focus", "wardstone", "trinket1");
    expect(aegis.gear.aegisCharges).toBe(1);
    const rally = withUnique("war_relic", "warbanner", "trinket1");
    expect(rally.gear.healPctPerSec).toBeGreaterThan(0);
    expect(rally.attackSpeedPct).toBeGreaterThan(bare.attackSpeedPct);
    const execute = withUnique("war_axe", "headsman", "meleeWeapon");
    expect(execute.gear.damageMult).toBeGreaterThan(1);
    const echo = withUnique("spell_focus", "echo_sigil", "trinket1");
    expect(echo.spellDps).toBeGreaterThan(
      playerPower(
        data.catalog,
        gearWith([{ uid: 1, baseId: "spell_focus" }], { trinket1: 1 }),
      ).spellDps,
    );
    const flurry = withUnique("chainmail", "fencers_jacket", "chest");
    expect(flurry.meleeDps).toBeGreaterThan(bare.meleeDps);

    const base = nightPressure(bare, busy, 100);
    // Thorns: extra damage back, so more effective DPS.
    const withThorns = { ...bare, gear: { ...bare.gear, thornsFlat: 10 } };
    expect(nightPressure(withThorns, busy, 100).effectiveDps).toBeGreaterThan(
      base.effectiveDps,
    );
    // Aegis and Rally's heal both raise the defence ratio.
    const withAegis = {
      ...bare,
      gear: { ...bare.gear, aegisCharges: 1, aegisCooldownMs: 5000 },
    };
    expect(nightPressure(withAegis, busy, 100).defenceRatio).toBeGreaterThan(
      base.defenceRatio,
    );
    const withHeal = { ...bare, gear: { ...bare.gear, healPctPerSec: 0.5 } };
    expect(nightPressure(withHeal, busy, 100).defenceRatio).toBeGreaterThan(
      base.defenceRatio,
    );
    const withMult = { ...bare, gear: { ...bare.gear, damageMult: 1.2 } };
    expect(nightPressure(withMult, busy, 100).effectiveDps).toBeGreaterThan(
      base.effectiveDps,
    );
  });

  it("caps aegis blocks at the hits the night lands", () => {
    const big = {
      ...bare,
      gear: { ...bare.gear, aegisCharges: 1000, aegisCooldownMs: 1 },
    };
    expect(nightPressure(big, busy, 100).defenceRatio).toBeGreaterThan(100);
  });

  it("adds wall-defense damage, control and wall HP to the night", () => {
    const base = nightPressure(bare, busy, 100);
    const zero = nightPressure(bare, busy, 100, DEFAULT_POWER_MODEL, {
      healHp: 0,
      bombDamage: 0,
      wallDefense: { damage: 0, wallHp: 0, wallDamageCut: 0, control: 0 },
    });
    expect(zero.powerRatio).toBeCloseTo(base.powerRatio, 9);
    const defended = nightPressure(bare, busy, 100, DEFAULT_POWER_MODEL, {
      healHp: 0,
      bombDamage: 0,
      wallDefense: {
        damage: 400,
        wallHp: 200,
        wallDamageCut: 0.4,
        control: 0.8,
      },
    });
    expect(defended.effectiveDps).toBeGreaterThan(base.effectiveDps);
    expect(defended.wallRatio).toBeGreaterThan(base.wallRatio);
    expect(defended.powerRatio).toBeGreaterThan(base.powerRatio);
  });
});
