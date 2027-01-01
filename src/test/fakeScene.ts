/**
 * Recording fakes for Phaser scenes and game objects in unit tests.
 *
 * Every game object is a Proxy: known fields (x, y, visible, alpha, …) are
 * plain values, `on`/`once`/`emit` work, `destroy()` flags it, and any other
 * method call is recorded and returns the object, so Phaser-style chains
 * (`add.image(…).setDepth(…).setAlpha(…)`) just work. Objects made by
 * `scene.add.<kind>` are instances of the matching stub class, so
 * `instanceof Phaser.GameObjects.Image` holds for `add.image`.
 */
import Phaser from "phaser";
import { vi } from "vitest";
import { FakeEmitter } from "./fakeInput";

type Fn = (...args: unknown[]) => unknown;

/** All UI clips, so `playUiSfx` reaches the recording `sound.play`. */
export const UI_AUDIO_KEYS: string[] = [
  "sfx_ui_panel_open",
  "sfx_ui_panel_close",
  "sfx_ui_click",
  "sfx_ui_tab",
  "sfx_ui_sell",
  "sfx_ui_equip",
  "sfx_ui_upgrade",
  "sfx_ui_error",
];

export type FakeGameObject = {
  kind: string;
  args: unknown[];
  calls: Array<[string, unknown[]]>;
  destroyed: boolean;
  x: number;
  y: number;
  visible: boolean;
  alpha: number;
  active: boolean;
  /** Fire listeners registered with `on`/`once`. */
  emit(event: string, ...args: unknown[]): void;
  /** Arguments of every call to `method`, oldest first. */
  callsTo(method: string): unknown[][];
  /** Arguments of the latest call to `method`, or undefined. */
  last(method: string): unknown[] | undefined;
  setPosition(x: number, y?: number): FakeGameObject;
  setScale(x: number, y?: number): FakeGameObject;
  setVelocity(vx: number, vy?: number): FakeGameObject;
  setAlpha(alpha: number): FakeGameObject;
  setVisible(visible: boolean): FakeGameObject;
  destroy(): void;
  [key: string]: unknown;
};

const STUB_CLASS: Record<string, string> = {
  image: "Image",
  sprite: "Sprite",
  graphics: "Graphics",
  text: "Text",
  container: "Container",
  rectangle: "Rectangle",
  arc: "Arc",
  circle: "Arc",
  ellipse: "Ellipse",
};

export function fakeGameObject(
  kind = "object",
  args: unknown[] = [],
): FakeGameObject {
  const cls = (Phaser.GameObjects as unknown as Record<string, unknown>)[
    STUB_CLASS[kind] ?? "GameObject"
  ] as { prototype: object } | undefined;
  const target = Object.create(cls?.prototype ?? Object.prototype) as Record<
    string,
    unknown
  >;
  const listeners = new Map<string, Array<{ fn: Fn; once: boolean }>>();
  const calls: Array<[string, unknown[]]> = [];
  Object.assign(target, {
    kind,
    args,
    calls,
    destroyed: false,
    x: typeof args[0] === "number" ? args[0] : 0,
    y: typeof args[1] === "number" ? args[1] : 0,
    visible: true,
    alpha: 1,
    active: true,
    list: [] as unknown[],
    anims: { timeScale: 1, stop: () => undefined },
    scaleX: 1,
    scaleY: 1,
    scrollFactorX: 1,
    scrollFactorY: 1,
    originX: 0.5,
    originY: 0.5,
    width: typeof args[2] === "number" ? args[2] : 0,
    height: typeof args[3] === "number" ? args[3] : 0,
    displayOriginX: 0,
    displayOriginY: 0,
    /** Absent so geometry helpers use x/y/scale directly. */
    getWorldTransformMatrix: undefined,
    parentContainer: null,
    /** Phaser 4 filter lists (`enableFilters()` then `filters.internal.addMask`). */
    filters: {
      internal: { addMask: (src: unknown) => fakeGameObject("mask", [src]) },
      external: { addMask: (src: unknown) => fakeGameObject("mask", [src]) },
    },
    texture: { key: typeof args[2] === "string" ? args[2] : "" },
    body: {
      velocity: { x: 0, y: 0 },
      enable: true,
      stop: () => undefined,
      reset: () => undefined,
      setVelocity(
        this: { velocity: { x: number; y: number } },
        vx: number,
        vy: number,
      ) {
        this.velocity.x = vx;
        this.velocity.y = vy;
      },
    },
  });
  /** Phaser: displayOrigin = size x origin (rect/image/text/container all default to 0.5). */
  const syncDisplayOrigin = () => {
    target.displayOriginX =
      (target.width as number) * (target.originX as number);
    target.displayOriginY =
      (target.height as number) * (target.originY as number);
  };
  syncDisplayOrigin();
  let proxy: FakeGameObject;
  const own: Record<string, Fn> = {
    on: (event, fn) => {
      const arr = listeners.get(event as string) ?? [];
      arr.push({ fn: fn as Fn, once: false });
      listeners.set(event as string, arr);
      return proxy;
    },
    once: (event, fn) => {
      const arr = listeners.get(event as string) ?? [];
      arr.push({ fn: fn as Fn, once: true });
      listeners.set(event as string, arr);
      return proxy;
    },
    off: (event) => {
      listeners.delete(event as string);
      return proxy;
    },
    emit: (event, ...rest) => {
      const arr = listeners.get(event as string) ?? [];
      listeners.set(
        event as string,
        arr.filter((l) => !l.once),
      );
      for (const l of arr) l.fn(...rest);
    },
    destroy: () => {
      calls.push(["destroy", []]);
      target.destroyed = true;
    },
    callsTo: (method) => calls.filter(([m]) => m === method).map(([, a]) => a),
    last: (method) => {
      const all = calls.filter(([m]) => m === method);
      return all.at(-1)?.[1];
    },
    setVisible: (v) => {
      calls.push(["setVisible", [v]]);
      target.visible = Boolean(v);
      return proxy;
    },
    setActive: (v) => {
      calls.push(["setActive", [v]]);
      target.active = Boolean(v);
      return proxy;
    },
    setAlpha: (a) => {
      calls.push(["setAlpha", [a]]);
      target.alpha = a as number;
      return proxy;
    },
    setPosition: (x, y) => {
      calls.push(["setPosition", [x, y]]);
      target.x = x as number;
      if (y !== undefined) target.y = y as number;
      return proxy;
    },
    setScale: (x, y) => {
      calls.push(["setScale", y === undefined ? [x] : [x, y]]);
      target.scaleX = x as number;
      target.scaleY = (y ?? x) as number;
      return proxy;
    },
    setInteractive: (hitArea, hitAreaCallback) => {
      calls.push(["setInteractive", [hitArea, hitAreaCallback]]);
      const prev = target.input as Record<string, unknown> | undefined;
      if (hitArea === undefined && prev) {
        target.input = { ...prev, enabled: true };
        return proxy;
      }
      // Config objects / no shape: Phaser hit-tests the object's own frame.
      const isShape =
        typeof hitArea === "object" &&
        hitArea !== null &&
        ("width" in hitArea || "radius" in hitArea);
      target.input = {
        hitArea: isShape
          ? hitArea
          : new Phaser.Geom.Rectangle(
              0,
              0,
              target.width as number,
              target.height as number,
            ),
        hitAreaCallback,
        enabled: true,
      };
      return proxy;
    },
    disableInteractive: () => {
      calls.push(["disableInteractive", []]);
      const input = target.input as Record<string, unknown> | undefined;
      if (input) input.enabled = false;
      return proxy;
    },
    setOrigin: (x, y) => {
      calls.push(["setOrigin", [x, y]]);
      target.originX = x ?? 0.5;
      target.originY = y ?? x ?? 0.5;
      syncDisplayOrigin();
      return proxy;
    },
    setSize: (w, h) => {
      calls.push(["setSize", [w, h]]);
      target.width = w;
      target.height = h;
      syncDisplayOrigin();
      return proxy;
    },
    setScrollFactor: (x, y) => {
      calls.push(["setScrollFactor", [x, y]]);
      target.scrollFactorX = x;
      target.scrollFactorY = y ?? x;
      return proxy;
    },
    setVelocity: (vx, vy) => {
      calls.push(["setVelocity", [vx, vy]]);
      const body = target.body as { velocity: { x: number; y: number } };
      body.velocity.x = vx as number;
      body.velocity.y = (vy ?? vx) as number;
      return proxy;
    },
    add: (child) => {
      calls.push(["add", [child]]);
      const list = target.list as unknown[];
      const kids = Array.isArray(child) ? child : [child];
      for (const c of kids) {
        if (c && typeof c === "object") {
          (c as { parentContainer: unknown }).parentContainer = proxy;
        }
        list.push(c);
      }
      return proxy;
    },
    remove: (child) => {
      calls.push(["remove", [child]]);
      const list = target.list as unknown[];
      const at = list.indexOf(child);
      if (at >= 0) list.splice(at, 1);
      if (child && typeof child === "object") {
        (child as { parentContainer?: unknown }).parentContainer = undefined;
      }
      return proxy;
    },
    getIndex: (child) => (target.list as unknown[]).indexOf(child),
    /** Container order is the render order: tests can check it directly. */
    moveTo: (child, index) => {
      calls.push(["moveTo", [child, index]]);
      const list = target.list as unknown[];
      const at = list.indexOf(child);
      if (at < 0) return proxy;
      list.splice(at, 1);
      const to = Math.max(0, Math.min(index as number, list.length));
      list.splice(to, 0, child);
      return proxy;
    },
  };
  proxy = new Proxy(target, {
    get(t, prop, recv) {
      if (typeof prop === "symbol") return Reflect.get(t, prop, recv);
      if (prop in own) {
        // Panels sometimes replace these on the real object (DgKit frame sync).
        if (
          (prop === "setVisible" ||
            prop === "setAlpha" ||
            prop === "destroy") &&
          Object.hasOwn(t, prop)
        ) {
          return (t as Record<string, unknown>)[prop];
        }
        return own[prop];
      }
      if (prop in t) return t[prop];
      if (prop === "then") return undefined;
      return (...a: unknown[]) => {
        calls.push([prop, a]);
        return proxy;
      };
    },
    set(t, prop, value) {
      (t as Record<string | symbol, unknown>)[prop] = value;
      return true;
    },
  }) as FakeGameObject;
  return proxy;
}

export type TweenConfig = {
  targets: unknown;
  duration?: number;
  delay?: number;
  ease?: string;
  repeat?: number;
  yoyo?: boolean;
  onUpdate?: Fn;
  onComplete?: Fn;
  [key: string]: unknown;
};

export type FakeScene = ReturnType<typeof fakeScene>;

/** A scene with recording `add`, `tweens`, `time`, `textures` and `anims`. */
export function fakeScene(
  opts: {
    textures?: string[];
    anims?: string[];
    audio?: string[];
    width?: number;
    height?: number;
    /**
     * Give the scene a bitmap font cache so label atlases can register. Opt-in:
     * `plateLabels` reads that cache as "this build has BitmapText" and would
     * bake one, which needs a canvas (install a fake `document` as well).
     */
    bitmapFont?: boolean;
  } = {},
) {
  const created: FakeGameObject[] = [];
  const tweenConfigs: TweenConfig[] = [];
  const delayed: Array<{ delay: number; fn: Fn; args: unknown[] }> = [];
  const textures = new Set(opts.textures ?? []);
  const anims = new Set(opts.anims ?? []);
  const audio = new Set(opts.audio ?? []);
  /** Canvas textures a build baked (label atlases), in bake order. */
  const textureBakes: string[] = [];
  const bitmapFonts = new Map<string, unknown>();
  const factory = (
    prefix: string,
  ): Record<string, (...args: unknown[]) => FakeGameObject> =>
    new Proxy(
      {},
      {
        get(_t, kind: string) {
          return (...args: unknown[]) => {
            const go = fakeGameObject(`${prefix}${kind}`, args);
            go.scene = scene;
            created.push(go);
            return go;
          };
        },
      },
    );
  const add = factory("");
  const registryData = new Map<string, unknown>();
  const scene = {
    add,
    /** `make.graphics` creates kind `make.graphics` (off-display objects, e.g. masks). */
    make: factory("make."),
    /** `physics.add.sprite` creates kind `physics.sprite`. */
    physics: { add: factory("physics.") },
    registry: {
      get: (key: string) => registryData.get(key),
      set: (key: string, value: unknown) => {
        registryData.set(key, value);
      },
      remove: (key: string) => {
        registryData.delete(key);
      },
    },
    created,
    tweenConfigs,
    delayed,
    /** Keys of the canvas textures `textures.addCanvas` was asked for. */
    textureBakes,
    /** Created objects of one kind, oldest first. */
    made: (kind: string) => created.filter((g) => g.kind === kind),
    tweens: {
      add: vi.fn((cfg: TweenConfig) => {
        tweenConfigs.push(cfg);
        return fakeGameObject("tween");
      }),
      killTweensOf: vi.fn(),
    },
    time: {
      delayedCall: vi.fn((delay: number, fn: Fn, args: unknown[] = []) => {
        delayed.push({ delay, fn, args });
        return fakeGameObject("timer");
      }),
      addEvent: vi.fn(() => fakeGameObject("timer")),
      now: 0,
    },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => fakeGameObject("texture", [key]),
      /** Atlas bake: records the key and returns a texture whose `add` records frames. */
      addCanvas: (key: string, canvas: unknown) => {
        textureBakes.push(key);
        textures.add(key);
        return fakeGameObject("texture", [key, canvas]);
      },
    },
    anims: {
      exists: (key: string) => anims.has(key),
      get: (key: string) => (anims.has(key) ? { key, duration: 0 } : undefined),
      create: vi.fn((cfg: { key: string }) => {
        anims.add(cfg.key);
        return cfg;
      }),
      generateFrameNumbers: vi.fn(
        (key: string, range: { start: number; end: number }) => {
          const out: Array<{ key: string; frame: number }> = [];
          for (let f = range.start; f <= range.end; f++)
            out.push({ key, frame: f });
          return out;
        },
      ),
    },
    scene: { key: "FakeScene" },
    cameras: {
      main: {
        x: 0,
        y: 0,
        width: opts.width ?? 540,
        height: opts.height ?? 1200,
        originX: 0.5,
        originY: 0.5,
        scrollX: 0,
        scrollY: 0,
        zoom: 1,
        zoomX: 1,
        zoomY: 1,
        rotation: 0,
        getWorldPoint: (x: number, y: number) => ({ x, y }),
      },
    },
    scale: { width: opts.width ?? 540, height: opts.height ?? 1200 },
    cache: {
      audio: { exists: (key: string) => audio.has(key) },
      ...(opts.bitmapFont
        ? {
            /** Bitmap font cache: a label atlas registers its data here. */
            bitmapFont: {
              exists: (key: string) => bitmapFonts.has(key),
              get: (key: string) => bitmapFonts.get(key),
              add: (key: string, data: unknown) => {
                bitmapFonts.set(key, data);
              },
              remove: (key: string) => {
                bitmapFonts.delete(key);
              },
            },
          }
        : {}),
    },
    sound: { play: vi.fn() },
    /** Scene input: an emitter plus a stubbed `hitTestPointer`. */
    input: Object.assign(new FakeEmitter(), {
      hitTestPointer: vi.fn((_pointer: unknown): unknown[] => []),
    }),
    events: new FakeEmitter(),
    sys: { isActive: () => true },
  };
  return scene;
}

/** Run a recorded tween to its end: set end values, then onUpdate + onComplete. */
export function finishTween(cfg: TweenConfig): void {
  const skip = new Set([
    "targets",
    "duration",
    "delay",
    "ease",
    "repeat",
    "yoyo",
    "onUpdate",
    "onComplete",
    "hold",
    "repeatDelay",
  ]);
  const targets = Array.isArray(cfg.targets) ? cfg.targets : [cfg.targets];
  for (const t of targets as Array<Record<string, unknown>>) {
    for (const [k, v] of Object.entries(cfg)) {
      if (!skip.has(k) && typeof v === "number") t[k] = v;
    }
  }
  cfg.onUpdate?.();
  cfg.onComplete?.();
}

/** Cast helper: the fake satisfies the parts of `Phaser.Scene` the code uses. */
export function asScene(scene: FakeScene): Phaser.Scene {
  return scene as unknown as Phaser.Scene;
}
