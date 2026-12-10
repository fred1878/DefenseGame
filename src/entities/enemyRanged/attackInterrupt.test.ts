import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { claimMeleeFxSprite } from "../../combat/fx/meleeFxPool";
import { fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { interruptEnemyAttack } from "./attackInterrupt";

describe("interruptEnemyAttack", () => {
  it("no-ops when the enemy is idle and has no committed target", () => {
    const enemy = mockEnemyInstance({ behavior: "meleeChaser" });
    interruptEnemyAttack(enemy);
    expect(enemy.combat.phase).toBe("idle");
  });

  it("clears telegraphs, shot flags, and the combat phase", () => {
    const enemy = mockEnemyInstance({
      behavior: "lobber",
      combat: {
        phase: "windup",
        phaseMs: 40,
        hitThisSwing: true,
        attackTargetKind: "player",
        slashFxShown: true,
        slashFxSprites: new Set(),
      } as never,
      arrowRain: { telegraph: { gfx: { destroy: vi.fn() } } } as never,
      lobber: {
        telegraph: { gfx: { destroy: vi.fn() } },
        lobThrown: true,
      } as never,
      javelineer: { shotFired: true } as never,
      stationaryRanged: { shotFired: true } as never,
      rangedHybrid: { shotFired: true } as never,
    });
    interruptEnemyAttack(enemy);
    expect(enemy.combat.phase).toBe("idle");
    expect(enemy.combat.phaseMs).toBe(0);
    expect(enemy.combat.hitThisSwing).toBe(false);
    expect(enemy.combat.slashFxShown).toBe(false);
    expect(enemy.arrowRain?.telegraph).toBeUndefined();
    expect(enemy.lobber?.telegraph).toBeUndefined();
    expect(enemy.lobber?.lobThrown).toBe(false);
    expect(enemy.javelineer?.shotFired).toBe(false);
    expect(enemy.stationaryRanged?.shotFired).toBe(false);
    expect(enemy.rangedHybrid?.shotFired).toBe(false);
  });

  it("clears the building kits' telegraphs and cast flags", () => {
    const casterTelegraph = { gfx: { destroy: vi.fn() } };
    const artilleryTelegraph = { gfx: { destroy: vi.fn() } };
    const enemy = mockEnemyInstance({
      behavior: "caster",
      combat: {
        phase: "windup",
        phaseMs: 40,
        attackTargetKind: "player",
        slashFxSprites: new Set(),
      } as never,
      caster: { telegraph: casterTelegraph, done: true } as never,
      artillery: { telegraph: artilleryTelegraph, done: true } as never,
    });

    interruptEnemyAttack(enemy);

    expect(casterTelegraph.gfx.destroy).toHaveBeenCalled();
    expect(artilleryTelegraph.gfx.destroy).toHaveBeenCalled();
    expect(enemy.caster?.telegraph).toBeUndefined();
    expect(enemy.caster?.done).toBe(false);
    expect(enemy.artillery?.telegraph).toBeUndefined();
    expect(enemy.artillery?.done).toBe(false);
    expect(enemy.combat.phase).toBe("idle");
  });

  it("stops a playing swipe on stun unless the swing survives it", () => {
    const scene = fakeScene();
    const spawnTracking = (
      defId: string,
      behavior: "meleeChaser" | "rangedHybrid",
      textureKey: string,
    ) => {
      const enemy = mockEnemyInstance({ behavior, defId });
      const sprite = scene.add.sprite!(0, 0, textureKey) as FakeGameObject;
      const remove = vi.fn();
      const c = enemy.combat;
      c.phase = "active";
      c.phaseMs = 55;
      c.hitThisSwing = true;
      c.slashFxShown = true;
      c.attackTargetKind = "player";
      c.slashFxTimer = { remove } as never;
      c.slashFxSprites.add(sprite as never);
      claimMeleeFxSprite(
        sprite as unknown as Phaser.GameObjects.Sprite,
        enemy.combat,
      );
      return { enemy, sprite, remove };
    };
    /** A stun always ends the swing, whatever happens to the animation. */
    const expectSwingStopped = (tracked: ReturnType<typeof spawnTracking>) => {
      const c = tracked.enemy.combat;
      expect(c.phase).toBe("idle");
      expect(c.phaseMs).toBe(0);
      expect(c.hitThisSwing).toBe(false);
      expect(c.slashFxShown).toBe(false);
      expect(c.attackTargetKind).toBeNull();
      expect(tracked.remove).toHaveBeenCalledWith(false);
    };

    const grunt = spawnTracking("grunt", "meleeChaser", "fx_melee_grunt");
    interruptEnemyAttack(grunt.enemy);
    expectSwingStopped(grunt);
    expect(grunt.sprite.active).toBe(false);
    expect(grunt.sprite.visible).toBe(false);
    expect(grunt.enemy.combat.slashFxSprites.size).toBe(0);

    const reaver = spawnTracking("reaver", "rangedHybrid", "fx_melee_reaver");
    interruptEnemyAttack(reaver.enemy);
    // Only the FX plays on: the scythe swing itself is interrupted like any stun.
    expectSwingStopped(reaver);
    expect(reaver.sprite.active).toBe(true);
    expect(reaver.sprite.visible).toBe(true);
    expect(reaver.enemy.combat.slashFxSprites.has(reaver.sprite as never)).toBe(
      true,
    );
  });

  it("clears the building kits' telegraph and cast flags", () => {
    const enemy = mockEnemyInstance({
      behavior: "caster",
      defId: "caster",
      combat: {
        phase: "windup",
        phaseMs: 40,
        hitThisSwing: false,
        attackTargetKind: "player",
        slashFxSprites: new Set(),
      } as never,
      caster: {
        telegraph: { gfx: { destroy: vi.fn() } },
        done: true,
      } as never,
      artillery: {
        telegraph: { gfx: { destroy: vi.fn() } },
        done: true,
      } as never,
    });
    interruptEnemyAttack(enemy);
    expect(enemy.caster?.telegraph).toBeUndefined();
    expect(enemy.caster?.done).toBe(false);
    expect(enemy.artillery?.telegraph).toBeUndefined();
    expect(enemy.artillery?.done).toBe(false);
  });

  it("clears a mid-attack enemy that has no ranged extra state", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      combat: {
        phase: "active",
        phaseMs: 20,
        hitThisSwing: true,
        attackTargetKind: "player",
        slashFxSprites: new Set(),
      } as never,
    });
    interruptEnemyAttack(enemy);
    expect(enemy.combat.phase).toBe("idle");
    expect(enemy.combat.hitThisSwing).toBe(false);
  });
});
