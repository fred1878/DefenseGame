import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyDamage, playerSpellHit } from "../combat/rules/DamageSystem";
import { normalizeItems } from "../core/data/normalizeItems";
import {
  applyGearLoadout,
  gearFlushDeferredHits,
  gearNoteEnemyKilled,
  gearNoteWeaponHit,
  gearTick,
} from "../gear/gearRuntime";
import { createEmptyGear } from "../gear/saveGear";
import type { GearCatalog, SaveGear } from "../gear/gearTypes";
import { gearFixtureRaw } from "../test/gearFixture";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import type { DefenseScene } from "./DefenseScene";
import { createDefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";

/**
 * One test unique carrying every reaction that reads the scene host: a
 * stormchain arc, an aura pulse, a kill detonation and both thermal sides. The
 * numbers only need to fire inside one test; the shipped items live in
 * `items.json`.
 */
const CATALOG: GearCatalog = (() => {
  const raw = gearFixtureRaw();
  (raw.uniques as Record<string, unknown>).gear_hooks = {
    name: "Gear Hooks",
    rarity: "legendary",
    baseId: "blade",
    itemLevel: 6,
    maxItemLevel: 12,
    price: 300,
    modifiers: [],
    procs: [],
    mechanics: [
      {
        kind: "stormchain",
        everyHits: 2,
        damage: 9,
        jumps: 2,
        rangeWu: 140,
        damageType: "lightning",
      },
      {
        kind: "soulflare",
        damagePctMaxHp: 5,
        radiusWu: 120,
        damageType: "fire",
        cooldownMs: 1000,
      },
      {
        kind: "arcAura",
        intervalMs: 500,
        damage: 4,
        radiusWu: 140,
        damageType: "lightning",
      },
      {
        kind: "thermalShock",
        damageType: "fire",
        bonusPct: 30,
        stunMs: 400,
        cooldownMs: 5000,
        buffMs: 2000,
      },
      {
        kind: "thermalShock",
        damageType: "frost",
        bonusPct: 20,
        stunMs: 300,
        cooldownMs: 5000,
      },
    ],
    note: "Test only.",
  };
  return normalizeItems(raw);
})();

const GEAR: SaveGear = {
  items: [
    {
      uid: 1,
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 6,
      affixes: [],
      uniqueId: "gear_hooks",
    },
  ],
  equipped: { meleeWeapon: 1 },
  nextUid: 2,
};

/** Tap the real "start night" building and wait for a live DefenseScene. */
async function startNight(boot: TownBoot): Promise<DefenseScene> {
  const { h, town } = boot;
  const target = town.e2eGetUiTapTargets()["start-night"];
  if (!target) throw new Error("no start-night building");
  const { x, y } = target;
  h.tap(x, y);
  await h.stepUntil(
    () => {
      const d = h.game.scene.getScene("Defense") as DefenseScene | null;
      return Boolean(d && h.game.scene.isActive("Defense") && d.e2e?.isReady());
    },
    { maxFrames: 3000 },
  );
  return h.game.scene.getScene("Defense") as DefenseScene;
}

describe("DefenseScene gear effect host (real Phaser, jsdom + canvas)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(1);
    boot = await bootToTown();
    defense = await startNight(boot);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterAll(async () => {
    applyGearLoadout(createEmptyGear(), CATALOG);
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("draws and lands every reaction through the scene host", () => {
    // The scene installs the host on create; a loadout change keeps it.
    applyGearLoadout(GEAR, CATALOG);
    e2e.killAllEnemies();
    boot.h.step(2);
    e2e.spawnEnemy(40, 0);
    e2e.spawnEnemy(-40, 0);
    boot.h.step(1);
    const enemies = defense.run.enemies.filter((e) => e.damageable.alive);
    expect(enemies.length).toBeGreaterThanOrEqual(2);
    for (const e of enemies) e.damageable.hp = 1000;
    const [near] = enemies;

    // Stormchain (every second weapon hit) and the aura both land on enemies
    // near the player, drawn from the scene's own enemy positions.
    const beforeArcs = near!.damageable.hp;
    gearNoteWeaponHit(1, "melee");
    gearNoteWeaponHit(2, "melee");
    gearTick(0);
    gearTick(600);
    expect(near!.damageable.hp).toBeLessThan(beforeArcs);

    // A player kill queues its soulflare blast at the victim, and the shared
    // flush detonates it on the enemies standing there.
    const beforeBlast = near!.damageable.hp;
    gearNoteEnemyKilled(700, {
      id: "gone",
      x: near!.sprite.x,
      y: near!.sprite.y,
      maxHp: 100,
    });
    gearFlushDeferredHits();
    expect(near!.damageable.hp).toBeLessThan(beforeBlast);

    // Thermal shock: fire stuns a chilled enemy, frost stuns a burning one.
    defense.run.enemySpellStatus.applySlow(near!.id, 0.5, 5000);
    applyDamage(near!.damageable, playerSpellHit(10, "fire", "instant"));
    expect(defense.run.enemySpellStatus.isStunned(near!.id)).toBe(true);

    const burning = enemies.find((e) => e.id !== near!.id);
    if (!burning) throw new Error("no second enemy");
    defense.run.enemySpellStatus.applyDot(burning.id, 20, 2000, "fire");
    applyDamage(burning.damageable, playerSpellHit(10, "frost", "instant"));
    expect(defense.run.enemySpellStatus.isStunned(burning.id)).toBe(true);
  });
});
