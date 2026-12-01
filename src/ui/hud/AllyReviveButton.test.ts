import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { AllyReviveButton, type ReviveButtonState } from "./AllyReviveButton";

function makeButton() {
  const scene = fakeScene();
  const onTap = vi.fn();
  const button = new AllyReviveButton(asScene(scene), 120, 20, onTap);
  return {
    scene,
    onTap,
    button,
    container: button.btn.container as unknown as FakeGameObject,
    // The button's own label is built first; the charge counter is added last.
    count: scene.made("text").at(-1) as FakeGameObject,
  };
}

const state = (patch: Partial<ReviveButtonState> = {}): ReviveButtonState => ({
  learned: false,
  canRaise: false,
  kills: 0,
  required: 0,
  zombies: 0,
  ...patch,
});

describe("AllyReviveButton", () => {
  it("starts hidden and stays hidden while Gravecall is not learned", () => {
    const view = makeButton();
    expect(view.container.visible).toBe(false);
    view.button.refresh(state());
    expect(view.container.visible).toBe(false);
    // Nothing is drawn for an unlearned node, not even "0/0".
    expect(view.count.callsTo("setText")).toEqual([]);
  });

  it("shows the charge and labels the kills once learned", () => {
    const view = makeButton();
    view.button.refresh(state({ learned: true, required: 35 }));
    expect(view.container.visible).toBe(true);
    expect(view.count.last("setText")).toEqual(["0/35"]);
    expect(view.container.alpha).toBe(0.55);
  });

  it("brightens when the charge is full and dims again when it is spent", () => {
    const view = makeButton();
    view.button.refresh(state({ learned: true, required: 35 }));
    view.button.refresh(
      state({ learned: true, canRaise: true, kills: 35, required: 35 }),
    );
    expect(view.container.alpha).toBe(1);
    expect(view.count.last("setText")).toEqual(["35/35"]);

    view.button.refresh(state({ learned: true, required: 35 }));
    expect(view.container.alpha).toBe(0.55);
    expect(view.count.last("setText")).toEqual(["0/35"]);
  });

  it("writes an unchanged label only once", () => {
    const view = makeButton();
    view.button.refresh(state({ learned: true, kills: 4, required: 35 }));
    view.button.refresh(state({ learned: true, kills: 4, required: 35 }));
    expect(view.count.callsTo("setText")).toEqual([["4/35"]]);
    expect(view.container.callsTo("setAlpha")).toEqual([[0.55]]);
  });

  it("follows the HUD chrome, keeping the learned state", () => {
    const view = makeButton();
    view.button.setChromeVisible(false);
    view.button.refresh(state({ learned: true, required: 35 }));
    expect(view.container.visible).toBe(false);

    view.button.setChromeVisible(true);
    expect(view.container.visible).toBe(true);

    view.button.setChromeVisible(false);
    expect(view.container.visible).toBe(false);
  });
});
