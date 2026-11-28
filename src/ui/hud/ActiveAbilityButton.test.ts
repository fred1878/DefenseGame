import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { ActiveAbilityButton } from "./ActiveAbilityButton";

function makeButton(name = "Rally", testId?: string) {
  const scene = fakeScene();
  const onTap = vi.fn();
  const button = new ActiveAbilityButton(
    asScene(scene),
    120,
    20,
    name,
    onTap,
    testId,
  );
  return {
    scene,
    onTap,
    button,
    container: button.container as unknown as FakeGameObject,
    label: scene.made("text")[0] as FakeGameObject,
    overlay: scene.made("rectangle")[0] as FakeGameObject,
    cooldownLabel: scene.made("text")[1] as FakeGameObject,
  };
}

describe("ActiveAbilityButton", () => {
  it("keeps short names and shortens long ones to fit", () => {
    expect(makeButton("Rally").label.args[2]).toBe("Rally");
    expect(makeButton("Second Wind").label.args[2]).toBe("Second Wi…");
  });

  it("tags the button for tests, defaulting to the HUD id", () => {
    const defaulted = makeButton();
    expect(defaulted.container.last("setData")).toEqual([
      "testid",
      "defense-active-ability",
    ]);
    expect(defaulted.container.visible).toBe(false);

    const named = makeButton("Rally", "town-active-ability");
    expect(named.container.last("setData")).toEqual([
      "testid",
      "town-active-ability",
    ]);
  });

  it("dims and counts whole seconds left while recharging", () => {
    const view = makeButton();

    view.button.refresh(0);
    expect(view.container.alpha).toBe(1);
    expect(view.overlay.visible).toBe(false);
    expect(view.cooldownLabel.visible).toBe(false);

    view.button.refresh(2500);
    expect(view.container.alpha).toBe(0.45);
    expect(view.overlay.visible).toBe(true);
    expect(view.cooldownLabel.visible).toBe(true);
    expect(view.cooldownLabel.last("setText")).toEqual(["3"]);

    view.button.refresh(400);
    expect(view.cooldownLabel.last("setText")).toEqual(["1"]);
  });

  it("skips the dim and label while the look is unchanged", () => {
    const view = makeButton();
    view.button.refresh(3000);
    const alphas = view.container.callsTo("setAlpha").length;
    const labels = view.cooldownLabel.callsTo("setText").length;
    expect(labels).toBe(1);

    view.button.refresh(2600);
    expect(view.container.callsTo("setAlpha")).toHaveLength(alphas);
    expect(view.cooldownLabel.callsTo("setText")).toHaveLength(labels);

    view.button.refresh(1500);
    expect(view.cooldownLabel.callsTo("setText")).toHaveLength(labels + 1);
  });

  it("clears the cooldown overlay when hidden", () => {
    const view = makeButton();
    view.button.setVisible(true);
    view.button.refresh(2500);

    view.button.setVisible(false);
    expect(view.container.visible).toBe(false);
    expect(view.overlay.visible).toBe(false);
    expect(view.cooldownLabel.visible).toBe(false);

    view.button.setVisible(true);
    expect(view.container.visible).toBe(true);
  });

  it("destroys its container", () => {
    const view = makeButton();
    view.button.destroy();
    expect(view.container.destroyed).toBe(true);
  });
});
