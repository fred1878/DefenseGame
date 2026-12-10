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
  it("holds the attack row for the whole swing", () => {
    const scene = enemySceneWithBody();
    scene.anims.create({ key: "enemy_bruiser_attack_e" } as never);
    scene.anims.create({ key: "enemy_bruiser_walk_w" } as never);
    const enemy = spawnEnemy(
      asScene(scene),
      "b",
      0,
      0,
      enemyDefFor("bruiser", "bruiser"),
      "bruiser",
      vi.fn(),
    );
    // Mid-swing on the east row: the body now moving north would flip the row,
    // which restarts the one-shot clip and pushes its strike frame past the hit.
    enemy.cardinalFacing = "e";
    enemy.combat.phase = "active";
    const anims = enemy.sprite.anims as unknown as Record<string, unknown>;
    anims.currentAnim = { key: "enemy_bruiser_attack_e" };
    anims.isPlaying = true;
    (enemy.sprite.body as { velocity: { x: number; y: number } }).velocity = {
      x: -60,
      y: 0,
    };

    updateEnemySpriteFacing(enemy);

    // The test scene's sprite is a recorder; `Sprite` itself has no `last`.
    const played = enemy.sprite as unknown as {
      last: (method: string) => unknown[];
    };
    expect(enemy.cardinalFacing).toBe("e");
    expect(played.last("play")[0]).toBe("enemy_bruiser_attack_e");

    // Outside a swing the row follows the body again.
    anims.currentAnim = { key: "enemy_bruiser_walk_e" };
    enemy.combat.phase = "idle";
    updateEnemySpriteFacing(enemy);
    expect(enemy.cardinalFacing).toBe("w");
    expect(played.last("play")[0]).toBe("enemy_bruiser_walk_w");
  });

  it("swaps the classic single texture when the body has no clip sheet", () => {
    const scene = enemySceneWithBody();
    const enemy = spawnEnemy(
      asScene(scene),
      "c",
      0,
      0,
      enemyDefFor("meleeChaser", "grunt"),
      "grunt",
      vi.fn(),
    );
    // No clip sheet for this key: facing falls back to the single texture.
    enemy.textureKey = "enemy_legacy";
    enemy.cardinalFacing = "n";
    const sprite = enemy.sprite as unknown as {
      texture: { key: string };
      body: { velocity: { x: number; y: number } };
      getData: () => undefined;
      last: (method: string) => unknown[] | undefined;
    };
    // No hit flash running: the swap must not tint the sprite.
    sprite.getData = () => undefined;
    sprite.texture.key = "enemy_legacy_n";
    sprite.body.velocity = { x: 60, y: 0 };

    updateEnemySpriteFacing(enemy);

    expect(enemy.cardinalFacing).toBe("e");
    expect(sprite.last("setTexture")).toEqual(["enemy_legacy_e"]);
    expect(sprite.last("setDisplaySize")).toBeDefined();

    // The next call sees the same texture and leaves it alone.
    const recorder = sprite as unknown as {
      callsTo: (method: string) => unknown[];
    };
    updateEnemySpriteFacing(enemy);
    expect(recorder.callsTo("setTexture")).toHaveLength(1);

    // A turn whose texture is already loaded leaves the sprite alone.
    enemy.cardinalFacing = "e";
    sprite.body.velocity = { x: 0, y: 40 };
    sprite.texture.key = "enemy_legacy_s";
    updateEnemySpriteFacing(enemy);
    expect(recorder.callsTo("setTexture")).toHaveLength(1);
  });

  it("has no swing window when the kit carries no melee block", () => {
    const scene = enemySceneWithBody();
    scene.anims.create({ key: "enemy_bruiser_attack_e" } as never);
    const enemy = spawnEnemy(
      asScene(scene),
      "b2",
      0,
      0,
      enemyDefFor("bruiser", "bruiser"),
      "bruiser",
      vi.fn(),
    );
    delete (enemy.combatTuning as { melee?: unknown }).melee;
    enemy.cardinalFacing = "e";
    enemy.combat.phase = "active";
    const anims = enemy.sprite.anims as unknown as Record<string, unknown>;
    anims.currentAnim = { key: "enemy_bruiser_attack_e" };
    anims.isPlaying = true;

    updateEnemySpriteFacing(enemy);

    const played = enemy.sprite as unknown as {
      last: (method: string) => unknown[];
    };
    expect(played.last("play")[0]).toBe("enemy_bruiser_attack_e");
  });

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
