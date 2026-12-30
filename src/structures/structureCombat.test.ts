import { describe, expect, it, vi } from "vitest";
import {
  blastVictims,
  type CombatTarget,
  kegBlastDamage,
  kegTriggered,
  pickTurretTarget,
  standsOn,
  structureArmed,
  tickSpikeTrap,
  tickTarPit,
  tickTurret,
  type TrapSinks,
} from "./structureCombat";
import { createStructureRuntimes } from "./structureRuntime";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";
import type {
  PlacedStructure,
  StructureLevelStats,
  StructureTypeId,
} from "./structureTypes";

const cfg = () => getStructuresConfig();

function make(typeId: StructureTypeId, over: Partial<PlacedStructure> = {}) {
  const def = cfg().types[typeId];
  const l = def.levels[0]!;
  const placed: PlacedStructure = {
    uid: "x",
    typeId,
    tileX: 3,
    tileY: 8,
    level: 1,
    hp: l.hp,
    ...(l.charges === undefined ? {} : { charges: l.charges }),
    ...over,
  };
  const runtime = createStructureRuntimes(cfg(), [placed])[0]!;
  return { runtime, stats: l };
}

const on = (r: { rect: { x: number; y: number } }, id = "e"): CombatTarget => ({
  id,
  x: r.rect.x,
  y: r.rect.y,
  radius: 14,
});

function sinks() {
  return { hurt: vi.fn(), slow: vi.fn() } satisfies TrapSinks;
}

useStructuresFixture();

describe("spike trap", () => {
  it("hurts an enemy on the tile once per cooldown and spends a charge", () => {
    const { runtime, stats } = make("spike_trap");
    const s = sinks();
    const e = on(runtime);
    expect(tickSpikeTrap(runtime, stats, [e], 16, s)).toBe(1);
    expect(s.hurt).toHaveBeenCalledWith(
      "e",
      Math.round((stats.damage ?? 0) * 1.25),
      "lingerTick",
    );
    expect(s.slow).toHaveBeenCalledWith("e", 0.25, 900);
    expect(runtime.charges).toBe((stats.charges ?? 0) - 1);
    // Still on cooldown: nothing for the next 600 ms.
    for (let t = 0; t < 600; t += 100)
      tickSpikeTrap(runtime, stats, [e], 100, s);
    expect(s.hurt).toHaveBeenCalledTimes(1);
    tickSpikeTrap(runtime, stats, [e], 200, s);
    expect(s.hurt).toHaveBeenCalledTimes(2);
  });

  it("each enemy has its own cooldown; enemies off the tile are ignored", () => {
    const { runtime, stats } = make("spike_trap");
    const s = sinks();
    const away: CombatTarget = {
      id: "far",
      x: runtime.rect.x + 200,
      y: runtime.rect.y,
      radius: 14,
    };
    tickSpikeTrap(
      runtime,
      stats,
      [on(runtime, "a"), on(runtime, "b"), away],
      16,
      s,
    );
    expect(s.hurt).toHaveBeenCalledTimes(2);
    expect(runtime.cooldowns.has("far")).toBe(false);
  });

  it("goes dormant at zero charges and stops being armed", () => {
    const { runtime, stats } = make("spike_trap", { charges: 1 });
    const s = sinks();
    tickSpikeTrap(runtime, stats, [on(runtime, "a"), on(runtime, "b")], 16, s);
    expect(s.hurt).toHaveBeenCalledTimes(1); // second enemy found it spent
    expect(structureArmed(runtime)).toBe(false);
    tickSpikeTrap(runtime, stats, [on(runtime, "c")], 1000, s);
    expect(s.hurt).toHaveBeenCalledTimes(1);
  });

  it("a ruined trap does nothing", () => {
    const { runtime, stats } = make("spike_trap", { ruined: true, hp: 0 });
    const s = sinks();
    expect(tickSpikeTrap(runtime, stats, [on(runtime)], 16, s)).toBe(0);
    expect(s.hurt).not.toHaveBeenCalled();
  });
});

describe("tar pit", () => {
  it("slows everything inside and wears one charge per interval, not per enemy", () => {
    const { runtime, stats } = make("tar_pit");
    const s = sinks();
    const start = runtime.charges!;
    tickTarPit(runtime, stats, [on(runtime, "a"), on(runtime, "b")], 500, s);
    expect(s.slow).toHaveBeenCalledWith("a", 0.45, 1500);
    expect(s.slow).toHaveBeenCalledWith("b", 0.45, 1500);
    expect(runtime.charges).toBe(start - 1);
    tickTarPit(runtime, stats, [], 5000, s); // empty pit does not wear
    expect(runtime.charges).toBe(start - 1);
  });

  it("stops slowing once its charges are gone", () => {
    const { runtime, stats } = make("tar_pit", { charges: 0 });
    const s = sinks();
    tickTarPit(runtime, stats, [on(runtime)], 500, s);
    expect(s.slow).not.toHaveBeenCalled();
  });
});

describe("powder keg", () => {
  it("is set off by an enemy within its trigger range only", () => {
    const { runtime } = make("powder_keg");
    const near: CombatTarget = {
      id: "n",
      x: runtime.rect.x + 50,
      y: runtime.rect.y,
      radius: 14,
    };
    const far: CombatTarget = {
      id: "f",
      x: runtime.rect.x + 200,
      y: runtime.rect.y,
      radius: 14,
    };
    expect(kegTriggered(runtime, 40, [far])).toBe(false);
    expect(kegTriggered(runtime, 40, [near])).toBe(true);
    runtime.charges = 0;
    expect(kegTriggered(runtime, 40, [near])).toBe(false);
  });

  it("blast reaches bodies that overlap the circle, and the hero hit does 1.5x", () => {
    const { runtime, stats } = make("powder_keg");
    const t: CombatTarget[] = [
      { id: "in", x: runtime.rect.x + 70, y: runtime.rect.y, radius: 14 },
      { id: "edge", x: runtime.rect.x + 90, y: runtime.rect.y, radius: 14 },
      { id: "out", x: runtime.rect.x + 200, y: runtime.rect.y, radius: 14 },
    ];
    expect(blastVictims(runtime.rect.x, runtime.rect.y, 80, t)).toEqual([
      "in",
      "edge",
    ]);
    const mul = cfg().types.powder_keg.heroDetonateMul ?? 1;
    expect(kegBlastDamage(stats, mul, false)).toBe(stats.damage);
    expect(kegBlastDamage(stats, mul, true)).toBe((stats.damage ?? 0) * mul);
  });
});

describe("standsOn", () => {
  it("needs the enemy centre on (or half a body from) the footprint", () => {
    const { runtime } = make("spike_trap");
    expect(standsOn(on(runtime), runtime.rect)).toBe(true);
    expect(
      standsOn(
        { id: "e", x: runtime.rect.x + 32 + 6, y: runtime.rect.y, radius: 14 },
        runtime.rect,
      ),
    ).toBe(true);
    expect(
      standsOn(
        { id: "e", x: runtime.rect.x + 32 + 10, y: runtime.rect.y, radius: 14 },
        runtime.rect,
      ),
    ).toBe(false);
  });
});

describe("turrets", () => {
  // The wall is far to the north (-y); enemies come from the south.
  const geo = { rangePx: 200, minRangePx: 0, wallY: -5000 };
  const at = (x: number, y: number, id: string): CombatTarget => ({
    id,
    x,
    y,
    radius: 10,
  });

  it("targets the enemy closest to the wall, then the nearest", () => {
    const { runtime } = make("arrow_turret");
    const { x, y } = runtime.rect;
    const far = at(x, y + 150, "far");
    const ahead = at(x + 20, y + 40, "ahead");
    const behind = at(x - 20, y + 60, "behind");
    expect(pickTurretTarget(runtime, [far, behind, ahead], geo)?.id).toBe(
      "ahead",
    );
    const twin = at(x + 60, y + 40, "twin");
    expect(pickTurretTarget(runtime, [twin, ahead], geo)?.id).toBe("ahead");
  });

  it("ignores enemies out of range and inside the minimum range", () => {
    const { runtime } = make("ballista");
    const { x, y } = runtime.rect;
    const ring = { rangePx: 300, minRangePx: 100, wallY: -5000 };
    expect(
      pickTurretTarget(runtime, [at(x, y + 50, "close")], ring),
    ).toBeNull();
    expect(pickTurretTarget(runtime, [at(x, y + 400, "far")], ring)).toBeNull();
    expect(pickTurretTarget(runtime, [at(x, y + 200, "ok")], ring)?.id).toBe(
      "ok",
    );
    // A big body reaching into range counts.
    expect(
      pickTurretTarget(
        runtime,
        [{ ...at(x, y + 310, "big"), radius: 20 }],
        ring,
      )?.id,
    ).toBe("big");
  });

  it("fires on cooldown, aims at the target and carries pierce", () => {
    const { runtime, stats } = make("ballista");
    const { x, y } = runtime.rect;
    const e = at(x + 200, y, "e");
    const aim: { angle: number | null } = { angle: null };
    const g = { rangePx: 400, minRangePx: 100, wallY: -5000 };
    const shot = tickTurret(runtime, stats, [e], 16, g, aim);
    expect(shot).toMatchObject({ damage: stats.damage, hits: stats.pierce });
    expect(shot?.angle).toBeCloseTo(0);
    expect(aim.angle).toBeCloseTo(0);
    // Reloading: still aims, does not fire for cooldownMs.
    expect(tickTurret(runtime, stats, [e], 1000, g, aim)).toBeNull();
    expect(aim.angle).toBeCloseTo(0);
    expect(tickTurret(runtime, stats, [e], 1300, g, aim)).not.toBeNull();
  });

  it("a catapult shot carries its blast radius and a ballista shot carries none", () => {
    const g = { rangePx: 400, minRangePx: 100, wallY: -5000 };
    const aim = { angle: null as number | null };
    const cat = make("catapult");
    const cShot = tickTurret(
      cat.runtime,
      cat.stats,
      [at(cat.runtime.rect.x + 200, cat.runtime.rect.y, "e")],
      16,
      g,
      aim,
    );
    expect(cShot).toMatchObject({
      damage: cat.stats.damage,
      hits: 1,
      blastRadiusWu: cat.stats.radiusWu,
    });
    const ball = make("ballista");
    const bShot = tickTurret(
      ball.runtime,
      ball.stats,
      [at(ball.runtime.rect.x + 200, ball.runtime.rect.y, "e")],
      16,
      g,
      aim,
    );
    expect(bShot?.hits).toBe(ball.stats.pierce);
    expect(bShot?.blastRadiusWu).toBeUndefined();
  });

  it("an arrow turret fires single-hit shots and stops when destroyed or idle", () => {
    const { runtime, stats } = make("arrow_turret");
    const e = at(runtime.rect.x, runtime.rect.y + 100, "e");
    const aim: { angle: number | null } = { angle: null };
    const g = { rangePx: 260, minRangePx: 0, wallY: -5000 };
    expect(tickTurret(runtime, stats, [e], 16, g, aim)?.hits).toBe(1);
    expect(tickTurret(runtime, stats, [], 2000, g, aim)).toBeNull();
    expect(aim.angle).toBeNull();
    runtime.alive = false;
    expect(tickTurret(runtime, stats, [e], 2000, g, aim)).toBeNull();
  });
});

describe("bare level stats fall back to defaults", () => {
  const bare = { hp: 10, cost: 1 } as StructureLevelStats;

  it("spike trap without damage or cooldown, and without charges", () => {
    const { runtime } = make("spike_trap");
    delete runtime.charges;
    const s = sinks();
    expect(tickSpikeTrap(runtime, bare, [on(runtime)], 16, s)).toBe(1);
    expect(s.hurt).toHaveBeenCalledWith("e", 0, "lingerTick");
    expect(runtime.cooldowns.get("e")).toBe(700);
    expect(runtime.charges).toBeUndefined();
  });

  it("tar pit without slow or wear settings", () => {
    const { runtime } = make("tar_pit");
    const s = sinks();
    expect(tickTarPit(runtime, bare, [on(runtime)], 600, s)).toBe(1);
    expect(s.slow).toHaveBeenCalledWith("e", 0, 1500);
  });

  it("keg blast damage and turret shots default to zero damage", () => {
    expect(kegBlastDamage(bare, 2, true)).toBe(0);
    const { runtime } = make("arrow_turret");
    const e = on(runtime);
    const aim: { angle: number | null } = { angle: null };
    const g = { rangePx: 500, minRangePx: 0, wallY: -5000 };
    const far = { ...e, y: e.y + 100 };
    const shot = tickTurret(runtime, bare, [far], 16, g, aim);
    expect(shot).toMatchObject({ damage: 0, hits: 1 });
    expect(runtime.timerMs).toBe(700);
  });

  it("an unarmed pit and tied-wall targets", () => {
    const { runtime } = make("tar_pit");
    runtime.alive = false;
    expect(tickTarPit(runtime, bare, [on(runtime)], 16, sinks())).toBe(0);
    const t = make("arrow_turret").runtime;
    const a = { id: "a", x: t.rect.x + 40, y: 50, radius: 1 };
    const b = { id: "b", x: t.rect.x + 10, y: 50, radius: 1 };
    const geo = { rangePx: 500, minRangePx: 0, wallY: 0 };
    expect(pickTurretTarget(t, [a, b], geo)?.id).toBe("b");
  });
});
