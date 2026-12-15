import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { applyDamage, enemyHit } from "../../combat/rules/DamageSystem";
import { noteLifeStealHeal } from "../../combat/rules/lifeSteal";
import { applySpellVampFromHit } from "../../combat/rules/spellVamp";
import type { SaveGame } from "../../core/save/saveTypes";
import { gearRuntime } from "../../gear/gearRuntimeState";
import { ALLY_BODY_RADIUS_WU } from "../../entities/Ally";
import { resetAllyTalentState } from "../../talents/talentBoneChoir";
import { emptyAbilities } from "../../talents/talentAbilities";
import { notePlayerHit, setTalentAbilities } from "../../talents/talentCombat";
import { talentSceneHooks } from "../../talents/talentCombatScene";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import { containerScreenRect } from "../../ui/touch/touchButtonGeometry";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

/** A save with the Warbanner trinket, so the HUD builds its active button. */
function rallySave(base: SaveGame): SaveGame {
  return {
    ...base,
    gear: {
      items: [
        {
          uid: 1,
          baseId: "war_relic",
          rarity: "legendary",
          itemLevel: 14,
          affixes: [],
          uniqueId: "warbanner",
        },
      ],
      equipped: { trinket1: 1 },
      nextUid: 2,
    },
  };
}

describe("DefenseScene line coverage hooks (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  const priv = () =>
    defense as unknown as {
      activeAbilityBtns: Array<{
        abilityId: string;
        destroy: () => void;
        container: Phaser.GameObjects.Container;
      }>;
      slowTrailDots: Array<{
        x: number;
        y: number;
        expiresAt: number;
        sprite: { destroy: () => void } | null;
      }>;
      allyNameplates: { plates: Map<string, unknown> };
    };

  const spawnEnemy = (x: number, y: number, hp = 100_000) => {
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(x, y, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("enemy spawn failed");
    return enemy;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(31);
    boot = await bootToTown({ save: rallySave });
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    defense.run.spawnPlanComplete = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (defense.scene.isActive()) {
      e2e.killAllEnemies();
    }
    defense.run.allies.killAll();
    defense.run.targeting.focusEnemyId = null;
    defense.run.nightEnded = false;
    defense.run.pendingGroundCast = null;
    defense.run.endlessSelections = null;
    defense.run.playerInvulnMs = 0;
    const body = defense.run.player.damageable;
    body.hp = body.maxHp;
    body.alive = true;
    setTalentAbilities(emptyAbilities());
    resetAllyTalentState();
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("drives the installed talent, gear and night-report hooks", () => {
    const hooks = talentSceneHooks();
    if (!hooks) throw new Error("talent hooks missing");
    expect(hooks.enemiesInRange?.(100)).toBeGreaterThanOrEqual(0);
    expect(() => hooks.healAllies?.(10)).not.toThrow();
    expect(gearRuntime.enemyLookup?.("missing")).toBeUndefined();
    expect(gearRuntime.playerLookup?.()).toBe(defense.run.player.damageable);
    const effectHost = gearRuntime.mechanics.effectHost;
    if (!effectHost) throw new Error("gear effect host missing");
    expect(() => effectHost.showAuraPulse(0, 0, 50, "fire")).not.toThrow();
    expect(() => effectHost.showDetonation(0, 0, 50, "fire")).not.toThrow();

    const dodge = vi.spyOn(defense.run.telemetry, "recordDodge");
    setTalentAbilities({ ...emptyAbilities(), dodge: { chancePct: 100 } });
    applyDamage(
      defense.run.player.damageable,
      enemyHit(10, "impact", "weapon", "melee"),
    );
    expect(dodge).toHaveBeenCalledTimes(1);

    setTalentAbilities({
      ...emptyAbilities(),
      lowHpSpellVamp: { maxPct: 50, fromHpPct: 100 },
    });
    const body = defense.run.player.damageable;
    body.hp = 1;
    applySpellVampFromHit(100);
    expect(body.hp).toBeGreaterThan(1);

    const lifesteal = vi.spyOn(defense.run.telemetry, "recordLifesteal");
    noteLifeStealHeal(5);
    expect(lifesteal).toHaveBeenCalledWith(5);
  });

  it("taps the HUD active ability button and refreshes its cooldown", () => {
    const button = priv().activeAbilityBtns[0];
    if (!button) throw new Error("active ability button missing");
    const useActive = vi.spyOn(defense, "useActiveAbility");
    const rect = containerScreenRect(button.container);

    boot.h.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
    boot.h.step(1);

    expect(useActive).toHaveBeenCalledWith("rally");
  });

  it("forwards flashNova, a riposte ward and the endless end callback", () => {
    const flash = vi.spyOn(defense.combat, "flashNova");
    defense.run.flashNova(1, 2, 3);
    expect(flash).toHaveBeenCalledWith(1, 2, 3, undefined);

    defense.run.playerInvulnMs = 0;
    setTalentAbilities({
      ...emptyAbilities(),
      riposte: { windowMs: 500, cooldownMs: 2000, stunMs: 0 },
      riposteWardMs: 500,
    });
    notePlayerHit(defense.time.now);
    defense.onWeaponHit("no_such_enemy", 1, "melee");
    expect(defense.run.playerInvulnMs).toBeGreaterThanOrEqual(500);

    const endEndless = vi
      .spyOn(defense, "endEndlessRun")
      .mockImplementation(() => undefined);
    defense.run.endlessSelections = [
      { enemyId: "grunt", concurrentCap: 1 },
    ] as never;
    defense.run.player.damageable.hp = 0;
    boot.h.step(1);
    expect(endEndless).toHaveBeenCalledWith("player");
    defense.run.player.damageable.hp = defense.run.player.damageable.maxHp;
  });

  it("runs the ally host callbacks for aura, heals, retargets, rescues and hits", () => {
    const p = defense.run.player.sprite;

    setTalentAbilities({
      ...emptyAbilities(),
      allySlowAura: { radiusWu: 120, slowPct: 30 },
    });
    const zombie = defense.run.allies.summon(
      "zombie",
      p.x + defense.wu(40),
      p.y,
    );
    const auraEnemy = spawnEnemy(
      zombie.sprite.x + defense.wu(20),
      zombie.sprite.y,
    );
    const slow = vi.spyOn(defense.run.enemySpellStatus, "applySlow");
    defense.run.allies.tick(16);
    expect(slow).toHaveBeenCalledWith(auraEnemy.id, 0.3, expect.any(Number));

    defense.run.allies.killAll();
    setTalentAbilities({ ...emptyAbilities(), wraiths: 1 });
    defense.run.allies.summon("wraith", p.x + defense.wu(30), p.y);
    const retarget = vi.spyOn(defense.run.telemetry, "recordWraithRetarget");
    defense.run.allies.notePlayerDamaged("enemy-1");
    expect(retarget).toHaveBeenCalledTimes(1);

    defense.run.allies.killAll();
    const field = defense.physics.world.bounds;
    const radius = defense.wu(ALLY_BODY_RADIUS_WU);
    const obstacles = defense.run.obstacleBlockers;
    defense.run.obstacleBlockers = [
      {
        x: field.x + 10,
        y: field.y + 300,
        w: 100,
        h: 100,
      },
    ];
    defense.run.allies.summon("zombie", field.x + 5, field.y + 300);
    const rescue = vi.spyOn(defense.run.telemetry, "recordBodyRescue");
    defense.run.allies.tick(0);
    defense.run.obstacleBlockers = obstacles;
    expect(rescue).toHaveBeenCalledTimes(1);
    expect(radius).toBeGreaterThan(0);

    defense.run.allies.killAll();
    setTalentAbilities({
      ...emptyAbilities(),
      wraiths: 1,
      allySpellVamp: { pct: 5, ms: 2000 },
      allyDamageHealPct: 50,
    });
    const wraith = defense.run.allies.summon(
      "wraith",
      p.x + defense.wu(30),
      p.y,
    );
    const hitEnemy = spawnEnemy(p.x + defense.wu(45), p.y);
    wraith.holdId = hitEnemy.id;
    const hpBefore = hitEnemy.damageable.hp;
    for (let i = 0; i < 80 && hitEnemy.damageable.hp === hpBefore; i++) {
      defense.run.allies.tick(50);
    }
    expect(hitEnemy.damageable.hp).toBeLessThan(hpBefore);
  });

  it("destroys active buttons, ally plates and trail sprites on shutdown", () => {
    const button = priv().activeAbilityBtns[0];
    if (!button) throw new Error("active ability button missing");
    const destroyButton = vi.spyOn(button, "destroy");
    const p = defense.run.player.sprite;
    defense.run.allies.summon("zombie", p.x + defense.wu(30), p.y);
    boot.h.step(2);
    const plates = priv().allyNameplates.plates;
    expect(plates.size).toBeGreaterThan(0);
    const destroyDot = vi.fn();
    priv().slowTrailDots.push({
      x: p.x,
      y: p.y,
      expiresAt: defense.time.now + 1000,
      sprite: { destroy: destroyDot },
    });

    defense.scene.stop();
    boot.h.step(2);

    expect(destroyButton).toHaveBeenCalledTimes(1);
    expect(destroyDot).toHaveBeenCalledTimes(1);
    expect(plates.size).toBe(0);
  });
});
