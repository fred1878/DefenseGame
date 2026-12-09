import { describe, expect, it, vi } from "vitest";

vi.mock("../../combat/fx/FrostArmorShellFx", () => ({
  FrostArmorShellFx: class {
    start = vi.fn();
    follow = vi.fn();
    stop = vi.fn();
  },
}));
import type { SpellDefinition } from "../../content/spells";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";

const FROST_ARMOR: SpellDefinition = {
  id: "frost_armor",
  name: "Flash Freeze Guard",
  shortLabel: "Shell",
  mechanicType: "buff",
  castableInDefense: true,
  implementationPhase: 5,
  cooldownMs: 16_000,
  channelMs: 0,
  castMs: 400,
  iconFile: "frost_armor.png",
  damageType: "frost",
  poolSchool: "frost",
  frostArmorDurationMs: 10_000,
  frostArmorCharges: 3,
  frostArmorAbsorbMaxHpPct: 10,
  baseDamage: 15,
  blastRadiusWu: 60,
  blastKnockbackWu: 0,
  onHit: { slowPct: 40, slowMs: 2000 },
};

function hostFixture(): DefenseSpellDirectorHost {
  return {
    scene: {} as never,
    player: {
      sprite: { x: 10, y: 20 },
      damageable: { maxHp: 200, hp: 200, alive: true, team: "player" },
      getFacingAngle: () => 0,
    } as never,
    timeNow: () => 5000,
    shadowformEndsAt: 0,
    shadowformStartedAt: 0,
    frostArmorEndsAt: 0,
    frostArmorStartedAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null,
    noteAllyFrostCast: vi.fn(),
    filterDeadEnemies: vi.fn(),
    enemyTargets: () => [],
    wu: (n: number) => n,
    enemySpellStatus: undefined,
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect frost_armor", () => {
  it("arms shell charges from max HP and opens Cold Hands", () => {
    const host = hostFixture();
    resolveDefenseSpellEffect(host, FROST_ARMOR, 1);
    expect(host.frostArmorEndsAt).toBe(15_000);
    expect(host.frostArmorChargesLeft).toBe(3);
    expect(host.frostArmorAbsorbPerCharge).toBeCloseTo(20);
    expect(host.noteAllyFrostCast).toHaveBeenCalled();
  });
});
