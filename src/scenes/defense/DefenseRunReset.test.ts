import { describe, expect, it, vi } from "vitest";
import { setDebugZeroSpellCooldown } from "../../debug/debugCombat";
import type { DefenseRunState } from "./DefenseRunState";
import { resetDefenseRun } from "./DefenseRunReset";

/** A registry that holds the debug combat flags. */
const registry = () => {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => data.get(key),
    set: (key: string, value: unknown) => {
      data.set(key, value);
      return undefined;
    },
  };
};

const fx = () => ({ reset: vi.fn(), stop: vi.fn() });

/** The fields `resetDefenseRun` clears, with stubs for the live effects. */
const makeRun = (scene: unknown): DefenseRunState =>
  ({
    scene,
    telemetry: { begin: vi.fn() },
    nightEndHold: { reset: vi.fn() },
    enemyTargetCache: [],
    enemyTargetPool: [],
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    enemyPathGoals: new Map(),
    enemyIceRootFx: fx(),
    enemyIceStunFx: fx(),
    enemyBurnFx: fx(),
    enemyBrittleFx: fx(),
    enemyCurseFx: fx(),
    frostArmorShellFx: null,
    castWindupFx: null,
    iceWallExpires: [],
    totems: [],
    // Both FX syncs only need a sprite to clear.
    player: { sprite: { clearTint: vi.fn(), setAlpha: vi.fn() } },
  }) as unknown as DefenseRunState;

/** The cooldown gate the reset installs on the fresh cast controller. */
const cooldownGate = (run: DefenseRunState): (() => boolean) =>
  (run.spellCaster as unknown as { zeroSpellCooldown: () => boolean })
    .zeroSpellCooldown;

const services = () => ({
  combat: { resetForNewRun: vi.fn() },
  groundAim: { resetForNewRun: vi.fn() },
});

describe("resetDefenseRun cooldown gate", () => {
  it("reports no debug cheat for a run with no scene", () => {
    const run = makeRun(null);
    resetDefenseRun(run, services());
    // The gate is read on every cast, so a scene-less run must answer false.
    expect(cooldownGate(run)()).toBe(false);
  });

  it("reads the scene's debug zero-cooldown flag", () => {
    const reg = registry();
    setDebugZeroSpellCooldown(reg as never, true);
    const run = makeRun({ registry: reg, time: { now: 1 } });
    resetDefenseRun(run, services());
    expect(cooldownGate(run)()).toBe(true);
  });

  it("destroys leftover ice walls and totems, then clears both lists", () => {
    const run = makeRun(null);
    const wallDestroy = vi.fn();
    const totemDestroy = vi.fn();
    const fields = run as unknown as {
      iceWallExpires: Array<{
        sprite: { destroy: () => void };
        expiresAt: number;
      }>;
      totems: Array<{ sprite: { destroy: () => void } }>;
    };
    fields.iceWallExpires = [
      { sprite: { destroy: wallDestroy }, expiresAt: 10 },
    ];
    fields.totems = [{ sprite: { destroy: totemDestroy } }];

    resetDefenseRun(run, services());

    expect(wallDestroy).toHaveBeenCalledTimes(1);
    expect(totemDestroy).toHaveBeenCalledTimes(1);
    expect(fields.iceWallExpires).toEqual([]);
    expect(fields.totems).toEqual([]);
  });
});
