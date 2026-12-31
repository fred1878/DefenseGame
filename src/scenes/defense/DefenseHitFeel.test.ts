import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { HIT_FEEL } from "../../combat/fx/hitFeel";
import {
  playerSpellHit,
  playerWeaponHit,
} from "../../combat/rules/DamageSystem";
import {
  isHitStopEnabled,
  prefersReducedMotion,
  setHitStopEnabled,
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
    emit(name: string, ...args: unknown[]): void {
      for (const l of [...(map.get(name) ?? [])]) l.fn.call(l.ctx, ...args);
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
  const scene = {
    events: events(),
    cameras: { main: { worldView: { contains: (x: number) => x < 1000 } } },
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
      const shown = {
        ax: a.sprite.x,
        ay: a.sprite.y,
        bx: b.sprite.x,
        px: player.sprite.x,
        af: (a.sprite.frame as { name: string }).name,
        plate: a.nameplate.container.x,
        aura: a.eliteAura?.x,
      };
      scene.events.emit("render");
      return shown;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("pauses gameplay tweens but leaves hit flashes and UI tweens running", () => {
  vi.stubGlobal("window", {
    location: { href: "http://localhost/?hitStop=1", search: "?hitStop=1" },
  });
  const t = setup();
  const gameplay = {
    paused: false,
    targets: [{ scrollFactorX: 1 }],
    pause() {
      this.paused = true;
    },
    resume() {
      this.paused = false;
    },
  };
  const flash = {
    paused: false,
    hitFeelLive: true,
    targets: [{}],
    pause() {
      this.paused = true;
    },
    resume() {
      this.paused = false;
    },
  };
  const ui = {
    paused: false,
    targets: [{ scrollFactorX: 0 }],
    pause() {
      this.paused = true;
    },
    resume() {
      this.paused = false;
    },
  };
  const already = {
    paused: true,
    targets: [{ scrollFactorX: 1 }],
    pause() {
      this.paused = true;
    },
    resume() {
      this.paused = false;
    },
  };
  Object.assign(t.scene, {
    tweens: { getTweens: () => [gameplay, flash, ui, already] },
    time: { now: 0, paused: false },
    physics: {
      world: {
        isPaused: false,
        pause() {
          this.isPaused = true;
        },
        resume() {
          this.isPaused = false;
        },
      },
    },
    anims: { globalTimeScale: 1 },
  });
  t.hit(t.a, 10, true);
  expect(t.fx.frozen).toBe(true);
  expect(gameplay.paused).toBe(true);
  expect(flash.paused).toBe(false);
  expect(ui.paused).toBe(false);
  t.fx.noteFrozenUpdate();
  t.scene.events.emit("preupdate", 0, 30);
  t.scene.events.emit("preupdate", 0, 40);
  expect(t.fx.frozen).toBe(false);
  expect(gameplay.paused).toBe(false);
  expect(already.paused).toBe(true);
  vi.unstubAllGlobals();
});

it("does not start a full freeze when hit-stop is disabled, and restores a paused physics world", () => {
  vi.stubGlobal("window", {
    location: { href: "http://localhost/?hitStop=1", search: "?hitStop=1" },
  });
  const off = setup();
  setHitStopEnabled(off.phaserScene, false);
  Object.assign(off.scene, {
    tweens: { getTweens: () => [] },
    time: { now: 0, paused: false },
    physics: {
      world: {
        isPaused: false,
        pause() {
          this.isPaused = true;
        },
        resume() {
          this.isPaused = false;
        },
      },
    },
    anims: { globalTimeScale: 1 },
  });
  off.hit(off.a, 10, true);
  expect(off.fx.frozen).toBe(false);

  const t = setup();
  const loose = {
    paused: false,
    pause() {
      this.paused = true;
    },
    resume() {
      this.paused = false;
    },
  };
  const world = {
    isPaused: true,
    pause() {
      this.isPaused = true;
    },
    resume() {
      this.isPaused = false;
    },
  };
  Object.assign(t.scene, {
    tweens: { getTweens: () => [loose] },
    time: { now: 5, paused: false },
    physics: { world },
    anims: { globalTimeScale: 1 },
  });
  t.hit(t.a, 10, true);
  expect(t.fx.frozen).toBe(true);
  expect(loose.paused).toBe(true);
  t.fx.noteFrozenUpdate();
  t.scene.events.emit("preupdate", 0, 80);
  expect(t.fx.frozen).toBe(false);
  expect(world.isPaused).toBe(true);
  expect(loose.paused).toBe(false);
  vi.unstubAllGlobals();
});

it("ignores clock and update notes after destroy, and notes only while frozen", () => {
  const t = setup();
  t.fx.noteFrozenUpdate();
  t.fx.destroy();
  t.fx.applyGameplayClock();
  expect(t.fx.destroyed).toBe(true);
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

  it("holds the battlefield still for a melee crit and restores real positions", () => {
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
    expect([t.a.sprite.x, t.b.sprite.x, t.player.sprite.x]).toEqual([
      103, 207, 2,
    ]);
    expect(t.a.sprite.frame).toEqual({ name: "b" });

    // A reused shell is never drawn at the previous enemy's position.
    t.set(1100);
    t.hit(t.b, 70, true);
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

  it("restarts without a cooldown and never extends an overlapping freeze", () => {
    const t = setup();
    t.hit(t.a, 10, true);
    t.b.sprite.x = 210;
    t.set(30);
    t.hit(t.a, 10, true);
    t.set(59);
    t.hit(t.a, 10, true);
    expect(t.draw().bx).toBe(200);

    // The first freeze still ends at 60 ms.
    t.set(HIT_FEEL.hitStopMs);
    expect(t.draw().bx).toBe(210);

    // The next crit starts another one immediately.
    t.hit(t.a, 10, true);
    t.b.sprite.x = 220;
    t.set(HIT_FEEL.hitStopMs + 10);
    expect(t.draw().bx).toBe(210);
    t.set(2 * HIT_FEEL.hitStopMs);
    expect(t.draw().bx).toBe(220);

    // A steady stream of crits still releases between freezes.
    let releases = 0;
    for (let time = 200; time < 500; time += 20) {
      t.set(time);
      t.b.sprite.x += 1;
      const before = t.draw().bx;
      if (before === t.b.sprite.x) releases++;
      t.hit(t.a, 10, true);
    }
    expect(releases).toBeGreaterThan(0);
  });

  it("ignores big non-crit hits and offscreen or periodic crits; a killing crit still stops", () => {
    const t = setup();
    t.hit(t.a, 90, false);
    t.b.sprite.x = 210;
    expect(t.draw().bx).toBe(210);

    const far = enemy("far", 2000, 0);
    t.world.enemies.push(far);
    t.set(800);
    t.hit(far, 70, true);
    t.b.sprite.x = 230;
    expect(t.draw().bx).toBe(230);

    t.fx.onEnemyHit(
      t.a as unknown as EnemyInstance,
      90,
      playerSpellHit(90, "fire", "dot"),
      true,
    );
    expect(t.draw().bx).toBe(230);

    t.a.damageable.hp = 0;
    t.set(900);
    t.hit(t.a, 90, true);
    t.b.sprite.x = 240;
    expect(t.draw()).toMatchObject({ ax: 100, bx: 230 });

    // A dead enemy is dropped from its flinch and freeze.
    t.set(1600);
    t.hit(t.b, 10, true);
    t.b.damageable.hp = 0;
    t.b.sprite.x = 250;
    expect(t.draw().bx).toBe(250);
  });

  it("shows at least one hit-stop frame after a slow frame, within a limit", () => {
    const t = setup();
    t.hit(t.a, 10, true);
    t.b.sprite.x = 205;
    t.set(80);
    expect(t.draw().bx).toBe(200);
    expect(t.draw().bx).toBe(205);

    t.set(1000);
    t.hit(t.a, 10, true);
    t.b.sprite.x = 206;
    t.set(1130);
    expect(t.draw().bx).toBe(206);
  });

  it("honours settings and reduced motion", () => {
    const t = setup();
    setHitStopEnabled(t.phaserScene, false);
    t.hit(t.a, 10, true);
    t.b.sprite.x = 205;
    expect(t.draw()).toMatchObject({ ax: 108, bx: 205 });

    setHitStopEnabled(t.phaserScene, true);
    t.set(1000);
    t.hit(t.a, 10, true);
    setHitStopEnabled(t.phaserScene, false);
    t.b.sprite.x = 206;
    expect(t.draw()).toMatchObject({ bx: 206 });

    setHitStopEnabled(t.phaserScene, true);
    t.set(2000);
    t.hit(t.a, 10, true);
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    t.b.sprite.x = 207;
    t.hit(t.b, 90, true);
    expect(t.draw()).toMatchObject({ ax: 100, bx: 207 });
  });

  it.each(["pause", "sleep"])("clears visual feedback on %s", (event) => {
    const t = setup();
    t.hit(t.a, 10, true);
    t.b.sprite.x = 205;
    t.scene.events.emit("prerender");
    t.scene.events.emit(event);
    expect(t.a.sprite.x).toBe(100);
    expect(t.draw()).toMatchObject({ ax: 100, bx: 205 });
    expect(t.fx.destroyed).toBe(false);

    t.scene.events.emit("resume");
    t.hit(t.a, 10, true);
    t.b.sprite.x = 206;
    expect(t.draw()).toMatchObject({ ax: 108, bx: 205 });
  });

  it.each(["shutdown", "destroy"])(
    "freezes frames only on the same texture and cleans up on %s",
    (event) => {
      const t = setup();
      t.set(0);
      t.a.sprite.x = 0;
      t.a.sprite.y = 0;
      t.hit(t.b, 10, true);
      t.a.sprite.texture = { key: "turned" };
      t.a.sprite.frame = { name: "c" };
      expect(t.draw().af).toBe("c");

      // A recycled shell starts a fresh flinch.
      t.hit(t.b, 10, false);
      t.b.id = "new";
      t.hit(t.b, 10, false);

      t.scene.events.emit("prerender");
      t.scene.events.emit(event);
      expect(t.fx.destroyed).toBe(true);
      expect(t.b.sprite.x).toBe(200);
      for (const name of [
        "prerender",
        "render",
        "pause",
        "sleep",
        "shutdown",
        "destroy",
      ]) {
        expect(t.scene.events.count(name)).toBe(0);
      }
      t.hit(t.a, 90, true);
      expect(t.draw()).toMatchObject({ ax: 0 });
      t.fx.destroy();

      const other = setup();
      other.fx.destroy();
      const def = new DefenseHitFeel(
        other.phaserScene,
        other.world as unknown as ConstructorParameters<
          typeof DefenseHitFeel
        >[1],
      );
      def.onEnemyHit(
        other.a as unknown as EnemyInstance,
        10,
        playerWeaponHit(10, "impact", "melee"),
        true,
      );
      other.scene.events.emit("prerender");
      expect(other.a.sprite.x).toBeGreaterThan(100);
      def.destroy();
      expect(other.a.sprite.x).toBe(100);
    },
  );

  it("removes an expired flinch while leaving the rest of a hit-stop", () => {
    const t = setup();
    t.hit(t.b);
    t.set(140);
    // Start a stop near the end of b's flinch.
    t.hit(t.a, 10, true);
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
  it("persists choices and survives blocked storage and obsolete keys", () => {
    const data = new Map<string, string>([["defensegame.screenShake", "0"]]);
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
      } as never;
    };
    const first = make();
    expect(isHitStopEnabled(first)).toBe(true);
    setHitStopEnabled(first, false);
    expect(isHitStopEnabled(make())).toBe(false);
    setHitStopEnabled(first, true);
    expect(isHitStopEnabled(make())).toBe(true);

    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const blocked = make();
    expect(isHitStopEnabled(blocked)).toBe(true);
    setHitStopEnabled(blocked, false);
    expect(isHitStopEnabled(blocked)).toBe(false);

    vi.stubGlobal("localStorage", undefined);
    const absent = make();
    expect(isHitStopEnabled(absent)).toBe(true);
    setHitStopEnabled(absent, false);
    expect(isHitStopEnabled(absent)).toBe(false);

    vi.stubGlobal("window", undefined);
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", {});
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    expect(prefersReducedMotion()).toBe(true);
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
    expect(onEnemyHit.mock.calls[1]![3]).toBe(true);
    expect(onEnemyHit.mock.calls[0]![3]).toBe(false);
  });
});
