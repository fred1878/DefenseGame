import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { DamageNumberFx } from "./DamageNumberFx";

vi.mock("./damageNumberFont", () => ({
  prebakeDamageNumberFonts: () => undefined,
  damageNumberFont: () => ({ key: "dg-damage-test", size: 18 }),
}));
import type { LabelSize } from "./damageNumberLayout";
import type { DamageNumberState } from "./damageNumbers";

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

    for (const e of active) {
      const o = inner.texts.get(e.id) as FakeGameObject;
      expect(o.active && o.visible).toBe(true);
    }
  };
  return { scene, fx, inner, view, dims, objects, hit, check };
}

describe("DamageNumberFx bounded layout", () => {
  it.each([1, 7, 42])(
    "keeps every live label near its spawn point in a dense random crowd (seed %i)",
    (seed) => {
      let n = seed;
      const rand = () => {
        n = (n * 16807) % 2147483647;
        return (n - 1) / 2147483646;
      };
      const t = setup();
      // Use a very large camera so only the layout displacement is measured.
      Object.assign(t.view, {
        x: -10000,
        y: -10000,
        right: 10000,
        bottom: 10000,
      });
      const kinds = Object.keys(damageNumbersConfig().styles) as Array<
        keyof ReturnType<typeof damageNumbersConfig>["styles"]
      >;
      let most = 0;
      const verifyCaps = () => {
        t.check();
        for (const e of t.inner.state.active) {
          const size = t.inner.sizes.get(e.id)!;
          expect(Math.abs(e.layoutDx!)).toBeLessThanOrEqual(size.width);
          expect(e.layoutDy!).toBeGreaterThanOrEqual(-size.height);
          expect(e.layoutDy!).toBeLessThanOrEqual(size.height / 2);
        }
      };
      for (let i = 0; i < 180; i++) {
        t.scene.time.now += i % 20 === 19 ? 700 : Math.floor(rand() * 25);
        t.fx.update();
        const before = t.inner.state.active.map((e) => ({ ...e }));
        const amount = 1 + Math.floor(rand() * 2000);
        t.hit(
          String(Math.floor(rand() * 12)),
          180 + (rand() - 0.5) * 80,
          320 + (rand() - 0.5) * 80,
          amount,
          kinds[Math.floor(rand() * kinds.length)]!,
          rand() < 0.8,
        );
        const after = t.inner.state.active;
        for (const old of before) {
          expect(after.some((e) => e.id === old.id)).toBe(true);
        }
        expect(
          after.length === before.length || after.length === before.length + 1,
        ).toBe(true);
        expect(after.reduce((sum, e) => sum + e.amount, 0)).toBe(
          before.reduce((sum, e) => sum + e.amount, 0) + amount,
        );
        verifyCaps();
        if (i % 10 === 0) {
          const o = t.objects[0]!;
          o.width = 30 + rand() * 180;
        }
        t.fx.update();
        verifyCaps();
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

  it("never removes, hides or merges labels when there is no free spot", () => {
    const t = setup();
    t.view.right = 150;
    t.view.bottom = 150;
    t.dims.fixedWidth = 80;
    t.hit("a", 70, 70, 3);
    t.scene.time.now = 130;
    t.hit("a", 90, 70, 4);
    t.scene.time.now = 140;
    t.hit("b", 70, 70, 5);
    // Normal aggregation still combines a recent hit on the same target.
    t.scene.time.now = 150;
    t.hit("b", 70, 70, 6);
    expect(t.inner.state.active.map((e) => [e.targetId, e.amount])).toEqual([
      ["a", 3],
      ["a", 4],
      ["b", 11],
    ]);
    t.check();

    for (const o of t.objects) {
      o.width = 300;
      o.height = 300;
    }
    t.fx.update();
    expect(t.inner.state.active.map((e) => e.amount)).toEqual([3, 4, 11]);
    t.check();
    t.fx.destroy();
    vi.restoreAllMocks();
  });
});
