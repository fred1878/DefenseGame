import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type Phaser from "phaser";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import { KAIROS_TRAIL_FX_KEY } from "../content/kairosTrailFxAssets";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../talents/talentAbilities";
import {
  noteAllyDeath,
  resetAllyTalentState,
} from "../talents/talentBoneChoir";
import { setTalentAbilities } from "../talents/talentCombat";
import { noteCombatClock } from "../talents/talentCombatState";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";

type PrivateDefense = {
  refreshHudText(living: number): void;
  updateTalentFeedback(): void;
  updateTalentTimeStop(now: number): void;
  updateTalentSlowTrail(now: number): void;
  slowTrailMarker(x: number, y: number, radius: number): unknown;
  timeStopReadyAt: number;
  nextTrailDropAt: number;
  slowTrailDots: Array<{
    x: number;
    y: number;
    expiresAt: number;
    sprite: null;
  }>;
};

describe("DefenseScene branch closure (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const h = () => boot.h;
  const priv = () => defense as unknown as PrivateDefense;

  const install = (patch: Partial<TalentAbilities>) =>
    setTalentAbilities({ ...emptyAbilities(), ...patch });

  const quietField = () => {
    defense.registry.set("e2eGodMode", true);
    const d = defense.run.player.damageable;
    d.hp = d.maxHp;
    d.alive = true;
    defense.run.wallHp = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
    e2e.killAllEnemies();
    h().step(2);
  };

  const spawnTank = (dx: number, dy: number, hp = 100_000) => {
    const p = defense.run.player.sprite;
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(p.x + dx, p.y + dy, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("spawn failed");
    return enemy;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(23);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    defense.run.nightEnded = false;
    defense.run.pendingGroundCast = null;
    defense.run.player.damageable.hp = defense.run.player.damageable.maxHp;
    defense.run.player.damageable.alive = true;
    defense.run.enemyTargetCache.length = 0;
    priv().slowTrailDots.length = 0;
    priv().nextTrailDropAt = 0;
    priv().timeStopReadyAt = 0;
    setTalentAbilities(emptyAbilities());
    resetAllyTalentState();
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("applies the Grave Pact heal slice", () => {
    quietField();
    install({
      gravePact: { healPct: 100, ms: 1000, damageTakenMult: 0.5 },
    });
    const d = defense.run.player.damageable;
    d.hp = d.maxHp - 50;

    noteCombatClock(defense.time.now);
    noteAllyDeath(100);
    h().step(2);

    expect(d.hp).toBeGreaterThan(d.maxHp - 50);
  });

  it("returns from HUD refresh after the night ends", () => {
    quietField();
    defense.run.nightEnded = true;

    expect(() => priv().refreshHudText(0)).not.toThrow();
  });

  it("skips talent feedback when the player body is gone", () => {
    quietField();
    const player = defense.run.player;
    (defense.run as unknown as { player: unknown }).player = undefined;
    try {
      expect(() => priv().updateTalentFeedback()).not.toThrow();
    } finally {
      (defense.run as unknown as { player: unknown }).player = player;
    }
  });

  it("skips a dead target in the time-stop loop", () => {
    quietField();
    install({ timeStop: { cooldownMs: 100, radiusWu: 120, stunMs: 5000 } });
    const enemy = spawnTank(50, 0);
    enemy.damageable.alive = false;
    defense.run.enemyTargetCache = [
      {
        id: enemy.id,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        radius: 10,
        damageable: enemy.damageable,
        sprite: enemy.sprite,
        enemy,
      },
    ] as never;
    priv().timeStopReadyAt = 1;

    expect(() => priv().updateTalentTimeStop(100)).not.toThrow();
    expect(defense.run.enemySpellStatus.isStunned(enemy.id)).toBe(false);
  });

  it("handles a zero-life trail dot and a dead target", () => {
    quietField();
    install({
      slowTrail: { dropMs: 50, lifeMs: 0, radiusWu: 60, slowPct: 30 },
    });
    const enemy = spawnTank(10, 0);
    enemy.damageable.alive = false;
    defense.run.enemyTargetCache = [
      {
        id: enemy.id,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        radius: 10,
        damageable: enemy.damageable,
        sprite: enemy.sprite,
        enemy,
      },
    ] as never;
    const p = defense.run.player.sprite;
    priv().slowTrailDots.push({
      x: p.x,
      y: p.y,
      expiresAt: defense.time.now + 1000,
      sprite: null,
    });
    priv().nextTrailDropAt = Number.MAX_SAFE_INTEGER;

    expect(() => priv().updateTalentSlowTrail(defense.time.now)).not.toThrow();
    expect(priv().slowTrailDots).toHaveLength(1);
  });

  it("drops a trail dot without art when the texture is missing", () => {
    quietField();
    install({
      slowTrail: { dropMs: 50, lifeMs: 200, radiusWu: 60, slowPct: 30 },
    });
    const exists = vi
      .spyOn(defense.textures, "exists")
      .mockImplementation((key: string) => key !== KAIROS_TRAIL_FX_KEY);
    const body = defense.run.player.sprite.body as Phaser.Physics.Arcade.Body;
    body.velocity.x = 100;
    priv().nextTrailDropAt = 0;

    priv().updateTalentSlowTrail(defense.time.now);

    expect(exists).toHaveBeenCalledWith(KAIROS_TRAIL_FX_KEY);
    expect(priv().slowTrailDots.at(-1)?.sprite).toBeNull();
  });

  it("handles a zero-length line and a target outside the line width", () => {
    quietField();
    const p = defense.run.player.sprite;
    const onPlayer = spawnTank(0, 0);
    const target = spawnTank(100, 0);
    const outside = spawnTank(100, 500);
    h().step(1);
    onPlayer.sprite.x = p.x;
    onPlayer.sprite.y = p.y;
    target.sprite.x = p.x + 100;
    target.sprite.y = p.y;
    outside.sprite.x = p.x + 110;
    outside.sprite.y = p.y + 500;
    defense.run.enemyTargetCache = [onPlayer, target, outside].map((enemy) => ({
      id: enemy.id,
      x: enemy.sprite.x,
      y: enemy.sprite.y,
      radius: 10,
      damageable: enemy.damageable,
      sprite: enemy.sprite,
      enemy,
    })) as never;

    defense.stunTalentLine(onPlayer.id, 100, 10, 10);
    defense.stunTalentLine(target.id, 100, 10, 10);

    expect(defense.run.enemySpellStatus.isStunned(outside.id)).toBe(false);
  });

  it("cancels an armed ground cast once the player cannot act", () => {
    quietField();
    const pointer = defense.input.activePointer as Phaser.Input.Pointer;
    defense.onGroundCastArm("meteor", pointer);
    expect(defense.run.pendingGroundCast).toBe("meteor");
    defense.run.nightEnded = true;

    defense.onScreenTap(pointer);

    expect(defense.run.pendingGroundCast).toBeNull();
  });

  it("returns from a ground tap over UI before resolving the release", () => {
    quietField();
    const pointer = defense.input.activePointer as Phaser.Input.Pointer;
    defense.run.pendingGroundCast = "meteor";
    defense.groundAimCtl.clearGesture();
    const overUi = vi
      .spyOn(defense.run.targeting, "isPointerOverUi")
      .mockReturnValue(true);

    defense.onScreenTap(pointer);

    expect(overUi).toHaveBeenCalled();
    expect(defense.run.pendingGroundCast).toBe("meteor");
  });

  it("returns from a ground tap that is not an aim gesture", () => {
    quietField();
    const pointer = defense.input.activePointer as Phaser.Input.Pointer;
    defense.run.pendingGroundCast = "meteor";
    defense.groundAimCtl.clearGesture();
    vi.spyOn(defense.run.targeting, "isPointerOverUi").mockReturnValue(false);

    defense.onScreenTap(pointer);

    expect(defense.run.pendingGroundCast).toBe("meteor");
  });

  it("ignores a ground release that is neither confirm nor cancel", () => {
    quietField();
    const pointer = defense.input.activePointer as Phaser.Input.Pointer;
    defense.run.pendingGroundCast = "meteor";
    vi.spyOn(defense.groundAimCtl, "isAimGesture").mockReturnValue(true);
    vi.spyOn(defense.groundAimCtl, "resolveRelease").mockReturnValue(
      "none" as never,
    );
    vi.spyOn(defense.run.targeting, "isPointerOverUi").mockReturnValue(false);

    defense.onScreenTap(pointer);

    expect(defense.run.pendingGroundCast).toBe("meteor");
  });

  it("returns from a world tap that the stick reports as a drag", () => {
    quietField();
    const pointer = defense.input.activePointer as Phaser.Input.Pointer;
    vi.spyOn(defense.run.stick, "tryConsumeTap").mockReturnValue({
      kind: "drag",
    } as never);
    vi.spyOn(defense.run.targeting, "isPointerOverUi").mockReturnValue(false);
    defense.run.targeting.focusSelectLockMs = 0;
    const select = vi.spyOn(defense.run.targeting, "trySelectEnemyAt");

    defense.onScreenTap(pointer);

    expect(select).not.toHaveBeenCalled();
  });
});
