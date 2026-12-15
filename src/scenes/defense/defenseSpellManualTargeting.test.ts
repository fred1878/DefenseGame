import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import type { EnemyInstance } from "../../entities/Enemy";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { prepareManualSpellCastTargeting } from "./defenseSpellManualTargeting";

const flare: SpellDefinition = {
  id: "test_flare",
  name: "Flare",
  shortLabel: "Fl",
  mechanicType: "blast",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 1000,
  channelMs: 0,
  baseDamage: 10,
  blastRadiusWu: 50,
  damageType: "fire",
  targetMode: "enemy",
  requireEnemyTarget: true,
  iconFile: "flare.png",
} as SpellDefinition;

const meteor: SpellDefinition = {
  ...flare,
  id: "test_meteor",
  targetMode: "ground",
  requireEnemyTarget: false,
  groundTargetMaxRangeWu: 240,
};

function makeHost(
  enemies: EnemyInstance[],
  patch: Record<string, unknown> = {},
): DefenseSpellDirectorHost {
  return {
    enemies,
    wu: (n: number) => n,
    player: {
      mode: "melee",
      sprite: { x: 0, y: 0 },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
    },
    targeting: {
      focusEnemyId: null,
      syncFocusTarget: vi.fn(),
      setFocusEnemy: vi.fn(),
      getEnemyById: () => undefined,
    },
    resolveStrikeMode: () => "melee",
    groundAim: null,
    ...patch,
  } as unknown as DefenseSpellDirectorHost;
}

describe("prepareManualSpellCastTargeting", () => {
  it("refuses a cast whose focused enemy is already dead", () => {
    const host = makeHost([], {
      targeting: {
        focusEnemyId: "e1",
        syncFocusTarget: vi.fn(),
        setFocusEnemy: vi.fn(),
        getEnemyById: () => ({ id: "e1", damageable: { alive: false } }),
      },
    });

    expect(prepareManualSpellCastTargeting(host, flare)).toBe(false);
  });

  it("aims an optional ground spell with no aim when an enemy is in reach", () => {
    const enemy = {
      id: "e1",
      sprite: { x: 60, y: 0, displayWidth: 10 },
      damageable: { alive: true },
    } as unknown as EnemyInstance;
    const host = makeHost([enemy]);

    expect(prepareManualSpellCastTargeting(host, meteor)).toBe(true);
    expect(host.groundAim).not.toBeNull();
  });
});
