import { afterEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { StructureRuntime } from "../../structures/structureRuntime";
import {
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import { fakePointer } from "../../test/fakeInput";
import {
  DefenseStructureHpInspector,
  installStructureHpInspector,
  STRUCTURE_HP_HOLD_MS,
  type InspectableStructure,
} from "./DefenseStructureHpInspector";
import type { DefenseScene } from "../DefenseScene";
import {
  INPUT_MODALITY,
  clearInputModalities,
  pushInputModality,
} from "../../input/inputModality";

function subject(x: number, y: number, hp = 84, hpMax = 120, depth = 6) {
  const runtime = { hp, hpMax, alive: true } as StructureRuntime;
  const art = fakeGameObject("image");
  Object.assign(art, {
    x,
    y,
    depth,
    getBounds: () => ({
      x: art.x - 32,
      y: art.y - 32,
      top: art.y - 32,
      bottom: art.y + 32,
      right: art.x + 32,
      centerX: art.x,
      contains: (px: number, py: number) =>
        Math.abs(px - art.x) <= 32 && Math.abs(py - art.y) <= 32,
    }),
  });
  return { runtime, art };
}

function setup() {
  const f = fakeScene();
  const addText = f.add.text!;
  const add = {
    graphics: f.add.graphics!,
    text: (...args: unknown[]) => {
      const go = addText(...args);
      go.setText = (value: unknown) => {
        go.calls.push(["setText", [value]]);
        go.text = value;
        go.width = String(value).length * 12;
        return go;
      };
      return go;
    },
  };
  const s = Object.assign(Object.create(null), f, { add }) as Phaser.Scene;
  const worldView = { x: 0, y: 0, bottom: 1200, right: 540 };
  Object.assign(f.cameras.main, { worldView });
  const a = subject(200, 400);
  const b = subject(400, 400, 220, 220);
  const trap = subject(200, 700, 0, 0);
  const list = [a, b, trap];
  const flags = { blocked: false, ended: false, enemy: false };
  const registered: Phaser.GameObjects.GameObject[] = [];
  const inspector = new DefenseStructureHpInspector({
    scene: s,
    registerWorld: (go) => registered.push(go),
    structures: () => list as unknown as InspectableStructure[],
    blocked: () => flags.blocked,
    ended: () => flags.ended,
    overUi: (p) => p.y < 100 || p.y > 1100,
    enemyAt: () => flags.enemy,
    dragThreshold: 24,
  });
  const p = (o: { art: FakeGameObject }, id = 1, dx = 0, dy = 0) =>
    fakePointer(o.art.x + dx, o.art.y + dy, id);
  const emit = (event: string, pointer: ReturnType<typeof fakePointer>) =>
    f.input.emit(event, pointer);
  const tap = (o: { art: FakeGameObject }) => {
    emit("pointerdown", p(o));
    emit("pointerup", p(o));
  };
  const tick = (ms = 16) => f.events.emit("postupdate", 0, ms);
  const text = () => f.made("text")[0];
  const visible = () => text()?.visible === true;
  return {
    f,
    s,
    a,
    b,
    trap,
    list,
    flags,
    inspector,
    registered,
    p,
    emit,
    tap,
    tick,
    text,
    visible,
    worldView,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DefenseStructureHpInspector", () => {
  it("shows exact HP on a tap, updates live and fades out", () => {
    const h = setup();
    h.tick();
    h.tick(-5);
    h.tap(h.a);
    expect(h.visible()).toBe(true);
    expect(h.text()?.text).toBe("84 / 120");
    expect(h.registered).toHaveLength(2);
    expect(h.text()?.x).toBe(200);
    expect(h.text()!.y).toBeLessThan(400 - 32);

    h.a.runtime.hp = 50.4;
    h.tick(1000);
    expect(h.text()?.text).toBe("50 / 120");
    h.tick(449);
    expect(h.text()?.alpha).toBe(1);
    expect(h.text()!.callsTo("setText")).toHaveLength(2);
    h.tick(176);
    expect(h.text()!.alpha).toBeGreaterThan(0);
    expect(h.text()!.alpha).toBeLessThan(1);
    h.tick(175);
    expect(h.visible()).toBe(false);
    expect(h.f.made("graphics")[0]!.visible).toBe(false);
  });

  it("reuses one label and switches to the structure tapped next", () => {
    const h = setup();
    h.tap(h.a);
    h.tap(h.b);
    expect(h.text()?.text).toBe("220 / 220");
    expect(h.text()?.x).toBe(400);
    expect(h.f.made("text")).toHaveLength(1);
    expect(h.f.made("graphics")).toHaveLength(1);
  });

  it("keeps the label while held and starts the fade when released", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS - 1);
    expect(h.visible()).toBe(false);
    h.tick(1);
    expect(h.visible()).toBe(true);
    h.tick(5000);
    expect(h.visible()).toBe(true);
    expect(h.text()?.alpha).toBe(1);
    h.emit("pointerup", h.p(h.a));
    h.tick(1799);
    expect(h.visible()).toBe(true);
    h.tick(1);
    expect(h.visible()).toBe(false);
  });

  it("removes the label without fading when reduced motion is preferred", () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    const h = setup();
    h.tap(h.a);
    h.tick(1449);
    expect(h.text()?.alpha).toBe(1);
    h.tick(1);
    expect(h.visible()).toBe(false);
  });

  it("ignores ground, traps, ruins, hidden art and UI", () => {
    const h = setup();
    const ground = fakePointer(100, 900);
    h.emit("pointerdown", ground);
    h.emit("pointerup", ground);
    h.tap(h.trap);
    h.a.runtime.alive = false;
    h.tap(h.a);
    h.a.runtime.alive = true;
    h.a.runtime.hp = 0;
    h.tap(h.a);
    h.a.runtime.hp = 10;
    h.a.art.active = false;
    h.tap(h.a);
    h.a.art.active = true;
    h.a.art.visible = false;
    h.tap(h.a);
    h.a.art.visible = true;
    h.a.art.y = 90;
    h.tap(h.a);
    h.a.art.y = 400;
    h.flags.blocked = true;
    h.tap(h.a);
    expect(h.f.created).toHaveLength(0);
  });

  it("picks the front structure where several overlap", () => {
    const h = setup();
    const back = subject(200, 400, 30, 40, 2);
    const front = subject(200, 400, 20, 40, 9);
    h.list.push(front, back);
    h.tap(h.a);
    expect(h.text()?.text).toBe("20 / 40");
  });

  it("leaves a quick tap on a nearby enemy to targeting, but a hold still inspects", () => {
    const h = setup();
    h.flags.enemy = true;
    h.tap(h.a);
    expect(h.visible()).toBe(false);
    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    expect(h.text()?.text).toBe("84 / 120");
    h.emit("pointerup", h.p(h.a));
  });

  it("treats drags as movement and never shows or keeps a label", () => {
    const h = setup();
    h.emit("pointermove", h.p(h.a));
    h.emit("pointerdown", h.p(h.a));
    h.emit("pointermove", h.p(h.a, 2, 100));
    h.emit("pointermove", h.p(h.a, 1, 5));
    h.emit("pointermove", h.p(h.a, 1, 24));
    h.tick(1000);
    h.emit("pointerup", h.p(h.a, 1, 24));
    expect(h.visible()).toBe(false);

    // A release far away counts as a drag even without a move event.
    h.emit("pointerdown", h.p(h.a));
    h.emit("pointerup", h.p(h.a, 1, 0, 30));
    expect(h.visible()).toBe(false);

    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    expect(h.visible()).toBe(true);
    h.emit("pointermove", h.p(h.a, 1, 40));
    expect(h.visible()).toBe(false);
  });

  it("does not show a tap released over UI, during spell aiming or on a ruin", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a));
    h.flags.blocked = true;
    h.emit("pointerup", h.p(h.a));
    h.flags.blocked = false;

    h.a.art.y = 105;
    h.emit("pointerdown", h.p(h.a));
    h.emit("pointerup", h.p(h.a, 1, 0, -6));
    h.a.art.y = 400;

    h.emit("pointerdown", h.p(h.a));
    h.a.runtime.alive = false;
    h.emit("pointerup", h.p(h.a));
    expect(h.visible()).toBe(false);
  });

  it("tracks one inspecting finger and ignores other fingers' releases", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a, 1));
    h.emit("pointerdown", h.p(h.b, 2));
    h.emit("pointerup", h.p(h.b, 2));
    h.emit("pointercancel", h.p(h.b, 2));
    h.emit("pointerdown", h.p(h.a, 1));
    h.emit("pointerup", h.p(h.a, 1));
    expect(h.text()?.text).toBe("84 / 120");
  });

  it("ends holds on cancelled or outside releases", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a));
    h.emit("pointercancel", h.p(h.a));
    h.tick(1000);
    expect(h.visible()).toBe(false);

    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    h.emit("pointerupoutside", h.p(h.a));
    h.tick(1800);
    expect(h.visible()).toBe(false);
  });

  it("hides at once when the structure is destroyed or the night ends", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    h.a.runtime.alive = false;
    h.tick();
    expect(h.visible()).toBe(false);
    h.emit("pointerup", h.p(h.a));

    h.tap(h.b);
    expect(h.visible()).toBe(true);
    h.flags.ended = true;
    h.tick();
    expect(h.visible()).toBe(false);
    h.flags.ended = false;

    h.emit("pointerdown", h.p(h.b));
    h.flags.blocked = true;
    h.tick();
    h.flags.blocked = false;
    h.emit("pointerup", h.p(h.b));
    expect(h.visible()).toBe(false);
  });

  it("ends a hold when a spell is armed with another finger", () => {
    const h = setup();
    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    h.flags.blocked = true;
    h.tick();
    expect(h.visible()).toBe(true);
    h.tick(1800);
    expect(h.visible()).toBe(false);
  });

  it("keeps the label inside the play area and hides it off screen", () => {
    const h = setup();
    h.a.art.x = 10;
    h.tap(h.a);
    // Text is 8 characters at 12 px, plus 24 px padding.
    expect(h.text()?.x).toBe(6 + 60);

    h.a.art.x = 200;
    h.a.art.y = 32;
    h.tap(h.a);
    expect(h.text()!.y).toBeGreaterThan(64);

    const off = [
      { x: -100, y: 400 },
      { x: 700, y: 400 },
      { x: 200, y: -100 },
      { x: 200, y: 1300 },
    ];
    for (const pos of off) {
      h.a.art.x = pos.x;
      h.a.art.y = pos.y;
      h.tick();
      expect(h.visible()).toBe(false);
    }
    h.a.art.x = 200;
    h.a.art.y = 400;
    h.tick();
    expect(h.visible()).toBe(true);
  });

  it("clears on pause and sleep and cleans up on shutdown", () => {
    const h = setup();
    h.f.events.emit("pause");
    h.tap(h.a);
    h.f.events.emit("pause");
    expect(h.visible()).toBe(false);
    h.emit("pointerdown", h.p(h.a));
    h.tick(STRUCTURE_HP_HOLD_MS);
    h.f.events.emit("sleep");
    expect(h.visible()).toBe(false);
    h.f.events.emit("shutdown");
    expect(h.text()?.destroyed).toBe(true);
    expect(h.f.input.listenerCount("pointerdown")).toBe(0);
    expect(h.f.events.listenerCount("postupdate")).toBe(0);
    (h.s as unknown as { input: null }).input = null;
    h.inspector.destroy();
  });
});

describe("installStructureHpInspector", () => {
  it("wires a Defense night and respects its input state", () => {
    const f = fakeScene();
    Object.assign(f.cameras.main, {
      worldView: { x: 0, y: 0, bottom: 1200, right: 540 },
    });
    Object.assign(f, { run: { structures: null } });
    const s = asDefense(f);
    installStructureHpInspector(s, () => {});
    expect(f.input.listenerCount("pointerdown")).toBe(0);

    const a = subject(200, 400);
    const run = {
      structures: {
        inspectionViews: () => [a],
      } as unknown,
      playerCanAct: true,
      pendingGroundCast: null as string | null,
      stick: {
        wouldBlockPointer: vi.fn(() => false),
        getDebugLayout: () => ({ dragThreshold: 24 }),
      },
      targeting: {
        isPointerOverUi: vi.fn(() => false),
        findEnemyNearWorldPoint: vi.fn((): object | null => null),
      },
    };
    Object.assign(f, { run });
    installStructureHpInspector(s, () => {});
    const p = fakePointer(200, 400);
    const tap = () => {
      f.input.emit("pointerdown", p);
      f.input.emit("pointerup", p);
    };
    const visible = () => f.made("text")[0]?.visible === true;

    run.stick.wouldBlockPointer.mockReturnValue(true);
    tap();
    run.stick.wouldBlockPointer.mockReturnValue(false);
    run.targeting.isPointerOverUi.mockReturnValue(true);
    tap();
    run.targeting.isPointerOverUi.mockReturnValue(false);
    run.pendingGroundCast = "meteor";
    tap();
    run.pendingGroundCast = null;
    pushInputModality(asDefense(f), INPUT_MODALITY.debugMenu);
    tap();
    clearInputModalities(asDefense(f));
    run.targeting.findEnemyNearWorldPoint.mockReturnValue({});
    tap();
    expect(visible()).toBe(false);

    run.targeting.findEnemyNearWorldPoint.mockReturnValue(null);
    tap();
    expect(visible()).toBe(true);
    run.playerCanAct = false;
    f.events.emit("postupdate", 0, 16);
    expect(visible()).toBe(false);
  });
});

function asDefense(f: ReturnType<typeof fakeScene>): DefenseScene {
  return f as unknown as DefenseScene;
}
