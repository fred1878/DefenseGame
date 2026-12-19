import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  applyInstantTargeted,
  applySpellBlastAt,
  type SpellEnemyTarget,
} from "./SpellEffects";

function def(partial: Partial<SpellDefinition>): SpellDefinition {
  return {
    id: "test_spell",
    name: "Test",
    shortLabel: "T",
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: "x.png",
    knockbackWu: 0,
    blastKnockbackWu: 0,
    chainKnockbackWu: 0,
    chainHopKnockbackWu: 0,
    damageType: "fire",
    healAmount: 20,
    swingFxSizePx: 160,
    burstBlastDamageScale: 0.65,
    projectileSpeedWu: 300,
    projectileMaxTravelWu: 300,
    groundTargetMaxRangeWu: 240,
    ...partial,
  } as SpellDefinition;
}

function target(id: string, x: number, y: number): SpellEnemyTarget {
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

describe("spell rows without base damage", () => {
  it("blasts for nothing when the row has no base damage", () => {
    const enemies = [target("e1", 0, 0)];
    applySpellBlastAt(
      asScene(fakeScene()),
      0,
      0,
      def({ blastRadiusWu: 100 }),
      enemies,
      1,
    );
    expect(enemies[0]!.damageable.hp).toBe(100);
  });

  it("lands only the splash when an instant row has no base damage", () => {
    const enemies = [target("e1", 0, 0)];
    const hit = applyInstantTargeted(
      asScene(fakeScene()),
      def({}),
      enemies,
      "e1",
      0,
      0,
      1,
    );
    expect(hit).toBe("e1");
    expect(enemies[0]!.damageable.hp).toBe(100);
  });
});
