import { describe, expect, it, vi } from "vitest";

vi.mock("./inputModality", () => ({
  pushInputModality: vi.fn(),
  popInputModality: vi.fn(),
}));

import { popInputModality, pushInputModality } from "./inputModality";
import { occludeBelow, openModalPanel } from "./modalBackdrop";

function fakeScene() {
  const root = {
    active: true,
    depth: 0,
    children: [] as unknown[],
    setDepth(d: number) {
      this.depth = d;
      return this;
    },
    setScrollFactor() {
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
