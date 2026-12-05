import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { syncListInputToViewport } from "./scrollListInput";

vi.mock("../touch/touchButton", () => ({
  interactiveObjectScreenRect: (obj: Phaser.GameObjects.GameObject) =>
    (obj as { rect?: { x: number; y: number; width: number; height: number } })
      .rect ?? null,
}));

function zone(
  y: number,
  height: number,
  enabled = true,
): Phaser.GameObjects.GameObject & { rect: { y: number; height: number } } {
  return {
    rect: { x: 0, y, width: 40, height },
    input: { enabled, hitArea: {} },
  } as unknown as Phaser.GameObjects.GameObject & {
    rect: { y: number; height: number };
  };
}

describe("syncListInputToViewport", () => {
  it("disables rows outside the viewport and restores only those", () => {
    const onScreen = zone(210, 40);
    const offScreen = zone(700, 40);
    const panelDisabled = zone(700, 40, false);
    const unmeasured = {
      input: { enabled: true, hitArea: {} },
    } as unknown as Phaser.GameObjects.GameObject & {
      input: { enabled: boolean };
    };
    const list = {
      list: [onScreen, offScreen, panelDisabled, unmeasured],
    } as unknown as Phaser.GameObjects.GameObject;

    syncListInputToViewport(list, 200, 600);
    expect(onScreen.input.enabled).toBe(true);
    expect(offScreen.input.enabled).toBe(false);
    expect(panelDisabled.input.enabled).toBe(false);
    expect(unmeasured.input.enabled).toBe(true);

    offScreen.rect.y = 220;
    syncListInputToViewport(list, 200, 600);
    expect(offScreen.input.enabled).toBe(true);
    expect(panelDisabled.input.enabled).toBe(false);
  });
});
