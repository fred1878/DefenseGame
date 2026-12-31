import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { CODEX_TOAST_MS, createCodexToast } from "./codexToast";
import { DgKit } from "./dgPanelKit";

const fake = (go: unknown) => go as unknown as FakeGameObject;

function makeToast() {
  const scene = fakeScene();
  const root = fake(
    (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0),
  );
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  const toast = createCodexToast(kit, { x: 100, y: 20, w: 340, h: 34 });
  const bg = scene.made("graphics")[0]!;
  const label = scene.made("text")[0]!;
  return { scene, toast, bg, label };
}

describe("createCodexToast", () => {
  it("starts hidden, shows a message, and hides when its timer fires", () => {
    const { scene, toast, bg, label } = makeToast();
    expect(bg.visible).toBe(false);
    expect(label.visible).toBe(false);

    toast.show("New codex entry: Emberbrand");
    expect(label.last("setText")?.[0]).toBe("New codex entry: Emberbrand");
    expect(bg.visible).toBe(true);
    expect(label.visible).toBe(true);
    const first = scene.delayed.at(-1)!;
    expect(first.delay).toBe(CODEX_TOAST_MS);

    first.fn(...first.args);
    expect(bg.visible).toBe(false);
    expect(label.visible).toBe(false);
    toast.destroy();
    expect(bg.destroyed).toBe(true);
    expect(label.destroyed).toBe(true);
  });

  it("cancels the old timer when a second toast replaces it", () => {
    const { scene, toast, label } = makeToast();
    toast.show("First");
    const results = (
      scene.time.delayedCall as unknown as {
        mock: { results: Array<{ value: FakeGameObject }> };
      }
    ).mock.results;
    const firstTimer = results[0]!.value;
    toast.show("Second");
    expect(label.last("setText")?.[0]).toBe("Second");
    expect(scene.delayed).toHaveLength(2);
    expect(firstTimer.callsTo("remove")).toEqual([[false]]);
    toast.destroy();
    expect(firstTimer.callsTo("remove")).toHaveLength(1);
  });
});
