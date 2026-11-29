import { afterEach, describe, expect, it, vi } from "vitest";
import { applyPlayerTuning, basePlayerTuning } from "../../config/player";
import {
  applyDamage,
  MELEE_HIT_FLAVOR,
  setPlayerHitResolver,
  swingSpellDamageFlavor,
  type Damageable,
} from "./DamageSystem";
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
    applyDamage(player, 50, "physical");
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
    applyDamage(player, 50, "physical");
    expect(player.hp).toBe(10);
  });
});

describe("applyDamage", () => {
  it("reduces hp and calls onDamaged with flavor", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, "fire");
    expect(t.hp).toBe(15);
    expect(onDamaged).toHaveBeenCalledWith(5, "fire");
  });

  it("kills at zero hp and calls onDeath", () => {
    const onDeath = vi.fn();
    const t = makeTarget(8);
    t.onDeath = onDeath;
    applyDamage(t, 8, "physical");
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
    expect(onDeath).toHaveBeenCalled();
  });

  it("ignores damage when already dead", () => {
    const t = makeTarget(0);
    t.alive = false;
    applyDamage(t, 10, "frost");
    expect(t.hp).toBe(0);
  });

  it("passes explicit physical flavor to onDamaged", () => {
    const onDamaged = vi.fn();
    const t = makeTarget(20);
    t.onDamaged = onDamaged;
    applyDamage(t, 5, MELEE_HIT_FLAVOR);
    expect(onDamaged).toHaveBeenCalledWith(5, "physical");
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
    applyPlayerTuning(BASE_TUNING);
  });

  it("multiplies a crit and reports it to onDamaged", () => {
    setCrit(100);
    rollOf(0.99); // any roll crits at 100%
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(85);
    expect(onDamaged).toHaveBeenCalledWith(15, "physical", "melee", true);
  });

  it("rolls a miss and keeps the plain damage", () => {
    setCrit(50);
    rollOf(0.9); // 90 >= 50, so no crit
    const onDamaged = vi.fn();
    const t = makeTarget(100);
    t.onDamaged = onDamaged;
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(90);
    expect(onDamaged).toHaveBeenCalledWith(10, "physical", "melee");
  });

  it("does not crit while the chance is 0", () => {
    rollOf(0);
    const t = makeTarget(100);
    applyDamage(t, 10, MELEE_HIT_FLAVOR, "melee");
    expect(t.hp).toBe(90);
  });

  it("crits ticks and procs, but never thorns, untagged damage or the player", () => {
    setCrit(100);
    rollOf(0);
    const proc = makeTarget(100);
    applyDamage(proc, 10, "fire", "proc");
    expect(proc.hp).toBe(85);
    for (const source of ["thorns", undefined] as const) {
      const t = makeTarget(100);
      applyDamage(t, 10, "physical", source);
      expect(t.hp).toBe(90);
    }
    const player: Damageable = { ...makeTarget(100), team: "player" };
    applyDamage(player, 10, "physical", "melee");
    expect(player.hp).toBe(90);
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
    applyDamage(t, 7, MELEE_HIT_FLAVOR, undefined, "e1");
    expect(t.hp).toBe(20);
    expect(onDamaged).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith("physical");
  });
});

describe("swingSpellDamageFlavor", () => {
  it("maps missing spell flavor to melee physical", () => {
    expect(swingSpellDamageFlavor(undefined)).toBe("physical");
  });

  it("keeps explicit spell flavors", () => {
    expect(swingSpellDamageFlavor("fire")).toBe("fire");
    expect(swingSpellDamageFlavor("frost")).toBe("frost");
    expect(swingSpellDamageFlavor("water")).toBe("water");
    expect(swingSpellDamageFlavor("lightning")).toBe("lightning");
  });
});
