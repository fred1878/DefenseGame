import { describe, expect, it, vi } from "vitest";

vi.mock("./inputModality", () => ({
  pushInputModality: vi.fn(),
  popInputModality: vi.fn(),
}));

import { popInputModality, pushInputModality } from "./inputModality";
import { holdInputIn, occludeBelow, openModalPanel } from "./modalBackdrop";

function fakeScene() {
  const root = {
    active: true,
    visible: true,
    depth: 0,
    children: [] as unknown[],
    setDepth(d: number) {
      this.depth = d;
      return this;
    },
    setScrollFactor() {
      return this;
    },
    setVisible(v: boolean) {
      this.visible = v;
      return this;
    },
    setActive(v: boolean) {
      this.active = v;
      return this;
    },
    add(o: unknown) {
      this.children.push(o);
      return this;
    },
    onDestroy: [] as (() => void)[],
    once(ev: string, fn: () => void) {
      if (ev === "destroy") this.onDestroy.push(fn);
      return this;
    },
    destroy: vi.fn(function (this: {
      active: boolean;
      onDestroy: (() => void)[];
    }) {
      this.active = false;
      for (const fn of this.onDestroy) fn();
    }),
  };
  const rects: unknown[][] = [];
  const scene = {
    add: {
      container: () => root,
      rectangle: (...args: unknown[]) => {
        rects.push(args);
        return {
          args,
          visible: true,
          setVisible(v: boolean) {
            this.visible = v;
            return this;
          },
        };
      },
    },
    cameras: { cameras: [{ id: 1 }, { id: 4 }] },
    children: { list: [] as unknown[] },
  };
  return { scene, root, rects };
}

describe("openModalPanel", () => {
  const token = { id: "test-modal" } as never;

  it("builds a dimmed root at the default depth and pushes the modal token", () => {
    const { scene, root, rects } = fakeScene();
    const modal = openModalPanel(scene as never, { token });
    expect(pushInputModality).toHaveBeenCalledWith(scene, token);
    expect(root.depth).toBe(500);
    expect(rects[0]?.slice(4)).toEqual([0x000000, 0.72]);
    expect(root.children).toEqual([modal.dim]);
  });

  it("honours depth and dim overrides", () => {
    const { scene, root, rects } = fakeScene();
    openModalPanel(scene as never, {
      token,
      depth: 900,
      dimColor: 0x123456,
      dimAlpha: 1,
    });
    expect(root.depth).toBe(900);
    expect(rects[0]?.slice(4)).toEqual([0x123456, 1]);
  });

  it("close releases the lease and destroys the root once", () => {
    const { scene, root } = fakeScene();
    const modal = openModalPanel(scene as never, { token });
    modal.close();
    modal.close();
    expect(popInputModality).toHaveBeenCalledTimes(1);
    expect(root.destroy).toHaveBeenCalledTimes(1);
  });
});

describe("occludesWorld", () => {
  const token = { id: "test-modal" } as never;

  it("hides lower-depth scene objects until the root is destroyed", () => {
    const { scene, root } = fakeScene();
    const world = { depth: 0, cameraFilter: 0 };
    const preFiltered = { depth: 10, cameraFilter: 4 };
    const above = { depth: 900, cameraFilter: 0 };
    scene.children.list.push(world, preFiltered, above, root);
    const modal = openModalPanel(scene as never, {
      token,
      occludesWorld: true,
    });
    expect((modal.dim as unknown as { visible: boolean }).visible).toBe(true);
    expect(world.cameraFilter).toBe(5);
    expect(preFiltered.cameraFilter).toBe(5);
    expect(above.cameraFilter).toBe(0);
    modal.close();
    expect(world.cameraFilter).toBe(0);
    // Bits the game set itself survive the restore.
    expect(preFiltered.cameraFilter).toBe(4);
  });

  it("leaves the world alone by default", () => {
    const { scene, root } = fakeScene();
    const world = { depth: 0, cameraFilter: 0 };
    scene.children.list.push(world, root);
    const modal = openModalPanel(scene as never, { token });
    expect(world.cameraFilter).toBe(0);
    expect((modal.dim as unknown as { visible: boolean }).visible).toBe(true);
  });
});

describe("occludeBelow", () => {
  it("undoes once and tolerates scenes without cameras or children", () => {
    const cover = { depth: 5 };
    expect(() => occludeBelow({} as never, cover)()).not.toThrow();
    const o = { depth: 1, cameraFilter: 0 };
    const alreadyHidden = { depth: 1, cameraFilter: 2 };
    const undo = occludeBelow(
      {
        cameras: { cameras: [{ id: 2 }] },
        children: { list: [o, alreadyHidden, cover] },
      } as never,
      cover,
    );
    expect(o.cameraFilter).toBe(2);
    undo();
    expect(alreadyHidden.cameraFilter).toBe(2);
    o.cameraFilter = 8;
    undo();
    expect(o.cameraFilter).toBe(8);
  });
});

describe("holdInputIn", () => {
  it("holds every live zone under the root and restores only those", () => {
    const inner = { input: { enabled: true }, list: [] as unknown[] };
    const alreadyOff = { input: { enabled: false }, list: [] as unknown[] };
    const root = { input: { enabled: true }, list: [inner, alreadyOff] };
    const undo = holdInputIn(root as never);
    // The root and every zone under it stop answering.
    expect(root.input.enabled).toBe(false);
    expect(inner.input.enabled).toBe(false);
    expect(alreadyOff.input.enabled).toBe(false);
    undo();
    expect(root.input.enabled).toBe(true);
    expect(inner.input.enabled).toBe(true);
    // A zone that was already off stays off.
    expect(alreadyOff.input.enabled).toBe(false);
  });

  it("skips empty child slots and a held zone that lost its input", () => {
    const noList = { input: { enabled: true } };
    const bare = { list: [] as unknown[] };
    const child = { input: { enabled: true }, list: [] as unknown[] };
    const root = {
      input: { enabled: true },
      list: [null, undefined, bare, noList, child],
    };
    const undo = holdInputIn(root as never);
    expect(noList.input.enabled).toBe(false);
    expect(child.input.enabled).toBe(false);
    (child as { input?: unknown }).input = undefined;
    expect(() => undo()).not.toThrow();
    expect(root.input.enabled).toBe(true);
    expect(noList.input.enabled).toBe(true);
  });
});

describe("suspend / resume", () => {
  const token = { id: "test-modal" } as never;
  const pushes = () =>
    (pushInputModality as unknown as { mock: { calls: unknown[][] } }).mock
      .calls.length;
  const pops = () =>
    (popInputModality as unknown as { mock: { calls: unknown[][] } }).mock.calls
      .length;

  it("hides the panel, drops the lease and the world, then brings both back", () => {
    const { scene, root } = fakeScene();
    const world = { depth: 0, cameraFilter: 0 };
    scene.children.list.push(world, root);
    const modal = openModalPanel(scene as never, {
      token,
      occludesWorld: true,
    });
    const pushed = pushes();
    const popped = pops();
    expect(world.cameraFilter).toBe(5);

    const live = { input: { enabled: true }, list: [] as unknown[] };
    const alreadyOff = { input: { enabled: false }, list: [] as unknown[] };
    (root as { list?: unknown[] }).list = [live, alreadyOff];

    modal.suspend();
    expect(modal.suspended).toBe(true);
    expect(root.visible).toBe(false);
    expect(root.active).toBe(false);
    expect(live.input.enabled).toBe(false);
    expect(alreadyOff.input.enabled).toBe(false);
    expect(pops()).toBe(popped + 1);
    expect(world.cameraFilter).toBe(0);

    modal.resume();
    expect(modal.suspended).toBe(false);
    expect(live.input.enabled).toBe(true);
    expect(alreadyOff.input.enabled).toBe(false);
    expect(root.visible).toBe(true);
    expect(root.active).toBe(true);
    expect(pushes()).toBe(pushed + 1);
    // occluded again, and closing still restores it
    expect(world.cameraFilter).toBe(5);
    modal.close();
    expect(world.cameraFilter).toBe(0);
    expect(root.destroy).toHaveBeenCalledTimes(1);
  });

  it("tolerates repeated suspend/resume and never resumes after close", () => {
    const { scene, root } = fakeScene();
    const modal = openModalPanel(scene as never, { token });
    const pushed = pushes();
    const popped = pops();

    modal.suspend();
    modal.suspend();
    expect(pops()).toBe(popped + 1);
    modal.resume();
    modal.resume();
    expect(pushes()).toBe(pushed + 1);

    modal.close();
    modal.resume();
    expect(pushes()).toBe(pushed + 1);
    expect(root.active).toBe(false);
  });
});
