import { afterEach, describe, expect, it, vi } from "vitest";
import { applySpellBlastAt } from "../../combat/rules/SpellEffects";
import {
  clearFrostArmorDefense,
  wireFrostArmorDefense,
} from "./frostArmorDefense";
import {
  frostArmorMitigateMelee,
  syncFrostArmorFromRun,
} from "../../combat/rules/frostArmorRuntime";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import type { DefenseRunState } from "./DefenseRunState";

// The spell row is missing from the catalog: the shatter must stop quietly.
vi.mock("../../content/spells", () => ({ spellById: () => undefined }));
vi.mock("../../combat/rules/SpellEffects", () => ({
  applySpellBlastAt: vi.fn(),
}));
vi.mock("../../combat/fx/FrostNovaFx", () => ({
  playFrostNovaBurstFx: vi.fn(),
}));

describe("frostArmorDefense with no frost_armor row", () => {
  afterEach(() => clearFrostArmorDefense());

  it("leaves the blast alone when the catalog lost the spell", () => {
    const host = {
      player: { sprite: { x: 0, y: 0 } },
      scene: {},
      enemyTargets: () => [],
      enemySpellStatus: {},
      wu: (n: number) => n,
      maskWorldObject: vi.fn(),
      filterDeadEnemies: vi.fn(),
    } as unknown as DefenseSpellDirectorHost;
    const run = {
      frostArmorEndsAt: 20_000,
      frostArmorChargesLeft: 2,
      frostArmorAbsorbPerCharge: 10,
      frostArmorShellFx: null,
      player: { sprite: { x: 0, y: 0 } },
    } as unknown as DefenseRunState;

    wireFrostArmorDefense(run, host);
    syncFrostArmorFromRun({
      endsAt: 30_000,
      chargesLeft: 1,
      absorbPerCharge: 100,
    });
    frostArmorMitigateMelee(50);

    expect(applySpellBlastAt).not.toHaveBeenCalled();
  });
});
