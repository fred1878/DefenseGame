import { setTalentAbilities } from "../../talents/talentCombatInstall";
import { talentCombatAbilities } from "../../talents/talentCombat";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown, tapDefense } from "../../test/scene/sceneFlow";
import { getSave } from "../../core/registryKeys";

describe("Contract allies in a live night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(17);
    boot = await bootToTown({
      save: (save) => ({
        ...save,
        allies: [
          { allyId: "militia-captain", nightsLeft: 2 },
          { allyId: "snare-setter", nightsLeft: 2 },
        ],
      }),
    });
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  }, 60000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("spawns the contracted ally beside the hero and works the night", async () => {
    const living = defense.run.contractAllies.livingAllies();
    expect(living).toHaveLength(2);
    expect(living.map((ally) => ally.displayName)).toEqual([
      "Captain Thess",
      "Nell Wire",
    ]);
    expect(living[0]!.damageable.alive).toBe(true);
    expect(living[0]!.sprite.texture.key).toMatch(
      /^contract_ally_militia_captain_(idle|walk|attack)$/,
    );
    expect(living[1]!.sprite.texture.key).toMatch(
      /^contract_ally_snare_setter_(idle|walk|attack)$/,
    );
    await boot.h.stepUntil(
      () =>
        defense.run.enemies.some(
          (enemy) =>
            enemy.damageable.alive &&
            defense.run.enemySpellStatus.isSlowed(enemy.id),
        ),
      { maxFrames: 240 },
    );
    expect(
      defense.run.enemies.some((enemy) =>
        defense.run.enemySpellStatus.isSlowed(enemy.id),
      ),
    ).toBe(true);
    const hero = defense.run.player.sprite;
    const tank = living.find((ally) => ally.allyId === "militia-captain")!;
    const trapper = living.find((ally) => ally.allyId === "snare-setter")!;
    boot.h.step(90);
    expect(trapper.damageable.alive).toBe(true);
    expect(tank.sprite.y).toBeGreaterThan(trapper.sprite.y);
    expect(tank.sprite.y).toBeGreaterThan(hero.y - 40);
    e2e.killAllEnemies();
    boot.h.step(10);
    expect(living[0]!.sprite.active).toBe(true);
  });
  it("raises a retaliating bone wall when a contracted ally dies", () => {
    const previous = talentCombatAbilities();
    try {
      setTalentAbilities({
        ...previous,
        boneWall: {
          hp: 60,
          ms: 4000,
          damage: 2,
          slowPct: 10,
          cursePct: 5,
          debuffMs: 2000,
        },
      });
      const allies = defense.run.allies;
      const contract = defense.run.contractAllies.livingAllies()[0]!;
      const at = { x: contract.sprite.x, y: contract.sprite.y };
      contract.damageable.alive = false;
      defense.run.contractAllies.tick(16);
      const wall = allies.boneWalls.living()[0]!;
      expect({ x: wall.x, y: wall.y }).toEqual(at);

      const enemy = defense.run.enemies[0];
      allies.boneWalls.hurtById(wall.id, 5, "impact", enemy?.id ?? "none");
      expect(wall.damageable.hp).toBe(55);

      // The scene's curse callback reaches the same status map as Curse.
      const host = (
        allies as unknown as {
          host: { applyCurse: (id: string, pct: number, ms: number) => void };
        }
      ).host;
      host.applyCurse("bone-wall-test", 5, 2000);
      expect(defense.run.enemySpellStatus.cursePct("bone-wall-test")).toBe(5);

      boot.h.step(2);
      allies.boneWalls.clear();
    } finally {
      setTalentAbilities(previous);
    }
  });

  it("cycles the squad order from the HUD and saves the choice", () => {
    boot.h.step(2);
    expect(defense.squadOrderBtn?.btn.container.visible).toBe(true);
    expect(e2e.allySquadOrder()).toBe("follow");
    expect(e2e.contractAllyPositions().length).toBeGreaterThan(0);
    tapDefense(boot.h, defense, "defense-squad-order");
    boot.h.step(2);
    expect(e2e.allySquadOrder()).toBe("hold");
    expect(defense.run.contractAllies.currentHoldPost()).not.toBeNull();
    expect(getSave(defense.registry).allySquadOrder).toBe("hold");
    tapDefense(boot.h, defense, "defense-squad-order");
    boot.h.step(2);
    expect(e2e.allySquadOrder()).toBe("charge");
    tapDefense(boot.h, defense, "defense-squad-order");
    boot.h.step(2);
    expect(e2e.allySquadOrder()).toBe("regroup");
    tapDefense(boot.h, defense, "defense-squad-order");
    boot.h.step(2);
    expect(e2e.allySquadOrder()).toBe("follow");
    expect(getSave(defense.registry).allySquadOrder).toBeUndefined();
  });
});
