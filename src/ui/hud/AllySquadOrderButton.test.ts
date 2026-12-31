import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { AllySquadOrderButton } from "./AllySquadOrderButton";

function makeButton() {
  const scene = fakeScene();
  const onTap = vi.fn();
  const button = new AllySquadOrderButton(
    asScene(scene),
    40,
    80,
    "defense-squad-order",
    onTap,
  );
  return {
    scene,
    onTap,
    button,
    container: button.btn.container as unknown as FakeGameObject,
  };
}

describe("AllySquadOrderButton", () => {
  it("starts hidden until a contract ally is alive", () => {
    const view = makeButton();
    expect(view.container.visible).toBe(false);
    view.button.refresh({ visible: false, order: "follow" });
    expect(view.container.visible).toBe(false);
    expect(view.container.last("setData")).toEqual([
      "testid",
      "defense-squad-order",
    ]);
  });

  it("shows the current order and fires the tap", () => {
    const view = makeButton();
    view.button.refresh({ visible: true, order: "follow" });
    expect(view.container.visible).toBe(true);
    view.button.refresh({ visible: true, order: "hold" });
    view.button.refresh({ visible: true, order: "hold" });
    view.button.refresh({ visible: true, order: "charge" });
    view.button.refresh({ visible: true, order: "regroup" });
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    view.scene.input.hitTestPointer.mockReturnValue([view.container]);
    view.container.emit("pointerdown", pointer, 0, 0, {
      stopPropagation: () => undefined,
    });
    view.scene.input.emit("pointerup", pointer);
    expect(view.onTap).toHaveBeenCalledTimes(1);
  });

  it("hides with HUD chrome and comes back with the allies", () => {
    const view = makeButton();
    view.button.refresh({ visible: true, order: "follow" });
    view.button.setChromeVisible(false);
    expect(view.container.visible).toBe(false);
    view.button.setChromeVisible(true);
    expect(view.container.visible).toBe(true);
    view.button.refresh({ visible: false, order: "follow" });
    expect(view.container.visible).toBe(false);
  });
});
