import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  enemyHit,
  playerSpellHit,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import {
  noteTalentCrit,
  noteTalentDeathRefused,
  noteTalentNonCrit,
  talentApplyStunFromProc,
  talentFlatReductionMult,
  talentPlayerWarding,
  talentRefuseLethal,
  talentAoeRadiusMult,
  talentCritDamageBonusPct,
  talentDamageDealtMult,
  talentFlatReductionBonus,
  talentIncomingDamageMult,
  talentIgnoreEnemyCrit,
  talentMeleeDamageMult,
  talentHealingReceivedMult,
  talentNineLivesAbsorb,
  talentNineLivesSave,
  talentSlowStrengthMult,
  talentSpellEcho,
  talentStunDurationMs,
} from "../combat/rules/talentHooks";
import { configureRamps, noteRampEvent, rampTick } from "../gear/affixRamps";
import * as rng from "../core/rng";
import type { RampSource, StatModifier } from "../gear/gearTypes";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import {
  drainTalentHudEvents,
  gearRampBuffViews,
  holdTheLineRing,
  nineLivesState,
  talentBuffViews,
  talentBuffWarmIcons,
  crushingBlowKnockbackMul,
  lifestealMultiplier,
  meleeHitMultiplier,
  movingSpeedMult,
  noteMeleeHit,
  notePlayerHit,
  noteTalentCastPhase,
  noteTalentKill,
  noteTalentPlayerHitTaken,
  noteTalentMovement,
  resetTalentCombat,
  talentNightTick,
  setTalentAbilities,
  setTalentPlayer,
  setTalentSceneHooks,
  sweepingStrikeChance,
  talentStackBuffDefs,
  wideArcStacks,
  windName,
} from "./talentCombat";
import { adaptiveArmourBonus } from "./talentArmour";
import {
  noteAllyDeath,
  noteAllyHit,
  resetAllyTalentState,
} from "./talentBoneChoir";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

const always = () => 0.99;
const never = () => 1;

// The shared vitest project runs every file in one module graph, so leave no
// armed talent behind for the next file's damage maths.
afterEach(() => {
  vi.restoreAllMocks();
  resetTalentCombat();
  resetAllyTalentState();
  configureRamps([]);
});

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

describe("wide arc stacks", () => {
  const wideArc = { pctPerStack: 5, maxStacks: 4, ms: 4000 };

  it("adds nothing without the talent", () => {
    noteMeleeHit(0);
    expect(wideArcStacks(100)).toBe(0);
    expect(meleeHitMultiplier(100, never)).toBe(1);
  });

  it("banks one stack per hit, capped, and expires by time", () => {
    install({ wideArc });
    noteMeleeHit(0);
    noteMeleeHit(100);
    expect(wideArcStacks(200)).toBe(2);
    expect(meleeHitMultiplier(200, never)).toBeCloseTo(1.1);
    for (let t = 300; t <= 900; t += 100) noteMeleeHit(t);
    expect(wideArcStacks(950)).toBe(4);
    expect(meleeHitMultiplier(950, never)).toBeCloseTo(1.2);
    // All four are still alive at 3.5 s (oldest hit 3.2 s ago), gone by 5 s.
    expect(wideArcStacks(3500)).toBe(4);
    expect(wideArcStacks(5000)).toBe(0);
  });
});

describe("heavy blows", () => {
  it("multiplies the hit when the roll lands", () => {
    install({ heavyBlow: { chancePct: 100, multiplier: 1.7 } });
    expect(meleeHitMultiplier(0, always)).toBeCloseTo(1.7);
  });

  it("leaves the hit alone when the roll misses", () => {
    install({ heavyBlow: { chancePct: 30, multiplier: 1.7 } });
    expect(meleeHitMultiplier(0, () => 0.5)).toBe(1);
    expect(meleeHitMultiplier(0, () => 0.1)).toBeCloseTo(1.7);
  });
});

describe("stack buff defs", () => {
  it("hands flurry and momentum to the shared stack runtime", () => {
    expect(talentStackBuffDefs(emptyAbilities())).toEqual([]);
    expect(
      talentStackBuffDefs({
        ...emptyAbilities(),
        flurry: { pctPerStack: 2, maxStacks: 5, ms: 4000 },
        momentum: { pctPerStack: 3, maxStacks: 5, ms: 6000 },
      }),
    ).toEqual([
      // Blade's flurry is melee only, and `@talent` keeps its stacks and timer
      // separate from every item's flurry.
      {
        id: "flurryMelee@talent",
        perStackPct: 2,
        maxStacks: 5,
        durationMs: 4000,
        trigger: "meleeHit",
        look: {
          label: "Flurry",
          iconName: "sword-spin",
          effectLabel: "attack speed",
        },
      },
      {
        id: "momentum@talent",
        perStackPct: 3,
        maxStacks: 5,
        durationMs: 6000,
        trigger: "kill",
        look: {
          label: "Momentum",
          iconName: "bloody-sword",
          effectLabel: "attack speed",
        },
      },
    ]);
  });
});

describe("crushing blow", () => {
  const heavyBlow = { chancePct: 100, multiplier: 1.7 };

  it("doubles the push of a heavy blow, and of nothing else", () => {
    install({ heavyBlow });
    meleeHitMultiplier(0, always);
    // Heavy blow learned, Crushing Blow not: the push is unchanged.
    expect(crushingBlowKnockbackMul()).toBe(1);
    install({ heavyBlow, crushingBlow: { knockbackPct: 100 } });
    meleeHitMultiplier(0, always);
    expect(crushingBlowKnockbackMul()).toBeCloseTo(2);
    meleeHitMultiplier(0, never);
    expect(crushingBlowKnockbackMul()).toBe(1);
  });
});

describe("bloodthirst", () => {
  const player = () => ({
    id: "player",
    hp: 60,
    maxHp: 100,
    alive: true,
    team: "player" as const,
  });

  it("adds current and max HP on a kill, and caps the heal", () => {
    const p = player();
    setTalentPlayer(p);
    noteTalentKill(0);
    expect(p.maxHp).toBe(100);
    install({ bloodthirst: { hpPerKill: 3 } });
    noteTalentKill(0);
    expect(p.maxHp).toBe(103);
    expect(p.hp).toBe(63);
    p.hp = p.maxHp;
    noteTalentKill(0);
    expect(p.maxHp).toBe(106);
    expect(p.hp).toBe(106);
    setTalentPlayer(null);
  });
});

describe("riposte", () => {
  const riposte = { windowMs: 500, cooldownMs: 2000, stunMs: 500 };

  it("answers a hit taken with one stun inside the window", () => {
    install({ riposte, riposteWardMs: 500 });
    notePlayerHit(0);
    expect(noteMeleeHit(200)).toEqual({ riposteStunMs: 500, wardMs: 500 });
    // The window is spent until the cooldown opens a new one.
    expect(noteMeleeHit(300)).toEqual({ riposteStunMs: 0, wardMs: 0 });
  });

  it("ignores hits landed after the window closes", () => {
    install({ riposte });
    notePlayerHit(0);
    expect(noteMeleeHit(600).riposteStunMs).toBe(0);
  });

  it("cannot be re-armed until the cooldown from the hit runs out", () => {
    install({ riposte });
    notePlayerHit(0);
    noteMeleeHit(100);
    notePlayerHit(1500);
    expect(noteMeleeHit(1600).riposteStunMs).toBe(0);
    notePlayerHit(2100);
    expect(noteMeleeHit(2200).riposteStunMs).toBe(500);
  });
});

describe("spell echo", () => {
  it("reports the chance and power the gear runtime rolls", () => {
    expect(talentSpellEcho()).toBeNull();
    install({ spellEcho: { chancePct: 20, powerPct: 50, chain: false } });
    expect(talentSpellEcho()).toEqual({
      chancePct: 20,
      powerPct: 50,
      chain: false,
    });
  });
});

describe("sweeping strikes", () => {
  it("reports the chance the build has", () => {
    expect(sweepingStrikeChance()).toBe(0);
    install({ sweeping: { chancePct: 45 } });
    expect(sweepingStrikeChance()).toBe(45);
  });
});

describe("hang on", () => {
  it("scales lifesteal with missing health up to the cap", () => {
    expect(lifestealMultiplier(1, 100)).toBe(1);
    install({ hangOn: { maxMultiplier: 2 } });
    expect(lifestealMultiplier(100, 100)).toBe(1);
    expect(lifestealMultiplier(50, 100)).toBeCloseTo(1.5);
    expect(lifestealMultiplier(1, 100)).toBeCloseTo(1.99);
  });

  it("stays flat with a broken max HP", () => {
    install({ hangOn: { maxMultiplier: 2 } });
    expect(lifestealMultiplier(0, 0)).toBe(1);
  });
});

function makePlayer(hp: number, maxHp: number): Damageable {
  return { id: "player", hp, maxHp, alive: true, team: "player" };
}

describe("refused death", () => {
  it("refuses one lethal hit and restores the sampled health", () => {
    const player = makePlayer(40, 100);
    setTalentPlayer(player);
    install({ rewind: { windowMs: 3000, wardMs: 1000 } });
    noteTalentMovement(1000, false);
    player.hp = 25;
    noteTalentMovement(2000, false);
    player.hp = 5;
    noteTalentMovement(4000, false);

    expect(talentRefuseLethal()).toBe(1);
    expect(talentRefuseLethal()).toBeNull();
    noteTalentDeathRefused();

    expect(player.hp).toBe(40);
    expect(talentPlayerWarding()).toBe(true);
    // The plate explains the ward from the refusal that paid it.
    expect(talentBuffViews().find((v) => v.id === "ward")?.detail).toBe(
      "A lethal blow is refused once a night: the last 3 s of health comes back, then 1 s of ward",
    );
    noteTalentMovement(5001, false);
    expect(talentPlayerWarding()).toBe(false);
  });

  it("names Second Chance when it is the refusal that paid the ward", () => {
    const player = makePlayer(10, 100);
    setTalentPlayer(player);
    install({ refuseDeath: { hpFloor: 1, wardMs: 800 } });
    expect(talentRefuseLethal()).toBe(1);
    noteTalentDeathRefused();
    const ward = talentBuffViews().find((view) => view.id === "ward");
    expect(ward).toMatchObject({ label: "Ward", remainingMs: 800 });
    expect(ward?.detail).toContain("1 HP with 0.8 s of ward");
    // Second Chance has no rewind: the health is left where the hit put it.
    expect(player.hp).toBe(10);
  });

  it("names Fate's Favour when its crit roll refuses the blow", () => {
    const player = makePlayer(10, 100);
    setTalentPlayer(player);
    install({ fateRoll: { wardMs: 600 } });
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(talentRefuseLethal(50)).toBe(1);
    noteTalentDeathRefused();
    const ward = talentBuffViews().find((view) => view.id === "ward");
    expect(ward).toMatchObject({ label: "Ward", remainingMs: 600 });
    expect(ward?.detail).toContain("rolls your crit chance");
    // No charge is left, so a second lethal blow lands.
    expect(talentRefuseLethal(50)).toBeNull();
  });
});

describe("survivor kit", () => {
  it("ramps flat reduction while planted and decays it when moving", () => {
    install({ holdTheLine: { stepMs: 500, decayMs: 250, maxSteps: 3 } });
    noteTalentMovement(0, false);
    noteTalentMovement(1500, false);
    expect(talentFlatReductionBonus()).toBe(3);
    noteTalentMovement(1750, true);
    expect(talentFlatReductionBonus()).toBe(2);
    noteTalentMovement(2250, true);
    expect(talentFlatReductionBonus()).toBe(0);
  });

  it("scales the low-HP reduction as health falls", () => {
    install({ lowHpReduction: { maxBonus: 3, fromHpPct: 50 } });
    const player = makePlayer(25, 100);
    setTalentPlayer(player);
    expect(talentFlatReductionBonus()).toBeCloseTo(1.5);
    player.hp = 80;
    expect(talentFlatReductionBonus()).toBe(0);
  });

  it("banks Grit to four stacks and no further", () => {
    install({ gritStacks: { perStack: 0.75, maxStacks: 4, holdMs: 6000 } });
    noteTalentMovement(1000, false);
    for (let i = 0; i < 6; i++) noteTalentPlayerHitTaken();
    expect(talentFlatReductionBonus()).toBe(3);
    // Six seconds keeps the stacks through a slow hitter's cadence.
    noteTalentMovement(6500, false);
    expect(talentFlatReductionBonus()).toBe(3);
    noteTalentMovement(7500, false);
    expect(talentFlatReductionBonus()).toBe(0);
  });

  it("drops a lapsed Grit stack as the next hit lands", () => {
    install({ gritStacks: { perStack: 1, maxStacks: 4, holdMs: 500 } });
    noteTalentMovement(0, false);
    noteTalentPlayerHitTaken();
    noteTalentMovement(1000, false);
    // The fresh hit banks first, then the banked one that is past its hold
    // drops out, so only the new stack counts.
    noteTalentPlayerHitTaken();
    expect(talentFlatReductionBonus()).toBe(1);
  });

  it("gives Last Stand damage and reduction while cornered", () => {
    install({ cornered: { hpPct: 35, damagePct: 10, flatReduction: 1 } });
    const player = makePlayer(30, 100);
    setTalentPlayer(player);
    expect(talentDamageDealtMult("e1")).toBeCloseTo(1.1);
    expect(talentFlatReductionBonus()).toBe(1);
    player.hp = 90;
    expect(talentDamageDealtMult("e1")).toBe(1);
    expect(talentFlatReductionBonus()).toBe(0);
  });

  it("raises melee damage as health falls toward zero", () => {
    install({ lowHpMeleeDamage: { maxBonusPct: 30, fromHpPct: 50 } });
    const player = makePlayer(100, 100);
    setTalentPlayer(player);
    expect(talentMeleeDamageMult()).toBe(1);
    player.hp = 25;
    expect(talentMeleeDamageMult()).toBeCloseTo(1.15);
    player.hp = 0;
    expect(talentMeleeDamageMult()).toBeCloseTo(1.3);
  });

  it("passes Iron Stomach's healing bonus through the shared hook", () => {
    install({ healingReceived: { pct: 10 } });
    expect(talentHealingReceivedMult()).toBeCloseTo(1.1);
  });

  it("ignores an enemy crit when Stubborn rolls it", () => {
    install({ critIgnore: { chancePct: 100 } });
    expect(talentIgnoreEnemyCrit()).toBe(true);
    install({ critIgnore: { chancePct: 0 } });
    expect(talentIgnoreEnemyCrit()).toBe(false);
  });

  it("makes Cheat Death the shared refusal guard", () => {
    install({ refuseDeath: { hpFloor: 1, wardMs: 1000 } });
    expect(talentRefuseLethal()).toBe(1);
    expect(talentRefuseLethal()).toBeNull();
  });
});

describe("adaptive armor", () => {
  it("banks a stack per hit, caps at three, and refreshes on each hit", () => {
    install({ armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 5000 } });
    noteTalentMovement(1000, false);
    noteTalentPlayerHitTaken();
    expect(adaptiveArmourBonus()).toBe(3);
    noteTalentPlayerHitTaken();
    noteTalentPlayerHitTaken();
    noteTalentPlayerHitTaken();
    expect(adaptiveArmourBonus()).toBe(9);
    // A hit at 5.5 s refreshes the window that would have ended at 6 s.
    noteTalentMovement(5500, false);
    noteTalentPlayerHitTaken();
    noteTalentMovement(9000, false);
    expect(adaptiveArmourBonus()).toBe(9);
    noteTalentMovement(10500, false);
    expect(adaptiveArmourBonus()).toBe(0);
  });

  it("reaches 27 armour at rank 3 with three stacks", () => {
    install({ armourStacks: { armourPerRank: 9, maxStacks: 3, ms: 5000 } });
    noteTalentMovement(1000, false);
    noteTalentPlayerHitTaken();
    noteTalentPlayerHitTaken();
    noteTalentPlayerHitTaken();
    expect(adaptiveArmourBonus()).toBe(27);
  });
});

describe("talentBuffWarmIcons", () => {
  it("lists only icons for talents learned this night", () => {
    install({ armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 5000 } });
    expect(talentBuffWarmIcons()).toEqual([
      { sheet: "talent", name: "armadillo" },
    ]);
    install({
      armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 5000 },
      gritStacks: { perStack: 0.75, maxStacks: 4, holdMs: 6000 },
      holdTheLine: { stepMs: 500, decayMs: 250, maxSteps: 3 },
      thunderousRebuke: {
        hits: 4,
        weaponDamagePct: 40,
        maxHpPct: 5,
        knockbackWu: 1,
        radiusWu: 3,
      },
      rewind: { windowMs: 3000, wardMs: 1000 },
      coin: { winChancePct: 50, payoutMs: 2000, penaltyMs: 2000 },
    });
    expect(talentBuffWarmIcons()).toEqual([
      { sheet: "talent", name: "armadillo" },
      { sheet: "spell", key: "spell_icon_rend" },
      { sheet: "talent", name: "spears" },
      { sheet: "spell", key: "spell_icon_chain_lightning" },
      { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
      { sheet: "talent", name: "coinflip", tint: 0xe8c46a },
    ]);
    install({ refuseDeath: { hpFloor: 1, wardMs: 1000 } });
    expect(talentBuffWarmIcons()).toContainEqual({
      sheet: "talent",
      name: "templar-shield",
      tint: 0xf2c96b,
    });
  });

  it("warms the Second Cut and Gambler's Edge icons", () => {
    install({
      meleeHaste: { attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
      critDamageOnMeleeKill: { pctPerStack: 15, maxStacks: 2, ms: 6000 },
    });
    expect(talentBuffWarmIcons()).toEqual([
      { sheet: "talent", name: "windy-stripes" },
      { sheet: "talent", name: "bloody-sword" },
    ]);
    // Without the node the kill stacks are cleared, not kept for a later night.
    install({});
    expect(talentCritDamageBonusPct()).toBe(0);
  });

  it("warms the icons for the other HUD talents", () => {
    install({
      loadedDeck: {
        chancePct: 1,
        damagePct: 1,
        maxStacks: 52,
        fullDeckCritChancePct: 100,
      },
      combustion: { critChancePct: 5, critDamagePct: 10 },
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
      sureCrit: { hits: 21 },
      movingSpeed: { rampMs: 4000, minPct: 1, maxPct: 10 },
      critHaste: { attackSpeedPct: 4, moveSpeedPct: 4, ms: 2000 },
      critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 },
      spellCritDamagePerKillPct: 1,
      allyKillWeaponDamage: { pctPerKill: 3 },
      bloodthirst: { hpPerKill: 3 },
      allySpellVamp: { pct: 5, ms: 2000 },
      gravePact: { healPct: 20, ms: 4000, damageTakenMult: 0.5 },
    });
    expect(
      talentBuffWarmIcons().map((icon) =>
        icon.sheet === "talent" ? icon.name : icon.key,
      ),
    ).toEqual([
      "card-draw",
      "fireball",
      "dervish-swords",
      "spade-skull",
      "sands-of-time",
      "card-play",
      "hourglass",
      "magic-swirl",
      "skull-shield",
      "blood",
      "candles",
      "evil-hand",
    ]);
  });
});

describe("winds and regeneration", () => {
  function tickTo(from: number, to: number): void {
    for (let at = from + 250; at <= to; at += 250) {
      noteTalentMovement(at, false);
      talentNightTick(at);
    }
  }

  it("pays a wind once its threshold is reached, over its own duration", () => {
    install({ windHeals: [{ hpPct: 50, healPct: 20, ms: 8000 }] });
    const player = makePlayer(40, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(player.hp).toBe(40);
    // 20% of 100 over 8 s is 2.5 HP a second.
    tickTo(1000, 5250);
    expect(player.hp).toBe(50);
    // Run past the wind's own end, then drop low again: it does not re-arm.
    tickTo(5250, 9100);
    player.hp = 10;
    tickTo(9100, 9500);
    expect(player.hp).toBe(10);
  });

  it("regenerates until hit, then waits three seconds", () => {
    install({ outOfCombatRegen: { hpPctPerSec: 10, delayMs: 3000 } });
    const player = makePlayer(50, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    // 10% of max HP a second is 10 HP; two and a half seconds is 25.
    tickTo(1000, 3500);
    expect(player.hp).toBe(75);
    noteTalentPlayerHitTaken();
    tickTo(3500, 6000);
    expect(player.hp).toBe(75);
    tickTo(6000, 7000);
    expect(player.hp).toBeGreaterThan(75);
  });

  it("starts the ladder one wind at a time, 1.2 s apart", () => {
    install({
      windHeals: [
        { hpPct: 50, healPct: 10, ms: 1000 },
        { hpPct: 40, healPct: 10, ms: 1000 },
      ],
    });
    setTalentPlayer(makePlayer(20, 100));
    noteTalentMovement(0, false);
    talentNightTick(0);
    expect(drainTalentHudEvents()).toEqual([
      { kind: "wind", label: "Sixth Wind", healPct: 10 },
    ]);
    // The second threshold is crossed too, but its wind waits for the gap.
    noteTalentMovement(1200, false);
    talentNightTick(1200);
    expect(drainTalentHudEvents()).toEqual([
      { kind: "wind", label: "Fifth Wind", healPct: 10 },
    ]);
  });

  it("calls out a wind that heals nothing, and starts no heal", () => {
    install({ windHeals: [{ hpPct: 50, healPct: 0, ms: 1000 }] });
    const player = makePlayer(40, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(drainTalentHudEvents()).toEqual([
      { kind: "wind", label: "Sixth Wind", healPct: 0 },
    ]);
    tickTo(1000, 3000);
    expect(player.hp).toBe(40);
  });

  it("fires no wind while the player has no health pool", () => {
    install({ windHeals: [{ hpPct: 50, healPct: 10, ms: 1000 }] });
    // Alive, but a zero max HP gives no health percentage to compare.
    setTalentPlayer(makePlayer(0, 0));
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(drainTalentHudEvents()).toEqual([]);
  });

  it("holds a fractional regeneration until it is a whole hit point", () => {
    install({ outOfCombatRegen: { hpPctPerSec: 1, delayMs: 0 } });
    const player = makePlayer(50, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    // 1% of 100 HP over a 16 ms frame is 0.016 HP: nothing to apply yet.
    noteTalentMovement(1016, false);
    talentNightTick(1016);
    expect(player.hp).toBe(50);
    // After enough frames it is a whole point, and it lands.
    for (let at = 1016; at <= 3000; at += 16) {
      noteTalentMovement(at, false);
      talentNightTick(at);
    }
    expect(player.hp).toBe(52);
  });
});

describe("wind names", () => {
  it("names the known thresholds and falls back to Wind", () => {
    expect(windName(10)).toBe("Second Wind");
    expect(windName(50)).toBe("Sixth Wind");
    expect(windName(35)).toBe("Wind");
  });
});

describe("nine lives", () => {
  it("survives the first lethal hit and then ignores eight more", () => {
    install({ nineLives: { hits: 8 } });
    const player = makePlayer(100, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(talentNineLivesSave()).toBe(true);
    for (let i = 0; i < 8; i++) {
      expect(talentNineLivesAbsorb(20)).toBe(true);
    }
    expect(talentNineLivesAbsorb(20)).toBe(false);
  });

  it("spends a charge for any hit that would deal damage", () => {
    install({ nineLives: { hits: 8 } });
    const player = makePlayer(1, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    // One damage is enough: there is no size floor.
    for (let i = 0; i < 8; i++) {
      expect(talentNineLivesAbsorb(1)).toBe(true);
    }
    expect(talentNineLivesAbsorb(1)).toBe(false);
  });

  it("leaves sub-1 chip damage to land without spending a charge", () => {
    install({ nineLives: { hits: 8 } });
    const player = makePlayer(1, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(talentNineLivesAbsorb(0.5)).toBe(false);
    for (let i = 0; i < 8; i++) {
      expect(talentNineLivesAbsorb(20)).toBe(true);
    }
    expect(talentNineLivesAbsorb(20)).toBe(false);
  });

  it("arms at 1 HP without spending the save", () => {
    install({ nineLives: { hits: 8 } });
    const player = makePlayer(1, 100);
    setTalentPlayer(player);
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(talentNineLivesAbsorb(20)).toBe(true);
    expect(talentNineLivesSave()).toBe(false);
  });
});

describe("thunderous rebuke", () => {
  it("asks the scene for a shockwave on every fifth hit taken", () => {
    install({
      thunderousRebuke: {
        hits: 5,
        weaponDamagePct: 200,
        maxHpPct: 15,
        knockbackWu: 70,
        radiusWu: 140,
      },
    });
    const shouts: Array<[number, number, number, number]> = [];
    installSceneHooks({
      rebuke: (pct, maxHpPct, knockbackWu, radiusWu) =>
        shouts.push([pct, maxHpPct, knockbackWu, radiusWu]),
    });
    noteTalentMovement(1000, false);
    for (let i = 0; i < 4; i++) noteTalentPlayerHitTaken();
    expect(shouts).toEqual([]);
    noteTalentPlayerHitTaken();
    expect(shouts).toEqual([[200, 15, 70, 140]]);
  });
});

describe("casting guards", () => {
  it("halves damage while channelling a spell, not during the windup", () => {
    install({ channelGuard: { damageTakenMult: 0.5 } });
    noteTalentCastPhase("windup");
    expect(talentIncomingDamageMult()).toBe(1);
    noteTalentCastPhase("channeling");
    expect(talentIncomingDamageMult()).toBe(0.5);
    noteTalentCastPhase(null);
    expect(talentIncomingDamageMult()).toBe(1);
  });

  it("cuts damage only during the cast windup for Due Time", () => {
    install({ castGuard: { pct: 30 } });
    noteTalentCastPhase("windup");
    expect(talentIncomingDamageMult()).toBeCloseTo(0.7);
    // The channel is Still Hour's half of the tree, not Due Time's.
    noteTalentCastPhase("channeling");
    expect(talentIncomingDamageMult()).toBe(1);
    noteTalentCastPhase(null);
    expect(talentIncomingDamageMult()).toBe(1);
  });

  it("applies one guard per phase when both are learned", () => {
    install({ channelGuard: { damageTakenMult: 0.5 }, castGuard: { pct: 20 } });
    noteTalentCastPhase("channeling");
    expect(talentIncomingDamageMult()).toBe(0.5);
    noteTalentCastPhase("windup");
    expect(talentIncomingDamageMult()).toBeCloseTo(0.8);
  });

  it("lets Rewind supersede Second Chance's guard", () => {
    install({
      rewind: { windowMs: 3000, wardMs: 1000 },
      refuseDeath: { hpFloor: 1, wardMs: 1500 },
    });
    setTalentPlayer(makePlayer(10, 100));
    expect(talentRefuseLethal()).toBe(1);
    noteTalentDeathRefused();
    noteTalentMovement(900, false);
    expect(talentPlayerWarding()).toBe(true);
    // Second Chance's longer 1.5 s ward would still be up here.
    noteTalentMovement(1200, false);
    expect(talentPlayerWarding()).toBe(false);
  });
});

describe("still field", () => {
  it("doubles flat reduction once the player has stood still long enough", () => {
    install({ stillField: { stillMs: 600, multiplier: 2 } });
    noteTalentMovement(1000, true);
    noteTalentMovement(1500, false);
    expect(talentFlatReductionMult()).toBe(1);
    noteTalentMovement(1700, false);
    expect(talentFlatReductionMult()).toBe(2);
  });

  it("leaves flat reduction alone when Still Field is not learned", () => {
    install({});
    expect(talentFlatReductionMult()).toBe(1);
  });
});

describe("runtime reset", () => {
  it("clears banked stacks when the talents change", () => {
    install({ wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 } });
    noteMeleeHit(0);
    expect(wideArcStacks(0)).toBe(1);
    setTalentAbilities({
      ...emptyAbilities(),
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
    });
    expect(wideArcStacks(0)).toBe(0);
  });
});

function installSceneHooks(
  patch: {
    reflectHit?: (id: string, amount: number, stunMs: number) => void;
    stunLine?: (
      id: string,
      stunMs: number,
      widthWu: number,
      lengthWu: number,
    ) => void;
    coinFlip?: (heads: boolean, jackpotGold: number) => void;
    rebuke?: (
      weaponDamagePct: number,
      maxHpPct: number,
      knockbackWu: number,
      radiusWu: number,
    ) => void;
  } = {},
): void {
  setTalentSceneHooks({
    controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
    spawnKeg: () => undefined,
    applyBurn: () => undefined,
    applyBleed: () => undefined,
    isBurning: () => false,
    inMeleeRange: () => false,
    reflectHit: patch.reflectHit ?? (() => undefined),
    stunLine: patch.stunLine ?? (() => undefined),
    coinFlip: patch.coinFlip ?? (() => undefined),
    rebuke: patch.rebuke ?? (() => undefined),
  });
}

describe("sands of time", () => {
  it("ramps while moving, caps at the rank value, resets when stopped", () => {
    install({ movingSpeed: { rampMs: 4000, minPct: 1, maxPct: 20 } });
    noteTalentMovement(1000, true);
    expect(movingSpeedMult()).toBeCloseTo(1.01);
    noteTalentMovement(3000, true);
    expect(movingSpeedMult()).toBeCloseTo(1.105, 3);
    noteTalentMovement(5000, true);
    expect(movingSpeedMult()).toBeCloseTo(1.2);
    noteTalentMovement(5100, false);
    expect(movingSpeedMult()).toBe(1);
  });
});

describe("de-sync and stolen frame", () => {
  it("ignores the hit and reflects it back at the attacker", () => {
    install({ dodge: { chancePct: 100 }, reflectIgnoredHit: { stunMs: 2000 } });
    const reflected: Array<[string, number, number]> = [];
    installSceneHooks({
      reflectHit: (id, amount, stunMs) => reflected.push([id, amount, stunMs]),
    });
    const player = makePlayer(50, 50);
    applyDamage(
      player,
      enemyHit(12, "impact", "weapon", "melee", { attackerId: "e1" }),
    );
    expect(player.hp).toBe(50);
    expect(reflected).toEqual([["e1", 12, 2000]]);
  });

  it("takes the hit normally without the talent", () => {
    const player = makePlayer(50, 50);
    applyDamage(
      player,
      enemyHit(12, "impact", "weapon", "melee", { attackerId: "e1" }),
    );
    expect(player.hp).toBe(38);
  });
});

describe("time well and winds of change", () => {
  it("doubles any stun when the roll succeeds", () => {
    install({ stunDouble: { chancePct: 100, multiplier: 2 } });
    expect(talentStunDurationMs(500)).toBe(1000);
  });

  it("strengthens slow and widens frost spell areas", () => {
    install({ slowStrength: { pct: 9, aoeRadiusPct: 30 } });
    expect(talentSlowStrengthMult()).toBeCloseTo(1.09);
    expect(talentAoeRadiusMult()).toBeCloseTo(1.3);
    const status = new EnemySpellStatusMap();
    status.applySlow("e1", 0.2, 500);
    expect(status.moveSpeedMultiplier("e1")).toBeCloseTo(1 - 0.218);
  });
});

describe("kairos' due", () => {
  it("spreads a Long Second stun proc down a line through the scene", () => {
    install({
      lineStun: { chancePct: 100, widthWu: 35, lengthWu: 200 },
    });
    const calls: Array<[string, number, number, number]> = [];
    const singles: Array<[string, number]> = [];
    installSceneHooks({
      stunLine: (id, stunMs, widthWu, lengthWu) =>
        calls.push([id, stunMs, widthWu, lengthWu]),
    });
    talentApplyStunFromProc("e1", 1200, "node:long_second:0", (id, ms) =>
      singles.push([id, ms]),
    );
    expect(calls).toEqual([["e1", 1200, 35, 200]]);
    expect(singles).toEqual([]);
    talentApplyStunFromProc("e2", 1200, "node:other:0", (id, ms) =>
      singles.push([id, ms]),
    );
    expect(singles).toEqual([["e2", 1200]]);
  });

  it("stuns one target when the spread roll fails", () => {
    install({
      lineStun: { chancePct: 50, widthWu: 35, lengthWu: 200 },
    });
    const lineCalls: unknown[] = [];
    installSceneHooks({
      stunLine: (...args) => {
        lineCalls.push(args);
      },
    });
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(0.99);
    const singles: Array<[string, number]> = [];
    talentApplyStunFromProc("e3", 1200, "node:long_second:0", (id, ms) =>
      singles.push([id, ms]),
    );
    expect(lineCalls).toEqual([]);
    expect(singles).toEqual([["e3", 1200]]);
  });
});

describe("hud state", () => {
  it("reports live buffs with stacks, counters and the seconds left", () => {
    install({
      armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 5000 },
      gritStacks: { perStack: 1, maxStacks: 4, holdMs: 6000 },
      holdTheLine: { stepMs: 500, decayMs: 250, maxSteps: 2 },
      thunderousRebuke: {
        hits: 5,
        weaponDamagePct: 200,
        maxHpPct: 15,
        knockbackWu: 70,
        radiusWu: 140,
      },
    });
    setTalentPlayer(makePlayer(100, 100));
    noteTalentMovement(1000, false);
    noteTalentMovement(1600, false);
    noteTalentPlayerHitTaken();
    const byId = new Map(talentBuffViews().map((v) => [v.id, v]));
    expect(byId.get("armourStacks")?.stacks).toBe(1);
    expect(byId.get("armourStacks")?.stacksMax).toBe(3);
    expect(byId.get("armourStacks")?.remainingMs).toBe(5000);
    expect(byId.get("grit")?.stacks).toBe(1);
    expect(byId.get("grit")?.remainingMs).toBe(6000);
    expect(byId.get("holdTheLine")?.stacks).toBe(1);
    expect(byId.get("thunderousRebuke")?.counter).toEqual({
      current: 1,
      max: 5,
    });
    // The description is the talent card's own line, worded and numbered from
    // the installed talent, so a rebalance cannot leave the plate stale.
    expect(byId.get("grit")?.detail).toBe(
      "A hit taken adds +1 flat reduction to +4 stacks, held 6 s",
    );
    expect(byId.get("armourStacks")?.detail).toContain("+3 armour");
  });

  it("drops a lapsed buff instead of showing a zero-second entry", () => {
    install({
      armourStacks: { armourPerRank: 3, maxStacks: 3, ms: 1000 },
      gritStacks: { perStack: 1, maxStacks: 4, holdMs: 600 },
    });
    setTalentPlayer(makePlayer(100, 100));
    noteTalentMovement(1000, false);
    noteTalentPlayerHitTaken();
    expect(talentBuffViews().map((v) => v.id)).toEqual([
      "armourStacks",
      "grit",
    ]);
    noteTalentMovement(2000, false);
    expect(talentBuffViews()).toEqual([]);
  });

  it("shows Second Cut's haste and Gambler's Edge's kill stacks", () => {
    install({
      meleeHaste: { attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
      critDamageOnMeleeKill: { pctPerStack: 15, maxStacks: 2, ms: 6000 },
    });
    noteTalentMovement(1000, false);
    noteMeleeHit(1000);
    noteTalentKill(1000, playerWeaponHit(10, "slashing", "melee"));
    const byId = new Map(talentBuffViews().map((view) => [view.id, view]));
    expect(byId.get("meleeHaste")).toMatchObject({
      label: "Second Cut",
      remainingMs: 1000,
      durationMs: 1000,
    });
    expect(byId.get("meleeHaste")?.pulse).toBeUndefined();
    expect(byId.get("critDamageOnMeleeKill")).toMatchObject({
      label: "Gambler's Edge",
      stacks: 1,
      stacksMax: 2,
      remainingMs: 6000,
      durationMs: 6000,
    });
    // Each window drops out on its own clock instead of showing zero seconds.
    noteTalentMovement(2000, false);
    expect(talentBuffViews().map((view) => view.id)).not.toContain(
      "meleeHaste",
    );
    noteTalentMovement(7001, false);
    expect(talentBuffViews().map((view) => view.id)).not.toContain(
      "critDamageOnMeleeKill",
    );
  });

  it("shows the stacking talent buffs in the HUD", () => {
    install({
      loadedDeck: {
        chancePct: 1,
        damagePct: 1,
        maxStacks: 52,
        fullDeckCritChancePct: 100,
      },
      combustion: { critChancePct: 5, critDamagePct: 10 },
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
      bloodthirst: { hpPerKill: 3 },
      allyKillWeaponDamage: { pctPerKill: 3 },
      spellCritDamagePerKillPct: 1,
      sureCrit: { hits: 21 },
      movingSpeed: { rampMs: 4000, minPct: 1, maxPct: 10 },
    });
    setTalentPlayer(makePlayer(100, 100));
    noteTalentMovement(1000, false);
    noteTalentNonCrit("e1", playerSpellHit(10, "fire", "projectile"));
    noteTalentNonCrit("e1", playerSpellHit(10, "fire", "projectile"));
    noteTalentKill(1000);
    noteTalentKill(1000, {
      ...playerWeaponHit(10, "slashing", "melee"),
      origin: "ally",
    });
    noteMeleeHit(1000);
    noteTalentMovement(2000, true);
    noteTalentMovement(3000, true);
    const byId = new Map(talentBuffViews().map((view) => [view.id, view]));
    expect(byId.get("loadedDeck")).toMatchObject({
      label: "Loaded Deck",
      stacks: 2,
      stacksMax: 52,
    });
    expect(byId.get("combustion")).toMatchObject({
      label: "Combustion",
      stacks: 2,
    });
    expect(byId.get("wideArc")).toMatchObject({
      label: "Wide Arc",
      stacks: 1,
      stacksMax: 4,
    });
    expect(byId.get("twentyFirst")).toMatchObject({
      label: "The Twenty-First",
      counter: { current: 0, max: 21 },
    });
    expect(byId.get("sandsOfTime")).toMatchObject({
      label: "Sands of Time",
      stacks: 3,
      stacksMax: 10,
    });
    expect(byId.get("recklessSpellweaving")).toMatchObject({
      label: "Reckless Spellweaving",
      stacks: 2,
    });
    expect(byId.get("boneGuard")).toMatchObject({
      label: "Bone Guard",
      stacks: 1,
    });
    expect(byId.get("bloodthirsty")).toMatchObject({
      label: "Bloodthirsty",
      stacks: 2,
    });
    setTalentPlayer(null);
  });

  it("shows the timed talent buffs in the HUD", () => {
    install({
      critHaste: { attackSpeedPct: 4, moveSpeedPct: 4, ms: 2000 },
      critMoveSpeed: { meleePct: 10, spellPct: 10, ms: 4000 },
      allySpellVamp: { pct: 5, ms: 2000 },
      gravePact: { healPct: 20, ms: 4000, damageTakenMult: 0.5 },
    });
    noteTalentMovement(1000, false);
    expect(talentBuffViews().some((view) => view.id === "requiem")).toBe(false);
    noteTalentCrit("e1", "weapon", 10, 50, 10, "melee");
    noteTalentCrit("e1", "spell", 10, 50, 10, "projectile");
    noteAllyHit("a1");
    noteAllyHit("a2");
    noteAllyDeath(100);
    const byId = new Map(talentBuffViews().map((view) => [view.id, view]));
    expect(byId.get("critHaste")).toMatchObject({
      label: "Card Sharp",
      remainingMs: 2000,
      durationMs: 2000,
      pulse: true,
    });
    expect(byId.get("fatesClockMelee")).toMatchObject({
      label: "Fate's Clock: melee",
      remainingMs: 4000,
      durationMs: 4000,
      pulse: true,
    });
    expect(byId.get("fatesClockSpell")).toMatchObject({
      label: "Fate's Clock: spell",
      remainingMs: 4000,
      durationMs: 4000,
      pulse: true,
    });
    expect(byId.get("requiem")).toMatchObject({
      label: "Requiem",
      stacks: 2,
      remainingMs: 2000,
      durationMs: 2000,
      pulse: true,
    });
    expect(byId.get("gravePact")).toMatchObject({
      label: "Grave Pact",
      remainingMs: 4000,
      durationMs: 4000,
      pulse: true,
    });
    // Each timed row drops out when its own window lapses.
    noteTalentMovement(5000, false);
    const liveIds = talentBuffViews().map((view) => view.id);
    for (const id of [
      "critHaste",
      "fatesClockMelee",
      "fatesClockSpell",
      "requiem",
      "gravePact",
    ]) {
      expect(liveIds).not.toContain(id);
    }
  });

  it("reports a gear ramp's stacks and decay clock", () => {
    configureRamps([
      {
        key: "1:of_haste",
        source: "consecutiveHit",
        perStack: 2,
        maxStacks: 4,
        decayMs: 1500,
        modifier: { stat: "attackSpeedPct", value: 2 },
      },
    ]);
    noteRampEvent("consecutiveHit", 1000);
    const view = gearRampBuffViews(1300)[0]!;
    expect(view).toMatchObject({
      id: "1:of_haste",
      label: "Haste",
      stacks: 1,
      remainingMs: 1200,
      durationMs: 1500,
    });
    // The HUD shows the current count only; the cap stays in the tooltip.
    expect(view.stacksMax).toBeUndefined();
    expect(view.detail).toContain("Now +2% Attack speed");
    expect(view.detail).toContain("Next stack +4% Attack speed");
    expect(view.detail).toContain("up to 4 stacks");
    expect(view.detail).toContain("1.5s without a hit");
    noteRampEvent("consecutiveHit", 1300);
    noteRampEvent("consecutiveHit", 1400);
    noteRampEvent("consecutiveHit", 1500);
    const capped = gearRampBuffViews(1600)[0]!;
    expect(capped.stacks).toBe(4);
    expect(capped.detail).toContain("Now +8% Attack speed · at cap");

    rampTick(3000);
    expect(gearRampBuffViews(3000)).toEqual([]);
  });

  it("titles each ramp by the stat it raises", () => {
    const ramp = (key: string, modifier: StatModifier) => ({
      key,
      source: "consecutiveHit" as RampSource,
      perStack: 1,
      maxStacks: 2,
      decayMs: 2000,
      modifier,
    });
    configureRamps([
      ramp("r:haste", { stat: "attackSpeedPct", value: 2 }),
      ramp("r:mastery", {
        stat: "spellDamagePct",
        spell: "fire_bolt",
        value: 2,
      }),
      ramp("r:quickening", {
        stat: "spellCooldownPct",
        spell: "meteor",
        value: 2,
      }),
      ramp("r:reprisal", { stat: "damagePct", value: 2 }),
      ramp("r:other", { stat: "meleeDamage", value: 2 }),
    ]);
    noteRampEvent("consecutiveHit", 1000);
    expect(gearRampBuffViews(1100).map((view) => view.label)).toEqual([
      "Haste",
      "Mastery",
      "Quickening",
      "Reprisal",
      "Ramp",
    ]);
    // A ramp whose clock ran out drops out even before the tick clears it.
    expect(gearRampBuffViews(3100)).toEqual([]);
  });

  it("reports the Nine Lives buffer for the pips", () => {
    install({ nineLives: { hits: 8 } });
    expect(nineLivesState()).toEqual({ armed: false, charges: 0, max: 8 });
    setTalentPlayer(makePlayer(1, 100));
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(nineLivesState()).toEqual({ armed: true, charges: 8, max: 8 });
    expect(talentNineLivesAbsorb(5)).toBe(true);
    expect(nineLivesState()?.charges).toBe(7);
  });

  it("fills the planted ring by step and drains it while moving", () => {
    install({ holdTheLine: { stepMs: 500, decayMs: 250, maxSteps: 2 } });
    setTalentPlayer(makePlayer(100, 100));
    // The first call starts the clock (stillSince was unset); the second is
    // the first frame that can be planted for zero time.
    noteTalentMovement(1000, false);
    noteTalentMovement(1000, false);
    expect(holdTheLineRing()).toBe(0);
    noteTalentMovement(1250, false);
    expect(holdTheLineRing()).toBeCloseTo(0.25, 6);
    noteTalentMovement(1500, false);
    expect(holdTheLineRing()).toBeCloseTo(0.5, 6);
    noteTalentMovement(1625, true);
    expect(holdTheLineRing()).toBeCloseTo(0.25, 6);
    noteTalentMovement(3000, false);
    expect(holdTheLineRing()).toBe(1);
  });

  it("queues the callouts the HUD shows", () => {
    install({
      windHeals: [{ hpPct: 50, healPct: 20, ms: 1000 }],
      critIgnore: { chancePct: 100 },
      nineLives: { hits: 8 },
      thunderousRebuke: {
        hits: 5,
        weaponDamagePct: 200,
        maxHpPct: 15,
        knockbackWu: 70,
        radiusWu: 140,
      },
    });
    setTalentPlayer(makePlayer(40, 100));
    noteTalentMovement(1000, false);
    talentNightTick(1000);
    expect(drainTalentHudEvents()).toEqual([
      { kind: "wind", label: "Sixth Wind", healPct: 20 },
    ]);
    expect(talentIgnoreEnemyCrit()).toBe(true);
    expect(drainTalentHudEvents()).toEqual([{ kind: "critTurned" }]);
    expect(talentNineLivesSave()).toBe(true);
    expect(drainTalentHudEvents()).toEqual([{ kind: "saved" }]);
    // Spending a charge is a pip going dark, not another full-screen beat.
    expect(talentNineLivesAbsorb(5)).toBe(true);
    expect(drainTalentHudEvents()).toEqual([]);
    for (let i = 0; i < 5; i++) noteTalentPlayerHitTaken();
    expect(drainTalentHudEvents()).toContainEqual({ kind: "rebuke" });
    expect(drainTalentHudEvents()).toEqual([]);
  });
});
