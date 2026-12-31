import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import type { SaveGame } from "../../core/save/saveTypes";
import { setConsumablesConfig } from "../../gear/consumables";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import { emptyAbilities } from "../../talents/talentAbilities";
import { setTalentAbilities } from "../../talents/talentCombat";
import { consumablesFixture } from "../../test/consumablesFixture";
import {
  asScene,
  fakeScene,
  finishTween,
  type FakeGameObject,
} from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { createNewSave } from "../../core/save/GameState";
import {
  DefenseConsumables,
  type DefenseConsumablesHost,
} from "./DefenseConsumables";

/** Minimal window stand-in: the hotkeys are an EventTarget listener. */
class FakeWindow extends EventTarget {}
class FakeKeyEvent extends Event {
  readonly key: string;
  readonly repeat: boolean;
  constructor(key: string, repeat = false) {
    super("keydown");
    this.key = key;
    this.repeat = repeat;
  }
}

function makeButton() {
  const container = {
    x: 10,
    y: 20,
    visible: true,
    setVisible: vi.fn(),
    setAlpha: vi.fn(),
    setInteractive: vi.fn(),
    disableInteractive: vi.fn(),
  };
  return {
    setLabel: vi.fn(),
    container,
  } as unknown as TouchButtonHandle & {
    setLabel: ReturnType<typeof vi.fn>;
    container: typeof container;
  };
}

type Harness = {
  host: DefenseConsumablesHost;
  save: SaveGame;
  scene: ReturnType<typeof fakeScene>;
  potionBtn: ReturnType<typeof makeButton>;
  bombBtn: ReturnType<typeof makeButton>;
  enemy: ReturnType<typeof mockEnemyInstance>;
  texts: () => FakeGameObject[];
  canAct: { value: boolean };
};

function makeHarness(
  charges: Record<string, number> = {
    minor_healing_potion: 1,
    fire_bomb: 1,
  },
  opts: { textures?: string[] } = {},
): Harness {
  setConsumablesConfig(consumablesFixture());
  const scene = fakeScene(opts.textures ? { textures: opts.textures } : {});
  const save = { ...createNewSave(), consumables: { ...charges } };
  const enemy = mockEnemyInstance({ behavior: "meleeChaser", id: "grunt" });
  enemy.sprite.x = 10;
  enemy.sprite.y = 0;
  enemy.damageable.hp = 100;
  const potionBtn = makeButton();
  const bombBtn = makeButton();
  const canAct = { value: true };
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
    potionBtn,
    bombBtn,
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
    canAct: () => canAct.value,
  };
  return {
    host,
    save,
    scene,
    potionBtn,
    bombBtn,
    enemy,
    texts: () =>
      scene.created.filter((go) => go.kind === "text") as FakeGameObject[],
    canAct,
  };
}

function targetHp(h: Harness): number {
  const target = h.host.enemyTargets()[0]!;
  return target.damageable.hp;
}

describe("DefenseConsumables HUD", () => {
  let win: FakeWindow;

  beforeEach(() => {
    setConsumablesConfig(consumablesFixture());
    win = new FakeWindow();
    vi.stubGlobal("window", win);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setTalentAbilities(emptyAbilities());
  });

  it("labels and shows both buttons from the charges on the save", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);
    expect(h.potionBtn.setLabel).toHaveBeenLastCalledWith("Potion ×1");
    expect(h.bombBtn.setLabel).toHaveBeenLastCalledWith("Bomb ×1");
    expect(h.potionBtn.container.setVisible).toHaveBeenLastCalledWith(true);
    expect(h.potionBtn.container.setInteractive).toHaveBeenCalled();
    hud.destroy();
  });

  it("hides a button with no charges and leaves it non-interactive", () => {
    const h = makeHarness({ fire_bomb: 1 });
    const hud = new DefenseConsumables(h.host);
    expect(h.potionBtn.container.setVisible).toHaveBeenLastCalledWith(false);
    expect(h.potionBtn.container.disableInteractive).toHaveBeenCalled();
    hud.destroy();
  });

  it("drinks a potion on Q, spends the charge and starts the cooldown", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    win.dispatchEvent(new FakeKeyEvent("q"));

    expect(h.host.player.damageable.hp).toBe(90);
    expect(h.save.consumables.minor_healing_potion).toBeUndefined();
    hud.destroy();
  });

  it("ignores key repeats and keys that are not consumables", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    win.dispatchEvent(new FakeKeyEvent("q", true));
    win.dispatchEvent(new FakeKeyEvent("z"));

    expect(h.host.player.damageable.hp).toBe(40);
    expect(h.save.consumables.minor_healing_potion).toBe(1);
    hud.destroy();
  });

  it("stopped listening for hotkeys once destroyed", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);
    hud.destroy();

    win.dispatchEvent(new FakeKeyEvent("q"));

    expect(h.host.player.damageable.hp).toBe(40);
  });

  it("toasts instead of drinking at full HP and keeps the charge", () => {
    const h = makeHarness();
    h.host.player.damageable.hp = h.host.player.damageable.maxHp;
    const hud = new DefenseConsumables(h.host);

    hud.use("heal");

    const toast = h.texts()[0]!;
    expect(h.texts().map((t) => t.args[2])).toContain("Already at full HP");
    expect(h.save.consumables.minor_healing_potion).toBe(1);
    finishTween(h.scene.tweenConfigs.at(-1)!);
    expect(toast.destroyed).toBe(true);
    hud.destroy();
  });

  it("does nothing while a modal pauses play", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);
    h.canAct.value = false;

    hud.use("heal");
    hud.use("bomb");

    expect(h.host.player.damageable.hp).toBe(40);
    expect(h.save.consumables.minor_healing_potion).toBe(1);
    hud.destroy();
  });

  it("waits out the potion cooldown, then drinks again after a Stutter reset", () => {
    const h = makeHarness({ minor_healing_potion: 2 });
    const hud = new DefenseConsumables(h.host);

    hud.use("heal");
    const afterFirst = h.host.player.damageable.hp;
    hud.use("heal");
    expect(h.host.player.damageable.hp).toBe(afterFirst);

    hud.resetCooldowns();
    hud.use("heal");
    expect(h.host.player.damageable.hp).toBeGreaterThan(afterFirst);
    hud.destroy();
  });

  it("toasts when no enemy is in bomb range and keeps the charge", () => {
    const h = makeHarness();
    const host = { ...h.host, enemyTargets: () => [] };
    const hud = new DefenseConsumables(host);

    hud.use("bomb");

    expect(h.texts().map((t) => t.args[2])).toContain("No enemy in range");
    expect(h.save.consumables.fire_bomb).toBe(1);
    hud.destroy();
  });

  it("blasts the nearest enemy with a bomb when its throw art is missing", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    hud.use("bomb");

    expect(targetHp(h)).toBeLessThan(100);
    expect(h.host.flashNova).toHaveBeenCalled();
    expect(h.save.consumables.fire_bomb).toBeUndefined();
    hud.destroy();
  });

  it("spendDetonateEmpower returns 1 until charged, then the multiplier once", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      empoweredBomb: { cooldownMs: 1000, multiplier: 4 },
    });
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);
    hud.update(0);
    expect(hud.spendDetonateEmpower(500)).toBe(1);
    expect(hud.spendDetonateEmpower(1000)).toBe(4);
    expect(hud.spendDetonateEmpower(1001)).toBe(1);
    hud.destroy();
  });

  it("lands the bomb from the scene clock at the throw-time target position", () => {
    const h = makeHarness(
      { fire_bomb: 1 },
      { textures: [COMBAT_FX_TEXTURE.spellArcBomb] },
    );
    const hud = new DefenseConsumables(h.host);

    hud.use("bomb");

    const tween = h.scene.tweenConfigs.at(-1)!;
    expect(tween.duration).toBe(280);
    expect(tween.onComplete).toBeUndefined();
    expect(h.scene.delayed).toHaveLength(1);
    expect(h.scene.delayed[0]!.delay).toBe(280);
    expect(targetHp(h)).toBe(100);

    // Finishing the visual tween must not fire the blast.
    finishTween(tween);
    expect(targetHp(h)).toBe(100);
    expect(h.host.flashNova).not.toHaveBeenCalled();

    // The target moves away before landing; the blast stays at the throw spot.
    h.enemy.sprite.x = 500;
    h.enemy.sprite.y = 500;
    h.scene.delayed[0]!.fn();

    expect(h.host.flashNova).toHaveBeenCalledWith(10, 0, 90, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellFireNova,
    });
    expect(targetHp(h)).toBe(100);
    hud.destroy();
  });

  it("charges Detonate, shows the aura and multiplies the next bomb", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      empoweredBomb: { cooldownMs: 1000, multiplier: 3 },
    });
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    hud.update(0);
    hud.update(1000);
    const aura = h.scene.created.find((go) => go.kind === "ellipse");
    expect(aura).toBeDefined();
    expect(aura!.last("setVisible")).toEqual([true]);

    h.scene.time.now = 1000;
    hud.use("bomb");

    expect(aura!.last("setVisible")).toEqual([false]);
    hud.destroy();
  });

  it("drops the aura when the Detonate talent is no longer learned", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      empoweredBomb: { cooldownMs: 1000, multiplier: 3 },
    });
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);
    hud.update(0);
    hud.update(1000);

    setTalentAbilities(emptyAbilities());
    hud.update(2000);

    const aura = h.scene.created.find((go) => go.kind === "ellipse");
    expect(aura!.destroyed).toBe(true);
    hud.destroy();
  });

  it("reuses the charged aura on later ready frames", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      empoweredBomb: { cooldownMs: 1000, multiplier: 3 },
    });
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    hud.update(0);
    hud.update(1000);
    hud.update(1000);

    expect(h.scene.created.filter((go) => go.kind === "ellipse")).toHaveLength(
      1,
    );
    hud.destroy();
  });

  it("ignores a kind with no owned charge", () => {
    const h = makeHarness({ minor_healing_potion: 1 });
    const hud = new DefenseConsumables(h.host);

    hud.use("bomb");

    expect(h.save.consumables.minor_healing_potion).toBe(1);
    expect(h.texts()).toHaveLength(0);
    hud.destroy();
  });
});

describe("DefenseConsumables with no window", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setTalentAbilities(emptyAbilities());
    setConsumablesConfig(consumablesFixture());
  });

  it("builds and tears down without a key listener", () => {
    const h = makeHarness();
    const hud = new DefenseConsumables(h.host);

    expect(() => hud.destroy()).not.toThrow();
  });
});
