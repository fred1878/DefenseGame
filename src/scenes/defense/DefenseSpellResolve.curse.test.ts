import { describe, expect, it, vi } from "vitest";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { playShadowBoltImpactFx } from "../../combat/fx/SpellShadowBoltImpactFx";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

vi.mock("../../combat/fx/SpellShadowBoltImpactFx", () => ({
  SHADOW_BOLT_SPELL_ID: "shadow_bolt",
  playShadowBoltImpactFx: vi.fn(),
}));

function enemyTarget(id: string, x: number, y: number): SpellEnemyTarget {
  const enemy = mockEnemyInstance({
    behavior: "meleeChaser",
    id,
    sprite: { x, y } as never,
    damageable: { id, hp: 100, maxHp: 100, alive: true, team: "enemy" },
  });
  return {
    id,
    x,
    y,
    radius: 10,
    enemy,
    sprite: enemy.sprite,
    damageable: enemy.damageable,
  };
}

function instantHost(targets: SpellEnemyTarget[]): DefenseSpellDirectorHost {
  return {
    scene: asScene(fakeScene()),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: {
      applyDot: vi.fn(),
      isBurning: vi.fn(() => false),
      applyCurse: vi.fn(),
      applyStun: vi.fn(),
      applySlow: vi.fn(),
      applyRoot: vi.fn(),
    } as never,
    enemyTargets: () => targets,
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    timeNow: () => 0,
    targeting: {
      focusEnemyId: targets[0]?.id ?? null,
      getEnemyById: (id: string) => targets.find((t) => t.id === id),
    } as never,
    noteAllyFrostCast: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

const CURSE_MS = 6000;
const CURSE_DAMAGE_TAKEN_PCT = 25;

/** An inline instant-targeted row under a made-up id: only its fields may drive it. */
function row(): SpellDefinition {
  return {
    id: "shadow_hex",
    name: "Shadow Hex",
    shortLabel: "Hex",
    mechanicType: "instant_targeted",
    castableInDefense: true,
    implementationPhase: 4,
    cooldownMs: 1000,
    channelMs: 0,
    targetMode: "enemy",
    requireEnemyTarget: true,
    groundTargetMaxRangeWu: 120,
    baseDamage: 10,
    knockbackWu: 0,
    damageType: "shadow",
    iconFile: "shadow_hex.png",
  };
}

describe("resolveDefenseSpellEffect curse", () => {
  it("applies the curse and its impact art to any row that sets curseMs", () => {
    const cursed: SpellDefinition = {
      ...row(),
      curseMs: CURSE_MS,
      curseDamageTakenPct: CURSE_DAMAGE_TAKEN_PCT,
    };
    const target = enemyTarget("e1", 80, 40);
    const host = instantHost([target]);
    resolveDefenseSpellEffect(host, cursed, 1);
    expect(host.enemySpellStatus.applyCurse).toHaveBeenCalledWith(
      "e1",
      CURSE_DAMAGE_TAKEN_PCT,
      CURSE_MS,
    );
    expect(playShadowBoltImpactFx).toHaveBeenCalledTimes(1);
  });

  it("leaves a row without curseMs as a plain hit", () => {
    const target = enemyTarget("e1", 80, 40);
    const host = instantHost([target]);
    resolveDefenseSpellEffect(host, row(), 1);
    expect(host.enemySpellStatus.applyCurse).not.toHaveBeenCalled();
    expect(playShadowBoltImpactFx).not.toHaveBeenCalled();
  });
});
