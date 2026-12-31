import { describe, expect, it, vi } from "vitest";
import { fakeGameObject } from "../../test/fakeScene";
import { applySpellBlastAt } from "../../combat/rules/SpellEffects";
import {
  frostArmorMitigateMelee,
  syncFrostArmorFromRun,
} from "../../combat/rules/frostArmorRuntime";
import {
  syncFrostArmorDefenseClock,
  wireFrostArmorDefense,
} from "./frostArmorDefense";
import type { Player } from "../../entities/Player";
import type { DefenseRunState } from "./DefenseRunState";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";

vi.mock("../../combat/rules/SpellEffects", () => ({
  applySpellBlastAt: vi.fn(),
}));
vi.mock("../../combat/fx/FrostNovaFx", () => ({
  playFrostNovaBurstFx: vi.fn(),
}));

function runFixture(): DefenseRunState {
  return {
    frostArmorEndsAt: 20_000,
    frostArmorStartedAt: 5000,
    frostArmorChargesLeft: 2,
    frostArmorAbsorbPerCharge: 10,
    frostArmorShellFx: null,
    player: {
      sprite: Object.assign(fakeGameObject("sprite"), { x: 1, y: 2 }),
    } as unknown as Player,
  } as DefenseRunState;
}

describe("frostArmorDefense", () => {
  it("expires the shell quietly when the timer ends with charges left", () => {
    const run = runFixture();
    syncFrostArmorDefenseClock(run, 25_000);
    expect(run.frostArmorEndsAt).toBe(0);
    expect(run.frostArmorChargesLeft).toBe(0);
  });

  it("moves the shell art with the player while it holds", () => {
    const run = runFixture();
    const follow = vi.fn();
    run.frostArmorShellFx = { follow, stop: vi.fn() } as never;
    // Seed the shared runtime with the shell the run carries.
    syncFrostArmorFromRun({
      endsAt: 20_000,
      chargesLeft: 2,
      absorbPerCharge: 10,
    });
    syncFrostArmorDefenseClock(run, 6000);
    expect(follow).toHaveBeenCalledWith(1, 2);
  });

  it("holds the shell clock with no shell art to move", () => {
    const run = runFixture();
    syncFrostArmorFromRun({
      endsAt: 20_000,
      chargesLeft: 2,
      absorbPerCharge: 10,
    });
    syncFrostArmorDefenseClock(run, 6000);
    expect(run.frostArmorShellFx).toBeNull();
    expect(run.frostArmorChargesLeft).toBe(2);
  });

  it("wires shatter to blast resolution", () => {
    const run = runFixture();
    const host = {
      player: run.player,
      scene: {},
      enemyTargets: () => [],
      enemySpellStatus: {},
      wu: (n: number) => n,
      maskWorldObject: vi.fn(),
      filterDeadEnemies: vi.fn(),
    } as unknown as DefenseSpellDirectorHost;
    wireFrostArmorDefense(run, host);
    syncFrostArmorFromRun({
      endsAt: 30_000,
      chargesLeft: 1,
      absorbPerCharge: 100,
    });
    frostArmorMitigateMelee(50);
    expect(applySpellBlastAt).toHaveBeenCalled();
    const blocker = vi.mocked(applySpellBlastAt).mock.calls.at(-1)?.[8] as (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
    ) => boolean;
    expect(blocker(0, 0, 10, 0)).toBe(false);
  });
});
