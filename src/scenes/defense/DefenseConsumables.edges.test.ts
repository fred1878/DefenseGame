import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { setConsumablesConfig } from "../../gear/consumables";
import { emptyAbilities } from "../../talents/talentAbilities";
import { setTalentAbilities } from "../../talents/talentCombat";
import { consumablesFixture } from "../../test/consumablesFixture";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import {
  DefenseConsumables,
  type DefenseConsumablesHost,
} from "./DefenseConsumables";

function makeButton() {
  return {
    setLabel: vi.fn(),
    container: {
      setVisible: vi.fn(),
      setAlpha: vi.fn(),
      setInteractive: vi.fn(),
      disableInteractive: vi.fn(),
    },
  } as unknown as TouchButtonHandle;
}

/** A host whose player is wounded and whose one enemy sits in bomb range. */
function makeHost(charges: Record<string, number>) {
  setConsumablesConfig(consumablesFixture());
  const scene = fakeScene();
  const save: SaveGame = { ...createNewSave(), consumables: { ...charges } };
  const enemy = mockEnemyInstance({ behavior: "meleeChaser", id: "grunt" });
  enemy.sprite.x = 10;
  enemy.sprite.y = 0;
  enemy.damageable.hp = 100;
  const host: DefenseConsumablesHost = {
    scene: asScene(scene),
    save,
    player: {
      sprite: { x: 0, y: 0 },
      damageable: {
        id: "player",
        hp: 40,
        maxHp: 100,
        alive: true,
        team: "player",
      },
    } as unknown as DefenseConsumablesHost["player"],
    potionBtn: makeButton(),
    bombBtn: makeButton(),
    enemyTargets: () => [
      {
        id: enemy.id,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        radius: 12,
        enemy,
        sprite: enemy.sprite,
        damageable: enemy.damageable,
      },
    ],
    focusEnemyId: () => null,
    enemySpellStatus: () => new EnemySpellStatusMap(),
    wu: (n: number) => n,
    flashNova: vi.fn(),
    registerWorldDraw: vi.fn(),
    registerUiDraw: vi.fn(),
    canAct: () => true,
  };
  return { host, save, scene };
}

describe("DefenseConsumables charge guard", () => {
  beforeEach(() => {
    setConsumablesConfig(consumablesFixture());
  });
  afterEach(() => {
    setConsumablesConfig(consumablesFixture());
    setTalentAbilities(emptyAbilities());
  });

  it("leaves the save alone when the charge goes missing mid-use", () => {
    const { host, save } = makeHost({ minor_healing_potion: 1 });
    const hud = new DefenseConsumables(host);
    // A second system spends the last charge between the resolve and the spend.
    let reads = 0;
    Object.defineProperty(save, "consumables", {
      configurable: true,
      get: () => (reads++ === 0 ? { minor_healing_potion: 1 } : {}),
    });

    hud.use("heal");

    expect(host.player.damageable.hp).toBe(90);
    expect(save.consumables).toEqual({});
    hud.destroy();
  });
});

describe("DefenseConsumables without a window", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setConsumablesConfig(consumablesFixture());
  });

  it("builds and tears down without a key listener", () => {
    const { host } = makeHost({ minor_healing_potion: 1 });
    const hud = new DefenseConsumables(host);
    expect(() => hud.destroy()).not.toThrow();
  });
});
