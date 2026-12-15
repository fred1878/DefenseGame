import { afterEach, describe, expect, it, vi } from "vitest";
import { saveStorageKey } from "../core/save/storageKeys";
import { SAVE_VERSION } from "../core/save/saveTypes";
import { asScene, fakeScene } from "../test/fakeScene";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import { commitLiveDebugSettings } from "./saveDebugSettings";
import { readTouchDebugClip } from "./touchDebugClip";
import { PathDebugDraw } from "./PathDebugDraw";
import { layoutDebugMenu } from "./debugMenuLayout";
import { resumeFromDebugMenu } from "./debugMenuLifecycle";

function fakeRegistry(): Phaser.Data.DataManager {
  return {
    get: () => undefined,
    set: () => undefined,
  } as unknown as Phaser.Data.DataManager;
}

function stubStorage(): Map<string, string> {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  });
  return items;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("G2 debug branch edges", () => {
  it("does not patch a stored envelope without a save object", () => {
    const items = stubStorage();
    const raw = JSON.stringify({ version: SAVE_VERSION });
    items.set(saveStorageKey(), raw);

    commitLiveDebugSettings(fakeRegistry());

    expect(items.get(saveStorageKey())).toBe(raw);
  });

  it("rejects a stored clip without numeric top and bottom", () => {
    const go = (value: unknown) =>
      ({ getData: () => value }) as unknown as Phaser.GameObjects.GameObject;
    expect(readTouchDebugClip(go({ top: 1 }))).toBeNull();
    expect(readTouchDebugClip(go({ top: 1, bottom: "2" }))).toBeNull();
  });

  it("draws the breach rectangle and line for a breaching enemy", () => {
    const scene = fakeScene();
    const draw = new PathDebugDraw(asScene(scene));
    const g = scene.made("graphics")[0]!;
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      sprite: { x: 4, y: 5, setVelocity: () => undefined } as never,
      nav: { path: [], pathIndex: 0 } as never,
    });

    draw.drawEnemy(enemy, "wall", 20, 30, { x: 20, y: 30, w: 10, h: 8 });

    expect(g.callsTo("strokeRect").length).toBeGreaterThan(0);
    expect(g.callsTo("lineBetween").length).toBeGreaterThan(0);
  });

  it("uses full-size rows when the debug sheet has spare room", () => {
    const layout = layoutDebugMenu(
      540,
      2000,
      { top: 0, right: 0, bottom: 0, left: 0 },
      [{ kind: "section", label: "Only" }],
    );
    expect(layout.rowH).toBe(50);
  });

  it("does not resume a host that is already running", () => {
    const resume = vi.fn();
    const scene = {
      scene: {
        key: "Town",
        isPaused: () => false,
        resume,
      },
    } as unknown as Phaser.Scene;

    resumeFromDebugMenu(scene);

    expect(resume).not.toHaveBeenCalled();
  });
});
