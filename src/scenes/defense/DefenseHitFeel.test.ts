import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { HIT_FEEL } from "../../combat/fx/hitFeel";
import {
  playerSpellHit,
  playerWeaponHit,
} from "../../combat/rules/DamageSystem";
import {
  isHitFeelOptionEnabled,
  prefersReducedMotion,
  setHitFeelOption,
} from "../../core/render/hitFeelSettings";
import type { EnemyInstance } from "../../entities/Enemy";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { DefenseHitFeel } from "./DefenseHitFeel";
import { defenseEnemySpawnerHost } from "./DefenseSceneHosts";
import type { DefenseRunState } from "./DefenseRunState";

type Listener = { fn: (...args: unknown[]) => void; ctx: unknown };

function events() {
  const map = new Map<string, Listener[]>();
  const on = (
    name: string,
    fn: (...args: unknown[]) => void,
    ctx?: unknown,
  ): void => {
    map.set(name, [...(map.get(name) ?? []), { fn, ctx }]);
  };
  return {
    on,
    once: on,
    off(name: string, fn: unknown): void {
      map.set(
        name,
        (map.get(name) ?? []).filter((l) => l.fn !== fn),
      );
    },
    emit(name: string): void {
      for (const l of [...(map.get(name) ?? [])]) l.fn.call(l.ctx);
    },
    count(name: string): number {
      return (map.get(name) ?? []).length;
    },
  };
}

function sprite(x: number, y: number) {
  return {
    x,
    y,
    active: true,
    texture: { key: "tex" } as object,
    frame: { name: "a" } as object,
  };
}

function enemy(id: string, x = 100, y = 0) {
  return {
    id,
    elite: false,
    weight: 100,
    sprite: sprite(x, y),
    damageable: { id, hp: 90, maxHp: 100 },
    nameplate: { container: { x, y: y - 40 } },
    eliteAura: null as null | { x: number; y: number },
  };
}

function setup() {
  const store = new Map<string, unknown>();
  const matrix = {
    matrix: [1, 0, 0, 1, 0, 0],
    translate(x: number, y: number) {
      this.matrix[4]! += x;
      this.matrix[5]! += y;
    },
  };
  const combined = { matrix: [1, 0, 0, 1, 10, 20] };
  const original = function (this: unknown): void {
    expect(this).toBe(camera);
    combined.matrix[4] = 10 + matrix.matrix[4]!;
    combined.matrix[5] = 20 + matrix.matrix[5]!;
  };
  const camera = {
    worldView: { contains: (x: number) => x < 1000 },
    matrix,
    matrixCombined: combined,
    matrixExternal: {
      multiply(a: typeof matrix, out: typeof combined) {
        out.matrix[4] = 10 + a.matrix[4]!;
        out.matrix[5] = 20 + a.matrix[5]!;
      },
    },
    zoomX: 1,
    zoomY: 1,
    preRender: original,
  };
  const scene = {
    events: events(),
    cameras: { main: camera },
    registry: {
      get: (k: string) => store.get(k),
      set: (k: string, v: unknown) => store.set(k, v),
    },
  };
  const a = enemy("a");
  const b = enemy("b", 200, 0);
  const player = { sprite: sprite(0, 0) };
  const world = { enemies: [a, b], player };
  let now = 1000;
  const phaserScene = scene as unknown as Phaser.Scene;
  const fx = new DefenseHitFeel(
    phaserScene,
    world as unknown as ConstructorParameters<typeof DefenseHitFeel>[1],
    () => now,
  );
  return {
    fx,
    scene,
    phaserScene,
    camera,
    original,
    a,
    b,
    world,
    player,
    set(t: number) {
      now = 1000 + t;
    },
    hit(e: ReturnType<typeof enemy>, amount = 10, crit = false) {
      fx.onEnemyHit(
        e as unknown as EnemyInstance,
        amount,
        playerWeaponHit(amount, "impact", "melee"),
        crit,
      );
    },
    draw() {
      scene.events.emit("prerender");
      camera.preRender();
      const shown = {
        ax: a.sprite.x,
        ay: a.sprite.y,
        bx: b.sprite.x,
        px: player.sprite.x,
        af: (a.sprite.frame as { name: string }).name,
        plate: a.nameplate.container.x,
        aura: a.eliteAura?.x,
        camX: camera.matrix.matrix[4],
        combinedX: camera.matrixCombined.matrix[4],
      };
      scene.events.emit("render");
      return shown;
    },
  };
}

function resetMatrices(t: ReturnType<typeof setup>) {
  t.camera.matrix.matrix[4] = 0;
  t.camera.matrix.matrix[5] = 0;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DefenseHitFeel", () => {
  it("flinches away from the hero only while drawing, then settles", () => {
    const t = setup();
    t.a.eliteAura = { x: 100, y: 20 };
    t.hit(t.a);
    const d = t.draw();
    expect(d.ax).toBe(105);
    expect(d.plate).toBe(105);
    expect(d.aura).toBe(105);
    expect(d.camX).toBe(0);
    expect(t.a.sprite.x).toBe(100);
    expect(t.a.nameplate.container.x).toBe(100);
    expect(t.a.eliteAura.x).toBe(100);

    // A quick repeat does not restart the flinch; a stronger one does.
    t.set(60);
    t.hit(t.a);
    expect(t.draw().ax).toBeLessThan(105);
    t.hit(t.a, 70);
    expect(t.draw().ax).toBe(108);

    t.set(60 + HIT_FEEL.flinchMs);
    expect(t.draw().ax).toBe(100);
  });

  it("holds the battlefield still for a crit and restores real positions", () => {
    const t = setup();
    t.a.elite = true;
    const dead = enemy("dead");
    dead.damageable.hp = 0;
    const inactive = enemy("inactive");
    inactive.sprite.active = false;
    t.world.enemies.push(dead, inactive);
    t.hit(t.a, 10, true);

    // The simulation keeps moving and animating during the visual stop.
    t.a.sprite.x = 103;
    t.b.sprite.x = 207;
    t.player.sprite.x = 2;
    t.a.sprite.frame = { name: "b" };
    t.set(20);
    t.scene.events.emit("prerender");
    t.scene.events.emit("prerender");
    t.scene.events.emit("render");
    const d = t.draw();
    expect(d.ax).toBeCloseTo(100 + 4 * (1 - 20 / 150) ** 2);
    expect(d.bx).toBe(200);
    expect(d.px).toBe(0);
    expect(d.af).toBe("a");
    expect(d.camX).toBeGreaterThan(0);
    expect(d.combinedX).toBeGreaterThan(10);
    expect([t.a.sprite.x, t.b.sprite.x, t.player.sprite.x]).toEqual([
      103, 207, 2,
    ]);
    expect(t.a.sprite.frame).toEqual({ name: "b" });
    expect(t.camera.matrix.matrix[4]).toBe(0);
    expect(t.camera.matrixCombined.matrix[4]).toBe(10);

    // A reused shell is never drawn at the previous enemy's position.
    t.set(1100);
    t.hit(t.b, 70);
    t.a.id = "recycled";
    t.b.id = "b2";
    t.b.sprite.x = 310;
    t.set(1110);
    const recycled = t.draw();
    expect(recycled.ax).toBe(103);
    expect(recycled.bx).toBe(310);
    t.set(1200);
    t.draw();
  });

  it("throttles a crowd and ignores offscreen, periodic and killing-blow effects", () => {
    const t = setup();
    t.hit(t.a, 70);
    t.b.sprite.x = 210;
    t.set(10);
    expect(t.draw().bx).toBe(200);
    t.set(50);
    expect(t.draw().bx).toBe(210);

    // Within the cooldown a second big hit does not start another stop.
    t.set(100);
    t.hit(t.a, 70);
    t.b.sprite.x = 220;
    t.set(110);
    expect(t.draw().bx).toBe(220);

    const far = enemy("far", 2000, 0);
    t.world.enemies.push(far);
    t.set(800);
    t.hit(far, 70, true);
    t.b.sprite.x = 230;
    t.set(810);
    expect(t.draw().bx).toBe(230);
    expect(t.draw().camX).toBe(0);

    t.fx.onEnemyHit(
      t.a as unknown as EnemyInstance,
      90,
      playerSpellHit(90, "fire", "dot"),
      true,
    );
    t.a.damageable.hp = 0;
    t.set(900);
    t.hit(t.a, 90, true);
    const kill = t.draw();
    expect(kill.ax).toBe(100);
    expect(kill.camX).toBe(3);

    // A crowded crit flinch expires normally; dead enemies are dropped.
    t.set(1600);
    t.b.damageable.hp = 50;
    t.hit(t.b, 10, true);
    t.b.damageable.hp = 0;
    expect(t.draw().bx).toBe(230);

    // Second crit during the shake cooldown does not restart the shake.
    t.set(2100);
    t.b.damageable.hp = 50;
    t.hit(t.b, 10, true);
    t.set(2200);
    t.hit(t.b, 10, true);
    t.set(2250);
    resetMatrices(t);
    expect(t.draw().camX).toBe(0);
  });

  it("shows at least one hit-stop frame after a slow frame, within a limit", () => {
    const t = setup();
    t.hit(t.a, 70);
    t.b.sprite.x = 205;
    t.set(80);
    expect(t.draw().bx).toBe(200);
    expect(t.draw().bx).toBe(205);

    t.set(1000);
    t.hit(t.a, 70);
    t.b.sprite.x = 206;
    t.set(1130);
    expect(t.draw().bx).toBe(206);
  });

  it("honours settings and reduced motion", () => {
    const t = setup();
    setHitFeelOption(t.phaserScene, "screenShake", false);
    setHitFeelOption(t.phaserScene, "hitStop", false);
    t.hit(t.a, 10, true);
    t.b.sprite.x = 205;
    expect(t.draw()).toMatchObject({ ax: 108, bx: 205, camX: 0 });

    setHitFeelOption(t.phaserScene, "screenShake", true);
    setHitFeelOption(t.phaserScene, "hitStop", true);
    t.set(1000);
    t.hit(t.a, 10, true);
    setHitFeelOption(t.phaserScene, "screenShake", false);
    setHitFeelOption(t.phaserScene, "hitStop", false);
    t.b.sprite.x = 206;
    expect(t.draw()).toMatchObject({ bx: 206, camX: 0 });

    setHitFeelOption(t.phaserScene, "screenShake", true);
    setHitFeelOption(t.phaserScene, "hitStop", true);
    t.set(2000);
    t.hit(t.a, 10, true);
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    t.b.sprite.x = 207;
    t.hit(t.b, 90, true);
    expect(t.draw()).toMatchObject({ ax: 100, bx: 207, camX: 0 });
  });

  it("freezes frames only on the same texture and cleans up on shutdown", () => {
    const t = setup();
    t.set(0);
    t.a.sprite.x = 0;
    t.a.sprite.y = 0;
    t.hit(t.b, 90, false);
    t.a.sprite.texture = { key: "turned" };
    t.a.sprite.frame = { name: "c" };
    expect(t.draw().af).toBe("c");

    // A recycled shell starts a fresh flinch.
    t.hit(t.b, 10, false);
    t.b.id = "new";
    t.hit(t.b, 10, false);

    t.scene.events.emit("prerender");
    t.scene.events.emit("shutdown");
    expect(t.fx.destroyed).toBe(true);
    expect(t.b.sprite.x).toBe(200);
    expect(t.camera.preRender).toBe(t.original);
    expect(t.scene.events.count("prerender")).toBe(0);
    t.hit(t.a, 90, true);
    t.fx.destroy();

    const other = setup();
    const replacement = () => {};
    other.camera.preRender = replacement;
    other.fx.destroy();
    expect(other.camera.preRender).toBe(replacement);

    const def = new DefenseHitFeel(
      other.phaserScene,
      other.world as unknown as ConstructorParameters<typeof DefenseHitFeel>[1],
    );
    def.destroy();
  });

  it("removes an expired flinch while leaving the rest of a hit-stop", () => {
    const t = setup();
    t.hit(t.b);
    t.set(140);
    // Start a stop near the end of b's flinch.
    t.hit(t.a, 70);
    t.b.sprite.x = 240;
    const newcomer = enemy("newcomer", 400, 0);
    t.world.enemies.push(newcomer);
    t.hit(newcomer);
    t.scene.events.emit("prerender");
    expect(newcomer.sprite.x).toBe(405);
    t.scene.events.emit("render");
    t.set(160);
    expect(t.draw().bx).toBe(200);
  });
});

describe("hit feedback settings", () => {
  it("persists choices and survives blocked storage", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
    });
    const make = () => {
      const m = new Map<string, unknown>();
      return {
        registry: {
          get: (k: string) => m.get(k),
          set: (k: string, v: unknown) => m.set(k, v),
        },
      };
    };
    expect(isHitFeelOptionEnabled(make() as never, "screenShake")).toBe(true);
    const first = make() as never;
    setHitFeelOption(first, "screenShake", false);
    expect(isHitFeelOptionEnabled(make() as never, "screenShake")).toBe(false);
    setHitFeelOption(first, "screenShake", true);
    expect(isHitFeelOptionEnabled(make() as never, "screenShake")).toBe(true);

    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const blocked = make() as never;
    expect(isHitFeelOptionEnabled(blocked, "hitStop")).toBe(true);
    setHitFeelOption(blocked, "hitStop", false);
    expect(isHitFeelOptionEnabled(blocked, "hitStop")).toBe(false);

    vi.stubGlobal("localStorage", undefined);
    const absent = make() as never;
    expect(isHitFeelOptionEnabled(absent, "hitStop")).toBe(true);
    setHitFeelOption(absent, "hitStop", false);
    expect(isHitFeelOptionEnabled(absent, "hitStop")).toBe(false);

    vi.stubGlobal("window", undefined);
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", {});
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("damage routing for hit feedback", () => {
  it("marks cursed and brittle direct hits and forwards every hit", () => {
    const status = new EnemySpellStatusMap();
    const onEnemyHit = vi.fn();
    const floatFromSource = vi.fn();
    const host = defenseEnemySpawnerHost({
      scene: {} as Phaser.Scene,
      store: {} as never,
      run: {
        enemies: [],
        telemetry: { recordDealt: vi.fn() },
        enemySpellStatus: status,
      } as unknown as DefenseRunState,
      enemyGroup: {} as never,
      damageNumbers: { floatFromSource } as never,
      hitFeel: () => ({ onEnemyHit }) as never,
      registerWorldDraw: () => {},
      onRemovedFromPlay: () => {},
    });
    const e = enemy("a");
    const send = (
      type: "fire" | "frost",
      delivery: "instant" | "dot" = "instant",
      crit?: boolean,
    ) => {
      host.notifyDamaged?.(
        e as unknown as EnemyInstance,
        5,
        playerSpellHit(5, type, delivery),
        crit,
      );
      return floatFromSource.mock.calls.at(-1)![3];
    };
    expect(send("fire")).toEqual({ damageType: "fire" });
    status.applyBrittle("a", 25, 5000);
    expect(send("fire", "instant", true)).toEqual({
      damageType: "fire",
      weak: true,
    });
    expect(send("frost")).toEqual({ damageType: "frost" });
    expect(send("fire", "dot")).toEqual({ damageType: "fire" });
    status.applyCurse("a", 25, 5000);
    (e.damageable as { damageTakenMult?: number }).damageTakenMult = 1.25;
    expect(send("frost")).toEqual({ damageType: "frost", weak: true });
    (e.damageable as { damageTakenMult?: number }).damageTakenMult = 1;
    expect(send("frost")).toEqual({ damageType: "frost" });
    expect(onEnemyHit).toHaveBeenCalledTimes(6);
    expect(onEnemyHit).toHaveBeenCalledTimes(6);
    expect(onEnemyHit.mock.calls[1]![3]).toBe(true);
    expect(onEnemyHit.mock.calls[0]![3]).toBe(false);
  });
});
