import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyPlayerTuning,
  basePlayerTuning,
  type AttackMode,
  type PlayerTuning,
} from "../../config/player";
import { DEFENSE_RENDER_DEPTH } from "../../config/renderDepth";
import { setAdventureActorScale } from "../../config/worldScale";
import type { EnemyInstance } from "../../entities/Enemy";
import type { Player } from "../../entities/Player";
import { buildNavGrid } from "../../pathfinding/grid";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import type { TargetIndicator } from "../../ui/hud/TargetIndicator";
import { CurrentTargetRing } from "./CurrentTargetRing";
import { DefenseTargeting } from "./DefenseTargeting";

type FixtureEnemy = {
  id: string;
  sprite: { x: number; y: number; displayWidth: number };
  damageable: { alive: boolean };
};

function makeEnemy(
  id: string,
  x: number,
  y = 0,
  displayWidth = 100,
): FixtureEnemy {
  return { id, sprite: { x, y, displayWidth }, damageable: { alive: true } };
}

let previous: PlayerTuning;

beforeEach(() => {
  previous = { ...basePlayerTuning() };
  applyPlayerTuning({
    ...previous,
    autoAttackMeleeRange: 100,
    autoAttackRangedRange: 300,
  });
});

afterEach(() => {
  applyPlayerTuning(previous);
});

function harness(initial: FixtureEnemy[], withWall = false) {
  const scene = fakeScene();
  const s = asScene(scene);
  let enemies = initial;
  let active = true;
  const player = {
    mode: "melee" as AttackMode,
    sprite: { x: 0, y: 0 },
  };
  // Vertical wall across the positive x axis.
  const grid = buildNavGrid(
    [{ x: 60, y: 0, w: 40, h: 40 }],
    20,
    0,
    undefined,
    undefined,
    { minX: -400, minY: -400, maxX: 400, maxY: 400 },
  );
  const targeting = new DefenseTargeting({
    scene: s,
    registry: s.registry,
    scale: s.scale,
    input: s.input,
    player: player as unknown as Player,
    navGrid: withWall ? () => grid : undefined,
    getEnemies: () => enemies as unknown as EnemyInstance[],
    targetIndicator: {
      attachTo: () => {},
      detach: () => {},
      updateWorldPosition: () => {},
    } as unknown as TargetIndicator,
    uiBlockers: [],
    safe: { top: 0, right: 0, bottom: 0, left: 0 },
    wu: (n) =>
      n * ((s.registry.get("adventureActorScale") as number | undefined) ?? 1),
  });
  const ring = new CurrentTargetRing(s, targeting, () => active);
  return {
    scene,
    s,
    player,
    targeting,
    ring,
    gfx: ring.worldGraphics() as unknown as FakeGameObject,
    setEnemies: (next: FixtureEnemy[]) => {
      enemies = next;
    },
    setActive: (next: boolean) => {
      active = next;
    },
    tick: () => scene.events.emit("postupdate"),
  };
}

describe("CurrentTargetRing", () => {
  it("starts hidden, follows the current enemy and hides when it dies", () => {
    const h = harness([]);
    expect(h.gfx.visible).toBe(false);
    h.tick();
    expect(h.gfx.visible).toBe(false);

    const first = makeEnemy("first", 80, 10);
    const second = makeEnemy("second", 0, 90);
    h.setEnemies([second, first]);
    h.tick();
    expect(h.targeting.currentTargetEnemy()?.id).toBe("first");
    expect(h.gfx.visible).toBe(true);
    expect(h.gfx.x).toBe(80);
    expect(h.gfx.y).toBe(35);

    first.sprite.x = 40;
    first.sprite.y = 20;
    h.tick();
    expect(h.gfx.x).toBe(40);
    expect(h.gfx.y).toBe(45);

    first.damageable.alive = false;
    h.tick();
    expect(h.targeting.currentTargetEnemy()?.id).toBe("second");
    expect(h.gfx.x).toBe(0);
    expect(h.gfx.y).toBe(115);

    second.damageable.alive = false;
    h.tick();
    expect(h.gfx.visible).toBe(false);
    expect(h.scene.made("graphics")).toHaveLength(1);
  });

  it("is drawn above the ground and below actors and nameplates", () => {
    const h = harness([makeEnemy("a", 50)]);
    h.tick();
    const depth = h.gfx.last("setDepth")![0] as number;
    expect(depth).toBeGreaterThan(DEFENSE_RENDER_DEPTH.floorTelegraph);
    expect(depth).toBeLessThan(DEFENSE_RENDER_DEPTH.footSortFar);
    expect(depth).toBeLessThan(DEFENSE_RENDER_DEPTH.enemyNameplate);
  });

  it("pulses gently without redrawing or creating more objects", () => {
    const h = harness([makeEnemy("a", 50)]);
    const drawn = h.gfx.callsTo("strokeEllipse").length;
    h.scene.time.now = 350;
    h.tick();
    const big = Number(h.gfx.scaleX);
    const bright = Number(h.gfx.alpha);
    h.scene.time.now = 1050;
    h.tick();
    expect(big).toBeGreaterThan(Number(h.gfx.scaleX));
    expect(bright).toBeGreaterThan(Number(h.gfx.alpha));
    expect(big - Number(h.gfx.scaleX)).toBeLessThan(0.1);
    expect(h.gfx.callsTo("strokeEllipse")).toHaveLength(drawn);
    expect(h.scene.made("graphics")).toHaveLength(1);
  });

  it.each([1, 0.75, 0.5])("scales with actor scale %s", (scale) => {
    const h = harness([]);
    setAdventureActorScale(h.s.registry, scale);
    h.scene.time.now = 0;
    const a = makeEnemy("a", 60 * scale, 0, 100 * scale);
    h.setEnemies([a]);
    h.tick();
    expect(h.gfx.visible).toBe(true);
    expect(h.gfx.scaleX).toBeCloseTo(0.99 * scale);
    expect(h.gfx.y).toBeCloseTo(25 * scale);

    // The same target selection reads the scaled attack range.
    a.sprite.x = 120 * scale;
    h.tick();
    expect(h.gfx.visible).toBe(false);
  });

  it("fits small and large enemies within limits", () => {
    const small = makeEnemy("small", 20, 0, 20);
    const large = makeEnemy("large", 40, 0, 400);
    const h = harness([small]);
    h.scene.time.now = 0;
    h.tick();
    expect(h.gfx.scaleX).toBeCloseTo(0.99 * 0.85);
    h.setEnemies([large]);
    h.tick();
    expect(h.gfx.scaleX).toBeCloseTo(0.99 * 1.6);
  });

  it("hides when combat is inactive", () => {
    const h = harness([makeEnemy("a", 50)]);
    h.tick();
    expect(h.gfx.visible).toBe(true);
    h.setActive(false);
    h.tick();
    expect(h.gfx.visible).toBe(false);
  });

  it("removes its object and listeners on shutdown", () => {
    const h = harness([makeEnemy("a", 50)]);
    h.tick();
    h.scene.events.emit("shutdown");
    expect(h.gfx.destroyed).toBe(true);
    expect(h.scene.events.listenerCount("postupdate")).toBe(0);
    expect(h.scene.events.listenerCount("shutdown")).toBe(0);
  });
});

describe("current target selection", () => {
  it("matches melee, ranged and auto attack ranges", () => {
    const far = makeEnemy("far", 250);
    const out = makeEnemy("out", 350);
    const near = makeEnemy("near", 80);
    const dead = makeEnemy("dead", 10);
    dead.damageable.alive = false;
    const twin = makeEnemy("twin", -80);
    const h = harness([out, far, dead, near, twin]);

    expect(h.targeting.currentTargetEnemy()?.id).toBe("near");
    h.player.mode = "ranged";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("near");
    h.player.mode = "auto";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("near");

    h.setEnemies([out, far, dead]);
    expect(h.targeting.currentTargetEnemy()?.id).toBe("far");
    h.player.mode = "melee";
    expect(h.targeting.currentTargetEnemy()).toBeNull();
    h.player.mode = "ranged";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("far");
  });

  it("prefers a manual focus in range, matching the existing attack rules", () => {
    const near = makeEnemy("near", 30);
    const mid = makeEnemy("mid", 90);
    const far = makeEnemy("far", 250);
    const h = harness([near, mid, far]);

    h.targeting.focusEnemyId = "mid";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("mid");

    // Out-of-range focus falls back to an enemy the hero can hit.
    h.targeting.focusEnemyId = "far";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("near");

    // With nothing in range, the manual focus is still the marked target.
    near.damageable.alive = false;
    mid.damageable.alive = false;
    expect(h.targeting.currentTargetEnemy()?.id).toBe("far");

    far.damageable.alive = false;
    expect(h.targeting.currentTargetEnemy()).toBeNull();
    h.targeting.focusEnemyId = "missing";
    expect(h.targeting.currentTargetEnemy()).toBeNull();
  });

  it("ignores enemies hidden behind obstacles", () => {
    const hidden = makeEnemy("hidden", 90);
    const seen = makeEnemy("seen", 0, 95);
    const h = harness([hidden, seen], true);
    expect(h.targeting.currentTargetEnemy()?.id).toBe("seen");
    h.targeting.focusEnemyId = "hidden";
    expect(h.targeting.currentTargetEnemy()?.id).toBe("seen");
  });
});
