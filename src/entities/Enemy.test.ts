import type { EnemyBehaviorId } from "../core/enemyBehaviorIds";
import { describe, expect, it, vi } from "vitest";
import { playerWeaponHit } from "../combat/rules/DamageSystem";
import { asScene, fakeGameObject } from "../test/fakeScene";
import { enemyDefFor, enemySceneWithBody } from "../test/enemyFixture";
import {
  reconfigureEnemyInstance,
  spawnEnemy,
  updateEnemySpriteFacing,
} from "./Enemy";

describe("spawnEnemy", () => {
  it("binds behavior substate and optional tap handlers", () => {
    const scene = enemySceneWithBody();
    const behaviors: Array<
      [EnemyBehaviorId, string, keyof import("./Enemy").EnemyInstance]
    > = [
      ["arrowRainArcher", "arrow_rain_archer", "arrowRain"],
      ["javelineer", "javelineer", "javelineer"],
      ["stationaryRanged", "sentry_archer", "stationaryRanged"],
      ["lobber", "lobber", "lobber"],
      ["caster", "caster", "caster"],
      ["artillery", "artillery", "artillery"],
      ["rangedHybrid", "reaver", "rangedHybrid"],
    ];
    for (const [behavior, defId, key] of behaviors) {
      const onTap = vi.fn();
      const enemy = spawnEnemy(
        asScene(scene),
        `${defId}-1`,
        0,
        0,
        enemyDefFor(behavior, defId),
        defId,
        vi.fn(),
        onTap,
      );
      expect(enemy[key]).toBeDefined();
      const ev = {
        stopPropagation: vi.fn(),
      };
      enemy.sprite.emit("pointerdown", {}, 0, 0, ev);
      expect(onTap).toHaveBeenCalledOnce();
      expect(ev.stopPropagation).toHaveBeenCalled();
    }

    const melee = spawnEnemy(
      asScene(scene),
      "g1",
      4,
      5,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    expect(melee.arrowRain).toBeUndefined();
    melee.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
  });

  it("reconfigures a pooled shell, including a new death hook", () => {
    const scene = enemySceneWithBody();
    const enemy = spawnEnemy(
      asScene(scene),
      "old",
      0,
      0,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    const onDeath = vi.fn();
    reconfigureEnemyInstance(
      enemy,
      asScene(scene),
      "new",
      10,
      12,
      enemyDefFor("lobber", "lobber"),
      "lobber",
      onDeath,
    );
    expect(enemy.id).toBe("new");
    expect(enemy.behavior).toBe("lobber");
    expect(enemy.lobber).toBeDefined();
    enemy.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
    expect(onDeath).toHaveBeenCalledOnce();
  });
});

describe("enemy death", () => {
  it("recycles a playing melee swipe only when fxRecycleOnDeath is on", () => {
    const scene = enemySceneWithBody();
    const keep = spawnEnemy(
      asScene(scene),
      "g1",
      0,
      0,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    const survivor = fakeGameObject("sprite");
    keep.combatTuning.melee!.fxRecycleOnDeath = false;
    keep.combat.slashFxSprites.add(survivor as never);
    keep.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
    expect(survivor.last("setVisible")).toBeUndefined();
    expect(keep.combat.slashFxSprites.size).toBe(1);

    const destroyed = spawnEnemy(
      asScene(enemySceneWithBody()),
      "g2",
      0,
      0,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    const fx = fakeGameObject("sprite");
    destroyed.combatTuning.melee!.fxRecycleOnDeath = true;
    destroyed.combat.slashFxSprites.add(fx as never);
    destroyed.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
    expect(fx.last("setVisible")).toEqual([false]);
    expect(destroyed.combat.slashFxSprites.size).toBe(0);
  });
});

describe("updateEnemySpriteFacing", () => {
  it("keeps the current card when the body is missing or already facing that way", () => {
    const scene = enemySceneWithBody();
    const enemy = spawnEnemy(
      asScene(scene),
      "g",
      0,
      0,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    enemy.sprite.body = null as never;
    updateEnemySpriteFacing(enemy);
    enemy.sprite.body = { velocity: { x: 0, y: 40 } } as never;
    const first = enemy.cardinalFacing;
    updateEnemySpriteFacing(enemy);
    const after = enemy.cardinalFacing;
    updateEnemySpriteFacing(enemy);
    expect(enemy.cardinalFacing).toBe(after);
    expect(typeof first).toBe("string");
  });
});
