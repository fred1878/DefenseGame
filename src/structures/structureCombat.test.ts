import { describe, expect, it, vi } from "vitest";
import {
  blastVictims,
  type CombatTarget,
  kegBlastDamage,
  kegTriggered,
  standsOn,
  structureArmed,
  tickSpikeTrap,
  tickTarPit,
  type TrapSinks,
} from "./structureCombat";
import { createStructureRuntimes } from "./structureRuntime";
import { getStructuresConfig } from "./structuresConfig";
import type { PlacedStructure, StructureTypeId } from "./structureTypes";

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

describe("spike trap", () => {
  it("hurts an enemy on the tile once per cooldown and spends a charge", () => {
    const { runtime, stats } = make("spike_trap");
    const s = sinks();
    const e = on(runtime);
    expect(tickSpikeTrap(runtime, stats, [e], 16, s)).toBe(1);
    expect(s.hurt).toHaveBeenCalledWith("e", stats.damage);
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
