import { describe, expect, it, vi } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { DamageNumberFx } from "./DamageNumberFx";

vi.mock("./damageNumberFont", () => ({
  prebakeDamageNumberFonts: () => undefined,
  damageNumberFont: () => ({ key: "dg-damage-test", size: 18 }),
}));
import { sweptBounds, type LabelSize } from "./damageNumberLayout";
import type { ActiveDamageNumber, DamageNumberState } from "./damageNumbers";

type Internals = {
  state: DamageNumberState;
  texts: Map<number, unknown>;
  sizes: Map<number, LabelSize>;
};

function setup(bitmap = false) {
  const scene = fakeScene({ bitmapFont: bitmap });
  const view = { x: 0, y: 0, right: 360, bottom: 640 };
  Object.assign(scene.cameras.main, { worldView: view });
  const dims = { multiplier: 1, fixedWidth: 0, height: 24 };
  const objects: FakeGameObject[] = [];
  const add = scene.add as unknown as Record<
    string,
    (...args: unknown[]) => FakeGameObject
  >;
  const wrappedAdd = new Proxy(add, {
    get(target, kind: string) {
      const make = target[kind]!;
      if (kind !== "text" && kind !== "bitmapText") return make;
      return (...args: unknown[]) => {
        const go = make(...args);
        let content = "";
        const base = { w: 20, h: 24 };
        const update = () => {
          base.w =
            dims.fixedWidth || (12 + content.length * 10) * dims.multiplier;
          base.h = dims.height;
        };
        update();
        objects.push(go);
        Object.defineProperties(go, {
          width: {
            configurable: true,
            get: () => base.w * (bitmap ? (go.scaleX as number) : 1),
            set: (v: number) => {
              base.w = v;
            },
          },
          height: {
            configurable: true,
            get: () => base.h * (bitmap ? (go.scaleY as number) : 1),
            set: (v: number) => {
              base.h = v;
            },
          },
        });
        go.setText = (v: unknown) => {
          content = String(v);
          update();
          return go;
        };
        return go;
      };
    },
  });
  const wrappedScene = new Proxy(scene, {
    get(target, key, receiver) {
      return key === "add" ? wrappedAdd : Reflect.get(target, key, receiver);
    },
  });
  const fx = new DamageNumberFx(asScene(wrappedScene), {
    labels: bitmap ? "bitmap" : "canvas",
    prebake: false,
  });
  const inner = fx as unknown as Internals;
  const hit = (
    target: string,
    x = 180,
    y = 320,
    amount = 10,
    kind: keyof ReturnType<typeof damageNumbersConfig>["styles"] = "physical",
    crit = true,
  ) =>
    fx.float(target, { x, y, displayHeight: 0 } as never, amount, kind, crit);
  const check = () => {
    const active = inner.state.active;
    expect([...inner.texts.keys()].sort()).toEqual(
      active.map((e) => e.id).sort(),
    );
    const boxes = active.map((e: ActiveDamageNumber) =>
      sweptBounds(e, inner.sizes.get(e.id)!, scene.time.now),
    );
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const intersects = a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
        expect(
          intersects,
          `overlap at ${scene.time.now} between ${active[i]!.id} and ${active[j]!.id}`,
        ).toBe(false);
      }
    }
  };
  return { scene, fx, inner, view, dims, objects, hit, check };
}

describe("DamageNumberFx collision-free layout", () => {
  it.each([1, 7, 42])(
    "keeps every live label's swept bounds apart in a dense random crowd (seed %i)",
    (seed) => {
      let n = seed;
      const rand = () => {
        n = (n * 16807) % 2147483647;
        return (n - 1) / 2147483646;
      };
      const t = setup();
      const kinds = Object.keys(damageNumbersConfig().styles) as Array<
        keyof ReturnType<typeof damageNumbersConfig>["styles"]
      >;
      let most = 0;
      for (let i = 0; i < 180; i++) {
        t.scene.time.now += i % 40 === 39 ? 700 : Math.floor(rand() * 25);
        // Shrink the camera for part of the run to force the fallbacks.
        t.view.right = i >= 90 && i < 150 ? 360 : 1000;
        t.view.bottom = i >= 90 && i < 150 ? 400 : 1400;
        const x = rand() * 360;
        const y = rand() * 400;
        t.hit(
          `e${Math.floor(rand() * 24)}`,
          x,
          y,
          1 + Math.floor(rand() * 2000),
          kinds[Math.floor(rand() * kinds.length)]!,
          rand() < 0.8,
        );
        t.check();
        if (i % 10 === 0) {
          const o = t.objects[0]!;
          o.width = 30 + rand() * 180;
        }
        t.fx.update();
        t.check();
        most = Math.max(most, t.inner.state.active.length);
      }
      expect(most).toBeGreaterThan(5);
      t.fx.destroy();
      vi.restoreAllMocks();
    },
  );

  it("measures pooled and aggregated bitmap labels without their current scale", () => {
    const t = setup(true);
    expect(t.fx.usesGlyphAtlas).toBe(true);
    t.hit("a", 180, 320, 9, "physical", false);
    const first = t.inner.state.active[0]!;
    expect(t.inner.sizes.get(first.id)!.width).toBeCloseTo(22);

    t.scene.time.now = 20;
    t.hit("a", 180, 320, 999, "physical", false);
    expect(t.inner.state.active).toHaveLength(1);
    const agg = t.inner.state.active[0]!;
    const text = t.inner.texts.get(agg.id) as FakeGameObject;
    expect(text.scaleX as number).toBeGreaterThan(1);
    expect(t.inner.sizes.get(agg.id)!.width).toBeCloseTo(
      (text.width as number) / (text.scaleX as number),
    );
    expect(t.inner.sizes.get(agg.id)!.width).toBeGreaterThan(22);

    t.scene.time.now = 30;
    t.fx.update();
    t.check();
    // Recycle the pooled bitmap label while retaining its old scale.
    for (const o of t.objects) o.setScale(1.8);
    t.scene.time.now = 5000;
    t.hit("b", 180, 320, 7, "physical", true);
    expect(t.inner.state.active).toHaveLength(1);
    const recycled = t.inner.state.active[0]!;
    expect(t.inner.sizes.get(recycled.id)!.width).toBeCloseTo(22);
    t.fx.destroy();
    vi.restoreAllMocks();
  });

  it("re-places labels when their measured size changes later", () => {
    const t = setup();
    t.hit("a", 180, 320);
    t.hit("b", 180, 320);
    const [a, b] = t.inner.state.active;
    const ao = t.inner.texts.get(a!.id) as FakeGameObject;
    const bo = t.inner.texts.get(b!.id) as FakeGameObject;
    ao.width = 180;
    t.hit("c", 180, 500);
    expect(t.inner.sizes.get(a!.id)!.width).toBe(180);
    t.check();

    bo.height = 200;
    t.fx.update();
    expect(t.inner.sizes.get(b!.id)!.height).toBe(200);
    t.check();

    t.fx.destroy();
    vi.restoreAllMocks();
  });

  it("preserves amounts when a late resize forces several labels together", () => {
    const t = setup();
    t.dims.fixedWidth = 20;
    t.hit("a", 100, 100, 3);
    t.scene.time.now = 130;
    t.hit("a", 100, 250, 4);
    t.scene.time.now = 260;
    t.hit("a", 100, 400, 5);
    expect(t.inner.state.active).toHaveLength(3);
    t.view.right = 200;
    t.view.bottom = 500;
    for (const o of t.objects) {
      o.width = 300;
      o.height = 300;
    }
    t.fx.update();
    t.check();
    expect(t.inner.state.active).toHaveLength(1);
    expect(t.inner.state.active[0]!.amount).toBe(12);
    t.fx.destroy();
    vi.restoreAllMocks();
  });

  it.each([false, true])(
    "absorbs several same-target labels and then makes room (different target: %s)",
    (otherTarget) => {
      const t = setup();
      t.hit("a", 170, 150, 3);
      t.scene.time.now = 130;
      t.hit("a", 180, 450, 4);
      t.scene.time.now = 260;
      t.hit(otherTarget ? "b" : "a", 100, 300, 5);
      t.scene.time.now = 390;
      t.view.right = 100;
      t.view.bottom = 100;
      // Keep the new label inside the reduced view by moving the view origin.
      t.view.x = 150;
      t.view.right = 250;
      t.view.y = 420;
      t.view.bottom = 520;
      t.hit("a", 180, 450, 9999);
      t.check();
      const total = t.inner.state.active
        .filter((e) => e.targetId === "a")
        .reduce((sum, e) => sum + e.amount, 0);
      expect(total).toBe(otherTarget ? 10006 : 10011);
      t.fx.destroy();
      vi.restoreAllMocks();
    },
  );

  it("absorbs the nearest same-target label when no slot is free", () => {
    const t = setup();
    t.view.right = 150;
    t.view.bottom = 150;
    t.dims.fixedWidth = 80;
    t.hit("a", 70, 70, 3);
    t.scene.time.now = 130;
    t.hit("a", 90, 70, 4);
    expect(t.inner.state.active).toHaveLength(1);
    expect(t.inner.state.active[0]!.amount).toBe(7);
    t.check();
    t.fx.destroy();
    vi.restoreAllMocks();
  });

  it("evicts older labels instead of overlapping when no slot is free", () => {
    const t = setup();
    t.view.right = 150;
    t.view.bottom = 150;
    t.dims.fixedWidth = 80;
    t.hit("a", 70, 70, 3);
    t.scene.time.now = 10;
    t.hit("b", 70, 70, 4);
    expect(t.inner.state.active.map((e) => e.targetId)).toEqual(["b"]);
    expect(t.inner.state.active[0]!.amount).toBe(4);
    t.check();
    t.fx.destroy();
    vi.restoreAllMocks();
  });
});
